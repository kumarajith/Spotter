/**
 * Year recap cards: render them from a database, look at them, then upload them
 * for the /recap command and its buttons to serve.
 *
 *   npx tsx scripts/recap.ts render --env prod --guild <id> [--as-of YYYY-MM-DD] [--theme all]
 *   npx tsx scripts/recap.ts upload --env dev|prod --guild <id> --theme <name> [--extra <userId>=<userId>]
 *   npx tsx scripts/recap.ts post --env dev|prod --guild <id>
 *
 * `render` only reads. Cards go to recap/out/<theme>/, with names and one-liners
 * taken from recap/people.json (see scripts/recap/people.example.json); recap/
 * is gitignored because it holds Discord ids and names.
 *
 * `upload` replaces the guild's cards for the year. The guild may differ from the
 * one rendered, which is how dev gets prod's cards to test with; `--extra` stores
 * one person's card under another user id too, so a tester without a card can
 * still click through.
 *
 * `post` has the bot post the server card, with the "Your 2026" button, in the
 * guild's tracked channels: it invokes the scheduler Lambda's post-recap action.
 * Running it twice posts twice.
 *
 * --env dev|prod reads the DSQL endpoint from the Spotter-<env> stack (AWS
 * credentials needed); --env local uses the PGlite folder in .pglite.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { todayUtc, isRealDate } from '../src/common/dates';
import { createDb, Db } from '../src/db/db';
import { RECAP_YEAR, SERVER_CARD_KEY } from '../src/recap/recap.constants';
import { RecapRepository } from '../src/recap/recap.repository';
import { buildRecap, PersonRecap } from '../src/recap/recap.stats';
import { emojiDataUri } from './recap/assets';
import { fetchDiscordUser } from './recap/discord-user';
import { personCard, serverCard } from './recap/cards';
import { renderPng } from './recap/render';
import { THEMES } from './recap/themes';

/** DSQL keeps a value under 1 MiB; leave room. */
const MAX_CARD_BYTES = 900_000;

interface PeopleFile {
  serverName?: string;
  people?: Record<string, { name?: string; line?: string }>;
}

interface Manifest {
  sourceGuild: string;
  year: number;
  asOf: string;
  theme: string;
  cards: { key: string; file: string; bytes: number }[];
}

function connect(env: string): Db {
  delete process.env.DATABASE_URL;
  if (env === 'local') {
    delete process.env.DSQL_ENDPOINT;
    process.env.PGLITE_DIR ??= '.pglite';
  } else if (env === 'dev' || env === 'prod') {
    const endpoint = execFileSync(
      'aws',
      [
        'cloudformation',
        'describe-stacks',
        '--stack-name',
        `Spotter-${env}`,
        '--region',
        'ap-south-1',
        '--query',
        "Stacks[0].Outputs[?OutputKey=='DsqlEndpoint'].OutputValue",
        '--output',
        'text',
      ],
      { encoding: 'utf8' },
    ).trim();
    if (!endpoint) throw new Error(`No DsqlEndpoint output on Spotter-${env}`);
    process.env.DSQL_ENDPOINT = endpoint;
  } else {
    throw new Error(`--env must be dev, prod or local, not "${env}"`);
  }
  return createDb();
}

/** Numbers a one-liner could quote for this person. */
function knownNumbers(p: PersonRecap, people: number): Set<number> {
  return new Set([
    p.workoutDays,
    p.restDays,
    p.totalLogs,
    p.multiWorkoutDays,
    p.rank,
    people,
    ...p.activities.map((a) => a.count),
    ...p.workoutDaysByMonth,
    ...p.workoutDaysByWeekday,
    ...(p.bestStreak ? [p.bestStreak.length] : []),
    ...(p.currentStreak ? [p.currentStreak.length] : []),
  ]);
}

