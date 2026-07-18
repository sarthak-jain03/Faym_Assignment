const Withdrawal = require('../models/Withdrawal');
const UserBalance = require('../models/UserBalance');
const { WITHDRAWAL_COOLDOWN_HOURS } = require('../utils/constants');
const { AppError } = require('../middleware/errorHandler');

class WithdrawalService {
  constructor(dbManager) {
    this.db = dbManager;
    this.withdrawalModel = new Withdrawal(dbManager);
    this.userBalanceModel = new UserBalance(dbManager);
  }

  initiateWithdrawal({ userId, amount }) {
    if (!userId || typeof userId !== 'string') {
      throw new AppError('userId is required and must be a string.', 400);
    }
    if (!amount || typeof amount !== 'number' || amount <= 0) {
      throw new AppError('amount must be a positive number.', 400);
    }

    // 24h cooldown — check last successful or in-progress withdrawal
    const lastWithdrawal = this.withdrawalModel.getLastActiveWithdrawal(userId);
    if (lastWithdrawal) {
      const lastTime = new Date(lastWithdrawal.createdAt + 'Z').getTime();
      const now = Date.now();
      const hoursSinceLast = (now - lastTime) / (1000 * 60 * 60);

      if (hoursSinceLast < WITHDRAWAL_COOLDOWN_HOURS) {
        const remainingHours = (WITHDRAWAL_COOLDOWN_HOURS - hoursSinceLast).toFixed(1);
        throw new AppError(
          `Withdrawal cooldown active. You can withdraw again in ${remainingHours} hours.`,
          429
        );
      }
    }

    // make sure they have enough
    const balance = this.userBalanceModel.getBalance(userId);
    if (balance < amount) {
      throw new AppError(
        `Insufficient balance. Available: Rs.${balance.toFixed(2)}, Requested: Rs.${amount.toFixed(2)}`,
        400
      );
    }

    this.userBalanceModel.debit(userId, amount);
    this.db._persist();

    const withdrawal = this.withdrawalModel.create({ userId, amount });
    return withdrawal;
  }

  getUserWithdrawals(userId) {
    return this.withdrawalModel.findByUserId(userId);
  }
}

module.exports = WithdrawalService;
