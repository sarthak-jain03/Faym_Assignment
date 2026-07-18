// Append-only ledger that tracks every payout event (advance, final, recovery)

class Payout {
  constructor(dbManager) {
    this.db = dbManager;
  }

  create({ userId, saleId, type, amount, description }) {
    const { lastInsertRowid } = this.db.runNoPersist(
      `INSERT INTO payout_ledger (userId, saleId, type, amount, description) VALUES (?, ?, ?, ?, ?)`,
      [userId, saleId, type, amount, description]
    );
    return { id: lastInsertRowid, userId, saleId, type, amount, description };
  }

  findByUserId(userId) {
    return this.db.query(
      'SELECT * FROM payout_ledger WHERE userId = ? ORDER BY id ASC',
      [userId]
    );
  }

  findBySaleId(saleId) {
    return this.db.query(
      'SELECT * FROM payout_ledger WHERE saleId = ? ORDER BY id ASC',
      [saleId]
    );
  }
}

module.exports = Payout;
