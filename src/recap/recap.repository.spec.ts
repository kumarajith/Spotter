import { Db } from '../db/db';
import { createTestDb, uniqueGuildId } from '../db/test-db';
import { TrackingRepository } from '../tracking/tracking.repository';
import { RecapRepository } from './recap.repository';

describe('RecapRepository', () => {
  let db: Db;
  let repo: RecapRepository;
  let tracking: TrackingRepository;

  beforeAll(async () => {
    db = await createTestDb();
    repo = new RecapRepository(db);
    tracking = new TrackingRepository(db);
  });

  afterAll(async () => {
    await db.end();
  });

  it('reads the logs and streak runs inside the date range only', async () => {
    const guild = uniqueGuildId();
    await tracking.logActivity(guild, 'u1', 'push', '2025-12-31');
    await tracking.logActivity(guild, 'u1', 'push', '2026-01-01');
    await tracking.logActivity(guild, 'u1', 'rest', '2026-01-02');
    await tracking.logActivity(guild, 'u2', 'walk', '2026-03-01');
    await tracking.logActivity(guild, 'u2', 'walk', '2027-01-01');

    expect(await repo.getLogs(guild, '2026-01-01', '2026-12-31')).toEqual([
      { userId: 'u1', date: '2026-01-01', activityName: 'push' },
      { userId: 'u1', date: '2026-01-02', activityName: 'rest' },
      { userId: 'u2', date: '2026-03-01', activityName: 'walk' },
    ]);

    const runs = await repo.getStreakRuns(guild, '2026-01-01', '2026-12-31');
    expect(runs.sort((x, y) => x.userId.localeCompare(y.userId))).toEqual([
      { userId: 'u1', startDate: '2025-12-31', endDate: '2026-01-02', length: 3 },
      { userId: 'u2', startDate: '2026-03-01', endDate: '2026-03-01', length: 1 },
    ]);
  });

  it('counts workout days: days with anything but Rest, once each', async () => {
    const guild = uniqueGuildId();
    await tracking.logActivity(guild, 'u1', 'push', '2026-02-01');
    await tracking.logActivity(guild, 'u1', 'pull', '2026-02-01');
    await tracking.logActivity(guild, 'u1', 'rest', '2026-02-02');
    await tracking.logActivity(guild, 'u1', 'Rest', '2026-02-03');
    await tracking.logActivity(guild, 'u1', 'walk', '2026-02-04');
    await tracking.logActivity(guild, 'u1', 'walk', '2027-01-01');

    expect(await repo.countWorkoutDays(guild, 'u1', '2026-01-01', '2026-12-31')).toBe(2);
    expect(await repo.countWorkoutDays(guild, 'u2', '2026-01-01', '2026-12-31')).toBe(0);
  });

  it('stores, replaces and deletes card images', async () => {
    const guild = uniqueGuildId();
    const first = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff]);
    const second = Buffer.from([1, 2, 3]);

    expect(await repo.getCard(guild, 2026, 'server')).toBeNull();

    await repo.saveCard(guild, 2026, 'server', first);
    expect(await repo.getCard(guild, 2026, 'server')).toEqual(first);

    await repo.saveCard(guild, 2026, 'server', second);
    await repo.saveCard(guild, 2026, 'u1', first);
    expect(await repo.getCard(guild, 2026, 'server')).toEqual(second);
    expect(await repo.getCard(guild, 2025, 'server')).toBeNull();

    await repo.deleteCards(guild, 2026);
    expect(await repo.getCard(guild, 2026, 'server')).toBeNull();
    expect(await repo.getCard(guild, 2026, 'u1')).toBeNull();
  });
});
