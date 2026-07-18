const Sale = require('../models/Sale');
const Payout = require('../models/Payout');
const UserBalance = require('../models/UserBalance');
const { ADVANCE_PAYOUT_PERCENTAGE, PAYOUT_TYPE } = require('../utils/constants');

class AdvancePayoutService {
  constructor(dbManager) {
    this.db = dbManager;
    this.saleModel = new Sale(dbManager);
    this.payoutModel = new Payout(dbManager);
    this.userBalanceModel = new UserBalance(dbManager);
  }

  // Processes all pending sales that haven't received an advance yet.
  // Gives each one 10% of its earning as advance.
  // Runs in a single transaction so it's all-or-nothing.
  // Safe to call multiple times — already-paid sales are skipped (advancePaid = 0 check).
  runAdvancePayoutJob() {
    return this.db.transaction((db) => {
      const eligibleSales = this.saleModel.findEligibleForAdvance();

      if (eligibleSales.length === 0) {
        return { processed: 0, totalAdvance: 0, details: [], message: 'No eligible sales found.' };
      }

      const details = [];
      let totalAdvance = 0;

      for (const sale of eligibleSales) {
        const advanceAmount = parseFloat((sale.earning * ADVANCE_PAYOUT_PERCENTAGE).toFixed(2));

        this.saleModel.markAdvancePaid(sale.id, advanceAmount);
        this.userBalanceModel.credit(sale.userId, advanceAmount);

        this.payoutModel.create({
          userId: sale.userId,
          saleId: sale.id,
          type: PAYOUT_TYPE.ADVANCE,
          amount: advanceAmount,
          description: `Advance payout (${ADVANCE_PAYOUT_PERCENTAGE * 100}%) for sale #${sale.id}`,
        });

        totalAdvance += advanceAmount;
        details.push({
          saleId: sale.id,
          userId: sale.userId,
          earning: sale.earning,
          advancePaid: advanceAmount,
        });
      }

      return {
        processed: details.length,
        totalAdvance: parseFloat(totalAdvance.toFixed(2)),
        details,
        message: `Successfully processed advance payouts for ${details.length} sale(s).`,
      };
    });
  }
}

module.exports = AdvancePayoutService;
