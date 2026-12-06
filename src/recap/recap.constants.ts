/** The year the recap covers. The /recap command and its buttons serve this year's cards. */
export const RECAP_YEAR = 2026;

/** `recap_cards.card_key` of the server-wide card; every other key is a Discord user id. */
export const SERVER_CARD_KEY = 'server';

/** People with fewer workout days in the year get no card (scripts/recap.ts --min-days). */
export const RECAP_MIN_WORKOUT_DAYS = 10;

export const RECAP_BUTTONS = {
  /** On the server post: shows the clicker their own card, only to them. */
  OPEN: `recap_open:${RECAP_YEAR}`,
  /** Under someone's own card: posts it in the channel for everyone. */
  SHARE: `recap_share:${RECAP_YEAR}`,
} as const;
