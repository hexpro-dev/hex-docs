/**
 * The corpus's one cutout, `app/docs/site/assets/key-fob.png`, drawn from geometry.
 *
 * A key fob on a transparent ground: a blue body with a rounded top, a hole near the top
 * with a steel ring through it, and a lighter panel where the chip sits. 512 by 640 pixels,
 * which is a 2x export of the 256 CSS pixels a figure beside the text is drawn at, RGBA,
 * untagged and therefore sRGB, every pixel either fully opaque in one of three flat colours
 * or fully transparent. Flat on purpose: it compresses to a few kilobytes, and the outline
 * the compiler traces from it is the same on every machine because nothing here is
 * antialiased.
 *
 * Generated rather than drawn in an editor so it can be remade exactly and changed in a
 * reviewable diff. `kit/test/compile/assets.test.ts` holds the committed file to the bytes
 * this writes. To change the picture, edit the geometry below and run
 *
 *     npx tsx fixtures/key-fob.ts
 *
 * from the repository root, then regenerate the goldens.
 */

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deflateSync } from 'node:zlib';

export const KEY_FOB_WIDTH = 512;
export const KEY_FOB_HEIGHT = 640;

type Colour = readonly [number, number, number];

const BODY: Colour = [0x25, 0x63, 0xa8];
const PANEL: Colour = [0x3b, 0x82, 0xc4];
const RING: Colour = [0xa8, 0xb0, 0xb8];

const within = (x: number, y: number, cx: number, cy: number, r: number): boolean =>
	(x - cx) ** 2 + (y - cy) ** 2 <= r * r;

/** A rectangle with its two lower corners rounded to `radius`. */
function inRoundedFoot(
	x: number,
	y: number,
	left: number,
	right: number,
	top: number,
	bottom: number,
	radius: number,
): boolean {
	if (x < left || x > right || y < top || y > bottom) return false;
	if (y <= bottom - radius) return true;
	if (x < left + radius) return within(x, y, left + radius, bottom - radius, radius);
	if (x > right - radius) return within(x, y, right - radius, bottom - radius, radius);
	return true;
}

/** The colour at a pixel centre, or `undefined` where the ground shows through. */
function colourAt(x: number, y: number): Colour | undefined {
	const ring = within(x, y, 256, 130, 100) && !within(x, y, 256, 130, 80);
	if (ring) return RING;
	const hole = within(x, y, 256, 200, 34);
	const body =
		!hole && (within(x, y, 256, 260, 130) || inRoundedFoot(x, y, 126, 386, 260, 620, 60));
	if (!body) return undefined;
	return inRoundedFoot(x, y, 196, 316, 380, 500, 24) ? PANEL : BODY;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
	let c = n;
	for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	return c >>> 0;
});

/** The CRC-32 PNG puts after every chunk, so the file opens in a browser and in ffprobe. */
function crc32(bytes: Uint8Array): number {
	let c = 0xffffffff;
	for (const byte of bytes) c = (CRC_TABLE[(c ^ byte) & 0xff] as number) ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
	const head = Buffer.alloc(8);
	head.writeUInt32BE(data.length, 0);
	head.write(type, 4, 'latin1');
	const crc = Buffer.alloc(4);
	crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
	return Buffer.concat([head, data, crc]);
}

/** The PNG's bytes. Deterministic: zlib at a fixed level over fixed input. */
export function keyFobPng(): Buffer {
	const stride = KEY_FOB_WIDTH * 4 + 1;
	const raw = Buffer.alloc(KEY_FOB_HEIGHT * stride);
	for (let y = 0; y < KEY_FOB_HEIGHT; y += 1) {
		for (let x = 0; x < KEY_FOB_WIDTH; x += 1) {
			const colour = colourAt(x + 0.5, y + 0.5);
			if (colour === undefined) continue;
			const at = y * stride + 1 + x * 4;
			raw[at] = colour[0];
			raw[at + 1] = colour[1];
			raw[at + 2] = colour[2];
			raw[at + 3] = 255;
		}
	}
	const header = Buffer.alloc(13);
	header.writeUInt32BE(KEY_FOB_WIDTH, 0);
	header.writeUInt32BE(KEY_FOB_HEIGHT, 4);
	// 8 bits a sample, colour type 6 (RGBA), deflate, adaptive filtering, not interlaced.
	header.set([8, 6, 0, 0, 0], 8);
	return Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		chunk('IHDR', header),
		chunk('IDAT', deflateSync(raw, { level: 9 })),
		chunk('IEND', Buffer.alloc(0)),
	]);
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const target = join(
		fileURLToPath(new URL('.', import.meta.url)),
		'app/docs/site/assets/key-fob.png',
	);
	writeFileSync(target, keyFobPng());
	console.log(`wrote ${target}`);
}
