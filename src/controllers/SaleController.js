const Sale = require('../models/Sale');
const { AppError } = require('../middleware/errorHandler');
const { SALE_STATUS, BRANDS } = require('../utils/constants');

class SaleController {
  constructor(dbManager) {
    this.saleModel = new Sale(dbManager);
  }

  createSale = (req, res, next) => {
    try {
      const { userId, brand, earning } = req.body;

      if (!userId || typeof userId !== 'string') {
        throw new AppError('userId is required and must be a string.', 400);
      }
      if (!brand || !BRANDS.includes(brand)) {
        throw new AppError(`brand must be one of: ${BRANDS.join(', ')}`, 400);
      }
      if (earning === undefined || typeof earning !== 'number' || earning < 0) {
        throw new AppError('earning must be a non-negative number.', 400);
      }

      const sale = this.saleModel.create({ userId, brand, earning });

      res.status(201).json({
        success: true,
        data: sale,
        message: 'Sale created successfully with status "pending".',
      });
    } catch (err) {
      next(err);
    }
  };

  listSales = (req, res, next) => {
    try {
      const { userId, status } = req.query;

      if (status && !Object.values(SALE_STATUS).includes(status)) {
        throw new AppError(`Invalid status filter. Must be one of: ${Object.values(SALE_STATUS).join(', ')}`, 400);
      }

      const sales = this.saleModel.findAll({ userId, status });
      res.json({ success: true, data: sales, count: sales.length });
    } catch (err) {
      next(err);
    }
  };

  getSale = (req, res, next) => {
    try {
      const sale = this.saleModel.findById(parseInt(req.params.id));
      if (!sale) {
        throw new AppError(`Sale #${req.params.id} not found.`, 404);
      }
      res.json({ success: true, data: sale });
    } catch (err) {
      next(err);
    }
  };
}

module.exports = SaleController;
