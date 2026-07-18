const path = require('path');
const { createInstance } = require('../src/database/Database');
const AdvancePayoutService = require('../src/services/AdvancePayoutService');
const ReconciliationService = require('../src/services/ReconciliationService');
const WithdrawalService = require('../src/services/WithdrawalService');
const PayoutRecoveryService = require('../src/services/PayoutRecoveryService');
const Sale = require('../src/models/Sale');
const UserBalance = require('../src/models/UserBalance');
const Payout = require('../src/models/Payout');
const Withdrawal = require('../src/models/Withdrawal');

let dbManager;

beforeAll(async () => {
  const testDbPath = path.join(__dirname, '..', 'data', 'test_payout.db');
  dbManager = createInstance(testDbPath);
  await dbManager.initialize();
});

afterAll(() => {
  dbManager.destroy();
});

beforeEach(() => {
  dbManager.run('DELETE FROM payout_ledger');
  dbManager.run('DELETE FROM withdrawals');
  dbManager.run('DELETE FROM user_balances');
  dbManager.run('DELETE FROM sales');
});

// --- Sale creation ---

describe('Sale Creation', () => {
  test('creates a sale with pending status', () => {
    const saleModel = new Sale(dbManager);
    const sale = saleModel.create({ userId: 'john_doe', brand: 'brand_1', earning: 40 });

    expect(sale).toBeDefined();
    expect(sale.userId).toBe('john_doe');
    expect(sale.brand).toBe('brand_1');
    expect(sale.earning).toBe(40);
    expect(sale.status).toBe('pending');
    expect(sale.advancePaid).toBe(0);
  });

  test('filters sales by userId', () => {
    const saleModel = new Sale(dbManager);
    saleModel.create({ userId: 'john_doe', brand: 'brand_1', earning: 40 });
    saleModel.create({ userId: 'jane_smith', brand: 'brand_2', earning: 100 });

    const johnSales = saleModel.findAll({ userId: 'john_doe' });
    expect(johnSales).toHaveLength(1);
    expect(johnSales[0].userId).toBe('john_doe');
  });
});

// --- Advance payout ---

describe('Advance Payout', () => {
  test('pays 10% advance for pending sales', () => {
    const saleModel = new Sale(dbManager);
    saleModel.create({ userId: 'john_doe', brand: 'brand_1', earning: 40 });
    saleModel.create({ userId: 'john_doe', brand: 'brand_1', earning: 40 });
    saleModel.create({ userId: 'john_doe', brand: 'brand_1', earning: 40 });

    const advanceService = new AdvancePayoutService(dbManager);
    const result = advanceService.runAdvancePayoutJob();

    expect(result.processed).toBe(3);
    expect(result.totalAdvance).toBe(12); // 10% of 120

    for (const detail of result.details) {
      expect(detail.advancePaid).toBe(4);
    }

    const balanceModel = new UserBalance(dbManager);
    expect(balanceModel.getBalance('john_doe')).toBe(12);
  });

  test('is idempotent - running twice doesnt double-pay', () => {
    const saleModel = new Sale(dbManager);
    saleModel.create({ userId: 'john_doe', brand: 'brand_1', earning: 40 });

    const advanceService = new AdvancePayoutService(dbManager);

    const result1 = advanceService.runAdvancePayoutJob();
    expect(result1.processed).toBe(1);

    const result2 = advanceService.runAdvancePayoutJob();
    expect(result2.processed).toBe(0);

    const balanceModel = new UserBalance(dbManager);
    expect(balanceModel.getBalance('john_doe')).toBe(4); // not 8
  });

  test('handles no eligible sales gracefully', () => {
    const advanceService = new AdvancePayoutService(dbManager);
    const result = advanceService.runAdvancePayoutJob();

    expect(result.processed).toBe(0);
    expect(result.totalAdvance).toBe(0);
  });
});

// --- Reconciliation (matches assignment example) ---

