import { existsSync, readFileSync } from 'node:fs';
import { parse } from 'dotenv';

export interface DiscordUser {
  name: string;
  /** Their avatar as a PNG data URI. */
  avatar: string;
}

/**
 * The bot token in .env (the dev app's). Any bot can look up any user by id,
 * so the dev app is enough to read prod members' names and avatars.
 */
function botToken(): string | undefined {
  if (process.env.DISCORD_BOT_TOKEN) return process.env.DISCORD_BOT_TOKEN;
  return existsSync('.env') ? parse(readFileSync('.env')).DISCORD_BOT_TOKEN : undefined;
}

/** Display name and avatar of a Discord user, or undefined without a token or on failure. */
export async function fetchDiscordUser(userId: string): Promise<DiscordUser | undefined> {
  const token = botToken();
  if (!token) {
    console.warn('  no DISCORD_BOT_TOKEN in .env: no avatar for the longest streak');
    return undefined;
  }
  const res = await fetch(`https://discord.com/api/v10/users/${userId}`, {
    headers: { Authorization: `Bot ${token}` },
  });
  if (!res.ok) {
    console.warn(`  could not look up Discord user ${userId}: HTTP ${res.status}`);
    return undefined;
  }
  const user = (await res.json()) as {
    username: string;
    global_name: string | null;
    avatar: string | null;
  };
  const avatarUrl = user.avatar
    ? `https://cdn.discordapp.com/avatars/${userId}/${user.avatar}.png?size=256`
    : `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(userId) >> 22n) % 6n)}.png`;
  const image = await fetch(avatarUrl);
  if (!image.ok) {
    console.warn(`  could not download the avatar of ${userId}: HTTP ${image.status}`);
    return undefined;
  }
  const png = Buffer.from(await image.arrayBuffer()).toString('base64');
  return { name: user.global_name ?? user.username, avatar: `data:image/png;base64,${png}` };
}
