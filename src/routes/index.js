const express = require('express');
const SaleController = require('../controllers/SaleController');
const PayoutController = require('../controllers/PayoutController');
const WithdrawalController = require('../controllers/WithdrawalController');

function registerRoutes(app, dbManager) {
  const router = express.Router();

  const saleController = new SaleController(dbManager);
  const payoutController = new PayoutController(dbManager);
  const withdrawalController = new WithdrawalController(dbManager);

  // sales
  router.post('/sales', saleController.createSale);
  router.get('/sales', saleController.listSales);
  router.get('/sales/:id', saleController.getSale);

  // payouts & reconciliation
  router.post('/payouts/advance', payoutController.runAdvancePayout);
  router.post('/reconciliation', payoutController.reconcile);

  // user info
  router.get('/users/:userId/balance', payoutController.getUserBalance);
  router.get('/users/:userId/ledger', payoutController.getUserLedger);
  router.get('/users/:userId/withdrawals', withdrawalController.getUserWithdrawals);

  // withdrawals
  router.post('/withdrawals', withdrawalController.initiateWithdrawal);
  router.patch('/withdrawals/:id/status', withdrawalController.updateWithdrawalStatus);

  app.use('/api', router);

  // health check
  app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });
}

module.exports = { registerRoutes };
