import {
  APIApplicationCommandAutocompleteInteraction,
  APIApplicationCommandInteraction,
  APIChatInputApplicationCommandInteraction,
  APIEmbed,
  APIInteraction,
  APIMessageComponentInteraction,
  ButtonStyle,
  ComponentType,
  InteractionResponseType,
  MessageFlags,
} from 'discord-api-types/v10';
import { ActivityService } from '../activity/activity.service';
import { PanelService } from '../panel/panel.service';
import { DiscordConfigService } from '../common/config/discord-config-service';
import { addDays, resolveDate, shortDay, todayUtc } from '../common/dates';
import { Activity, UserStreak } from '../common/types/models';
import { StreakRepository } from '../tracking/streak.repository';
import { TrackingRepository } from '../tracking/tracking.repository';
import { RecapRepository } from '../recap/recap.repository';
import {
  RECAP_BUTTONS,
  RECAP_MIN_WORKOUT_DAYS,
  RECAP_YEAR,
  SERVER_CARD_KEY,
} from '../recap/recap.constants';
import { COMMANDS } from './commands';
import {
  autocompleteResult,
  embedResponse,
  ephemeral,
  getStringOption,
  withFiles,
} from './discord.utils';

const EMBED_COLOR = 0x57f287; // Discord green
/** How many days back /backfill's date suggestions go, starting from yesterday. */
const BACKFILL_SUGGESTED_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export class DiscordService {
  constructor(
    private readonly activityService: ActivityService,
    private readonly panelService: PanelService,
    private readonly discordConfig: DiscordConfigService,
    private readonly streakRepository: StreakRepository,
    private readonly trackingRepository: TrackingRepository,
    private readonly recapRepository: RecapRepository,
  ) {}

  async handleCommand(interaction: APIApplicationCommandInteraction) {
    const guildId = interaction.guild_id;
    if (!guildId) {
      return ephemeral('This command can only be used in a server.');
    }

    switch (interaction.data.name) {
      case COMMANDS.ADD_ACTIVITY:
        return this.handleAddActivity(
          interaction as APIChatInputApplicationCommandInteraction,
          guildId,
        );
      case COMMANDS.REMOVE_ACTIVITY:
        return this.handleRemoveActivity(
          interaction as APIChatInputApplicationCommandInteraction,
          guildId,
        );
      case COMMANDS.SETUP:
        return this.handleSetup(interaction, guildId);
      case COMMANDS.STREAK:
        return this.handleStreak(interaction as APIChatInputApplicationCommandInteraction, guildId);
      case COMMANDS.LEADERBOARD:
        return this.handleLeaderboard(guildId);
      case COMMANDS.BACKFILL:
        return this.handleBackfill(
          interaction as APIChatInputApplicationCommandInteraction,
          guildId,
        );
      case COMMANDS.RECAP:
        return this.handleRecapPost(guildId);
      default:
        return ephemeral('Command not implemented yet.');
    }
  }

  async handleSetup(interaction: APIApplicationCommandInteraction, guildId: string) {
    const channelId = interaction.channel?.id;
    if (!channelId) {
      return ephemeral('Could not determine the channel.');
    }

    try {
      await this.panelService.setup(guildId, channelId);
      return ephemeral('✅ Tracker panel posted! This channel will get daily reposts.');
    } catch (err) {
      console.error(`[setup] failed for guild ${guildId}, channel ${channelId}:`, err);
      return ephemeral(setupFailureMessage(err));
    }
  }

  async handleAutocomplete(interaction: APIApplicationCommandAutocompleteInteraction) {
    const guildId = interaction.guild_id;
    if (!guildId) return autocompleteResult([]);

    const focusedOption = (interaction.data.options ?? []).find(
      (opt) => (opt as { focused?: boolean }).focused,
    ) as { name?: string; value?: string } | undefined;
    const typedValue = focusedOption?.value?.toLowerCase() ?? '';

    if (interaction.data.name === COMMANDS.BACKFILL && focusedOption?.name === 'date') {
      const userId = interaction.member?.user.id ?? interaction.user?.id;
      return autocompleteResult(await this.backfillDateChoices(guildId, userId, typedValue));
    }

    if (
      interaction.data.name === COMMANDS.REMOVE_ACTIVITY ||
      interaction.data.name === COMMANDS.BACKFILL
    ) {
      const activities = await this.activityService.getActivities(guildId);

      const choices = activities
        .filter((activity) => activity.displayName.toLowerCase().includes(typedValue))
        .slice(0, 25)
        .map((activity) => ({
          name: activity.emoji ? `${activity.emoji} ${activity.displayName}` : activity.displayName,
          value: activity.displayName,
        }));

      return autocompleteResult(choices);
    }

    return autocompleteResult([]);
  }

  /**
   * Suggestions for /backfill's date: the last week, newest first, each showing
   * what the user already logged that day, narrowed to what they have typed.
   * Once the text names one day in a form `resolveDate` understands (a full
   * date, "yesterday", "-10"), that day alone is offered, however far back.
   * Discord submits a suggestion's value (YYYY-MM-DD) when one is picked, and
   * whatever was typed when none is.
   */
  private async backfillDateChoices(guildId: string, userId: string | undefined, typed: string) {
    const today = todayUtc();
    const resolved = resolveDate(typed, today);

    let dates: string[];
    if (resolved) {
      dates = resolved <= today ? [resolved] : [];
    } else {
      dates = Array.from({ length: BACKFILL_SUGGESTED_DAYS }, (_, i) =>
        addDays(today, -(i + 1)),
      ).filter((date) =>
        `${relativeDay(date, today)} ${shortDay(date)} ${date}`.toLowerCase().includes(typed),
      );
    }
    if (dates.length === 0) return [];

    const logsByDate = new Map<string, string[]>();
    if (userId) {
      const logs = await this.trackingRepository.getUserLogsForRange(
        guildId,
        userId,
        dates[dates.length - 1],
        dates[0],
      );
      for (const log of logs) {
        const names = logsByDate.get(log.date) ?? [];
        names.push(log.activityName);
        logsByDate.set(log.date, names);
      }
    }

    return dates.map((date) => {
      const daysAgo = Math.round((Date.parse(today) - Date.parse(date)) / DAY_MS);
      const when =
        daysAgo <= BACKFILL_SUGGESTED_DAYS
          ? `${relativeDay(date, today)} · ${shortDay(date)}`
          : `${date} · ${shortDay(date)}`;
      return { name: truncate(`${when} · ${dayStatus(logsByDate.get(date))}`, 100), value: date };
    });
  }

  async handleComponent(interaction: APIInteraction) {
    const componentInteraction = interaction as APIMessageComponentInteraction;

    if (componentInteraction.data.component_type !== ComponentType.Button) {
      return ephemeral('Unknown component.');
    }

    const { custom_id } = componentInteraction.data;

    if (custom_id.startsWith('log_activity:')) {
      return this.handleLogActivity(componentInteraction);
    }
    if (custom_id === RECAP_BUTTONS.OPEN || custom_id === RECAP_BUTTONS.SHARE) {
      return this.handleRecapButton(componentInteraction, custom_id === RECAP_BUTTONS.SHARE);
    }

    return ephemeral('Unknown component.');
  }

  /**
   * /recap: the server's card, posted for everyone, with a button for each
   * person's own. The text names whoever has the longest streak, without a ping.
   */
  private async handleRecapPost(guildId: string) {
    const png = await this.recapRepository.getCard(guildId, RECAP_YEAR, SERVER_CARD_KEY);
    if (!png) {
      return ephemeral(`No ${RECAP_YEAR} recap has been made for this server yet.`);
    }

    const streaks = await this.streakRepository.getGuildStreaks(guildId, todayUtc());
    const best = streaks.reduce<UserStreak | undefined>(
      (top, s) => (s.bestStreak > (top?.bestStreak ?? 0) ? s : top),
      undefined,
    );
    const shoutout = best ? ` Longest streak: <@${best.userId}>, ${best.bestStreak} days.` : '';

    const filename = `spotter-${RECAP_YEAR}.png`;
    return withFiles(
      {
        type: InteractionResponseType.ChannelMessageWithSource,
        data: {
          content: `**Spotter ${RECAP_YEAR}**: here's the server's year.${shoutout} Tap below for yours.`,
          allowed_mentions: { parse: [] },
          attachments: [{ id: 0, filename }],
          components: [
            {
              type: ComponentType.ActionRow,
              components: [
                {
                  type: ComponentType.Button,
                  style: ButtonStyle.Primary,
                  label: `Your ${RECAP_YEAR}`,
                  emoji: { name: '🎁' },
                  custom_id: RECAP_BUTTONS.OPEN,
                },
              ],
            },
          ],
        },
      },
      [{ name: filename, data: png }],
    );
  }

  /**
   * "Your 2026" shows the clicker their own card, visible only to them, with a
   * "Share in channel" button that posts it for everyone. Cards are made by
   * scripts/recap.ts; people without enough workout days have none.
   */
  private async handleRecapButton(interaction: APIMessageComponentInteraction, share: boolean) {
    const guildId = interaction.guild_id;
    const userId = interaction.member?.user.id ?? interaction.user?.id;
    if (!guildId || !userId) {
      return ephemeral('This can only be used in a server.');
    }

    const png = await this.recapRepository.getCard(guildId, RECAP_YEAR, userId);
    if (!png) {
      return ephemeral(await this.noRecapCardReason(guildId, userId));
    }

    const filename = `spotter-${RECAP_YEAR}-${userId}.png`;
    const files = [{ name: filename, data: png }];
    if (share) {
      return withFiles(
        {
          type: InteractionResponseType.ChannelMessageWithSource,
          data: {
            content: `<@${userId}>'s ${RECAP_YEAR}`,
            allowed_mentions: { parse: [] },
            attachments: [{ id: 0, filename }],
          },
        },
        files,
      );
    }
    return withFiles(
      {
        type: InteractionResponseType.ChannelMessageWithSource,
        data: {
          content: 'Your year. Only you can see this until you share it.',
          flags: MessageFlags.Ephemeral,
          attachments: [{ id: 0, filename }],
          components: [
            {
              type: ComponentType.ActionRow,
              components: [
                {
                  type: ComponentType.Button,
                  style: ButtonStyle.Secondary,
                  label: 'Share in channel',
                  custom_id: RECAP_BUTTONS.SHARE,
                },
              ],
            },
          ],
        },
      },
      files,
    );
  }

  /**
   * Cards are made ahead of time (scripts/recap.ts), so someone without one is
   * either short of workout days or got there after the cards were made.
   */
  private async noRecapCardReason(guildId: string, userId: string): Promise<string> {
    const days = await this.recapRepository.countWorkoutDays(
      guildId,
      userId,
      `${RECAP_YEAR}-01-01`,
      `${RECAP_YEAR}-12-31`,
    );
    if (days < RECAP_MIN_WORKOUT_DAYS) {
      return (
        `No ${RECAP_YEAR} card for you: cards need at least ${RECAP_MIN_WORKOUT_DAYS} workout days, ` +
        `and Rest days don't count. You have ${days}.`
      );
    }
    return (
      `No ${RECAP_YEAR} card for you yet: the cards were made before you reached ` +
      `${RECAP_MIN_WORKOUT_DAYS} workout days (you have ${days}). Yours comes when the cards are refreshed.`
    );
  }

  private async handleLogActivity(interaction: APIMessageComponentInteraction) {
    const guildId = interaction.guild_id;
    if (!guildId) {
      return ephemeral('This can only be used in a server.');
    }

    const userId = interaction.member?.user.id ?? interaction.user?.id;
    if (!userId) {
      return ephemeral('Could not identify user.');
    }

    const activityName = interaction.data.custom_id.slice('log_activity:'.length);
    if (!activityName) {
      return ephemeral('Invalid activity.');
    }

    const today = todayUtc();
    const { alreadyLogged } = await this.trackingRepository.logActivity(
      guildId,
      userId,
      activityName,
      today,
    );

    const label = activityName.charAt(0).toUpperCase() + activityName.slice(1);

    if (alreadyLogged) {
      return ephemeral(`Already logged **${label}** today!`);
    }

    const { currentStreak } = await this.streakRepository.getUserStreak(guildId, userId, today);

    return {
      type: InteractionResponseType.ChannelMessageWithSource,
      data: {
        content: `<@${userId}> logged **${label}** — **${currentStreak}-day** streak 🔥`,
      },
    };
  }

  private async handleStreak(
    interaction: APIChatInputApplicationCommandInteraction,
    guildId: string,
  ) {
    const selfId = interaction.member?.user.id ?? interaction.user?.id;
    if (!selfId) {
      return ephemeral('Could not identify user.');
    }
    const targetUserId = getStringOption(interaction.data.options, 'user') ?? selfId;

    const today = todayUtc();
    const thirtyDaysAgo = addDays(today, -29); // inclusive: today + 29 prior days = 30 days

    const [streak, rangeLogs, activityCounts] = await Promise.all([
      this.streakRepository.getUserStreak(guildId, targetUserId, today),
      this.trackingRepository.getUserLogsForRange(guildId, targetUserId, thirtyDaysAgo, today),
      this.trackingRepository.getUserActivityCounts(guildId, targetUserId),
    ]);

    if (streak.bestStreak === 0 && activityCounts.size === 0) {
      return ephemeral('No activity logged yet. Hit the buttons to start your streak!');
    }

    const currentStreak = streak.currentStreak;
    const longestStreak = streak.bestStreak;

    // Build heatmap grid: oldest → newest, rows of 10
    const logsByDate = new Map<string, { hasNonRest: boolean }>();
    for (const log of rangeLogs) {
      if (!logsByDate.has(log.date)) logsByDate.set(log.date, { hasNonRest: false });
      if (log.activityName.toLowerCase() !== 'rest') {
        logsByDate.get(log.date)!.hasNonRest = true;
      }
    }

    const gridEmoji: string[] = [];
    for (let i = 29; i >= 0; i--) {
      const date = addDays(today, -i);
      const day = logsByDate.get(date);
      if (!day) gridEmoji.push('⬛');
      else if (day.hasNonRest) gridEmoji.push('🟩');
      else gridEmoji.push('🟦');
    }

    const heatmapRows: string[] = [];
    for (let i = 0; i < gridEmoji.length; i += 10) {
      heatmapRows.push(gridEmoji.slice(i, i + 10).join(''));
    }

    // Build activity breakdown: sorted by count DESC
    const breakdownLines = [...activityCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => {
        const label = name.charAt(0).toUpperCase() + name.slice(1);
        return `${label} ×${count}`;
      });

    const isSelf = targetUserId === selfId;
    const resolvedUser = interaction.data.resolved?.users?.[targetUserId];
    const displayName = resolvedUser?.global_name ?? resolvedUser?.username ?? `<@${targetUserId}>`;

    const fields: APIEmbed['fields'] = [
      {
        name: '🔥 Current Streak',
        value:
          currentStreak > 0
            ? `${currentStreak} day${currentStreak === 1 ? '' : 's'}`
            : 'No active streak',
        inline: true,
      },
      {
        name: '🏆 Best Streak',
        value: longestStreak > 0 ? `${longestStreak} day${longestStreak === 1 ? '' : 's'}` : '—',
        inline: true,
      },
    ];

    if (breakdownLines.length > 0) {
      fields.push({ name: '📋 Activity Breakdown', value: breakdownLines.join('\n') });
    }

    fields.push({ name: '🗓️ Last 30 Days', value: heatmapRows.join('\n') });

    const embed: APIEmbed = {
      title: '📊 Streak Stats',
      description: isSelf ? 'Your activity stats' : `Stats for ${displayName}`,
      color: EMBED_COLOR,
      fields,
    };

    return embedResponse(embed, false);
  }

  private async handleLeaderboard(guildId: string) {
    const allStreaks = await this.streakRepository.getGuildStreaks(guildId, todayUtc());

    const top10 = (by: (s: UserStreak) => number) =>
      allStreaks
        .filter((s) => by(s) > 0)
        .sort((a, b) => by(b) - by(a) || a.userId.localeCompare(b.userId))
        .slice(0, 10);

    const currentTop = top10((s) => s.currentStreak);
    const allTimeTop = top10((s) => s.bestStreak);

    if (currentTop.length === 0 && allTimeTop.length === 0) {
      return ephemeral('No streaks recorded yet. Start logging to get on the board!');
    }

    const formatCurrent = (items: UserStreak[]) =>
      items
        .map(
          (s, i) =>
            `${i + 1}. <@${s.userId}> — ${s.currentStreak} day${s.currentStreak === 1 ? '' : 's'} 🔥`,
        )
        .join('\n') || '—';

    const formatAllTime = (items: UserStreak[]) =>
      items
        .map(
          (s, i) =>
            `${i + 1}. <@${s.userId}> — ${s.bestStreak} day${s.bestStreak === 1 ? '' : 's'}`,
        )
        .join('\n') || '—';

    const embed: APIEmbed = {
      title: '🏅 Leaderboard',
      color: EMBED_COLOR,
      fields: [
        { name: '🔥 Current Streaks', value: formatCurrent(currentTop) },
        { name: '🏆 All-Time Best', value: formatAllTime(allTimeTop) },
      ],
    };

    return embedResponse(embed, false);
  }

  private async handleBackfill(
    interaction: APIChatInputApplicationCommandInteraction,
    guildId: string,
  ) {
    const userId = interaction.member?.user.id ?? interaction.user?.id;
    if (!userId) {
      return ephemeral('Could not identify user.');
    }

    const typedDate = getStringOption(interaction.data.options, 'date');
    const typedActivity = getStringOption(interaction.data.options, 'activity');

    if (!typedDate || !typedActivity) {
      return ephemeral('Both date and activity are required.');
    }

    // Picking a suggestion submits YYYY-MM-DD; typing without picking submits
    // the text as is, so "yesterday" or "-2" have to be understood here too.
    const today = todayUtc();
    const date = resolveDate(typedDate, today);
    if (!date || date > today) {
      return ephemeral(
        '❌ Invalid date. Pick one from the list, or type YYYY-MM-DD, `yesterday` or `-2` (days back). Future dates are not allowed.',
      );
    }

    // The option is free text; autocomplete only suggests. Accept what the
    // suggestions look like ("Rest", "😴 Rest") and nothing else, so a typo or a
    // pasted label cannot create an activity that exists only in the logs.
    const activity = matchActivity(
      await this.activityService.getActivities(guildId),
      typedActivity,
    );
    if (!activity) {
      return ephemeral(
        `❌ There is no activity called **${typedActivity.slice(0, 50)}** here. Pick one from the list that appears as you type.`,
      );
    }

    const { alreadyLogged } = await this.trackingRepository.logActivity(
      guildId,
      userId,
      activity.name,
      date,
    );

    const label = activity.displayName;

    if (alreadyLogged) {
      return ephemeral(`Already logged **${label}** on ${date}.`);
    }

    const { currentStreak } = await this.streakRepository.getUserStreak(guildId, userId, today);

    return {
      type: InteractionResponseType.ChannelMessageWithSource,
      data: {
        content: `<@${userId}> backfilled **${label}** for ${date} — **${currentStreak}-day** streak 🔥`,
      },
    };
  }

  private async handleAddActivity(
    interaction: APIChatInputApplicationCommandInteraction,
    guildId: string,
  ) {
    const options = interaction.data.options ?? [];
    const name = getStringOption(options, 'name');
    const emoji = getStringOption(options, 'emoji') ?? '';

    if (!name) {
      return ephemeral('Activity name is required.');
    }

    try {
      const userId = interaction.member?.user.id ?? interaction.user?.id ?? 'system';
      await this.activityService.addActivity(guildId, name, emoji, userId);
      const display = emoji ? `${emoji} ${name}` : name;
      return ephemeral(
        `✅ Added activity **${display}**! It will appear on the tracker panel. Run \`/setup\` to refresh the panel now, or it'll update on the next daily repost.`,
      );
    } catch {
      return ephemeral(`❌ An activity named **${name}** already exists.`);
    }
  }

  private async handleRemoveActivity(
    interaction: APIChatInputApplicationCommandInteraction,
    guildId: string,
  ) {
    const options = interaction.data.options ?? [];
    const name = getStringOption(options, 'name');

    if (!name) {
      return ephemeral('Activity name is required.');
    }

    await this.activityService.removeActivity(guildId, name);
    return ephemeral(`✅ Removed **${name}**. Run \`/setup\` to refresh the panel.`);
  }
}

