const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

class DatabaseManager {
  constructor(dbPath = null) {
    this.dbPath = dbPath || path.join(__dirname, '..', '..', 'data', 'payout.db');
    this.db = null;
    this._initialized = false;
  }

  async initialize() {
    if (this._initialized) return this;

    const SQL = await initSqlJs();

    const dir = path.dirname(this.dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    // load existing db file or start fresh
    if (fs.existsSync(this.dbPath)) {
      const fileBuffer = fs.readFileSync(this.dbPath);
      this.db = new SQL.Database(fileBuffer);
    } else {
      this.db = new SQL.Database();
    }

    this.db.run('PRAGMA foreign_keys = ON');
    this._createSchema();
    this._persist();

    this._initialized = true;
    return this;
  }

  _createSchema() {
    this.db.run(`
      CREATE TABLE IF NOT EXISTS sales (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        userId      TEXT    NOT NULL,
        brand       TEXT    NOT NULL,
        status      TEXT    NOT NULL DEFAULT 'pending'
                            CHECK(status IN ('pending', 'approved', 'rejected')),
        earning     REAL    NOT NULL CHECK(earning >= 0),
        advancePaid REAL    NOT NULL DEFAULT 0,
        advancePaidAt TEXT  NULL,
        createdAt   TEXT    NOT NULL DEFAULT (datetime('now')),
        updatedAt   TEXT    NOT NULL DEFAULT (datetime('now'))
      )
    `);

    this.db.run(`
      CREATE TABLE IF NOT EXISTS user_balances (
        userId              TEXT PRIMARY KEY,
        withdrawableBalance REAL NOT NULL DEFAULT 0,
        updatedAt           TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);

    this.db.run(`
      CREATE TABLE IF NOT EXISTS withdrawals (
        id        INTEGER PRIMARY KEY AUTOINCREMENT,
        userId    TEXT    NOT NULL,
        amount    REAL    NOT NULL CHECK(amount > 0),
        status    TEXT    NOT NULL DEFAULT 'initiated'
                          CHECK(status IN ('initiated', 'completed', 'failed', 'cancelled', 'rejected')),
        createdAt TEXT    NOT NULL DEFAULT (datetime('now')),
        updatedAt TEXT    NOT NULL DEFAULT (datetime('now'))
      )
    `);

    this.db.run(`
      CREATE TABLE IF NOT EXISTS payout_ledger (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        userId      TEXT    NOT NULL,
        saleId      INTEGER NULL,
        type        TEXT    NOT NULL CHECK(type IN ('advance', 'final', 'recovery')),
        amount      REAL    NOT NULL,
        description TEXT,
        createdAt   TEXT    NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (saleId) REFERENCES sales(id)
      )
    `);

    // indexes for common lookups
    this.db.run('CREATE INDEX IF NOT EXISTS idx_sales_userId ON sales(userId)');
    this.db.run('CREATE INDEX IF NOT EXISTS idx_sales_status ON sales(status)');
    this.db.run('CREATE INDEX IF NOT EXISTS idx_sales_userId_status ON sales(userId, status)');
    this.db.run('CREATE INDEX IF NOT EXISTS idx_withdrawals_userId ON withdrawals(userId)');
    this.db.run('CREATE INDEX IF NOT EXISTS idx_payout_ledger_userId ON payout_ledger(userId)');
    this.db.run('CREATE INDEX IF NOT EXISTS idx_payout_ledger_saleId ON payout_ledger(saleId)');
  }

  // write db state to disk
  _persist() {
    const data = this.db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(this.dbPath, buffer);
  }

  // run a write query (INSERT/UPDATE/DELETE), persist immediately
  run(sql, params = []) {
    this.db.run(sql, params);
    const changes = this.db.getRowsModified();
    const result = this.db.exec('SELECT last_insert_rowid() as id');
    const lastInsertRowid = result.length > 0 ? result[0].values[0][0] : 0;
    this._persist();
    return { changes, lastInsertRowid };
  }

  // run a SELECT, return array of row objects
  query(sql, params = []) {
    const stmt = this.db.prepare(sql);
    if (params.length > 0) {
      stmt.bind(params);
    }
    const results = [];
    while (stmt.step()) {
      results.push(stmt.getAsObject());
    }
    stmt.free();
    return results;
  }

  // like query() but returns first row or null
  queryOne(sql, params = []) {
    const results = this.query(sql, params);
    return results.length > 0 ? results[0] : null;
  }

  // wrap multiple operations in a transaction
  transaction(fn) {
    this.db.run('BEGIN TRANSACTION');
    try {
      const result = fn(this);
      this.db.run('COMMIT');
      this._persist();
      return result;
    } catch (err) {
      this.db.run('ROLLBACK');
      throw err;
    }
  }

  // same as run() but skips persist — used inside transactions
  runNoPersist(sql, params = []) {
    this.db.run(sql, params);
    const changes = this.db.getRowsModified();
    const result = this.db.exec('SELECT last_insert_rowid() as id');
    const lastInsertRowid = result.length > 0 ? result[0].values[0][0] : 0;
    return { changes, lastInsertRowid };
  }

  close() {
    if (this.db) {
      this.db.close();
      this.db = null;
      this._initialized = false;
    }
  }

  // deletes the db file (used in tests)
  destroy() {
    this.close();
    if (fs.existsSync(this.dbPath)) {
      fs.unlinkSync(this.dbPath);
    }
  }
}

// singleton for the main app
let defaultInstance = null;

async function getDefaultInstance() {
  if (!defaultInstance) {
    defaultInstance = new DatabaseManager();
    await defaultInstance.initialize();
  }
  return defaultInstance;
}

function createInstance(dbPath) {
  return new DatabaseManager(dbPath);
}

module.exports = { DatabaseManager, getDefaultInstance, createInstance };
