import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const fontDir = (pkg: string) => join(process.cwd(), 'node_modules', '@fontsource', pkg, 'files');

function font(
  pkg: string,
  file: string,
  name: string,
  weight: 400 | 500 | 700,
  style: 'normal' | 'italic' = 'normal',
) {
  return { name, data: readFileSync(join(fontDir(pkg), file)), weight, style };
}

/** Fonts handed to satori: Inter for text, Space Grotesk and Fraunces for display. */
export function loadFonts() {
  return [
    font('inter', 'inter-latin-400-normal.woff', 'Inter', 400),
    font('inter', 'inter-latin-500-normal.woff', 'Inter', 500),
    font('inter', 'inter-latin-700-normal.woff', 'Inter', 700),
    font('space-grotesk', 'space-grotesk-latin-500-normal.woff', 'Space Grotesk', 500),
    font('space-grotesk', 'space-grotesk-latin-700-normal.woff', 'Space Grotesk', 700),
    font('fraunces', 'fraunces-latin-400-normal.woff', 'Fraunces', 400),
    font('fraunces', 'fraunces-latin-700-normal.woff', 'Fraunces', 700),
    font('fraunces', 'fraunces-latin-400-italic.woff', 'Fraunces', 400, 'italic'),
  ];
}

const U200D = String.fromCharCode(0x200d);
const UFE0F = /️/g;

/** Twemoji's file name for an emoji: its code points in hex, without FE0F unless it has a ZWJ. */
export function twemojiCode(emoji: string): string {
  const text = emoji.includes(U200D) ? emoji : emoji.replace(UFE0F, '');
  return [...text].map((c) => c.codePointAt(0)!.toString(16)).join('-');
}

const CACHE = join(process.cwd(), 'recap', '.cache', 'twemoji');

/**
 * An emoji as an SVG data URI (Twemoji, CC-BY 4.0), fetched once and cached under
 * recap/.cache. Returns undefined when it can't be fetched, so the card skips the icon.
 */
export async function emojiDataUri(emoji: string): Promise<string | undefined> {
  if (!emoji) return undefined;
  const code = twemojiCode(emoji);
  const file = join(CACHE, `${code}.svg`);
  if (!existsSync(file)) {
    const res = await fetch(
      `https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg/${code}.svg`,
    );
    if (!res.ok) {
      console.warn(`  no Twemoji image for ${emoji} (${code}): HTTP ${res.status}`);
      return undefined;
    }
    mkdirSync(CACHE, { recursive: true });
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  return `data:image/svg+xml;base64,${readFileSync(file).toString('base64')}`;
}
