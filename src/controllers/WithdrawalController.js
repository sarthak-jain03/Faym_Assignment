const WithdrawalService = require('../services/WithdrawalService');
const PayoutRecoveryService = require('../services/PayoutRecoveryService');
const { AppError } = require('../middleware/errorHandler');

class WithdrawalController {
  constructor(dbManager) {
    this.withdrawalService = new WithdrawalService(dbManager);
    this.recoveryService = new PayoutRecoveryService(dbManager);
  }

  initiateWithdrawal = (req, res, next) => {
    try {
      const { userId, amount } = req.body;
      const withdrawal = this.withdrawalService.initiateWithdrawal({ userId, amount });

      res.status(201).json({
        success: true,
        data: withdrawal,
        message: 'Withdrawal initiated successfully.',
      });
    } catch (err) {
      next(err);
    }
  };

  // this would be called by the payment gateway as a webhook/callback
  updateWithdrawalStatus = (req, res, next) => {
    try {
      const withdrawalId = parseInt(req.params.id);
      const { status } = req.body;

      if (!status) {
        throw new AppError('status is required in request body.', 400);
      }

      const result = this.recoveryService.updateWithdrawalStatus(withdrawalId, status);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  getUserWithdrawals = (req, res, next) => {
    try {
      const { userId } = req.params;
      const withdrawals = this.withdrawalService.getUserWithdrawals(userId);
      res.json({ success: true, data: withdrawals, count: withdrawals.length });
    } catch (err) {
      next(err);
    }
  };
}

module.exports = WithdrawalController;
