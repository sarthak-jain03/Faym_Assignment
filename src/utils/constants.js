const SALE_STATUS = {
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
};

const WITHDRAWAL_STATUS = {
  INITIATED: 'initiated',
  COMPLETED: 'completed',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
  REJECTED: 'rejected',
};

const PAYOUT_TYPE = {
  ADVANCE: 'advance',
  FINAL: 'final',
  RECOVERY: 'recovery',
};

const ADVANCE_PAYOUT_PERCENTAGE = 0.10;
const WITHDRAWAL_COOLDOWN_HOURS = 24;
const BRANDS = ['brand_1', 'brand_2', 'brand_3'];

module.exports = {
  SALE_STATUS,
  WITHDRAWAL_STATUS,
  PAYOUT_TYPE,
  ADVANCE_PAYOUT_PERCENTAGE,
  WITHDRAWAL_COOLDOWN_HOURS,
  BRANDS,
};
