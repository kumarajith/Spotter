import { REST } from '@discordjs/rest';
import { Routes } from 'discord-api-types/v10';
import { COMMAND_DEFINITIONS } from '../discord/commands';

/**
 * Deploy-time Lambda: registers the slash commands globally for the stack's
 * Discord app. It runs after the API Lambda has its new code, so Discord never
 * sends an interaction shaped by new commands to old code. The PUT replaces the
 * whole list, so running it again changes nothing.
 *
 * A failure fails the deploy, which rolls the code back to match the commands
 * Discord still has. @discordjs/rest already retries rate limits and 5xx.
 */
export const handler = async () => {
  const token = process.env.DISCORD_BOT_TOKEN;
  const applicationId = process.env.DISCORD_APPLICATION_ID;
  if (!token || !applicationId) {
    throw new Error('DISCORD_BOT_TOKEN and DISCORD_APPLICATION_ID are required');
  }

  const rest = new REST({ version: '10' }).setToken(token);
  const registered = (await rest.put(Routes.applicationCommands(applicationId), {
    body: COMMAND_DEFINITIONS,
  })) as { name: string }[];

  const names = registered.map((c) => `/${c.name}`);
  console.log(`[register-commands] registered ${names.length} globally: ${names.join(' ')}`);
  return { registered: names };
};
