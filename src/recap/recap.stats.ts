import { addDays } from '../common/dates';
import { RecapActivity, RecapLog, RecapStreakRun } from './recap.repository';

export interface ActivityCount {
  name: string;
  displayName: string;
  emoji: string;
  count: number;
}

export type DayKind = 'workout' | 'rest';

export interface PersonRecap {
  userId: string;
  firstLog: string;
  /** Days with at least one logged activity other than Rest. */
  workoutDays: number;
  /** Days on which only Rest was logged. */
  restDays: number;
  totalLogs: number;
  /** Every activity they logged, Rest included, most-logged first. */
  activities: ActivityCount[];
  /** Like `activities`, without Rest. */
  workouts: ActivityCount[];
  /** Index 0 = January. */
  workoutDaysByMonth: number[];
  /** Their most-logged workout in each month (its count is that month's), or null. */
  mainWorkoutByMonth: (ActivityCount | null)[];
  days: { date: string; kind: DayKind }[];
  /** Days with two or more workouts logged. */
  multiWorkoutDays: number;
  /** Index 0 = Monday. */
  workoutDaysByWeekday: number[];
  bestStreak: { length: number; start: string; end: string } | null;
  /** A streak that reaches the last day of the recap or the day before it. */
  currentStreak: { length: number; start: string } | null;
  /** 1 = most workout days in the server; people with the same count share a rank. */
  rank: number;
  /** Workouts nobody else in the server logged. */
  onlyOneToLog: ActivityCount[];
  /** Workouts they logged more often than anyone else (at least 3 times). */
  mostInServer: ActivityCount[];
}

export interface ServerRecap {
  from: string;
  to: string;
  firstDay: string | null;
  people: number;
  totalLogs: number;
  workoutLogs: number;
  restLogs: number;
  daysWithLogs: number;
  /** From the first log to `to`, inclusive. */
  daysSinceFirst: number;
  activities: ActivityCount[];
  /** Index 0 = January. */
  logsByMonth: number[];
  /** Workout logs per weekday, index 0 = Monday. */
  workoutLogsByWeekday: number[];
  longestStreak: { userId: string; length: number; start: string; end: string } | null;
  workoutDays: number;
}

export interface Recap {
  server: ServerRecap;
  /** Most workout days first. */
  people: PersonRecap[];
}

export function isRest(activityName: string): boolean {
  return activityName.toLowerCase() === 'rest';
}

