import {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  PermissionFlagsBits,
  RESTPutAPIApplicationCommandsJSONBody,
} from 'discord-api-types/v10';
import { RECAP_YEAR } from '../recap/recap.constants';

export const COMMANDS = {
  SETUP: 'setup',
  ADD_ACTIVITY: 'addactivity',
  REMOVE_ACTIVITY: 'removeactivity',
  STREAK: 'streak',
  LEADERBOARD: 'leaderboard',
  BACKFILL: 'backfill',
  RECAP: 'recap',
} as const;

/**
 * The slash commands as Discord shows them. Every deploy registers this list
 * (src/handlers/register-commands.ts), after the API Lambda has its new code;
 * `npm run commands:register` sends the same list from a local machine.
 */
export const COMMAND_DEFINITIONS: RESTPutAPIApplicationCommandsJSONBody = [
  {
    type: ApplicationCommandType.ChatInput,
    name: COMMANDS.SETUP,
    description: 'Post the activity tracker panel in this channel',
  },
  {
    type: ApplicationCommandType.ChatInput,
    name: COMMANDS.ADD_ACTIVITY,
    description: 'Add a custom activity for this server',
    options: [
      {
        type: ApplicationCommandOptionType.String,
        name: 'name',
        description: 'Activity name (alphanumeric, max 32 characters)',
        required: true,
      },
      {
        type: ApplicationCommandOptionType.String,
        name: 'emoji',
        description: 'Emoji for the activity button',
        required: false,
      },
    ],
  },
  {
    type: ApplicationCommandType.ChatInput,
    name: COMMANDS.REMOVE_ACTIVITY,
    description: 'Remove a custom activity from this server',
    options: [
      {
        type: ApplicationCommandOptionType.String,
        name: 'name',
        description: 'Activity to remove',
        required: true,
        autocomplete: true,
      },
    ],
  },
  {
    type: ApplicationCommandType.ChatInput,
    name: COMMANDS.STREAK,
    description: 'Show streak stats and 30-day heatmap for a user',
    options: [
      {
        type: ApplicationCommandOptionType.User,
        name: 'user',
        description: 'User to check (defaults to you)',
        required: false,
      },
    ],
  },
  {
    type: ApplicationCommandType.ChatInput,
    name: COMMANDS.LEADERBOARD,
    description: 'Show top streaks for this server',
  },
  {
    type: ApplicationCommandType.ChatInput,
    name: COMMANDS.BACKFILL,
    description: 'Log an activity for a past date and recalculate your streak',
    options: [
      {
        type: ApplicationCommandOptionType.String,
        name: 'date',
        description: 'Pick a recent day, or type YYYY-MM-DD, yesterday, or -2 (days back)',
        required: true,
        autocomplete: true,
      },
      {
        type: ApplicationCommandOptionType.String,
        name: 'activity',
        description: 'Activity to log',
        required: true,
        autocomplete: true,
      },
    ],
  },
  {
    type: ApplicationCommandType.ChatInput,
    name: COMMANDS.RECAP,
    description: `Post the server's ${RECAP_YEAR} recap here, with a button for everyone's own card`,
    // Only people who can manage the server see it; it posts once, for everyone.
    default_member_permissions: String(PermissionFlagsBits.ManageGuild),
  },
];