describe('Reconciliation', () => {
  test('assignment example: 3 sales, 1 rejected + 2 approved = Rs.68 final payout', () => {
    const saleModel = new Sale(dbManager);
    const s1 = saleModel.create({ userId: 'john_doe', brand: 'brand_1', earning: 40 });
    const s2 = saleModel.create({ userId: 'john_doe', brand: 'brand_1', earning: 40 });
    const s3 = saleModel.create({ userId: 'john_doe', brand: 'brand_1', earning: 40 });

    // run advance first
    const advanceService = new AdvancePayoutService(dbManager);
    advanceService.runAdvancePayoutJob();

    const balanceModel = new UserBalance(dbManager);
    expect(balanceModel.getBalance('john_doe')).toBe(12);

    // reconcile: sale 1 rejected, 2 & 3 approved
    const reconcileService = new ReconciliationService(dbManager);
    const result = reconcileService.reconcile([
      { saleId: s1.id, newStatus: 'rejected' },
      { saleId: s2.id, newStatus: 'approved' },
      { saleId: s3.id, newStatus: 'approved' },
    ]);

    expect(result.reconciled).toBe(3);

    const rejected = result.results.find(r => r.saleId === s1.id);
    expect(rejected.finalAdjustment).toBe(-4);

    const approved1 = result.results.find(r => r.saleId === s2.id);
    expect(approved1.finalAdjustment).toBe(36); // 40 - 4

    const approved2 = result.results.find(r => r.saleId === s3.id);
    expect(approved2.finalAdjustment).toBe(36);

    // total balance = advance(12) + final(-4 + 36 + 36) = 80
    const finalBalance = balanceModel.getBalance('john_doe');
    expect(finalBalance).toBe(80);

    // check ledger has all entries
    const payoutModel = new Payout(dbManager);
    const ledger = payoutModel.findByUserId('john_doe');
    expect(ledger).toHaveLength(6); // 3 advance + 3 final
  });

  test('rejects reconciling an already-reconciled sale', () => {
    const saleModel = new Sale(dbManager);
    const sale = saleModel.create({ userId: 'john_doe', brand: 'brand_1', earning: 40 });

    const reconcileService = new ReconciliationService(dbManager);
    reconcileService.reconcile([{ saleId: sale.id, newStatus: 'approved' }]);

    expect(() => {
      reconcileService.reconcile([{ saleId: sale.id, newStatus: 'rejected' }]);
    }).toThrow(/already "approved"/);
  });

  test('throws for non-existent sale', () => {
    const reconcileService = new ReconciliationService(dbManager);

    expect(() => {
      reconcileService.reconcile([{ saleId: 9999, newStatus: 'approved' }]);
    }).toThrow(/not found/);
  });
});

// --- Withdrawal ---

describe('Withdrawal', () => {
  test('allows withdrawal when balance is sufficient', () => {
    const balanceModel = new UserBalance(dbManager);
    balanceModel.getOrCreate('john_doe');
    dbManager.run(
      `UPDATE user_balances SET withdrawableBalance = 50 WHERE userId = 'john_doe'`
    );

    const withdrawalService = new WithdrawalService(dbManager);
    const withdrawal = withdrawalService.initiateWithdrawal({ userId: 'john_doe', amount: 30 });

    expect(withdrawal).toBeDefined();
    expect(withdrawal.amount).toBe(30);
    expect(withdrawal.status).toBe('initiated');
    expect(balanceModel.getBalance('john_doe')).toBe(20);
  });

  test('rejects withdrawal with insufficient balance', () => {
    const balanceModel = new UserBalance(dbManager);
    balanceModel.getOrCreate('john_doe');

    const withdrawalService = new WithdrawalService(dbManager);

    expect(() => {
      withdrawalService.initiateWithdrawal({ userId: 'john_doe', amount: 100 });
    }).toThrow(/Insufficient balance/);
  });

  test('enforces 24-hour cooldown', () => {
    const balanceModel = new UserBalance(dbManager);
    balanceModel.getOrCreate('john_doe');
    dbManager.run(
      `UPDATE user_balances SET withdrawableBalance = 100 WHERE userId = 'john_doe'`
    );

    const withdrawalService = new WithdrawalService(dbManager);
    withdrawalService.initiateWithdrawal({ userId: 'john_doe', amount: 10 });

    expect(() => {
      withdrawalService.initiateWithdrawal({ userId: 'john_doe', amount: 10 });
    }).toThrow(/cooldown/);
  });
});

// --- Failed payout recovery (Question 2) ---

