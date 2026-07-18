# Database Schema

## Tables

There are 4 tables. Here's how they relate:

- `payout_ledger.saleId` references `sales.id` (foreign key, nullable for recovery entries)
- `user_balances`, `sales`, and `withdrawals` all share `userId` as a logical link
- There's no separate users table — `userId` is treated as an external identifier

## sales

Stores all affiliate sale records.

| Column | Type | Notes |
|--------|------|-------|
| id | INTEGER | Primary key, auto-increment |
| userId | TEXT | NOT NULL |
| brand | TEXT | NOT NULL |
| status | TEXT | Default 'pending'. Allowed: pending, approved, rejected |
| earning | REAL | NOT NULL, must be >= 0 |
| advancePaid | REAL | Default 0. Set when advance is paid out |
| advancePaidAt | TEXT | Nullable. Timestamp of advance payment |
| createdAt | TEXT | Auto-set on insert |
| updatedAt | TEXT | Auto-set, updated on changes |

Status can only go: `pending → approved` or `pending → rejected`. No other transitions.

Indexes: `userId`, `status`, and composite `(userId, status)`.

## user_balances

Tracks how much each user can withdraw.

| Column | Type | Notes |
|--------|------|-------|
| userId | TEXT | Primary key |
| withdrawableBalance | REAL | Default 0. Can go negative (after rejected clawbacks) |
| updatedAt | TEXT | Auto-set |

Balance going negative is intentional — if a sale gets rejected after advance was paid, the advance is clawed back. If the user already withdrew, the balance goes negative (they owe the platform).

## withdrawals

Records every withdrawal request and its current state.

| Column | Type | Notes |
|--------|------|-------|
| id | INTEGER | Primary key, auto-increment |
| userId | TEXT | NOT NULL |
| amount | REAL | Must be > 0 |
| status | TEXT | Default 'initiated' |
| createdAt | TEXT | Auto-set |
| updatedAt | TEXT | Auto-set |

Status transitions:
- `initiated → completed` (payment went through)
- `initiated → failed` (gateway error)
- `initiated → cancelled` (cancelled by user/system)
- `initiated → rejected` (gateway rejected it)

Index on `userId` for the 24h cooldown lookup.

## payout_ledger

Append-only audit log. Every financial event gets a row here. Never updated or deleted.

| Column | Type | Notes |
|--------|------|-------|
| id | INTEGER | Primary key, auto-increment |
| userId | TEXT | NOT NULL |
| saleId | INTEGER | FK to sales.id, nullable (null for recovery entries) |
| type | TEXT | One of: advance, final, recovery |
| amount | REAL | Can be negative (for rejected sale clawbacks) |
| description | TEXT | Human-readable explanation |
| createdAt | TEXT | Auto-set |

Types breakdown:
- **advance** — 10% advance paid for a pending sale (always positive)
- **final** — reconciliation result (positive for approved, negative for rejected)
- **recovery** — failed withdrawal credited back (always positive)

Indexes on `userId` and `saleId`.

## Data Integrity

- Status values are enforced by CHECK constraints in the DB
- Earning must be >= 0, withdrawal amount must be > 0
- Foreign key from payout_ledger to sales is enforced (PRAGMA foreign_keys = ON)
- Ledger is never modified — insert-only by design
