import { randomUUID } from 'node:crypto';
import { APIGatewayProxyResultV2 } from 'aws-lambda';
import { ResponseFile } from './discord.utils';

/**
 * The HTTP answer to an interaction. Discord takes either JSON, or, when files
 * come with the response (see `withFiles`), multipart/form-data: the response as
 * a `payload_json` part and each file as `files[n]`. API Gateway decodes the
 * base64 body back to bytes.
 */
export function toHttpResponse(response: unknown): APIGatewayProxyResultV2 {
  const { files, ...payload } = (response ?? {}) as { files?: ResponseFile[] };
  if (!files?.length) {
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(response),
    };
  }

  const boundary = `spotter-${randomUUID()}`;
  const parts: Buffer[] = [
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="payload_json"\r\n` +
        `Content-Type: application/json\r\n\r\n${JSON.stringify(payload)}\r\n`,
    ),
  ];
  files.forEach((file, i) => {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="files[${i}]"; filename="${file.name}"\r\n` +
          `Content-Type: ${file.contentType ?? 'image/png'}\r\n\r\n`,
      ),
      file.data,
      Buffer.from('\r\n'),
    );
  });
  parts.push(Buffer.from(`--${boundary}--\r\n`));

  return {
    statusCode: 200,
    headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` },
    body: Buffer.concat(parts).toString('base64'),
    isBase64Encoded: true,
  };
}
