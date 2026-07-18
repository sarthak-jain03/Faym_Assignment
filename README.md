# User Payout Management System

System that manages user payouts for affiliate sales. Built for the SDE Intern Assignment.

**Stack:** Node.js, Express, SQLite (via sql.js), Jest for tests.

## What it does

1. Sales come in as **pending**
2. System pays out **10% advance** on pending sales
3. Admin **reconciles** sales (approved/rejected) and final payout is calculated
4. Users can **withdraw** their balance (one withdrawal per 24 hours)
5. If a withdrawal fails, the amount is **credited back** automatically

## Setup

```bash
npm install
npm run seed    # loads example data
npm start       # runs on http://localhost:3000
```

## Project Structure

```
src/
  index.js                          # server entry point
  database/
    Database.js                     # SQLite connection + schema
    seed.js                         # seed script
  models/
    Sale.js                         # sale queries
    Payout.js                       # payout ledger queries
    UserBalance.js                  # balance operations
    Withdrawal.js                   # withdrawal queries
  services/
    AdvancePayoutService.js         # 10% advance logic
    ReconciliationService.js        # reconciliation + final payout
    WithdrawalService.js            # withdrawal with cooldown
    PayoutRecoveryService.js        # failed payout recovery
  controllers/
    SaleController.js
    PayoutController.js
    WithdrawalController.js
  routes/
    index.js                        # route definitions
  middleware/
    errorHandler.js
  utils/
    constants.js
tests/
  payout.test.js                    # test suite
docs/
  LLD.md                            # low-level design doc
  DATABASE_SCHEMA.md                # schema documentation
```

## API Endpoints

Base URL: `http://localhost:3000/api`

### Sales

**POST /api/sales** — Create a sale

```json
{ "userId": "john_doe", "brand": "brand_1", "earning": 40 }
```

**GET /api/sales** — List sales (optional query params: `userId`, `status`)

**GET /api/sales/:id** — Get a specific sale

### Payouts

**POST /api/payouts/advance** — Run the advance payout job (no body needed)

Processes all eligible pending sales and gives them 10% advance. Safe to call multiple times — already-paid sales are skipped.

**POST /api/reconciliation** — Reconcile sales

```json
{
  "updates": [
    { "saleId": 1, "newStatus": "rejected" },
    { "saleId": 2, "newStatus": "approved" },
    { "saleId": 3, "newStatus": "approved" }
  ]
}
```

### User Info

**GET /api/users/:userId/balance** — Get withdrawable balance

**GET /api/users/:userId/ledger** — Get full payout history

**GET /api/users/:userId/withdrawals** — Get withdrawal history

### Withdrawals

**POST /api/withdrawals** — Initiate withdrawal

```json
{ "userId": "john_doe", "amount": 50 }
```

Returns 429 if cooldown is active, 400 if insufficient balance.

**PATCH /api/withdrawals/:id/status** — Update withdrawal status (simulates gateway callback)

```json
{ "status": "failed" }
```

Valid values: `completed`, `failed`, `cancelled`, `rejected`. If failed/cancelled/rejected, the money is automatically credited back.

## Business Rules

- **Advance payout**: 10% of earning for each pending sale. Once paid, never paid again (idempotent).
- **Reconciliation**:
  - Approved sale → user gets `earning - advancePaid`
  - Rejected sale → `advancePaid` is clawed back (negative adjustment)
- **Withdrawal**: Max 1 per 24 hours. Failed/cancelled ones don't count toward cooldown.
- **Recovery**: Failed/cancelled/rejected withdrawals → amount credited back to balance.

## Edge Cases

- Advance job is idempotent (can run multiple times safely)
- Can't reconcile an already-reconciled sale (409 error)
- Balance can go negative after rejected sale clawback
- 24h withdrawal cooldown (failed attempts don't block)
- Can't update a finalized withdrawal's status (409 error)
- Zero-earning sales are valid (no money moves)

## Testing

```bash
npm test
```

Runs 16 tests covering sale creation, advance payouts, reconciliation (including the exact assignment example), withdrawals, failed payout recovery, and a full end-to-end flow.

## Example (from assignment)

```bash
# seed 3 sales for john_doe, Rs.40 each
npm run seed
npm start

# 1. advance payout: 10% of Rs.120 = Rs.12
curl -X POST http://localhost:3000/api/payouts/advance

# 2. check balance: Rs.12
curl http://localhost:3000/api/users/john_doe/balance

# 3. reconcile: sale 1 rejected, sale 2 & 3 approved
curl -X POST http://localhost:3000/api/reconciliation \
  -H "Content-Type: application/json" \
  -d '{"updates": [
    {"saleId": 1, "newStatus": "rejected"},
    {"saleId": 2, "newStatus": "approved"},
    {"saleId": 3, "newStatus": "approved"}
  ]}'
# rejected: -Rs.4, approved: Rs.36 each → total final = Rs.68

# 4. balance: Rs.80 (Rs.12 advance + Rs.68 final)
curl http://localhost:3000/api/users/john_doe/balance

# 5. withdraw
curl -X POST http://localhost:3000/api/withdrawals \
  -H "Content-Type: application/json" \
  -d '{"userId": "john_doe", "amount": 80}'

# 6. simulate failure → money credited back
curl -X PATCH http://localhost:3000/api/withdrawals/1/status \
  -H "Content-Type: application/json" \
  -d '{"status": "failed"}'
```

## Docs

- [Low-Level Design](docs/LLD.md)
- [Database Schema](docs/DATABASE_SCHEMA.md)
