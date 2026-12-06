import { Migration } from '../migrate';

/**
 * Year-recap card images, made by `scripts/recap.ts` and served by /recap and its
 * buttons. `card_key` is a Discord user id, or `server` for the server-wide card.
 * A card is a PNG of a few hundred KB, under DSQL's 1 MiB limit for one value.
 */
export const recapCards: Migration = {
  id: '0002_recap_cards',
  statements: [
    `CREATE TABLE IF NOT EXISTS recap_cards (
       guild_id   text        NOT NULL,
       year       integer     NOT NULL,
       card_key   text        NOT NULL,
       png        bytea       NOT NULL,
       created_at timestamptz NOT NULL DEFAULT now(),
       PRIMARY KEY (guild_id, year, card_key)
     )`,
  ],
};
