import { REST } from '@discordjs/rest';
import { DiscordConfigService } from '../common/config/discord-config-service';
import { createDb } from '../db/db';
import { ActivityRepository } from '../activity/activity.repository';
import { ActivityService } from '../activity/activity.service';
import { PanelRepository } from '../panel/panel.repository';
import { PanelService } from '../panel/panel.service';
import { StreakRepository } from '../tracking/streak.repository';
import { SchedulerService } from '../scheduler/scheduler.service';
import { RecapPoster } from '../recap/recap.poster';
import { RecapRepository } from '../recap/recap.repository';

let schedulerService: SchedulerService | undefined;
let recapPoster: RecapPoster | undefined;

function init(): SchedulerService {
  if (schedulerService) return schedulerService;

  const discordConfig = new DiscordConfigService();
  const db = createDb();

  const activityService = new ActivityService(new ActivityRepository(db));
  const panelRepository = new PanelRepository(db);
  const panelService = new PanelService(activityService, panelRepository, discordConfig);

  schedulerService = new SchedulerService(
    panelRepository,
    panelService,
    new StreakRepository(db),
    discordConfig,
  );

  recapPoster = new RecapPoster(
    panelRepository,
    new RecapRepository(db),
    new StreakRepository(db),
    new REST({ version: '10' }).setToken(discordConfig.botToken),
  );

  return schedulerService;
}

/**
 * Runs the daily tasks when the schedule fires. Invoked by hand with
 * `{ "action": "post-recap", "guildId": "..." }` it posts the year recap
 * instead (scripts/recap.ts post).
 */
export const handler = async (event?: { action?: string; guildId?: string }) => {
  const service = init();
  if (event?.action === 'post-recap') {
    const results = await recapPoster!.post(event.guildId);
    console.log('[recap] posted:', JSON.stringify(results));
    return results;
  }
  await service.runDailyTasks();
};
