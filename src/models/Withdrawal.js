const { WITHDRAWAL_STATUS } = require('../utils/constants');

class Withdrawal {
  constructor(dbManager) {
    this.db = dbManager;
  }

  create({ userId, amount }) {
    const { lastInsertRowid } = this.db.run(
      `INSERT INTO withdrawals (userId, amount, status) VALUES (?, ?, ?)`,
      [userId, amount, WITHDRAWAL_STATUS.INITIATED]
    );
    return this.findById(lastInsertRowid);
  }

  findById(id) {
    return this.db.queryOne('SELECT * FROM withdrawals WHERE id = ?', [id]);
  }

  findByUserId(userId) {
    return this.db.query(
      'SELECT * FROM withdrawals WHERE userId = ? ORDER BY createdAt DESC',
      [userId]
    );
  }

  // for the 24h cooldown check — only look at initiated/completed ones
  // (failed/cancelled withdrawals shouldn't block the user)
  getLastActiveWithdrawal(userId) {
    return this.db.queryOne(
      `SELECT * FROM withdrawals 
       WHERE userId = ? AND status IN (?, ?)
       ORDER BY createdAt DESC LIMIT 1`,
      [userId, WITHDRAWAL_STATUS.INITIATED, WITHDRAWAL_STATUS.COMPLETED]
    );
  }

  updateStatus(id, newStatus) {
    return this.db.run(
      `UPDATE withdrawals SET status = ?, updatedAt = datetime('now') WHERE id = ?`,
      [newStatus, id]
    );
  }
}

module.exports = Withdrawal;
