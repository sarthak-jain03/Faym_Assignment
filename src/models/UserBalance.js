class UserBalance {
  constructor(dbManager) {
    this.db = dbManager;
  }

  // get user balance row, create one with 0 if it doesn't exist yet
  getOrCreate(userId) {
    let balance = this.db.queryOne(
      'SELECT * FROM user_balances WHERE userId = ?',
      [userId]
    );
    if (!balance) {
      this.db.runNoPersist(
        `INSERT INTO user_balances (userId, withdrawableBalance) VALUES (?, 0)`,
        [userId]
      );
      balance = this.db.queryOne(
        'SELECT * FROM user_balances WHERE userId = ?',
        [userId]
      );
    }
    return balance;
  }

  // amount can be negative (for deductions like rejected sale clawback)
  credit(userId, amount) {
    this.getOrCreate(userId);
    this.db.runNoPersist(
      `UPDATE user_balances SET withdrawableBalance = withdrawableBalance + ?, updatedAt = datetime('now') WHERE userId = ?`,
      [amount, userId]
    );
  }

  debit(userId, amount) {
    this.credit(userId, -amount);
  }

  getBalance(userId) {
    const record = this.getOrCreate(userId);
    return record.withdrawableBalance;
  }
}

module.exports = UserBalance;
