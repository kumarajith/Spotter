import {
  APIEmbed,
  APIChatInputApplicationCommandInteraction,
  InteractionResponseType,
  MessageFlags,
} from 'discord-api-types/v10';

/** A file sent with an interaction response; see src/discord/http-response.ts. */
export interface ResponseFile {
  name: string;
  data: Buffer;
  contentType?: string;
}

/**
 * Attaches files to an interaction response. The response's `data.attachments`
 * must list them by index (`{ id: 0, filename }`); the Lambda then answers with
 * multipart/form-data instead of JSON.
 */
export function withFiles<T extends object>(
  response: T,
  files: ResponseFile[],
): T & { files: ResponseFile[] } {
  return { ...response, files };
}

export function autocompleteResult(choices: { name: string; value: string }[]): {
  type: InteractionResponseType.ApplicationCommandAutocompleteResult;
  data: { choices: { name: string; value: string }[] };
} {
  return {
    type: InteractionResponseType.ApplicationCommandAutocompleteResult,
    data: { choices },
  };
}

export function ephemeral(content: string) {
  return {
    type: InteractionResponseType.ChannelMessageWithSource,
    data: { content, flags: MessageFlags.Ephemeral },
  };
}

export function getStringOption(
  options: APIChatInputApplicationCommandInteraction['data']['options'],
  name: string,
): string | undefined {
  return (options?.find((o) => o.name === name) as { value?: string } | undefined)?.value;
}

export function embedResponse(embed: APIEmbed, isEphemeral = false) {
  return {
    type: InteractionResponseType.ChannelMessageWithSource,
    data: {
      embeds: [embed],
      ...(isEphemeral && { flags: MessageFlags.Ephemeral }),
    },
  };
}
