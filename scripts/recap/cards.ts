import { PersonRecap, ServerRecap, weekdayIndex } from '../../src/recap/recap.stats';
import { Theme } from './themes';

/** A satori element: the shape React.createElement returns, without React. */
export interface El {
  type: string;
  props: Record<string, unknown>;
}
type Child = El | string | number | null | undefined | false;
type Style = Record<string, string | number>;

function h(type: string, props: Record<string, unknown>, ...children: (Child | Child[])[]): El {
  const kids = children.flat().filter((c) => c !== null && c !== undefined && c !== false);
  return { type, props: { ...props, children: kids.length === 1 ? kids[0] : kids } };
}
const box = (style: Style, ...children: (Child | Child[])[]) =>
  h('div', { style: { display: 'flex', ...style } }, ...children);
const img = (src: string | undefined, size: number) =>
  src
    ? h('img', { src, width: size, height: size, style: { width: size, height: size } })
    : box({ width: size, height: size });

export const WIDTH = 1080;
export const HEIGHT = 1920;
const PAD = 72;
const INNER = WIDTH - 2 * PAD;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** "2026-04-01" → "Apr 1". */
export function monthDay(date: string): string {
  return `${MONTHS[Number(date.slice(5, 7)) - 1]} ${Number(date.slice(8, 10))}`;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function sectionTitle(t: Theme, label: string, right?: El) {
  return box(
    { justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
    box(
      { fontFamily: 'Inter', fontWeight: 500, fontSize: 24, letterSpacing: 3, color: t.muted },
      label.toUpperCase(),
    ),
    right ?? null,
  );
}

function header(t: Theme, year: number, right: string) {
  return box(
    { justifyContent: 'space-between', alignItems: 'center', fontSize: 30 },
    box(
      { fontFamily: t.display, fontWeight: 700, letterSpacing: 4, color: t.text },
      `SPOTTER ${year}`,
    ),
    box({ fontFamily: 'Inter', fontWeight: 500, color: t.muted }, right),
  );
}

function quote(t: Theme, text: string) {
  return box(
    {
      borderLeft: `8px solid ${t.workout}`,
      paddingLeft: 28,
      fontFamily: t.quoteFont,
      fontStyle: t.quoteStyle,
      fontWeight: t.quoteWeight,
      fontSize: 46,
      lineHeight: 1.25,
      color: t.text,
    },
    text,
  );
}

function tiles(t: Theme, items: { label: string; value: string; sub: string }[]) {
  const width = (INNER - 16 * (items.length - 1)) / items.length;
  return box(
    { gap: 16 },
    items.map((item, i) =>
      box(
        {
          flexDirection: 'column',
          width,
          height: 168,
          padding: 22,
          borderRadius: 24,
          backgroundColor: t.tileBg[i % t.tileBg.length],
          color: t.tileText[i % t.tileText.length],
          justifyContent: 'space-between',
        },
        box({ fontFamily: 'Inter', fontWeight: 500, fontSize: 22, opacity: 0.75 }, item.label),
        box(
          { fontFamily: t.display, fontWeight: t.displayWeight, fontSize: 46, lineHeight: 1 },
          item.value,
        ),
        box({ fontFamily: 'Inter', fontSize: 19, opacity: 0.75 }, item.sub),
      ),
    ),
  );
}

/** A GitHub-style year grid: one column per week, Monday at the top. */
function heatmap(t: Theme, year: number, asOf: string, kinds: Map<string, 'workout' | 'rest'>) {
  const cell = 14;
  const gap = 3;
  const step = cell + gap;
  const first = `${year}-01-01`;
  const offset = weekdayIndex(first);
  const daysInYear = (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / 86_400_000;
  const columns: El[][] = [];
  const monthStarts: { month: number; col: number }[] = [];

  for (let i = 0; i < daysInYear; i++) {
    const date = new Date(Date.UTC(year, 0, 1 + i)).toISOString().slice(0, 10);
    const pos = i + offset;
    const col = Math.floor(pos / 7);
    columns[col] ??= Array.from({ length: 7 }, () => box({ width: cell, height: cell }));
    if (date.endsWith('-01')) monthStarts.push({ month: Number(date.slice(5, 7)) - 1, col });
    const kind = kinds.get(date);
    const color = kind === 'workout' ? t.workout : kind === 'rest' ? t.rest : t.empty;
    columns[col][pos % 7] = box({
      width: cell,
      height: cell,
      borderRadius: 3,
      backgroundColor: color,
      opacity: !kind && date > asOf ? 0.35 : 1,
    });
  }

  const gridWidth = columns.length * step - gap;
  return box(
    { flexDirection: 'column', width: gridWidth, alignSelf: 'center' },
    box(
      { gap },
      columns.map((col) => box({ flexDirection: 'column', gap }, col)),
    ),
    box(
      { position: 'relative', height: 34, width: gridWidth },
      monthStarts.map(({ month, col }) =>
        box(
          {
            position: 'absolute',
            left: col * step,
            top: 10,
            fontFamily: 'Inter',
            fontSize: 20,
            color: t.muted,
          },
          MONTHS[month],
        ),
      ),
    ),
  );
}

function legend(t: Theme) {
  const item = (color: string, label: string) =>
    box(
      { alignItems: 'center', gap: 10 },
      box({ width: 18, height: 18, borderRadius: 4, backgroundColor: color }),
      box({ fontFamily: 'Inter', fontSize: 20, color: t.muted }, label),
    );
  return box({ gap: 24 }, item(t.workout, 'Workout'), item(t.rest, 'Rest'), item(t.empty, 'None'));
}

function monthBars(
  t: Theme,
  values: number[],
  icons: (string | undefined)[] | null,
  maxHeight: number,
) {
  const max = Math.max(1, ...values);
  const best = values.indexOf(max);
  const colWidth = INNER / 12;
  return box(
    { alignItems: 'flex-end', height: maxHeight + (icons ? 120 : 76) },
    values.map((v, i) =>
      box(
        {
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'flex-end',
          width: colWidth,
          height: '100%',
        },
        icons ? img(icons[i], 40) : null,
        box(
          {
            fontFamily: 'Inter',
            fontWeight: 500,
            fontSize: 22,
            color: v ? t.text : t.muted,
            marginTop: 8,
          },
          v ? String(v) : '',
        ),
        box({
          width: 46,
          height: Math.max(4, Math.round((v / max) * maxHeight)),
          marginTop: 6,
          borderRadius: 8,
          backgroundColor: !v ? t.barTrack : i === best ? t.bar : t.barDim,
        }),
        box(
          { fontFamily: 'Inter', fontSize: 22, color: t.muted, marginTop: 10 },
          MONTHS[i].slice(0, 1),
        ),
      ),
    ),
  );
}

function barRows(t: Theme, rows: { icon?: string; label: string; value: number }[], max: number) {
  return box(
    { flexDirection: 'column', gap: 12 },
    rows.map((r) =>
      box(
        { alignItems: 'center', gap: 18, height: 44 },
        img(r.icon, 42),
        box(
          { fontFamily: 'Inter', fontWeight: 500, fontSize: 30, color: t.text, width: 270 },
          r.label,
        ),
        box(
          { flexGrow: 1, height: 18, borderRadius: 9, backgroundColor: t.barTrack },
          box({
            width: `${Math.max(2, Math.round((r.value / max) * 100))}%`,
            height: 18,
            borderRadius: 9,
            backgroundColor: t.bar,
          }),
        ),
        box(
          {
            fontFamily: t.display,
            fontWeight: t.displayWeight,
            fontSize: 32,
            color: t.text,
            width: 72,
            justifyContent: 'flex-end',
          },
          String(r.value),
        ),
      ),
    ),
  );
}

function page(t: Theme, ...children: Child[]) {
  return box(
    {
      width: INNER,
      height: HEIGHT - 2 * PAD,
      padding: PAD,
      flexDirection: 'column',
      justifyContent: 'space-between',
      backgroundColor: t.bg,
      color: t.text,
      fontFamily: 'Inter',
    },
    ...children,
  );
}

function footer(t: Theme, asOf: string) {
  return box(
    { justifyContent: 'space-between', fontFamily: 'Inter', fontSize: 22, color: t.muted },
    box({}, `As of ${monthDay(asOf)} · days in UTC`),
    box({}, 'Spotter'),
  );
}

export interface PersonCardInput {
  person: PersonRecap;
  people: number;
  year: number;
  asOf: string;
  name?: string;
  line?: string;
  /** Activity name → emoji image. */
  icons: Map<string, string | undefined>;
}

export function personCard(t: Theme, input: PersonCardInput): El {
  const { person: p, year, asOf, icons } = input;
  const kinds = new Map(p.days.map((d) => [d.date, d.kind]));
  const top = p.workouts.slice(0, 5);
  const rest = p.workouts.slice(5);
  const favourite = p.workoutDaysByWeekday.indexOf(Math.max(...p.workoutDaysByWeekday));
  const best = p.bestStreak;
  const bestStillGoing = best && p.currentStreak && p.currentStreak.start === best.start;

  return page(
    t,
    header(t, year, input.name ?? 'Your year'),
    box(
      { flexDirection: 'column' },
      box(
        {
          fontFamily: t.display,
          fontWeight: t.displayWeight,
          fontSize: 190,
          lineHeight: 1,
          letterSpacing: -6,
        },
        String(p.workoutDays),
      ),
      box(
        { alignItems: 'baseline', gap: 18, marginTop: 8 },
        box({ fontFamily: t.display, fontWeight: t.displayWeight, fontSize: 46 }, 'workout days'),
        box({ fontSize: 32, color: t.muted }, `and ${plural(p.restDays, 'rest day')}`),
      ),
    ),
    input.line ? quote(t, input.line) : null,
    box(
      { flexDirection: 'column' },
      sectionTitle(t, 'Day by day', legend(t)),
      heatmap(t, year, asOf, kinds),
    ),
    box(
      { flexDirection: 'column' },
      sectionTitle(t, 'Workout days per month'),
      monthBars(
        t,
        p.workoutDaysByMonth,
        p.mainWorkoutByMonth.map((m) => (m ? icons.get(m.name) : undefined)),
        100,
      ),
    ),
    box(
      { flexDirection: 'column' },
      sectionTitle(t, 'What you logged'),
      barRows(
        t,
        top.map((w) => ({ icon: icons.get(w.name), label: w.displayName, value: w.count })),
        top[0]?.count ?? 1,
      ),
      rest.length
        ? box(
            { fontSize: 24, color: t.muted, marginTop: 14 },
            `+ ${rest.map((w) => `${w.displayName} ${w.count}`).join(', ')}`,
          )
        : null,
    ),
    tiles(t, [
      {
        label: 'Best streak',
        value: best ? String(best.length) : '–',
        sub: best
          ? bestStillGoing
            ? `days, still going`
            : `days, ${monthDay(best.start)} – ${monthDay(best.end)}`
          : '',
      },
      { label: 'Double days', value: String(p.multiWorkoutDays), sub: '2+ workouts a day' },
      {
        label: 'Favourite day',
        value: WEEKDAYS[favourite].slice(0, 3),
        sub: plural(p.workoutDaysByWeekday[favourite], 'workout day'),
      },
      { label: 'Server rank', value: `#${p.rank}`, sub: `of ${input.people} people` },
    ]),
    footer(t, asOf),
  );
}

export interface ServerCardInput {
  server: ServerRecap;
  year: number;
  serverName?: string;
  /** Most workout days first; shown when names are known. */
  leaders: { name: string; workoutDays: number }[];
  /** Who has the longest streak: name and avatar (PNG data URI), when known. */
  champion?: { name?: string; avatar?: string };
  icons: Map<string, string | undefined>;
}

/** The longest streak, with its holder's avatar and name. */
function champion(t: Theme, s: ServerRecap, who: ServerCardInput['champion']) {
  const streak = s.longestStreak;
  if (!streak) return null;
  const size = 132;
  const name = who?.name;
  return box(
    {
      alignItems: 'center',
      gap: 30,
      padding: 26,
      borderRadius: 28,
      backgroundColor: t.tileBg[0],
      color: t.tileText[0],
    },
    who?.avatar
      ? h('img', {
          src: who.avatar,
          width: size,
          height: size,
          style: { width: size, height: size, borderRadius: size / 2 },
        })
      : box({
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: t.workout,
        }),
    box(
      { flexDirection: 'column', flexGrow: 1, gap: 6 },
      box({ fontFamily: 'Inter', fontWeight: 500, fontSize: 24, opacity: 0.75 }, 'Longest streak'),
      box(
        { fontFamily: t.display, fontWeight: t.displayWeight, fontSize: 48, lineHeight: 1.1 },
        name ?? `${streak.length} days`,
      ),
      box(
        { fontFamily: 'Inter', fontSize: 26, opacity: 0.75 },
        `${monthDay(streak.start)} – ${monthDay(streak.end)}`,
      ),
    ),
    name
      ? box(
          { flexDirection: 'column', alignItems: 'flex-end' },
          box(
            { fontFamily: t.display, fontWeight: t.displayWeight, fontSize: 96, lineHeight: 1 },
            String(streak.length),
          ),
          box({ fontFamily: 'Inter', fontSize: 24, opacity: 0.75 }, 'days'),
        )
      : null,
  );
}

export function serverCard(t: Theme, input: ServerCardInput): El {
  const { server: s, year, icons } = input;
  const busiestMonth = s.logsByMonth.indexOf(Math.max(...s.logsByMonth));
  const busiestDay = s.workoutLogsByWeekday.indexOf(Math.max(...s.workoutLogsByWeekday));
  const quietestDay = s.workoutLogsByWeekday.indexOf(Math.min(...s.workoutLogsByWeekday));
  const since = s.firstDay ? monthDay(s.firstDay) : '';
  const everyDay = s.daysWithLogs === s.daysSinceFirst;
  const fact = everyDay
    ? `Someone logged something on every one of the ${s.daysSinceFirst} days since ${since}.`
    : `Something got logged on ${s.daysWithLogs} of the ${s.daysSinceFirst} days since ${since}.`;
  const top = s.activities.slice(0, input.leaders.length ? 5 : 6);

  return page(
    t,
    header(t, year, input.serverName ?? 'The server'),
    box(
      { flexDirection: 'column' },
      box(
        {
          fontFamily: t.display,
          fontWeight: t.displayWeight,
          fontSize: 190,
          lineHeight: 1,
          letterSpacing: -6,
        },
        String(s.totalLogs),
      ),
      box(
        { alignItems: 'baseline', gap: 18, marginTop: 8 },
        box({ fontFamily: t.display, fontWeight: t.displayWeight, fontSize: 46 }, 'logs'),
        box(
          { fontSize: 32, color: t.muted },
          `from ${s.people} people, ${s.workoutDays} workout days`,
        ),
      ),
    ),
    quote(t, fact),
    box(
      { flexDirection: 'column' },
      sectionTitle(t, 'Logs per month'),
      monthBars(t, s.logsByMonth, null, 120),
    ),
    box(
      { flexDirection: 'column' },
      sectionTitle(t, 'Most-pressed buttons'),
      barRows(
        t,
        top.map((a) => ({ icon: icons.get(a.name), label: a.displayName, value: a.count })),
        top[0]?.count ?? 1,
      ),
    ),
    input.leaders.length
      ? box(
          { flexDirection: 'column' },
          sectionTitle(t, 'Most workout days'),
          box(
            { flexWrap: 'wrap', gap: 14 },
            input.leaders
              .slice(0, 5)
              .map((l, i) =>
                box(
                  { alignItems: 'baseline', gap: 10, paddingRight: 18, fontSize: 30 },
                  box({ color: t.muted, fontFamily: 'Inter' }, `${i + 1}.`),
                  box({ fontFamily: 'Inter', fontWeight: 500 }, l.name),
                  box(
                    { fontFamily: t.display, fontWeight: t.displayWeight, color: t.workout },
                    String(l.workoutDays),
                  ),
                ),
              ),
          ),
        )
      : null,
    champion(t, s, input.champion),
    tiles(t, [
      {
        label: 'Busiest day',
        value: WEEKDAYS[busiestDay].slice(0, 3),
        sub: `${s.workoutLogsByWeekday[busiestDay]} workouts`,
      },
      {
        label: 'Quietest day',
        value: WEEKDAYS[quietestDay].slice(0, 3),
        sub: `${s.workoutLogsByWeekday[quietestDay]} workouts`,
      },
      {
        label: 'Busiest month',
        value: MONTHS[busiestMonth],
        sub: `${s.logsByMonth[busiestMonth]} logs`,
      },
    ]),
    footer(t, s.to),
  );
}
