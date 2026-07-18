const AdvancePayoutService = require('../services/AdvancePayoutService');
const ReconciliationService = require('../services/ReconciliationService');
const Payout = require('../models/Payout');
const UserBalance = require('../models/UserBalance');
const { AppError } = require('../middleware/errorHandler');

class PayoutController {
  constructor(dbManager) {
    this.dbManager = dbManager;
    this.advanceService = new AdvancePayoutService(dbManager);
    this.reconciliationService = new ReconciliationService(dbManager);
    this.payoutModel = new Payout(dbManager);
    this.userBalanceModel = new UserBalance(dbManager);
  }

  runAdvancePayout = (req, res, next) => {
    try {
      const result = this.advanceService.runAdvancePayoutJob();
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  reconcile = (req, res, next) => {
    try {
      const { updates } = req.body;
      if (!updates) {
        throw new AppError('Request body must contain an "updates" array.', 400);
      }

      const result = this.reconciliationService.reconcile(updates);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  getUserBalance = (req, res, next) => {
    try {
      const { userId } = req.params;
      const balance = this.userBalanceModel.getOrCreate(userId);

      res.json({
        success: true,
        data: {
          userId,
          withdrawableBalance: balance.withdrawableBalance,
          updatedAt: balance.updatedAt,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  getUserLedger = (req, res, next) => {
    try {
      const { userId } = req.params;
      const entries = this.payoutModel.findByUserId(userId);
      res.json({ success: true, data: entries, count: entries.length });
    } catch (err) {
      next(err);
    }
  };
}

module.exports = PayoutController;