async function render(args: Record<string, string | undefined>) {
  const guild = required(args.guild, '--guild');
  const asOf = args['as-of'] ?? todayUtc();
  if (!isRealDate(asOf)) throw new Error(`--as-of must be YYYY-MM-DD, not "${asOf}"`);
  const out = args.out ?? join('recap', 'out');
  const minDays = Number(args['min-days'] ?? 10);
  const themes = !args.theme || args.theme === 'all' ? Object.keys(THEMES) : args.theme.split(',');
  for (const name of themes) if (!THEMES[name]) throw new Error(`Unknown theme "${name}"`);

  const peopleFile = args.people ?? join('recap', 'people.json');
  const extra: PeopleFile = existsSync(peopleFile)
    ? JSON.parse(readFileSync(peopleFile, 'utf8'))
    : {};
  const names = extra.people ?? {};

  const db = connect(args.env ?? 'prod');
  const repo = new RecapRepository(db);
  const from = `${RECAP_YEAR}-01-01`;
  const [logs, runs, activities] = await Promise.all([
    repo.getLogs(guild, from, asOf),
    repo.getStreakRuns(guild, from, asOf),
    repo.getActivities(guild),
  ]);
  await db.end();

  const recap = buildRecap({ from, to: asOf, logs, runs, activities });
  const icons = new Map<string, string | undefined>();
  for (const a of recap.server.activities) icons.set(a.name, await emojiDataUri(a.emoji));

  const carded = recap.people.filter((p) => p.workoutDays >= minDays);
  console.log(
    `${recap.server.totalLogs} logs from ${recap.people.length} people, ${from} to ${asOf}.`,
  );
  console.log(`Cards for ${carded.length} people with ${minDays}+ workout days:`);
  for (const p of carded) {
    const entry = names[p.userId] ?? {};
    console.log(
      `  #${p.rank} ${p.userId} ${entry.name ?? '(no name)'}: ${p.workoutDays} workout days`,
    );
    if (!entry.line) {
      console.log('     no one-liner');
      continue;
    }
    console.log(`     "${entry.line}"`);
    const known = knownNumbers(p, recap.people.length);
    const unknown = (entry.line.match(/\d+/g) ?? []).map(Number).filter((n) => !known.has(n));
    if (unknown.length) console.log(`     WARNING: ${unknown.join(', ')} not in their stats`);
    console.log(`     ${p.activities.map((a) => `${a.name} ${a.count}`).join(', ')}`);
  }
  for (const id of Object.keys(names)) {
    if (!carded.some((p) => p.userId === id))
      console.log(`  (people.json has ${id}, who gets no card)`);
  }

  const longest = recap.server.longestStreak;
  const holder = longest ? await fetchDiscordUser(longest.userId) : undefined;
  const championInfo = longest
    ? { name: names[longest.userId]?.name ?? holder?.name, avatar: holder?.avatar }
    : undefined;
  if (longest) {
    console.log(
      `Longest streak: ${longest.length} days, ${championInfo?.name ?? longest.userId}${holder ? '' : ' (no avatar)'}`,
    );
  }

  for (const name of themes) {
    const theme = THEMES[name];
    const dir = join(out, name);
    mkdirSync(dir, { recursive: true });
    const manifest: Manifest = {
      sourceGuild: guild,
      year: RECAP_YEAR,
      asOf,
      theme: name,
      cards: [],
    };
    const save = (key: string, png: Buffer) => {
      if (png.length > MAX_CARD_BYTES) throw new Error(`${name}/${key}.png is ${png.length} bytes`);
      const file = `${key}.png`;
      writeFileSync(join(dir, file), png);
      manifest.cards.push({ key, file, bytes: png.length });
    };

    save(
      SERVER_CARD_KEY,
      await renderPng(
        serverCard(theme, {
          server: recap.server,
          year: RECAP_YEAR,
          serverName: extra.serverName,
          leaders: carded
            .filter((p) => names[p.userId]?.name)
            .map((p) => ({ name: names[p.userId].name!, workoutDays: p.workoutDays })),
          champion: championInfo,
          icons,
        }),
      ),
    );
    for (const p of carded) {
      save(
        p.userId,
        await renderPng(
          personCard(theme, {
            person: p,
            people: recap.people.length,
            year: RECAP_YEAR,
            asOf,
            name: names[p.userId]?.name,
            line: names[p.userId]?.line,
            icons,
          }),
        ),
      );
    }
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
    console.log(`Wrote ${manifest.cards.length} cards to ${dir}`);
  }
}

async function upload(args: Record<string, string | undefined>, extras: string[]) {
  const env = required(args.env, '--env');
  const guild = required(args.guild, '--guild');
  const theme = required(args.theme, '--theme');
  const dir = join(args.out ?? join('recap', 'out'), theme);
  const manifest: Manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));

  const cards = manifest.cards.map((c) => ({ key: c.key, png: readFileSync(join(dir, c.file)) }));
  for (const pair of extras) {
    const [from, to] = pair.split('=');
    const card = cards.find((c) => c.key === from);
    if (!card || !to) throw new Error(`--extra ${pair}: expected <userId with a card>=<userId>`);
    cards.push({ key: to, png: card.png });
  }

  const db = connect(env);
  const repo = new RecapRepository(db);
  await repo.deleteCards(guild, manifest.year);
  for (const card of cards) await repo.saveCard(guild, manifest.year, card.key, card.png);
  await db.end();
  console.log(
    `Uploaded ${cards.length} ${theme} cards (as of ${manifest.asOf}) to ${env}, guild ${guild}, year ${manifest.year}.`,
  );
}

function post(args: Record<string, string | undefined>) {
  const env = required(args.env, '--env');
  const guild = required(args.guild, '--guild');
  if (env !== 'dev' && env !== 'prod') throw new Error('--env must be dev or prod');
  const aws = (...cmd: string[]) =>
    execFileSync('aws', [...cmd, '--region', 'ap-south-1'], { encoding: 'utf8' }).trim();

  const fn = aws(
    'cloudformation',
    'describe-stack-resources',
    '--stack-name',
    `Spotter-${env}`,
    '--query',
    "StackResources[?ResourceType=='AWS::Lambda::Function' && starts_with(LogicalResourceId, 'SchedulerSchedulerHandler')].PhysicalResourceId | [0]",
    '--output',
    'text',
  );
  if (!fn || fn === 'None') throw new Error(`No scheduler Lambda in Spotter-${env}`);

  const outFile = join('recap', 'post-result.json');
  mkdirSync('recap', { recursive: true });
  aws(
    'lambda',
    'invoke',
    '--function-name',
    fn,
    '--cli-binary-format',
    'raw-in-base64-out',
    '--payload',
    JSON.stringify({ action: 'post-recap', guildId: guild }),
    outFile,
  );
  const results = JSON.parse(readFileSync(outFile, 'utf8')) as unknown;
  console.log(JSON.stringify(results, null, 2));
}

function required(value: string | undefined, flag: string): string {
  if (!value) throw new Error(`${flag} is required`);
  return value;
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      env: { type: 'string' },
      guild: { type: 'string' },
      'as-of': { type: 'string' },
      theme: { type: 'string' },
      people: { type: 'string' },
      out: { type: 'string' },
      'min-days': { type: 'string' },
      extra: { type: 'string', multiple: true },
    },
  });
  const { extra, ...rest } = values;
  const args = rest as Record<string, string | undefined>;
  switch (positionals[0]) {
    case 'render':
      return render(args);
    case 'upload':
      return upload(args, extra ?? []);
    case 'post':
      return post(args);
    default:
      throw new Error('Usage: recap.ts render|upload|post [options] (see the comment at the top)');
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
