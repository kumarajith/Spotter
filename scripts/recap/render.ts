import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { emojiDataUri, loadFonts } from './assets';
import { El, HEIGHT, WIDTH } from './cards';

let fonts: ReturnType<typeof loadFonts> | undefined;

/** Lays the card out with satori (SVG), then rasterises it with resvg. */
export async function renderPng(card: El): Promise<Buffer> {
  fonts ??= loadFonts();
  const svg = await satori(card as unknown as Parameters<typeof satori>[0], {
    width: WIDTH,
    height: HEIGHT,
    fonts,
    // Emoji typed into a name or a one-liner.
    loadAdditionalAsset: async (code: string, segment: string) =>
      code === 'emoji' ? ((await emojiDataUri(segment)) ?? '') : [],
  });
  return new Resvg(svg, { fitTo: { mode: 'width', value: WIDTH } }).render().asPng();
}
