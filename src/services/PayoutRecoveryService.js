const Withdrawal = require('../models/Withdrawal');
const Payout = require('../models/Payout');
const UserBalance = require('../models/UserBalance');
const { WITHDRAWAL_STATUS, PAYOUT_TYPE } = require('../utils/constants');
const { AppError } = require('../middleware/errorHandler');

class PayoutRecoveryService {
  constructor(dbManager) {
    this.db = dbManager;
    this.withdrawalModel = new Withdrawal(dbManager);
    this.payoutModel = new Payout(dbManager);
    this.userBalanceModel = new UserBalance(dbManager);
  }

  // Called when the payment gateway sends us a status update.
  // If the withdrawal failed/cancelled/rejected, we credit the money back.
  updateWithdrawalStatus(withdrawalId, newStatus) {
    const validStatuses = [
      WITHDRAWAL_STATUS.COMPLETED,
      WITHDRAWAL_STATUS.FAILED,
      WITHDRAWAL_STATUS.CANCELLED,
      WITHDRAWAL_STATUS.REJECTED,
    ];
    if (!validStatuses.includes(newStatus)) {
      throw new AppError(
        `Invalid status "${newStatus}". Must be one of: ${validStatuses.join(', ')}`,
        400
      );
    }

    const withdrawal = this.withdrawalModel.findById(withdrawalId);
    if (!withdrawal) {
      throw new AppError(`Withdrawal #${withdrawalId} not found.`, 404);
    }

    // only initiated withdrawals can be updated
    if (withdrawal.status !== WITHDRAWAL_STATUS.INITIATED) {
      throw new AppError(
        `Withdrawal #${withdrawalId} is already "${withdrawal.status}" and cannot be updated.`,
        409
      );
    }

    this.withdrawalModel.updateStatus(withdrawalId, newStatus);

    const result = {
      withdrawalId,
      userId: withdrawal.userId,
      amount: withdrawal.amount,
      previousStatus: WITHDRAWAL_STATUS.INITIATED,
      newStatus,
      recovered: false,
    };

    const failureStatuses = [
      WITHDRAWAL_STATUS.FAILED,
      WITHDRAWAL_STATUS.CANCELLED,
      WITHDRAWAL_STATUS.REJECTED,
    ];

    if (failureStatuses.includes(newStatus)) {
      // give the money back
      this.userBalanceModel.credit(withdrawal.userId, withdrawal.amount);
      this.db._persist();

      // log it in the ledger
      this.db.runNoPersist(
        `INSERT INTO payout_ledger (userId, saleId, type, amount, description) VALUES (?, NULL, ?, ?, ?)`,
        [
          withdrawal.userId,
          PAYOUT_TYPE.RECOVERY,
          withdrawal.amount,
          `Recovery: Rs.${withdrawal.amount} credited back due to ${newStatus} withdrawal #${withdrawalId}`,
        ]
      );
      this.db._persist();

      result.recovered = true;
      result.message = `Rs.${withdrawal.amount} has been credited back to your withdrawable balance.`;
    } else {
      result.message = `Withdrawal #${withdrawalId} marked as ${newStatus}.`;
    }

    return result;
  }
}

module.exports = PayoutRecoveryService;
