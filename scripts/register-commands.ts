import 'dotenv/config';
import { REST } from '@discordjs/rest';
import { Routes } from 'discord-api-types/v10';
import { COMMAND_DEFINITIONS } from '../src/discord/commands';

/**
 * Registers the slash commands from a local machine, using the app in `.env`.
 * Deployed stacks do this themselves on every deploy (globally), so this is for
 * local development: with DISCORD_GUILD_ID set it registers in that server
 * only, where changes show up at once, and clears the app's global commands so
 * the two do not both appear.
 */
async function main() {
  const token = process.env.DISCORD_BOT_TOKEN;
  const applicationId = process.env.DISCORD_APPLICATION_ID;
  const guildId = process.env.DISCORD_GUILD_ID;

  if (!token || !applicationId) {
    console.error('DISCORD_BOT_TOKEN and DISCORD_APPLICATION_ID are required.');
    process.exit(1);
  }

  const rest = new REST({ version: '10' }).setToken(token);

  if (guildId) {
    // Clear global commands so guild + global don't both show up as duplicates
    await rest.put(Routes.applicationCommands(applicationId), { body: [] });
    console.log('Cleared global commands.');
  }

  const route = guildId
    ? Routes.applicationGuildCommands(applicationId, guildId)
    : Routes.applicationCommands(applicationId);

  const registered = (await rest.put(route, { body: COMMAND_DEFINITIONS })) as { name: string }[];

  const scope = guildId ? `guild ${guildId}` : 'global';
  console.log(`Registered ${registered.length} commands (${scope}):`);
  registered.forEach((cmd) => console.log(`  /${cmd.name}`));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
