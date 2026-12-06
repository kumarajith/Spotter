import { Routes } from 'discord-api-types/v10';
import { Db } from '../db/db';
import { createTestDb, uniqueGuildId } from '../db/test-db';
import { PanelRepository } from '../panel/panel.repository';
import { StreakRepository } from '../tracking/streak.repository';
import { TrackingRepository } from '../tracking/tracking.repository';
import { RECAP_BUTTONS } from './recap.constants';
import { RecapPoster, recapPostContent } from './recap.poster';
import { RecapRepository } from './recap.repository';

describe('RecapPoster', () => {
  let db: Db;
  let panels: PanelRepository;
  let recaps: RecapRepository;
  let tracking: TrackingRepository;
  let post: jest.Mock;
  let poster: RecapPoster;

  beforeAll(async () => {
    db = await createTestDb();
    panels = new PanelRepository(db);
    recaps = new RecapRepository(db);
    tracking = new TrackingRepository(db);
  });

  beforeEach(() => {
    post = jest.fn().mockResolvedValue({ id: 'message-1' });
    poster = new RecapPoster(panels, recaps, new StreakRepository(db), { post });
  });

  afterAll(async () => {
    await db.end();
  });

  it("posts the guild's server card with the button, naming the longest streak", async () => {
    const guild = uniqueGuildId();
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    await panels.upsertChannel(guild, 'channel-a', 'panel-1');
    await recaps.saveCard(guild, 2026, 'server', png);
    await tracking.logActivity(guild, 'u1', 'push', '2026-03-01');
    await tracking.logActivity(guild, 'u1', 'push', '2026-03-02');
    await tracking.logActivity(guild, 'u2', 'push', '2026-03-01');

    const results = await poster.post(guild);

    expect(results).toEqual([{ guildId: guild, channelId: 'channel-a', messageId: 'message-1' }]);
    expect(post).toHaveBeenCalledTimes(1);
    const [route, { body, files }] = post.mock.calls[0];
    expect(route).toBe(Routes.channelMessages('channel-a'));
    expect(body.content).toBe(
      "**Spotter 2026**: here's the server's year. Longest streak: <@u1>, 2 days. Tap below for yours.",
    );
    expect(body.allowed_mentions).toEqual({ parse: [] });
    expect(body.attachments).toEqual([{ id: 0, filename: 'spotter-2026.png' }]);
    expect(body.components[0].components[0].custom_id).toBe(RECAP_BUTTONS.OPEN);
    expect(files).toEqual([{ name: 'spotter-2026.png', data: png, contentType: 'image/png' }]);
  });

  it('skips a guild that has no server card, and leaves other guilds alone', async () => {
    const withoutCard = uniqueGuildId();
    const other = uniqueGuildId();
    await panels.upsertChannel(withoutCard, 'channel-b', 'panel-2');
    await panels.upsertChannel(other, 'channel-c', 'panel-3');
    await recaps.saveCard(other, 2026, 'server', Buffer.from([1]));

    expect(await poster.post(withoutCard)).toEqual([
      { guildId: withoutCard, channelId: 'channel-b', skipped: 'no server card uploaded' },
    ]);
    expect(post).not.toHaveBeenCalled();
  });

  it('reports a channel it could not post in and carries on', async () => {
    const guild = uniqueGuildId();
    await panels.upsertChannel(guild, 'channel-d', 'panel-4');
    await panels.upsertChannel(guild, 'channel-e', 'panel-5');
    await recaps.saveCard(guild, 2026, 'server', Buffer.from([1]));
    post.mockRejectedValueOnce(new Error('Missing Access'));

    const results = await poster.post(guild);

    expect(results).toEqual([
      { guildId: guild, channelId: 'channel-d', error: 'Error: Missing Access' },
      { guildId: guild, channelId: 'channel-e', messageId: 'message-1' },
    ]);
  });
});

describe('recapPostContent', () => {
  it('leaves the shout-out out when nobody has a streak', () => {
    expect(recapPostContent(undefined)).toBe(
      "**Spotter 2026**: here's the server's year. Tap below for yours.",
    );
  });
});
