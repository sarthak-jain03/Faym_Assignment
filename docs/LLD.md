# Low-Level Design — User Payout Management System

## Overview

System that manages payouts for affiliate sales. Handles the full lifecycle: sale creation → advance payout → reconciliation → withdrawal → failed payout recovery.

## Architecture

The app follows a layered approach:

```
Client (cURL / Postman)
        |
   Express Server
        |
   Controllers      ← handle HTTP request/response, input validation
        |
    Services         ← business logic, transactions
        |
     Models          ← data access (SQL queries)
        |
   DatabaseManager   ← SQLite connection via sql.js
```

| Layer | What it does |
|-------|-------------|
| Controller | Parses request, validates input, sends response |
| Service | Business rules, orchestrates model calls, wraps in transactions |
| Model | Raw SQL queries against a single table |
| Database | Connection mgmt, schema creation, transaction support |

## Class Design

### Models

**Sale** — CRUD for the `sales` table
- `create({ userId, brand, earning })` — inserts a new pending sale
- `findById(id)` — lookup by primary key
- `findAll(filters)` — list with optional userId/status filters
- `findEligibleForAdvance()` — pending sales with advancePaid = 0
- `markAdvancePaid(id, amount)` — flag a sale as having received its advance
- `updateStatus(id, newStatus)` — change status during reconciliation

**Payout** — append-only ledger for audit trail
- `create({ userId, saleId, type, amount, description })` — log an event
- `findByUserId(userId)` — get all entries for a user
- `findBySaleId(saleId)` — get entries related to a specific sale

**UserBalance** — tracks withdrawable balance per user
- `getOrCreate(userId)` — get balance row, create if missing
- `credit(userId, amount)` — add to balance (negative values = deduction)
- `debit(userId, amount)` — subtract from balance
- `getBalance(userId)` — just the number

**Withdrawal** — records withdrawal requests
- `create({ userId, amount })` — new withdrawal with "initiated" status
- `findById(id)`, `findByUserId(userId)` — lookups
- `getLastActiveWithdrawal(userId)` — for 24h cooldown check
- `updateStatus(id, newStatus)` — status transition

### Services

**AdvancePayoutService**
- `runAdvancePayoutJob()` — finds eligible sales, pays 10% advance each, all in one transaction. Idempotent because it only picks sales with `advancePaid = 0`.

**ReconciliationService**
- `reconcile(updates[])` — takes array of `{saleId, newStatus}`. For approved: credits `earning - advancePaid`. For rejected: debits `advancePaid` (clawback). Single transaction.

**WithdrawalService**
- `initiateWithdrawal({ userId, amount })` — checks 24h cooldown, checks balance, deducts and creates withdrawal record.

**PayoutRecoveryService**
- `updateWithdrawalStatus(id, newStatus)` — if failed/cancelled/rejected, credits amount back to user balance and logs recovery in ledger.

## Workflows

### Advance Payout

1. Query all pending sales where `advancePaid = 0`
2. For each: compute 10% of earning
3. In a single transaction: mark sale as paid, credit user balance, log in ledger

### Reconciliation

1. Receive batch of `{saleId, newStatus}` updates
2. For each (in a transaction):
   - Validate sale exists and is still pending
   - If approved: `finalAmount = earning - advancePaid` → credit to balance
   - If rejected: `finalAmount = -advancePaid` → deduct from balance
   - Log in payout ledger

### Withdrawal + Recovery

1. User requests withdrawal
2. Check 24h cooldown (against initiated/completed withdrawals only)
3. Check sufficient balance
4. Debit balance, create withdrawal record
5. Later, payment gateway calls back with result:
   - Completed → no action needed
   - Failed/cancelled/rejected → credit amount back, log recovery

## Edge Cases

| Scenario | How it's handled |
|----------|-----------------|
| Advance payout job runs multiple times | Idempotent — only processes `advancePaid = 0` |
| Reconciling already-reconciled sale | Rejects with 409 (only pending sales allowed) |
| Negative balance after rejected clawback | Allowed — represents debt to platform |
| Withdrawal with insufficient balance | 400 error |
| Two withdrawals within 24 hours | 429 error |
| Updating already-finalized withdrawal | 409 error |
| Non-existent sale in reconciliation | 404 error |
| Zero-earning sale | Works fine, advance = Rs.0 |
| Failed withdrawal after cooldown | Balance restored, user can retry |

## Design Decisions

**Why SQLite?**
Zero setup, single-file database, no external dependencies needed. Uses sql.js which is pure JavaScript so it works everywhere without native builds. Downside is it's single-writer, but for this use case that actually prevents race conditions.

**Why an append-only payout ledger?**
Every financial event (advance, final settlement, recovery) gets logged and never modified. This gives a complete audit trail. The trade-off is storage grows over time, but for a financial system an audit trail is non-negotiable.

**Why store advancePaid on the sale row?**
Makes the idempotency check fast — just check `advancePaid = 0` when querying eligible sales. Could instead join against the ledger table, but this is simpler and faster. The ledger is still the source of truth for auditing.

**Why single transactions for batch operations?**
Both advance payout and reconciliation process multiple sales in one transaction. This means either all succeed or all fail — no partial state. The downside is a very large batch could block other writes briefly, but that's acceptable here.

**Why don't failed withdrawals count toward the 24h cooldown?**
It would be unfair to block a user for 24 hours because the payment gateway had an error. So the cooldown only looks at `initiated` and `completed` withdrawals.

**Why allow negative balance?**
If a user got an advance for a sale that later gets rejected, the advance needs to be clawed back. If they already withdrew that money, balance goes negative. This is a real debt the user owes the platform.