/** Finds an activity by its key, its display name, or the emoji-prefixed label autocomplete shows. */
function matchActivity(activities: Activity[], typed: string): Activity | undefined {
  const wanted = typed.trim().toLowerCase();
  return activities.find(
    (a) =>
      a.name === wanted ||
      a.displayName.toLowerCase() === wanted ||
      `${a.emoji} ${a.displayName}`.toLowerCase() === wanted,
  );
}

/**
 * Posting the panel is a REST call made as the bot, so it fails when the bot
 * is not a member of the server or lacks permissions in the channel
 * (Discord: 403, code 50001 "Missing Access" / 50013 "Missing Permissions").
 * That is something the person running /setup can fix, so say so.
 */
function setupFailureMessage(err: unknown): string {
  const { status, code } = (err ?? {}) as { status?: number; code?: number | string };
  if (status === 403 || code === 50001 || code === 50013) {
    return (
      "❌ I can't post in this channel. Make sure the bot has been added to this server " +
      'and can **View Channel**, **Send Messages** and **Embed Links** here, then run `/setup` again.'
    );
  }
  return '❌ Failed to post the tracker panel. Please try again.';
}

/** "Today", "Yesterday" or "3 days ago" for a date on or before `today`. */
function relativeDay(date: string, today: string): string {
  const daysAgo = Math.round((Date.parse(today) - Date.parse(date)) / DAY_MS);
  if (daysAgo === 0) return 'Today';
  if (daysAgo === 1) return 'Yesterday';
  return `${daysAgo} days ago`;
}

/** What a day looks like in /streak's grid, with the activities logged on it. */
function dayStatus(activityNames: string[] | undefined): string {
  if (!activityNames?.length) return '⬛ nothing logged';
  const labels = activityNames.map((name) => name.charAt(0).toUpperCase() + name.slice(1));
  const active = activityNames.some((name) => name.toLowerCase() !== 'rest');
  return `${active ? '🟩' : '🟦'} ${labels.join(', ')}`;
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}
