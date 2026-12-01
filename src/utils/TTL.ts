export const ONE_MINUTE: number = 60;
export const FIVE_MINUTES: number = 5 * ONE_MINUTE;
export const FIFTEEN_MINUTES: number = 15 * ONE_MINUTE;
export const ONE_HOUR: number = 60 * ONE_MINUTE;
export const ONE_DAY: number = 24 * ONE_HOUR;
export const ONE_WEEK: number = 7 * ONE_DAY;
export const ONE_MONTH: number = 30 * ONE_DAY;

/** Six months (180 days) — how long a signed-in session stays valid. */
export const CREDENTIALS_SESSION_TTL: number = 6 * ONE_MONTH;