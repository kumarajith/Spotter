import {
  InteractionResponseType,
  InteractionType,
  MessageFlags,
  ComponentType,
  ApplicationCommandType,
  ApplicationCommandOptionType,
} from 'discord-api-types/v10';
import { DiscordService } from './discord.service';
import { ActivityService } from '../activity/activity.service';
import { PanelService } from '../panel/panel.service';
import { DiscordConfigService } from '../common/config/discord-config-service';
import { StreakRepository } from '../tracking/streak.repository';
import { TrackingRepository } from '../tracking/tracking.repository';
import { RecapRepository } from '../recap/recap.repository';
import { RECAP_BUTTONS } from '../recap/recap.constants';
import { COMMANDS } from './commands';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeCommandInteraction(name: string, options?: any[], overrides?: Record<string, any>) {
  return {
    type: InteractionType.ApplicationCommand,
    guild_id: 'guild-1',
    channel: { id: 'channel-1' },
    member: { user: { id: 'user-1' } },
    token: 'interaction-token',
    data: {
      type: ApplicationCommandType.ChatInput,
      name,
      options: options ?? [],
      ...overrides?.data,
    },
    ...overrides,
  };
}

function makeComponentInteraction(customId: string, overrides?: Record<string, any>) {
  return {
    type: InteractionType.MessageComponent,
    guild_id: 'guild-1',
    channel: { id: 'channel-1' },
    member: { user: { id: 'user-1' } },
    token: 'interaction-token',
    data: {
      component_type: ComponentType.Button,
      custom_id: customId,
    },
    ...overrides,
  };
}

function stringOption(name: string, value: string, focused?: boolean) {
  return { name, type: ApplicationCommandOptionType.String, value, ...(focused && { focused }) };
}

function makeAutocompleteInteraction(name: string, options: any[]) {
  return {
    type: InteractionType.ApplicationCommandAutocomplete,
    guild_id: 'guild-1',
    member: { user: { id: 'user-1' } },
    data: { type: ApplicationCommandType.ChatInput, name, options },
  };
}
/** Narrow the union returned by handleCommand/handleComponent for ephemeral results. */
interface EphemeralData {
  content: string;
  flags: MessageFlags;
}

// ---------------------------------------------------------------------------
// Test suite
// ---------------------------------------------------------------------------

