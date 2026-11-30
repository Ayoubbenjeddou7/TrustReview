/**
 * Business constants of TrustReview.sol, mirrored for the interface
 * (deadlines shown to users). The backend tests check they match the contract.
 */
const DAY = 24 * 60 * 60 * 1000;

export const RULES = {
  feeBps: 200,
  reviewWindowMs: 90 * DAY,
  editWindowMs: 7 * DAY,
  reviewCooldownMs: 30 * DAY,
  refundWindowMs: 30 * DAY,
  maxCommentBytes: 500,
  moderationQuorum: 2,
} as const;
