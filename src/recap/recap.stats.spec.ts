import { buildRecap, weekdayIndex } from './recap.stats';
import { RecapLog } from './recap.repository';

function logs(userId: string, entries: [string, ...string[]][]): RecapLog[] {
  return entries.flatMap(([date, ...names]) =>
    names.map((activityName) => ({ userId, date, activityName })),
  );
}

describe('buildRecap', () => {
  const recap = buildRecap({
    from: '2026-01-01',
    to: '2026-04-08',
    logs: [
      ...logs('a', [
        ['2026-03-02', 'push', 'pull'],
        ['2026-03-03', 'rest'],
        ['2026-03-04', 'walk'],
        ['2026-04-06', 'push'],
        ['2026-04-07', 'push'],
      ]),
      ...logs('b', [
        ['2026-03-02', 'rest'],
        ['2026-03-03', 'swim'],
        ['2026-03-05', 'push'],
      ]),
    ],
    runs: [
      { userId: 'a', startDate: '2026-03-02', endDate: '2026-03-04', length: 3 },
      { userId: 'a', startDate: '2026-04-06', endDate: '2026-04-07', length: 2 },
      { userId: 'b', startDate: '2026-03-02', endDate: '2026-03-03', length: 2 },
      { userId: 'b', startDate: '2026-03-05', endDate: '2026-03-05', length: 1 },
    ],
    activities: [
      { name: 'push', displayName: 'Push', emoji: '🫸' },
      { name: 'pull', displayName: 'Pull', emoji: '🫷' },
      { name: 'walk', displayName: 'Walk', emoji: '🚶' },
      { name: 'rest', displayName: 'Rest', emoji: '😴' },
    ],
  });
  const [a, b] = recap.people;

  it('orders people by workout days and ranks them', () => {
    expect(recap.people.map((p) => [p.userId, p.workoutDays, p.rank])).toEqual([
      ['a', 4, 1],
      ['b', 2, 2],
    ]);
  });

  it('counts workout days, rest-only days and days with two or more workouts', () => {
    expect(a).toMatchObject({ firstLog: '2026-03-02', restDays: 1, totalLogs: 6 });
    expect(a.multiWorkoutDays).toBe(1);
    expect(a.days).toEqual([
      { date: '2026-03-02', kind: 'workout' },
      { date: '2026-03-03', kind: 'rest' },
      { date: '2026-03-04', kind: 'workout' },
      { date: '2026-04-06', kind: 'workout' },
      { date: '2026-04-07', kind: 'workout' },
    ]);
  });

  it('lists activities most-logged first, with display names, and keeps Rest out of workouts', () => {
    expect(a.activities.map((x) => [x.displayName, x.count])).toEqual([
      ['Push', 3],
      ['Pull', 1],
      ['Rest', 1],
      ['Walk', 1],
    ]);
    expect(a.workouts.map((x) => x.name)).toEqual(['push', 'pull', 'walk']);
    // Not in the activities table any more: named from the log.
    expect(b.workouts.find((x) => x.name === 'swim')).toMatchObject({
      displayName: 'Swim',
      emoji: '',
    });
  });

  it('spreads workout days over months and weekdays', () => {
    expect(a.workoutDaysByMonth.slice(2, 4)).toEqual([2, 2]);
    expect(a.workoutDaysByWeekday).toEqual([2, 1, 1, 0, 0, 0, 0]);
  });

  it("picks each month's main workout, breaking ties by the year's counts", () => {
    expect(a.mainWorkoutByMonth[2]).toMatchObject({ name: 'push', count: 1 });
    expect(a.mainWorkoutByMonth[3]).toMatchObject({ name: 'push', count: 2 });
    expect(a.mainWorkoutByMonth[0]).toBeNull();
  });

  it('finds the best streak and a streak still going on the last day', () => {
    expect(a.bestStreak).toEqual({ length: 3, start: '2026-03-02', end: '2026-03-04' });
    expect(a.currentStreak).toEqual({ length: 2, start: '2026-04-06' });
    expect(b.currentStreak).toBeNull();
  });

  it('notes workouts only one person logged, and who logged a workout the most', () => {
    expect(a.onlyOneToLog.map((x) => x.name)).toEqual(['pull', 'walk']);
    expect(b.onlyOneToLog.map((x) => x.name)).toEqual(['swim']);
    expect(a.mostInServer.map((x) => x.name)).toEqual(['push']);
    expect(b.mostInServer).toEqual([]);
  });

  it('sums up the server', () => {
    expect(recap.server).toMatchObject({
      firstDay: '2026-03-02',
      people: 2,
      totalLogs: 9,
      workoutLogs: 7,
      restLogs: 2,
      daysWithLogs: 6,
      daysSinceFirst: 38,
      workoutDays: 6,
      longestStreak: { userId: 'a', length: 3, start: '2026-03-02', end: '2026-03-04' },
    });
    expect(recap.server.logsByMonth.slice(2, 4)).toEqual([7, 2]);
    expect(recap.server.activities[0]).toMatchObject({ name: 'push', count: 4 });
  });
});

describe('weekdayIndex', () => {
  it('counts from Monday', () => {
    expect(weekdayIndex('2026-12-07')).toBe(0); // a Monday
    expect(weekdayIndex('2026-12-06')).toBe(6); // a Sunday
  });
});