/** 0 = Monday … 6 = Sunday. */
export function weekdayIndex(date: string): number {
  return (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
}

function monthIndex(date: string): number {
  return Number(date.slice(5, 7)) - 1;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
}

function sortCounts(counts: ActivityCount[]): ActivityCount[] {
  return counts.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/**
 * Everything the recap cards show, from one guild's logs and streak runs between
 * `from` and `to` (inclusive, UTC). Pure, so the numbers can be checked in specs.
 */
export function buildRecap(input: {
  from: string;
  to: string;
  logs: RecapLog[];
  runs: RecapStreakRun[];
  activities: RecapActivity[];
}): Recap {
  const { from, to, logs, runs } = input;
  const known = new Map(input.activities.map((a) => [a.name, a]));
  const describe = (name: string, count: number): ActivityCount => {
    const activity = known.get(name);
    return {
      name,
      displayName: activity?.displayName ?? name.charAt(0).toUpperCase() + name.slice(1),
      emoji: activity?.emoji ?? '',
      count,
    };
  };

  const byUser = new Map<string, RecapLog[]>();
  for (const log of logs) {
    const list = byUser.get(log.userId) ?? [];
    list.push(log);
    byUser.set(log.userId, list);
  }

  // Who logged each workout the most, and how many people logged it at all.
  const workoutCountsByUser = new Map<string, Map<string, number>>();
  for (const log of logs) {
    if (isRest(log.activityName)) continue;
    const perUser = workoutCountsByUser.get(log.activityName) ?? new Map<string, number>();
    perUser.set(log.userId, (perUser.get(log.userId) ?? 0) + 1);
    workoutCountsByUser.set(log.activityName, perUser);
  }

  const people: PersonRecap[] = [];
  for (const [userId, userLogs] of byUser) {
    const counts = new Map<string, number>();
    const workoutsPerDay = new Map<string, number>();
    const loggedDays = new Set<string>();
    const monthWorkoutCounts = Array.from({ length: 12 }, () => new Map<string, number>());

    for (const log of userLogs) {
      counts.set(log.activityName, (counts.get(log.activityName) ?? 0) + 1);
      loggedDays.add(log.date);
      if (!isRest(log.activityName)) {
        workoutsPerDay.set(log.date, (workoutsPerDay.get(log.date) ?? 0) + 1);
        const month = monthWorkoutCounts[monthIndex(log.date)];
        month.set(log.activityName, (month.get(log.activityName) ?? 0) + 1);
      }
    }

    const days = [...loggedDays].sort().map((date): { date: string; kind: DayKind } => ({
      date,
      kind: workoutsPerDay.has(date) ? 'workout' : 'rest',
    }));

    const workoutDaysByMonth = Array<number>(12).fill(0);
    const workoutDaysByWeekday = Array<number>(7).fill(0);
    for (const date of workoutsPerDay.keys()) {
      workoutDaysByMonth[monthIndex(date)]++;
      workoutDaysByWeekday[weekdayIndex(date)]++;
    }

    const activities = sortCounts([...counts].map(([name, count]) => describe(name, count)));
    const workouts = activities.filter((a) => !isRest(a.name));
    const overall = new Map(workouts.map((w, i) => [w.name, i]));

    const userRuns = runs.filter((r) => r.userId === userId);
    const best = userRuns.reduce<RecapStreakRun | null>(
      (top, r) => (!top || r.length > top.length ? r : top),
      null,
    );
    const current = userRuns.find((r) => r.endDate >= addDays(to, -1));

    people.push({
      userId,
      firstLog: days[0].date,
      workoutDays: workoutsPerDay.size,
      restDays: days.length - workoutsPerDay.size,
      totalLogs: userLogs.length,
      activities,
      workouts,
      workoutDaysByMonth,
      mainWorkoutByMonth: monthWorkoutCounts.map((month) => {
        // Ties go to the workout they logged more over the whole year.
        const [top] = [...month].sort(
          (a, b) => b[1] - a[1] || (overall.get(a[0]) ?? 0) - (overall.get(b[0]) ?? 0),
        );
        return top ? describe(top[0], top[1]) : null;
      }),
      days,
      multiWorkoutDays: [...workoutsPerDay.values()].filter((n) => n >= 2).length,
      workoutDaysByWeekday,
      bestStreak: best ? { length: best.length, start: best.startDate, end: best.endDate } : null,
      currentStreak: current ? { length: current.length, start: current.startDate } : null,
      rank: 0,
      onlyOneToLog: workouts.filter((w) => workoutCountsByUser.get(w.name)?.size === 1),
      mostInServer: workouts.filter((w) => {
        if (w.count < 3) return false;
        const others = [...(workoutCountsByUser.get(w.name) ?? new Map<string, number>())]
          .filter(([other]) => other !== userId)
          .map(([, n]) => n);
        return others.length > 0 && others.every((n) => n < w.count);
      }),
    });
  }

  people.sort((a, b) => b.workoutDays - a.workoutDays || a.userId.localeCompare(b.userId));
  for (const person of people) {
    person.rank = 1 + people.filter((p) => p.workoutDays > person.workoutDays).length;
  }

  const allCounts = new Map<string, number>();
  const logsByMonth = Array<number>(12).fill(0);
  const workoutLogsByWeekday = Array<number>(7).fill(0);
  const daysWithLogs = new Set<string>();
  for (const log of logs) {
    allCounts.set(log.activityName, (allCounts.get(log.activityName) ?? 0) + 1);
    logsByMonth[monthIndex(log.date)]++;
    daysWithLogs.add(log.date);
    if (!isRest(log.activityName)) workoutLogsByWeekday[weekdayIndex(log.date)]++;
  }
  const firstDay = logs.reduce<string | null>(
    (first, l) => (!first || l.date < first ? l.date : first),
    null,
  );
  const longest = runs.reduce<RecapStreakRun | null>(
    (top, r) => (!top || r.length > top.length ? r : top),
    null,
  );
  const restLogs = logs.filter((l) => isRest(l.activityName)).length;

  return {
    server: {
      from,
      to,
      firstDay,
      people: people.length,
      totalLogs: logs.length,
      workoutLogs: logs.length - restLogs,
      restLogs,
      daysWithLogs: daysWithLogs.size,
      daysSinceFirst: firstDay ? daysBetween(firstDay, to) : 0,
      activities: sortCounts([...allCounts].map(([name, count]) => describe(name, count))),
      logsByMonth,
      workoutLogsByWeekday,
      longestStreak: longest
        ? {
            userId: longest.userId,
            length: longest.length,
            start: longest.startDate,
            end: longest.endDate,
          }
        : null,
      workoutDays: people.reduce((sum, p) => sum + p.workoutDays, 0),
    },
    people,
  };
}
