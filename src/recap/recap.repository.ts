import { Db } from '../db/db';

export interface RecapLog {
  userId: string;
  /** YYYY-MM-DD (UTC) */
  date: string;
  activityName: string;
}

export interface RecapStreakRun {
  userId: string;
  startDate: string;
  endDate: string;
  length: number;
}

export interface RecapActivity {
  name: string;
  displayName: string;
  emoji: string;
}

/** What a year recap is computed from, and where its finished cards are kept. */
export class RecapRepository {
  constructor(private readonly db: Db) {}

  /** Every log in the guild between two dates (inclusive). */
  async getLogs(guildId: string, from: string, to: string): Promise<RecapLog[]> {
    const rows = await this.db.query<{ user_id: string; date: string; activity_name: string }>(
      `SELECT user_id, CAST(log_date AS text) AS date, activity_name
       FROM activity_logs
       WHERE guild_id = $1 AND log_date BETWEEN $2::date AND $3::date
       ORDER BY user_id, log_date, activity_name`,
      [guildId, from, to],
    );
    return rows.map((r) => ({ userId: r.user_id, date: r.date, activityName: r.activity_name }));
  }

  /** Streak runs (see the `streak_runs` view) that touch the date range. */
  async getStreakRuns(guildId: string, from: string, to: string): Promise<RecapStreakRun[]> {
    const rows = await this.db.query<{
      user_id: string;
      start_date: string;
      end_date: string;
      length: number;
    }>(
      `SELECT user_id, CAST(start_date AS text) AS start_date, CAST(end_date AS text) AS end_date,
              length
       FROM streak_runs
       WHERE guild_id = $1 AND end_date >= $2::date AND start_date <= $3::date`,
      [guildId, from, to],
    );
    return rows.map((r) => ({
      userId: r.user_id,
      startDate: r.start_date,
      endDate: r.end_date,
      length: r.length,
    }));
  }

  /** The guild's activities, removed ones included: old logs can still name them. */
  async getActivities(guildId: string): Promise<RecapActivity[]> {
    const rows = await this.db.query<{ name: string; display_name: string; emoji: string }>(
      'SELECT name, display_name, emoji FROM activities WHERE guild_id = $1',
      [guildId],
    );
    return rows.map((r) => ({ name: r.name, displayName: r.display_name, emoji: r.emoji }));
  }

  /** Days with at least one logged activity other than Rest, between two dates (inclusive). */
  async countWorkoutDays(
    guildId: string,
    userId: string,
    from: string,
    to: string,
  ): Promise<number> {
    const [row] = await this.db.query<{ days: number }>(
      `SELECT CAST(COUNT(DISTINCT log_date) AS integer) AS days
       FROM activity_logs
       WHERE guild_id = $1 AND user_id = $2 AND log_date BETWEEN $3::date AND $4::date
         AND lower(activity_name) <> 'rest'`,
      [guildId, userId, from, to],
    );
    return row.days;
  }

  /** A finished card image, or null if none was made for this key. */
  async getCard(guildId: string, year: number, cardKey: string): Promise<Buffer | null> {
    const [row] = await this.db.query<{ png: Uint8Array }>(
      'SELECT png FROM recap_cards WHERE guild_id = $1 AND year = $2 AND card_key = $3',
      [guildId, year, cardKey],
    );
    return row ? Buffer.from(row.png) : null;
  }

  async saveCard(guildId: string, year: number, cardKey: string, png: Buffer): Promise<void> {
    await this.db.query(
      `INSERT INTO recap_cards (guild_id, year, card_key, png)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (guild_id, year, card_key)
       DO UPDATE SET png = EXCLUDED.png, created_at = now()`,
      [guildId, year, cardKey, png],
    );
  }

  /** Removes every card of the guild's year, so a re-upload leaves no stale ones behind. */
  async deleteCards(guildId: string, year: number): Promise<void> {
    await this.db.query('DELETE FROM recap_cards WHERE guild_id = $1 AND year = $2', [
      guildId,
      year,
    ]);
  }
}
