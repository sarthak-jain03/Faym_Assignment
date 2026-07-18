const { SALE_STATUS } = require('../utils/constants');

class Sale {
  constructor(dbManager) {
    this.db = dbManager;
  }

  create({ userId, brand, earning }) {
    const { lastInsertRowid } = this.db.run(
      `INSERT INTO sales (userId, brand, status, earning) VALUES (?, ?, ?, ?)`,
      [userId, brand, SALE_STATUS.PENDING, earning]
    );
    return this.findById(lastInsertRowid);
  }

  findById(id) {
    return this.db.queryOne('SELECT * FROM sales WHERE id = ?', [id]);
  }

  findAll(filters = {}) {
    let sql = 'SELECT * FROM sales WHERE 1=1';
    const params = [];

    if (filters.userId) {
      sql += ' AND userId = ?';
      params.push(filters.userId);
    }
    if (filters.status) {
      sql += ' AND status = ?';
      params.push(filters.status);
    }

    sql += ' ORDER BY id ASC';
    return this.db.query(sql, params);
  }

  // pending sales that haven't gotten their advance yet
  findEligibleForAdvance() {
    return this.db.query(
      `SELECT * FROM sales WHERE status = ? AND advancePaid = 0`,
      [SALE_STATUS.PENDING]
    );
  }

  markAdvancePaid(id, advanceAmount) {
    this.db.runNoPersist(
      `UPDATE sales SET advancePaid = ?, advancePaidAt = datetime('now'), updatedAt = datetime('now') WHERE id = ?`,
      [advanceAmount, id]
    );
  }

  updateStatus(id, newStatus) {
    this.db.runNoPersist(
      `UPDATE sales SET status = ?, updatedAt = datetime('now') WHERE id = ?`,
      [newStatus, id]
    );
  }
}

module.exports = Sale;
