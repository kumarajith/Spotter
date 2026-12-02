import { Routes } from 'discord-api-types/v10';
import { COMMAND_DEFINITIONS } from '../discord/commands';
import { handler } from './register-commands';

const mockPut = jest.fn();
const mockSetToken = jest.fn();

jest.mock('@discordjs/rest', () => ({
  REST: jest.fn().mockImplementation(() => {
    const rest = {
      setToken: (token: string) => {
        mockSetToken(token);
        return rest;
      },
      put: (...args: unknown[]) => mockPut(...args),
    };
    return rest;
  }),
}));

describe('register-commands handler', () => {
  const env = process.env;

  beforeEach(() => {
    process.env = { ...env, DISCORD_BOT_TOKEN: 'bot-token', DISCORD_APPLICATION_ID: 'app-1' };
    mockPut.mockReset().mockResolvedValue(COMMAND_DEFINITIONS.map(({ name }) => ({ name })));
    mockSetToken.mockReset();
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    process.env = env;
    jest.restoreAllMocks();
  });

  it("replaces the app's global commands with the full list, as the bot", async () => {
    const result = await handler();

    expect(mockSetToken).toHaveBeenCalledWith('bot-token');
    expect(mockPut).toHaveBeenCalledTimes(1);
    expect(mockPut).toHaveBeenCalledWith(Routes.applicationCommands('app-1'), {
      body: COMMAND_DEFINITIONS,
    });
    expect(result.registered).toEqual(COMMAND_DEFINITIONS.map(({ name }) => `/${name}`));
  });

  it('registers the date autocomplete that /backfill relies on', () => {
    const backfill = COMMAND_DEFINITIONS.find((c) => c.name === 'backfill');
    const date = (
      backfill as { options?: { name: string; autocomplete?: boolean }[] }
    ).options?.find((o) => o.name === 'date');
    expect(date?.autocomplete).toBe(true);
  });

  it('fails, and so fails the deploy, when Discord refuses', async () => {
    mockPut.mockRejectedValueOnce(new Error('401: Unauthorized'));
    await expect(handler()).rejects.toThrow('401: Unauthorized');
  });

  it('fails without calling Discord when the credentials are missing', async () => {
    delete process.env.DISCORD_BOT_TOKEN;
    await expect(handler()).rejects.toThrow('DISCORD_BOT_TOKEN');
    expect(mockPut).not.toHaveBeenCalled();
  });
});
