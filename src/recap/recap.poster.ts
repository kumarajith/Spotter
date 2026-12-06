import { REST } from '@discordjs/rest';
import { ButtonStyle, ComponentType, Routes } from 'discord-api-types/v10';
import { todayUtc } from '../common/dates';
import { UserStreak } from '../common/types/models';
import { PanelRepository } from '../panel/panel.repository';
import { StreakRepository } from '../tracking/streak.repository';
import { RECAP_BUTTONS, RECAP_YEAR, SERVER_CARD_KEY } from './recap.constants';
import { RecapRepository } from './recap.repository';

export interface RecapPostResult {
  guildId: string;
  channelId: string;
  messageId?: string;
  skipped?: string;
  error?: string;
}

/** The post's text: names whoever has the longest streak (shown as a mention, no ping). */
export function recapPostContent(best?: UserStreak): string {
  const shoutout =
    best && best.bestStreak > 0
      ? ` Longest streak: <@${best.userId}>, ${best.bestStreak} days.`
      : '';
  return `**Spotter ${RECAP_YEAR}**: here's the server's year.${shoutout} Tap below for yours.`;
}

/**
 * Posts the server's recap card in its tracked channels, as the bot, with the
 * "Your 2026" button under it (handled by DiscordService). Run once, by hand:
 * the scheduler Lambda's `post-recap` action (scripts/recap.ts post).
 */
export class RecapPoster {
  constructor(
    private readonly panelRepository: PanelRepository,
    private readonly recapRepository: RecapRepository,
    private readonly streakRepository: StreakRepository,
    private readonly rest: Pick<REST, 'post'>,
  ) {}

  /** Posts in every tracked channel of `guildId`, or of every guild with a server card. */
  async post(guildId?: string): Promise<RecapPostResult[]> {
    const channels = (await this.panelRepository.getAllTrackedChannels()).filter(
      (c) => !guildId || c.guildId === guildId,
    );
    const results: RecapPostResult[] = [];

    for (const { guildId: guild, channelId } of channels) {
      const png = await this.recapRepository.getCard(guild, RECAP_YEAR, SERVER_CARD_KEY);
      if (!png) {
        results.push({ guildId: guild, channelId, skipped: 'no server card uploaded' });
        continue;
      }

      const streaks = await this.streakRepository.getGuildStreaks(guild, todayUtc());
      const best = streaks.reduce<UserStreak | undefined>(
        (top, s) => (s.bestStreak > (top?.bestStreak ?? 0) ? s : top),
        undefined,
      );
      const filename = `spotter-${RECAP_YEAR}.png`;

      try {
        const sent = (await this.rest.post(Routes.channelMessages(channelId), {
          body: {
            content: recapPostContent(best),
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
          files: [{ name: filename, data: png, contentType: 'image/png' }],
        })) as { id: string };
        results.push({ guildId: guild, channelId, messageId: sent.id });
      } catch (err) {
        console.error(`[recap] could not post in channel ${channelId}`, err);
        results.push({ guildId: guild, channelId, error: String(err) });
      }
    }
    return results;
  }
}
