const Sale = require('../models/Sale');
const Payout = require('../models/Payout');
const UserBalance = require('../models/UserBalance');
const { SALE_STATUS, PAYOUT_TYPE } = require('../utils/constants');
const { AppError } = require('../middleware/errorHandler');

class ReconciliationService {
  constructor(dbManager) {
    this.db = dbManager;
    this.saleModel = new Sale(dbManager);
    this.payoutModel = new Payout(dbManager);
    this.userBalanceModel = new UserBalance(dbManager);
  }

  // Takes an array of { saleId, newStatus } and processes them in one transaction.
  // For approved sales: credit (earning - advancePaid) to user
  // For rejected sales: deduct the advance that was already given (-advancePaid)
  reconcile(updates) {
    if (!Array.isArray(updates) || updates.length === 0) {
      throw new AppError('Updates array is required and must not be empty.', 400);
    }

    return this.db.transaction((db) => {
      const results = [];

      for (const { saleId, newStatus } of updates) {
        if (![SALE_STATUS.APPROVED, SALE_STATUS.REJECTED].includes(newStatus)) {
          throw new AppError(
            `Invalid status "${newStatus}" for sale #${saleId}. Must be "approved" or "rejected".`,
            400
          );
        }

        const sale = this.saleModel.findById(saleId);
        if (!sale) {
          throw new AppError(`Sale #${saleId} not found.`, 404);
        }

        // can only reconcile pending sales
        if (sale.status !== SALE_STATUS.PENDING) {
          throw new AppError(
            `Sale #${saleId} is already "${sale.status}" and cannot be reconciled again.`,
            409
          );
        }

        this.saleModel.updateStatus(saleId, newStatus);

        let finalAmount;
        let description;

        if (newStatus === SALE_STATUS.APPROVED) {
          finalAmount = parseFloat((sale.earning - sale.advancePaid).toFixed(2));
          description = `Final payout for approved sale #${saleId}: Rs.${sale.earning} earning - Rs.${sale.advancePaid} advance = Rs.${finalAmount}`;
        } else {
          // rejected — clawback the advance
          finalAmount = parseFloat((-sale.advancePaid).toFixed(2));
          description = `Adjustment for rejected sale #${saleId}: -Rs.${sale.advancePaid} (advance clawback)`;
        }

        this.userBalanceModel.credit(sale.userId, finalAmount);

        this.payoutModel.create({
          userId: sale.userId,
          saleId: sale.id,
          type: PAYOUT_TYPE.FINAL,
          amount: finalAmount,
          description,
        });

        results.push({
          saleId: sale.id,
          userId: sale.userId,
          previousStatus: SALE_STATUS.PENDING,
          newStatus,
          earning: sale.earning,
          advancePaid: sale.advancePaid,
          finalAdjustment: finalAmount,
        });
      }

      return {
        reconciled: results.length,
        results,
        message: `Successfully reconciled ${results.length} sale(s).`,
      };
    });
  }
}

module.exports = ReconciliationService;
