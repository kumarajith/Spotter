import { toHttpResponse } from './http-response';
import { withFiles } from './discord.utils';

describe('toHttpResponse', () => {
  it('answers with JSON when there are no files', () => {
    const result = toHttpResponse({ type: 4, data: { content: 'hi' } });
    expect(result).toEqual({
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: '{"type":4,"data":{"content":"hi"}}',
    });
  });

  it('answers with multipart/form-data carrying the payload and the files', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff]);
    const result = toHttpResponse(
      withFiles(
        { type: 4, data: { content: 'card', attachments: [{ id: 0, filename: 'card.png' }] } },
        [{ name: 'card.png', data: png }],
      ),
    ) as { headers: Record<string, string>; body: string; isBase64Encoded: boolean };

    expect(result.isBase64Encoded).toBe(true);
    expect(result.headers['Content-Type']).toMatch(/^multipart\/form-data; boundary=/);

    // Parse it the way a server would.
    const form = await new Response(Buffer.from(result.body, 'base64'), {
      headers: { 'Content-Type': result.headers['Content-Type'] },
    }).formData();
    expect(JSON.parse(form.get('payload_json') as string)).toEqual({
      type: 4,
      data: { content: 'card', attachments: [{ id: 0, filename: 'card.png' }] },
    });
    const file = form.get('files[0]') as File;
    expect(file.name).toBe('card.png');
    expect(file.type).toBe('image/png');
    expect(Buffer.from(await file.arrayBuffer())).toEqual(png);
  });
});