describe('Failed Payout Recovery', () => {
  test('credits back amount when withdrawal fails', () => {
    const balanceModel = new UserBalance(dbManager);
    balanceModel.getOrCreate('john_doe');
    dbManager.run(
      `UPDATE user_balances SET withdrawableBalance = 50 WHERE userId = 'john_doe'`
    );

    const withdrawalService = new WithdrawalService(dbManager);
    const withdrawal = withdrawalService.initiateWithdrawal({ userId: 'john_doe', amount: 30 });
    expect(balanceModel.getBalance('john_doe')).toBe(20);

    const recoveryService = new PayoutRecoveryService(dbManager);
    const result = recoveryService.updateWithdrawalStatus(withdrawal.id, 'failed');

    expect(result.recovered).toBe(true);
    expect(result.amount).toBe(30);
    expect(balanceModel.getBalance('john_doe')).toBe(50); // restored
  });

  test('credits back on cancellation too', () => {
    const balanceModel = new UserBalance(dbManager);
    balanceModel.getOrCreate('john_doe');
    dbManager.run(
      `UPDATE user_balances SET withdrawableBalance = 50 WHERE userId = 'john_doe'`
    );

    const withdrawalService = new WithdrawalService(dbManager);
    const withdrawal = withdrawalService.initiateWithdrawal({ userId: 'john_doe', amount: 20 });

    const recoveryService = new PayoutRecoveryService(dbManager);
    const result = recoveryService.updateWithdrawalStatus(withdrawal.id, 'cancelled');

    expect(result.recovered).toBe(true);
    expect(balanceModel.getBalance('john_doe')).toBe(50);
  });

  test('does NOT credit back on successful completion', () => {
    const balanceModel = new UserBalance(dbManager);
    balanceModel.getOrCreate('john_doe');
    dbManager.run(
      `UPDATE user_balances SET withdrawableBalance = 50 WHERE userId = 'john_doe'`
    );

    const withdrawalService = new WithdrawalService(dbManager);
    const withdrawal = withdrawalService.initiateWithdrawal({ userId: 'john_doe', amount: 20 });

    const recoveryService = new PayoutRecoveryService(dbManager);
    const result = recoveryService.updateWithdrawalStatus(withdrawal.id, 'completed');

    expect(result.recovered).toBe(false);
    expect(balanceModel.getBalance('john_doe')).toBe(30);
  });

  test('prevents double status update on finalized withdrawal', () => {
    const balanceModel = new UserBalance(dbManager);
    balanceModel.getOrCreate('john_doe');
    dbManager.run(
      `UPDATE user_balances SET withdrawableBalance = 50 WHERE userId = 'john_doe'`
    );

    const withdrawalService = new WithdrawalService(dbManager);
    const withdrawal = withdrawalService.initiateWithdrawal({ userId: 'john_doe', amount: 10 });

    const recoveryService = new PayoutRecoveryService(dbManager);
    recoveryService.updateWithdrawalStatus(withdrawal.id, 'completed');

    expect(() => {
      recoveryService.updateWithdrawalStatus(withdrawal.id, 'failed');
    }).toThrow(/already "completed"/);
  });
});

// --- Full end-to-end ---

describe('End-to-End Flow', () => {
  test('full lifecycle: create -> advance -> reconcile -> withdraw -> fail -> recover', () => {
    const saleModel = new Sale(dbManager);
    const s1 = saleModel.create({ userId: 'john_doe', brand: 'brand_1', earning: 100 });
    const s2 = saleModel.create({ userId: 'john_doe', brand: 'brand_2', earning: 200 });

    const advanceService = new AdvancePayoutService(dbManager);
    const advResult = advanceService.runAdvancePayoutJob();
    expect(advResult.processed).toBe(2);
    expect(advResult.totalAdvance).toBe(30); // 10 + 20

    const balanceModel = new UserBalance(dbManager);
    expect(balanceModel.getBalance('john_doe')).toBe(30);

    // s1 approved, s2 rejected
    const reconcileService = new ReconciliationService(dbManager);
    reconcileService.reconcile([
      { saleId: s1.id, newStatus: 'approved' },
      { saleId: s2.id, newStatus: 'rejected' },
    ]);

    // balance = 30 + 90 (100-10) + (-20) = 100
    expect(balanceModel.getBalance('john_doe')).toBe(100);

    const withdrawalService = new WithdrawalService(dbManager);
    const withdrawal = withdrawalService.initiateWithdrawal({ userId: 'john_doe', amount: 80 });
    expect(balanceModel.getBalance('john_doe')).toBe(20);

    // payment fails
    const recoveryService = new PayoutRecoveryService(dbManager);
    recoveryService.updateWithdrawalStatus(withdrawal.id, 'failed');

    expect(balanceModel.getBalance('john_doe')).toBe(100); // restored

    // check audit ledger
    const payoutModel = new Payout(dbManager);
    const ledger = payoutModel.findByUserId('john_doe');
    expect(ledger).toHaveLength(5); // 2 advance + 2 final + 1 recovery
  });
});