describe('DiscordService', () => {
  let service: DiscordService;
  let activityService: jest.Mocked<
    Pick<ActivityService, 'getActivities' | 'addActivity' | 'removeActivity'>
  >;
  let panelService: jest.Mocked<Pick<PanelService, 'setup'>>;
  let streakRepository: jest.Mocked<Pick<StreakRepository, 'getUserStreak' | 'getGuildStreaks'>>;
  let trackingRepository: jest.Mocked<
    Pick<TrackingRepository, 'logActivity' | 'getUserLogsForRange' | 'getUserActivityCounts'>
  >;
  let recapRepository: jest.Mocked<Pick<RecapRepository, 'getCard' | 'countWorkoutDays'>>;

  beforeEach(() => {
    activityService = {
      getActivities: jest.fn().mockResolvedValue([]),
      addActivity: jest.fn().mockResolvedValue(undefined),
      removeActivity: jest.fn().mockResolvedValue(undefined),
    };

    panelService = {
      setup: jest.fn().mockResolvedValue(undefined),
    };

    const discordConfig = { applicationId: 'app-123' } as DiscordConfigService;

    streakRepository = {
      getUserStreak: jest
        .fn()
        .mockResolvedValue({ userId: 'user-1', currentStreak: 0, bestStreak: 0 }),
      getGuildStreaks: jest.fn().mockResolvedValue([]),
    };

    trackingRepository = {
      logActivity: jest.fn().mockResolvedValue({ alreadyLogged: false }),
      getUserLogsForRange: jest.fn().mockResolvedValue([]),
      getUserActivityCounts: jest.fn().mockResolvedValue(new Map()),
    };

    recapRepository = {
      getCard: jest.fn().mockResolvedValue(null),
      countWorkoutDays: jest.fn().mockResolvedValue(0),
    };

    service = new DiscordService(
      activityService as unknown as ActivityService,
      panelService as unknown as PanelService,
      discordConfig,
      streakRepository as unknown as StreakRepository,
      trackingRepository as unknown as TrackingRepository,
      recapRepository as unknown as RecapRepository,
    );
  });

  // -----------------------------------------------------------------------
  // handleCommand — routing
  // -----------------------------------------------------------------------

  describe('handleCommand', () => {
    it('returns ephemeral error when guild_id is missing', async () => {
      const interaction = makeCommandInteraction(COMMANDS.ADD_ACTIVITY, [], {
        guild_id: undefined,
      });

      const result = await service.handleCommand(interaction as any);

      expect(result.type).toBe(InteractionResponseType.ChannelMessageWithSource);
      expect((result.data as EphemeralData).content).toContain('can only be used in a server');
      expect((result.data as EphemeralData).flags).toBe(MessageFlags.Ephemeral);
    });

    it('returns ephemeral "not implemented" for unknown command', async () => {
      const interaction = makeCommandInteraction('unknown_cmd');

      const result = await service.handleCommand(interaction as any);

      expect(result.type).toBe(InteractionResponseType.ChannelMessageWithSource);
      expect((result.data as EphemeralData).content).toContain('not implemented');
      expect((result.data as EphemeralData).flags).toBe(MessageFlags.Ephemeral);
    });
  });

  // -----------------------------------------------------------------------
  // handleAddActivity
  // -----------------------------------------------------------------------

  describe('handleAddActivity', () => {
    it('calls activityService.addActivity and returns success', async () => {
      const interaction = makeCommandInteraction(COMMANDS.ADD_ACTIVITY, [
        stringOption('name', 'Push'),
        stringOption('emoji', '\u{1F4AA}'),
      ]);

      const result = await service.handleCommand(interaction as any);

      expect(activityService.addActivity).toHaveBeenCalledWith(
        'guild-1',
        'Push',
        '\u{1F4AA}',
        'user-1',
      );
      expect(result.type).toBe(InteractionResponseType.ChannelMessageWithSource);
      expect((result.data as EphemeralData).content).toContain('Added activity');
      expect((result.data as EphemeralData).flags).toBe(MessageFlags.Ephemeral);
    });

    it('returns error when activity already exists', async () => {
      activityService.addActivity.mockRejectedValueOnce(new Error('Duplicate'));

      const interaction = makeCommandInteraction(COMMANDS.ADD_ACTIVITY, [
        stringOption('name', 'Push'),
      ]);

      const result = await service.handleCommand(interaction as any);

      expect(result.type).toBe(InteractionResponseType.ChannelMessageWithSource);
      expect((result.data as EphemeralData).content).toContain('already exists');
      expect((result.data as EphemeralData).flags).toBe(MessageFlags.Ephemeral);
    });
  });

  // -----------------------------------------------------------------------
  // handleRemoveActivity
  // -----------------------------------------------------------------------

  describe('handleRemoveActivity', () => {
    it('calls removeActivity and returns success', async () => {
      const interaction = makeCommandInteraction(COMMANDS.REMOVE_ACTIVITY, [
        stringOption('name', 'Push'),
      ]);

      const result = await service.handleCommand(interaction as any);

      expect(activityService.removeActivity).toHaveBeenCalledWith('guild-1', 'Push');
      expect(result.type).toBe(InteractionResponseType.ChannelMessageWithSource);
      expect((result.data as EphemeralData).content).toContain('Removed');
      expect((result.data as EphemeralData).flags).toBe(MessageFlags.Ephemeral);
    });
  });

  // -----------------------------------------------------------------------
  // handleSetup
  // -----------------------------------------------------------------------

  describe('handleSetup', () => {
    it('calls panelService.setup and returns success', async () => {
      const interaction = makeCommandInteraction(COMMANDS.SETUP);

      const result = await service.handleCommand(interaction as any);

      expect(panelService.setup).toHaveBeenCalledWith('guild-1', 'channel-1');
      expect(result.type).toBe(InteractionResponseType.ChannelMessageWithSource);
      expect((result.data as EphemeralData).content).toContain('Tracker panel posted');
      expect((result.data as EphemeralData).flags).toBe(MessageFlags.Ephemeral);
    });

    describe('when posting the panel fails', () => {
      let logged: jest.SpyInstance;

      beforeEach(() => {
        logged = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      });

      afterEach(() => {
        logged.mockRestore();
      });

      it('explains a permissions problem and logs the Discord error', async () => {
        const missingAccess = Object.assign(new Error('Missing Access'), {
          status: 403,
          code: 50001,
        });
        panelService.setup.mockRejectedValueOnce(missingAccess);

        const result = await service.handleCommand(makeCommandInteraction(COMMANDS.SETUP) as any);

        expect((result.data as EphemeralData).content).toContain("I can't post in this channel");
        expect((result.data as EphemeralData).flags).toBe(MessageFlags.Ephemeral);
        expect(logged).toHaveBeenCalledWith(
          expect.stringContaining('guild guild-1, channel channel-1'),
          missingAccess,
        );
      });

      it('keeps the generic message for anything else, and still logs it', async () => {
        panelService.setup.mockRejectedValueOnce(new Error('socket hang up'));

        const result = await service.handleCommand(makeCommandInteraction(COMMANDS.SETUP) as any);

        expect((result.data as EphemeralData).content).toContain(
          'Failed to post the tracker panel',
        );
        expect(logged).toHaveBeenCalledTimes(1);
      });
    });

    it('returns error when channel is missing', async () => {
      const interaction = makeCommandInteraction(COMMANDS.SETUP, [], {
        channel: undefined,
      });

      const result = await service.handleCommand(interaction as any);

      expect(panelService.setup).not.toHaveBeenCalled();
      expect(result.type).toBe(InteractionResponseType.ChannelMessageWithSource);
      expect((result.data as EphemeralData).content).toContain('Could not determine the channel');
      expect((result.data as EphemeralData).flags).toBe(MessageFlags.Ephemeral);
    });
  });

  // -----------------------------------------------------------------------
  // /recap and its buttons
  // -----------------------------------------------------------------------

  describe('recap', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    type FileResult = {
      data: {
        content: string;
        flags?: MessageFlags;
        attachments?: { id: number; filename: string }[];
        components?: { components: { custom_id: string }[] }[];
        allowed_mentions?: unknown;
      };
      files?: { name: string; data: Buffer }[];
    };

    it("/recap posts the server's card for everyone, with a button for your own", async () => {
      recapRepository.getCard.mockResolvedValue(png);
      streakRepository.getGuildStreaks.mockResolvedValue([
        { userId: 'user-2', currentStreak: 0, bestStreak: 40 },
        { userId: 'user-3', currentStreak: 12, bestStreak: 247 },
      ]);

      const result = (await service.handleCommand(
        makeCommandInteraction(COMMANDS.RECAP) as any,
      )) as unknown as FileResult;

      expect(recapRepository.getCard).toHaveBeenCalledWith('guild-1', 2026, 'server');
      expect(result.data.flags).toBeUndefined();
      expect(result.data.content).toContain('Longest streak: <@user-3>, 247 days.');
      expect(result.data.allowed_mentions).toEqual({ parse: [] });
      expect(result.data.attachments).toEqual([{ id: 0, filename: 'spotter-2026.png' }]);
      expect(result.files).toEqual([{ name: 'spotter-2026.png', data: png }]);
      expect(result.data.components?.[0].components[0].custom_id).toBe(RECAP_BUTTONS.OPEN);
    });

    it('/recap says so when no recap was made for the server', async () => {
      const result = await service.handleCommand(makeCommandInteraction(COMMANDS.RECAP) as any);

      expect((result.data as EphemeralData).flags).toBe(MessageFlags.Ephemeral);
      expect((result.data as EphemeralData).content).toContain('No 2026 recap');
    });

    it("the button shows the clicker's own card only to them, with a share button", async () => {
      recapRepository.getCard.mockResolvedValue(png);

      const result = (await service.handleComponent(
        makeComponentInteraction(RECAP_BUTTONS.OPEN) as any,
      )) as unknown as FileResult;

      expect(recapRepository.getCard).toHaveBeenCalledWith('guild-1', 2026, 'user-1');
      expect(result.data.flags).toBe(MessageFlags.Ephemeral);
      expect(result.files?.[0].data).toBe(png);
      expect(result.data.components?.[0].components[0].custom_id).toBe(RECAP_BUTTONS.SHARE);
    });

    it('sharing posts the card in the channel, naming its owner without pinging them', async () => {
      recapRepository.getCard.mockResolvedValue(png);

      const result = (await service.handleComponent(
        makeComponentInteraction(RECAP_BUTTONS.SHARE) as any,
      )) as unknown as FileResult;

      expect(result.data.flags).toBeUndefined();
      expect(result.data.content).toBe("<@user-1>'s 2026");
      expect(result.data.allowed_mentions).toEqual({ parse: [] });
      expect(result.files?.[0].data).toBe(png);
    });

    it('tells someone short of workout days how many they have, only to them', async () => {
      recapRepository.countWorkoutDays.mockResolvedValue(3);

      const result = await service.handleComponent(
        makeComponentInteraction(RECAP_BUTTONS.OPEN) as any,
      );

      expect(recapRepository.countWorkoutDays).toHaveBeenCalledWith(
        'guild-1',
        'user-1',
        '2026-01-01',
        '2026-12-31',
      );
      expect((result.data as EphemeralData).flags).toBe(MessageFlags.Ephemeral);
      expect((result.data as EphemeralData).content).toBe(
        "No 2026 card for you: cards need at least 10 workout days, and Rest days don't count. You have 3.",
      );
    });

    it('tells someone who qualified after the cards were made that theirs comes later', async () => {
      recapRepository.countWorkoutDays.mockResolvedValue(12);

      const result = await service.handleComponent(
        makeComponentInteraction(RECAP_BUTTONS.OPEN) as any,
      );

      expect((result.data as EphemeralData).content).toContain('made before you reached 10');
      expect((result.data as EphemeralData).content).toContain('you have 12');
    });
  });

  // -----------------------------------------------------------------------
  // handleLogActivity (via handleComponent)
  // -----------------------------------------------------------------------

  describe('handleLogActivity', () => {
    it('logs activity, reads the streak, and returns public message', async () => {
      streakRepository.getUserStreak.mockResolvedValueOnce({
        userId: 'user-1',
        currentStreak: 12,
        bestStreak: 30,
      });
      const interaction = makeComponentInteraction('log_activity:push');

      const result = await service.handleComponent(interaction as any);

      expect(trackingRepository.logActivity).toHaveBeenCalledWith(
        'guild-1',
        'user-1',
        'push',
        expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      );
      expect(streakRepository.getUserStreak).toHaveBeenCalledWith(
        'guild-1',
        'user-1',
        expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      );
      expect(result).toEqual({
        type: InteractionResponseType.ChannelMessageWithSource,
        data: { content: '<@user-1> logged **Push** — **12-day** streak 🔥' },
      });
    });

    it('returns ephemeral already-logged message when duplicate', async () => {
      trackingRepository.logActivity.mockResolvedValueOnce({ alreadyLogged: true });

      const interaction = makeComponentInteraction('log_activity:push');

      const result = await service.handleComponent(interaction as any);

      expect(streakRepository.getUserStreak).not.toHaveBeenCalled();
      expect(result.type).toBe(InteractionResponseType.ChannelMessageWithSource);
      expect((result.data as EphemeralData).content).toContain('Already logged');
      expect((result.data as EphemeralData).flags).toBe(MessageFlags.Ephemeral);
    });

    it('returns ephemeral error when guild_id is missing', async () => {
      const interaction = makeComponentInteraction('log_activity:push', {
        guild_id: undefined,
      });

      const result = await service.handleComponent(interaction as any);

      expect(trackingRepository.logActivity).not.toHaveBeenCalled();
      expect(result.type).toBe(InteractionResponseType.ChannelMessageWithSource);
      expect(result.data).toHaveProperty('flags', MessageFlags.Ephemeral);
    });

    it('returns ephemeral error when activity name is empty', async () => {
      const interaction = makeComponentInteraction('log_activity:');

      const result = await service.handleComponent(interaction as any);

      expect(trackingRepository.logActivity).not.toHaveBeenCalled();
      expect(result.type).toBe(InteractionResponseType.ChannelMessageWithSource);
      expect((result.data as EphemeralData).content).toContain('Invalid activity');
    });
  });

  // -----------------------------------------------------------------------
  // handleBackfill
  // -----------------------------------------------------------------------

  describe('handleBackfill', () => {
    beforeEach(() => {
      activityService.getActivities.mockResolvedValue([
        { name: 'push', displayName: 'Push', emoji: '🫸', isDefault: true },
        { name: 'rest', displayName: 'Rest', emoji: '😴', isDefault: true },
      ]);
    });

    it('accepts the emoji-prefixed label that autocomplete shows', async () => {
      const interaction = makeCommandInteraction(COMMANDS.BACKFILL, [
        stringOption('date', '2025-01-15'),
        stringOption('activity', '😴 Rest'),
      ]);

      await service.handleCommand(interaction as any);

      expect(trackingRepository.logActivity).toHaveBeenCalledWith(
        'guild-1',
        'user-1',
        'rest',
        '2025-01-15',
      );
    });

    it('rejects an activity that is not on the panel instead of logging it', async () => {
      const interaction = makeCommandInteraction(COMMANDS.BACKFILL, [
        stringOption('date', '2025-01-15'),
        stringOption('activity', 'pushh'),
      ]);

      const result = await service.handleCommand(interaction as any);

      expect(trackingRepository.logActivity).not.toHaveBeenCalled();
      expect((result.data as EphemeralData).content).toContain('no activity called **pushh**');
      expect((result.data as EphemeralData).flags).toBe(MessageFlags.Ephemeral);
    });

    it('returns error for invalid date format', async () => {
      const interaction = makeCommandInteraction(COMMANDS.BACKFILL, [
        stringOption('date', 'not-a-date'),
        stringOption('activity', 'push'),
      ]);

      const result = await service.handleCommand(interaction as any);

      expect(trackingRepository.logActivity).not.toHaveBeenCalled();
      expect(result.type).toBe(InteractionResponseType.ChannelMessageWithSource);
      expect((result.data as EphemeralData).content).toContain('Invalid date');
      expect((result.data as EphemeralData).flags).toBe(MessageFlags.Ephemeral);
    });

    it('returns error for future date', async () => {
      const interaction = makeCommandInteraction(COMMANDS.BACKFILL, [
        stringOption('date', '2099-01-01'),
        stringOption('activity', 'push'),
      ]);

      const result = await service.handleCommand(interaction as any);

      expect(trackingRepository.logActivity).not.toHaveBeenCalled();
      expect(result.type).toBe(InteractionResponseType.ChannelMessageWithSource);
      expect((result.data as EphemeralData).content).toContain('Invalid date');
      expect((result.data as EphemeralData).flags).toBe(MessageFlags.Ephemeral);
    });

    it('returns error for a date that does not exist', async () => {
      const interaction = makeCommandInteraction(COMMANDS.BACKFILL, [
        stringOption('date', '2025-02-31'),
        stringOption('activity', 'push'),
      ]);

      const result = await service.handleCommand(interaction as any);

      expect(trackingRepository.logActivity).not.toHaveBeenCalled();
      expect((result.data as EphemeralData).content).toContain('Invalid date');
    });

    it('logs the past date, reads the streak as of today, and returns public message', async () => {
      streakRepository.getUserStreak.mockResolvedValueOnce({
        userId: 'user-1',
        currentStreak: 5,
        bestStreak: 5,
      });
      const interaction = makeCommandInteraction(COMMANDS.BACKFILL, [
        stringOption('date', '2025-01-15'),
        stringOption('activity', 'Push'),
      ]);

      const result = await service.handleCommand(interaction as any);

      expect(trackingRepository.logActivity).toHaveBeenCalledWith(
        'guild-1',
        'user-1',
        'push',
        '2025-01-15',
      );
      const today = new Date().toISOString().slice(0, 10);
      expect(streakRepository.getUserStreak).toHaveBeenCalledWith('guild-1', 'user-1', today);
      expect(result).toEqual({
        type: InteractionResponseType.ChannelMessageWithSource,
        data: {
          content: '<@user-1> backfilled **Push** for 2025-01-15 — **5-day** streak 🔥',
        },
      });
    });

    it('returns ephemeral already-logged message when duplicate backfill', async () => {
      trackingRepository.logActivity.mockResolvedValueOnce({ alreadyLogged: true });

      const interaction = makeCommandInteraction(COMMANDS.BACKFILL, [
        stringOption('date', '2025-01-15'),
        stringOption('activity', 'Push'),
      ]);

      const result = await service.handleCommand(interaction as any);

      expect(streakRepository.getUserStreak).not.toHaveBeenCalled();
      expect(result.type).toBe(InteractionResponseType.ChannelMessageWithSource);
      expect((result.data as EphemeralData).content).toContain('Already logged');
      expect((result.data as EphemeralData).flags).toBe(MessageFlags.Ephemeral);
    });

    describe('when the date is typed instead of picked', () => {
      beforeEach(() => {
        jest.useFakeTimers({ now: new Date('2026-12-01T12:00:00Z') });
      });

      afterEach(() => {
        jest.useRealTimers();
      });

      it.each([
        ['yesterday', '2026-11-30'],
        ['-2', '2026-11-29'],
        ['3 days ago', '2026-11-28'],
      ])('reads %p relative to today (UTC)', async (typed, expected) => {
        const interaction = makeCommandInteraction(COMMANDS.BACKFILL, [
          stringOption('date', typed),
          stringOption('activity', 'Push'),
        ]);

        const result = await service.handleCommand(interaction as any);

        expect(trackingRepository.logActivity).toHaveBeenCalledWith(
          'guild-1',
          'user-1',
          'push',
          expected,
        );
        expect((result.data as EphemeralData).content).toContain(`for ${expected}`);
      });
    });
  });

  // -----------------------------------------------------------------------
  // handleAutocomplete
  // -----------------------------------------------------------------------

  describe('handleAutocomplete', () => {
    const backfillDate = (typed: string) =>
      makeAutocompleteInteraction(COMMANDS.BACKFILL, [stringOption('date', typed, true)]);

    const choicesOf = async (interaction: unknown) =>
      (await service.handleAutocomplete(interaction as any)).data.choices;

    beforeEach(() => {
      jest.useFakeTimers({ now: new Date('2026-12-01T12:00:00Z') });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    describe("/backfill's date", () => {
      it('suggests the last seven days, newest first, from one read of the logs', async () => {
        const choices = await choicesOf(backfillDate(''));

        expect(choices.map((c) => c.value)).toEqual([
          '2026-11-30',
          '2026-11-29',
          '2026-11-28',
          '2026-11-27',
          '2026-11-26',
          '2026-11-25',
          '2026-11-24',
        ]);
        expect(choices[0].name).toBe('Yesterday · Mon 30 Nov · ⬛ nothing logged');
        expect(choices[6].name).toBe('7 days ago · Tue 24 Nov · ⬛ nothing logged');
        expect(trackingRepository.getUserLogsForRange).toHaveBeenCalledTimes(1);
        expect(trackingRepository.getUserLogsForRange).toHaveBeenCalledWith(
          'guild-1',
          'user-1',
          '2026-11-24',
          '2026-11-30',
        );
      });

      it('shows what the user logged each day, colored like the /streak grid', async () => {
        trackingRepository.getUserLogsForRange.mockResolvedValueOnce([
          { date: '2026-11-30', activityName: 'legs' },
          { date: '2026-11-30', activityName: 'walk' },
          { date: '2026-11-29', activityName: 'rest' },
        ]);

        const [yesterday, twoDaysAgo, threeDaysAgo] = await choicesOf(backfillDate(''));

        expect(yesterday.name).toBe('Yesterday · Mon 30 Nov · 🟩 Legs, Walk');
        expect(twoDaysAgo.name).toBe('2 days ago · Sun 29 Nov · 🟦 Rest');
        expect(threeDaysAgo.name).toBe('3 days ago · Sat 28 Nov · ⬛ nothing logged');
      });

      it('narrows the suggestions to what has been typed', async () => {
        expect((await choicesOf(backfillDate('sat'))).map((c) => c.value)).toEqual(['2026-11-28']);
        expect((await choicesOf(backfillDate('2 days'))).map((c) => c.value)).toEqual([
          '2026-11-29',
        ]);
      });

      it('offers just the day that typed text names, however far back', async () => {
        expect(await choicesOf(backfillDate('yesterday'))).toEqual([
          { name: 'Yesterday · Mon 30 Nov · ⬛ nothing logged', value: '2026-11-30' },
        ]);

        const [tenDaysAgo] = await choicesOf(backfillDate('-10'));
        expect(tenDaysAgo).toEqual({
          name: '2026-11-21 · Sat 21 Nov · ⬛ nothing logged',
          value: '2026-11-21',
        });
        expect(trackingRepository.getUserLogsForRange).toHaveBeenLastCalledWith(
          'guild-1',
          'user-1',
          '2026-11-21',
          '2026-11-21',
        );

        expect((await choicesOf(backfillDate('2025-01-15'))).map((c) => c.value)).toEqual([
          '2025-01-15',
        ]);
      });

      it('suggests nothing for a future date, without reading the logs', async () => {
        expect(await choicesOf(backfillDate('2099-01-01'))).toEqual([]);
        expect(trackingRepository.getUserLogsForRange).not.toHaveBeenCalled();
      });
    });

    it("still suggests activities for /backfill's activity once a date is filled in", async () => {
      activityService.getActivities.mockResolvedValue([
        { name: 'push', displayName: 'Push', emoji: '🫸', isDefault: true },
        { name: 'rest', displayName: 'Rest', emoji: '😴', isDefault: true },
      ]);
      const interaction = makeAutocompleteInteraction(COMMANDS.BACKFILL, [
        stringOption('date', '2026-11-30'),
        stringOption('activity', 're', true),
      ]);

      expect(await choicesOf(interaction)).toEqual([{ name: '😴 Rest', value: 'Rest' }]);
      expect(trackingRepository.getUserLogsForRange).not.toHaveBeenCalled();
    });
  });

  // -----------------------------------------------------------------------
  // handleLeaderboard
  // -----------------------------------------------------------------------

  describe('handleLeaderboard', () => {
    it('returns ephemeral message when no streaks exist', async () => {
      const interaction = makeCommandInteraction(COMMANDS.LEADERBOARD);

      const result = await service.handleCommand(interaction as any);

      expect(result.type).toBe(InteractionResponseType.ChannelMessageWithSource);
      expect((result.data as EphemeralData).content).toContain('No streaks recorded');
    });

    it('returns embed with leaderboard data when streaks exist', async () => {
      streakRepository.getGuildStreaks.mockResolvedValueOnce([
        { userId: 'user-1', currentStreak: 5, bestStreak: 10 },
      ]);

      const interaction = makeCommandInteraction(COMMANDS.LEADERBOARD);

      const result = await service.handleCommand(interaction as any);

      expect(result.type).toBe(InteractionResponseType.ChannelMessageWithSource);
      expect(result.data).toHaveProperty('embeds');
      const embeds = (result.data as { embeds: { title: string }[] }).embeds;
      expect(embeds[0].title).toContain('Leaderboard');
    });

    it('ranks current and all-time separately and leaves out zeros', async () => {
      streakRepository.getGuildStreaks.mockResolvedValueOnce([
        { userId: 'lapsed', currentStreak: 0, bestStreak: 40 },
        { userId: 'steady', currentStreak: 9, bestStreak: 9 },
        { userId: 'new', currentStreak: 2, bestStreak: 2 },
      ]);

      const result = await service.handleCommand(
        makeCommandInteraction(COMMANDS.LEADERBOARD) as any,
      );

      const [current, allTime] = (
        result.data as { embeds: { fields: { value: string }[] }[] }
      ).embeds[0].fields.map((f) => f.value);
      expect(current).toBe('1. <@steady> — 9 days 🔥\n2. <@new> — 2 days 🔥');
      expect(allTime).toBe('1. <@lapsed> — 40 days\n2. <@steady> — 9 days\n3. <@new> — 2 days');
    });

    it('shows at most ten per list', async () => {
      streakRepository.getGuildStreaks.mockResolvedValueOnce(
        Array.from({ length: 15 }, (_, i) => ({
          userId: `u${i}`,
          currentStreak: i + 1,
          bestStreak: i + 1,
        })),
      );

      const result = await service.handleCommand(
        makeCommandInteraction(COMMANDS.LEADERBOARD) as any,
      );

      const [current] = (
        result.data as { embeds: { fields: { value: string }[] }[] }
      ).embeds[0].fields.map((f) => f.value);
      expect(current.split('\n')).toHaveLength(10);
      expect(current.split('\n')[0]).toContain('<@u14> — 15 days');
    });
  });

  // -----------------------------------------------------------------------
  // handleStreak
  // -----------------------------------------------------------------------

  describe('handleStreak', () => {
    it('returns ephemeral message when the user has never logged', async () => {
      const result = await service.handleCommand(makeCommandInteraction(COMMANDS.STREAK) as any);

      expect((result.data as EphemeralData).content).toContain('No activity logged yet');
      expect((result.data as EphemeralData).flags).toBe(MessageFlags.Ephemeral);
    });

    it('shows current streak, best streak, breakdown and a 30-day grid', async () => {
      const today = new Date().toISOString().slice(0, 10);
      streakRepository.getUserStreak.mockResolvedValueOnce({
        userId: 'user-1',
        currentStreak: 3,
        bestStreak: 21,
      });
      trackingRepository.getUserLogsForRange.mockResolvedValueOnce([
        { date: today, activityName: 'push' },
      ]);
      trackingRepository.getUserActivityCounts.mockResolvedValueOnce(
        new Map([
          ['push', 14],
          ['rest', 4],
        ]),
      );

      const result = await service.handleCommand(makeCommandInteraction(COMMANDS.STREAK) as any);

      expect(streakRepository.getUserStreak).toHaveBeenCalledWith('guild-1', 'user-1', today);
      const fields = (result.data as { embeds: { fields: { name: string; value: string }[] }[] })
        .embeds[0].fields;
      expect(fields.map((f) => f.value).slice(0, 3)).toEqual([
        '3 days',
        '21 days',
        'Push ×14\nRest ×4',
      ]);
      const grid = fields[3].value.replace(/\n/g, '');
      expect([...grid]).toHaveLength(30);
      expect(grid.endsWith('🟩')).toBe(true);
    });
  });
});
