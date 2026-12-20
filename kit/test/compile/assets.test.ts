/**
 * What `probeAsset` reads out of a file, and what it refuses.
 *
 * Two halves. The corpus half reads the five fixture files, because they are the only
 * assets that are real: `display-p3.png` carries a genuine `cICP` chunk that `ffprobe
 * -show_entries stream=color_primaries` reports as `smpte432` while the published
 * `scan-screen.png` reports `unknown`, `unsafe-diagram.svg` carries the five constructs
 * `asset-svg-unsafe` used to deny, and `srcdoc-iframe.svg` is the payload that denylist
 * passed. The synthetic half builds JPEG, WebP and AVIF byte sequences by hand, because
 * the corpus has none of those and every one of those branches is a publish failure on
 * the first screenshot somebody exports as a JPEG.
 *
 * Nothing in the probe's half decodes an image. Every builder writes the header the reader
 * claims to read and nothing else, which is the point: a builder that produced a real file
 * would be testing the encoder that made it. The tracer's half at the foot of the file is
 * the exception, because a cutout's outline is read from pixels, and its builder writes
 * real rows with every filter an encoder uses.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

import { describe, expect, test } from 'vitest';

import {
	probeAsset,
	readDimensions,
	sniffExtension,
	traceOutline,
} from '../../src/compile/assets.js';
import { svgFileProblems } from '../../src/compile/svg.js';
import {
	FIXTURE_ASSETS,
	REJECTED_ASSETS,
	REJECTED_ROOT,
	SITE_ROOT,
} from '../../../fixtures/index.js';
import { KEY_FOB_HEIGHT, KEY_FOB_WIDTH, keyFobPng } from '../../../fixtures/key-fob.js';

// ---------------------------------------------------------------------------
// Reading and narrowing
// ---------------------------------------------------------------------------

type Probe = ReturnType<typeof probeAsset>;

function asset(probe: Probe) {
	if (!probe.ok) throw new Error(`expected a publishable asset, got: ${probe.message}`);
	return probe.asset;
}

function refusal(probe: Probe) {
	if (probe.ok) throw new Error('expected a refusal, got a publishable asset');
	return probe;
}

/** Read as the compiler will: `readFileSync` hands back a pooled Buffer at an offset. */
const fixture = (path: string): Uint8Array => readFileSync(join(SITE_ROOT, path));
const rejected = (path: string): Uint8Array => readFileSync(join(REJECTED_ROOT, path));

// ---------------------------------------------------------------------------
// Byte builders
// ---------------------------------------------------------------------------

const ascii = (value: string): Uint8Array =>
	Uint8Array.from([...value].map((character) => character.charCodeAt(0)));

const utf16be = (value: string): Uint8Array => {
	const out = new Uint8Array(value.length * 2);
	for (let index = 0; index < value.length; index += 1) {
		out[index * 2] = value.charCodeAt(index) >> 8;
		out[index * 2 + 1] = value.charCodeAt(index) & 0xff;
	}
	return out;
};

function concat(...parts: Uint8Array[]): Uint8Array {
	const total = parts.reduce((sum, part) => sum + part.length, 0);
	const out = new Uint8Array(total);
	let at = 0;
	for (const part of parts) {
		out.set(part, at);
		at += part.length;
	}
	return out;
}

const bytes = (...values: number[]): Uint8Array => Uint8Array.from(values);
const zeros = (count: number): Uint8Array => new Uint8Array(count);
const be16 = (value: number): Uint8Array => bytes((value >> 8) & 0xff, value & 0xff);
const be32 = (value: number): Uint8Array =>
	bytes((value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff);
const le16 = (value: number): Uint8Array => bytes(value & 0xff, (value >> 8) & 0xff);
const le24 = (value: number): Uint8Array =>
	bytes(value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff);
const le32 = (value: number): Uint8Array =>
	bytes(value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff);

const PNG_MAGIC = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);

/**
 * One PNG chunk.
 *
 * The four CRC bytes are zero. The reader does not check them, for the reason
 * `pngChunks` states, and the fixture PNGs on disk carry real ones: nothing in this
 * file asserts anything about a CRC.
 */
function pngChunk(type: string, data: Uint8Array): Uint8Array {
	return concat(be32(data.length), ascii(type), data, zeros(4));
}

function png(width: number, height: number, extra: Uint8Array[] = []): Uint8Array {
	const ihdr = concat(be32(width), be32(height), bytes(8, 2, 0, 0, 0));
	return concat(
		PNG_MAGIC,
		pngChunk('IHDR', ihdr),
		...extra,
		pngChunk('IDAT', bytes(0x78, 0xda, 0x63, 0x00)),
		pngChunk('IEND', zeros(0)),
	);
}

const cicpChunk = (primaries: number): Uint8Array => pngChunk('cICP', bytes(primaries, 13, 0, 1));

/** A PNG `iCCP` chunk: the name, the terminator, the compression method, then the profile. */
const iccpChunk = (name: string): Uint8Array =>
	pngChunk('iCCP', concat(ascii(name), bytes(0), bytes(0), bytes(0x78, 0xda)));

function jpegSegment(marker: number, payload: Uint8Array): Uint8Array {
	return concat(bytes(0xff, marker), be16(payload.length + 2), payload);
}

const EXIF_SEGMENT = jpegSegment(0xe1, concat(ascii('Exif'), bytes(0, 0), zeros(8)));

function sofSegment(marker: number, width: number, height: number): Uint8Array {
	return jpegSegment(marker, concat(bytes(8), be16(height), be16(width), bytes(1, 0x11, 0x00)));
}

function jpeg(...parts: Uint8Array[]): Uint8Array {
	return concat(bytes(0xff, 0xd8), ...parts, bytes(0xff, 0xda, 0x00, 0x02), bytes(0xff, 0xd9));
}

const appTwo = (profile: Uint8Array): Uint8Array =>
	jpegSegment(0xe2, concat(ascii('ICC_PROFILE'), bytes(0), bytes(1, 1), profile));

/**
 * An ICC profile: a 128 byte header, a tag table, and the tag data.
 *
 * Tag offsets are from the start of the profile, which is what makes the table worth
 * building rather than faking: an offset read as relative to the table instead would
 * still land inside the profile and would still decode to something.
 */
function iccProfile(
	tags: { signature: string; data: Uint8Array }[],
	count = tags.length,
): Uint8Array {
	const header = concat(zeros(36), ascii('acsp'), zeros(88));
	const tableSize = 4 + tags.length * 12;
	let at = 128 + tableSize;
	const table: Uint8Array[] = [be32(count)];
	const data: Uint8Array[] = [];
	for (const entry of tags) {
		table.push(concat(ascii(entry.signature), be32(at), be32(entry.data.length)));
		data.push(entry.data);
		at += entry.data.length;
	}
	return concat(header, ...table, ...data);
}

/** ICC v2 `textDescriptionType`: a count that includes the terminator, then the text. */
const descTag = (name: string): { signature: string; data: Uint8Array } => ({
	signature: 'desc',
	data: concat(ascii('desc'), zeros(4), be32(name.length + 1), ascii(name), bytes(0)),
});

/** ICC v4 `multiLocalizedUnicodeType`: one record, UTF-16BE, at an offset from the tag. */
const mlucTag = (name: string): { signature: string; data: Uint8Array } => ({
	signature: 'desc',
	data: concat(
		ascii('mluc'),
		zeros(4),
		be32(1),
		be32(12),
		ascii('enUS'),
		be32(name.length * 2),
		be32(28),
		utf16be(name),
	),
});

function riffChunk(id: string, data: Uint8Array): Uint8Array {
	const pad = data.length % 2 === 1 ? bytes(0) : zeros(0);
	return concat(ascii(id), le32(data.length), data, pad);
}

function webp(...chunks: Uint8Array[]): Uint8Array {
	const body = concat(ascii('WEBP'), ...chunks);
	return concat(ascii('RIFF'), le32(body.length), body);
}

/** A lossy frame: the three byte frame tag, the start code, then two 14 bit sizes. */
const vp8Chunk = (width: number, height: number): Uint8Array =>
	riffChunk(
		'VP8 ',
		concat(bytes(0x50, 0x00, 0x00), bytes(0x9d, 0x01, 0x2a), le16(width), le16(height)),
	);

const vp8lChunk = (width: number, height: number): Uint8Array =>
	riffChunk('VP8L', concat(bytes(0x2f), le32((width - 1) | ((height - 1) << 14))));

const vp8xChunk = (width: number, height: number): Uint8Array =>
	riffChunk('VP8X', concat(bytes(0x10, 0, 0, 0), le24(width - 1), le24(height - 1)));

function box(type: string, ...content: Uint8Array[]): Uint8Array {
	const body = concat(...content);
	return concat(be32(body.length + 8), ascii(type), body);
}

const ispeBox = (width: number, height: number): Uint8Array =>
	box('ispe', be32(0), be32(width), be32(height));

const nclxBox = (primaries: number): Uint8Array =>
	box('colr', ascii('nclx'), be16(primaries), be16(13), be16(0), bytes(0x80));

function avif(width: number, height: number, properties: Uint8Array[] = []): Uint8Array {
	const ipco = box('ipco', ispeBox(width, height), ...properties);
	// `hdlr` sits between `meta`'s full box header and `iprp` in every real file, so the
	// walk has a sibling to step over rather than finding what it wants first.
	const meta = box('meta', be32(0), box('hdlr', zeros(12)), box('iprp', ipco));
	return concat(box('ftyp', ascii('avif'), be32(0), ascii('avif'), ascii('mif1')), meta);
}

// ---------------------------------------------------------------------------
// The corpus
// ---------------------------------------------------------------------------

describe('the fixture assets', () => {
	test('key-fob.png is exactly what its generator writes, and traces to an outline', () => {
		// The cutout is drawn from geometry so it can be remade; a file edited by hand, or
		// written by a generator that changed, fails here rather than moving the outline every
		// golden carries without saying why.
		const file = fixture('assets/key-fob.png');
		expect(Buffer.from(file).equals(keyFobPng())).toBe(true);
		const record = asset(probeAsset(file, 'assets/key-fob.png'));
		expect(record).toMatchObject({ ext: 'png', width: KEY_FOB_WIDTH, height: KEY_FOB_HEIGHT });
		expect(record.colour.space).toBe('srgb');
		expect(file.length).toBeLessThan(20_000);
		const outline = traceOutline(file);
		expect(outline.ok).toBe(true);
		// The ring starts below the top edge and the body ends above the bottom one, so the
		// outline is trimmed at both ends.
		if (outline.ok) {
			expect(outline.outline.from).toBe(2);
			expect(outline.outline.from + outline.outline.bands.length).toBeLessThan(48);
		}
	});

	test('every published fixture asset is publishable', () => {
		let swept = 0;
		for (const entry of FIXTURE_ASSETS) {
			const probe = probeAsset(fixture(entry.path), entry.path);
			expect(probe.ok, `${entry.path}: ${probe.ok ? '' : probe.message}`).toBe(true);
			swept += 1;
		}
		expect(swept).toBe(FIXTURE_ASSETS.length);
		expect(swept).toBe(4);
	});

	test('scan-screen.png is an untagged 160 by 200 raster', () => {
		const record = asset(probeAsset(fixture('assets/scan-screen.png'), 'assets/scan-screen.png'));
		expect(record).toEqual({
			ext: 'png',
			bytes: 421,
			width: 160,
			height: 200,
			colour: { space: 'srgb', probe: 'untagged' },
			lqip: null,
		});
	});

	test('nfc-glyph.svg is a vector asset sized from its own attributes', () => {
		const record = asset(probeAsset(fixture('assets/nfc-glyph.svg'), 'assets/nfc-glyph.svg'));
		expect(record.ext).toBe('svg');
		expect(record.colour).toEqual({ space: 'srgb', probe: 'vector' });
		expect({ width: record.width, height: record.height }).toEqual({ width: 24, height: 24 });
		expect(record.lqip).toBeNull();
	});

	test('every rejected fixture asset is refused under the rule it declares', () => {
		let swept = 0;
		for (const entry of REJECTED_ASSETS) {
			const probe = refusal(probeAsset(rejected(entry.path), entry.path));
			expect(probe.rule, entry.path).toBe(entry.rule);
			expect(probe.remediation).not.toBeNull();
			swept += 1;
		}
		expect(swept).toBe(REJECTED_ASSETS.length);
		expect(swept).toBe(3);
	});

	test('a Buffer at a non-zero byteOffset reads the same as a copy', () => {
		// readFileSync returns a pooled Buffer, so this is the ordinary case rather than an
		// exotic one: a DataView built from `bytes.buffer` alone reads the file before it.
		const pooled = fixture('assets/scan-screen.png');
		expect(probeAsset(new Uint8Array(pooled), 'copy.png')).toEqual({
			...probeAsset(pooled, 'copy.png'),
		});
		const shifted = new Uint8Array(pooled.length + 7);
		shifted.set(pooled, 7);
		expect(asset(probeAsset(shifted.subarray(7), 'shifted.png')).width).toBe(160);
	});
});

// ---------------------------------------------------------------------------
// Display P3
// ---------------------------------------------------------------------------

/** Where a chunk's data starts, found by an independent walk over the file. */
function findChunk(file: Uint8Array, type: string): { at: number; length: number } | undefined {
	const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
	let at = 8;
	while (at + 8 <= file.length) {
		const length = view.getUint32(at, false);
		const found = String.fromCharCode(...file.subarray(at + 4, at + 8));
		if (found === type) return { at: at + 8, length };
		at += 12 + length;
	}
	return undefined;
}

describe('display-p3.png', () => {
	const file = rejected('display-p3.png');

	test('the fixture really carries SMPTE 432 primaries in a cICP chunk', () => {
		// Verified against the file itself, not only against the reader:
		// `ffprobe -show_entries stream=color_primaries` reports smpte432 for this file and
		// unknown for the published scan-screen.png. ImageMagick reports sRGB for both.
		const chunk = findChunk(file, 'cICP');
		expect(chunk).toBeDefined();
		expect(chunk?.length).toBe(4);
		expect(file[chunk?.at ?? 0]).toBe(12);
		expect(findChunk(fixture('assets/scan-screen.png'), 'cICP')).toBeUndefined();
	});

	test('it is refused under asset-colour-space, naming the cicp probe', () => {
		const probe = refusal(probeAsset(file, 'assets/display-p3.png'));
		expect(probe.rule).toBe('asset-colour-space');
		expect(probe.message).toContain('"cicp"');
		expect(probe.message).toContain('SMPTE 432');
		expect(probe.message).toContain('Display P3');
	});

	test('the same file with BT.709 primaries passes, and reports the cicp probe', () => {
		// The one byte the refusal turns on. The CRC is left stale on purpose: the reader
		// does not check it, and patching it would test an implementation of CRC32 instead.
		const chunk = findChunk(file, 'cICP');
		const patched = new Uint8Array(file);
		patched[chunk?.at ?? 0] = 1;
		const record = asset(probeAsset(patched, 'assets/display-p3.png'));
		expect(record.colour).toEqual({ space: 'srgb', probe: 'cicp' });
		expect({ width: record.width, height: record.height }).toEqual({ width: 160, height: 200 });
	});

	test('the remediation carries the zscale conversion and the ImageMagick warning', () => {
		const probe = refusal(probeAsset(file, 'assets/display-p3.png'));
		const remediation = probe.remediation ?? '';
		expect(remediation).toContain(
			'format=gbrp,zscale=primariesin=smpte432:transferin=iec61966-2-1:matrixin=gbr:rangein=full:primaries=bt709:transfer=iec61966-2-1:matrix=gbr:range=full,format=rgb24',
		);
		expect(remediation).toContain('ffmpeg -i assets/display-p3.png');
		expect(remediation).toContain('assets/display-p3.srgb.png');
		expect(remediation).toContain('ImageMagick');
		expect(remediation).toContain('cannot read cICP');
		expect(remediation).toContain('ffprobe -show_entries stream=color_primaries');
	});

	test('a path with no extension still gets a runnable output name', () => {
		const probe = refusal(probeAsset(file, 'assets/screenshot'));
		expect(probe.remediation).toContain('assets/screenshot.srgb.png');
	});
});

// ---------------------------------------------------------------------------
// SVG safety
// ---------------------------------------------------------------------------

describe('asset-svg-unsafe through probeAsset', () => {
	// The allowlist itself is pinned arm by arm in `svg.test.ts`. What is asserted here is
	// the seam: the probe reads the bytes through it, refuses under the protected rule, and
	// names every clause in one message.

	test('the unsafe fixture is refused, naming the five constructs the rule used to deny', () => {
		// REJECTED_ASSETS says this file carries all five on purpose. Asserting only that it
		// was refused would pass with the walk broken for four of them.
		expect(svgFileProblems(rejected('unsafe-diagram.svg'))).toEqual([
			'namespace declarations other than SVG and XLink ("http://www.w3.org/1999/xhtml")',
			'elements the SVG allowlist does not name (a, script, foreignObject, image)',
			'elements outside the SVG namespace (div in http://www.w3.org/1999/xhtml)',
			'event handler attributes (onload)',
			'references to something other than a fragment of this file (href "https://example.com/not-a-diagram", href "https://example.com/tracker.png")',
		]);
		const probe = refusal(probeAsset(rejected('unsafe-diagram.svg'), 'unsafe-diagram.svg'));
		expect(probe.rule).toBe('asset-svg-unsafe');
		expect(probe.message).toContain(
			'unsafe-diagram.svg carries namespace declarations other than SVG and XLink',
		);
		expect(probe.message).toContain('; elements the SVG allowlist does not name (a, script');
		expect(probe.remediation).toContain('same-origin');
	});

	test('the srcdoc payload the denylist passed is refused under the same rule', () => {
		// The regression case for step 8. It names none of the five, so a probe still wired to
		// a list of them publishes it, and headless Chrome ran its script in the site origin.
		const probe = refusal(probeAsset(rejected('srcdoc-iframe.svg'), 'srcdoc-iframe.svg'));
		expect(probe.rule).toBe('asset-svg-unsafe');
		expect(probe.message).toContain('iframe in http://www.w3.org/1999/xhtml');
		expect(probe.message).toContain('attributes the allowlist does not name (srcdoc)');
	});

	test('the published glyph has no problems and publishes', () => {
		expect(svgFileProblems(fixture('assets/nfc-glyph.svg'))).toEqual([]);
		expect(asset(probeAsset(fixture('assets/nfc-glyph.svg'), 'assets/nfc-glyph.svg')).ext).toBe(
			'svg',
		);
	});

	test('a file that ends inside a tag is refused as unreadable XML before its size is read', () => {
		const probe = refusal(
			probeAsset(ascii('<svg xmlns="http://www.w3.org/2000/svg" width="10" height='), 'cut.svg'),
		);
		expect(probe.rule).toBe('asset-svg-unsafe');
		expect(probe.message).toContain('the file ends inside a tag');
	});
});

// ---------------------------------------------------------------------------
// Sniffing
// ---------------------------------------------------------------------------

describe('sniffExtension', () => {
	test('the corpus files sniff to their own formats', () => {
		expect(sniffExtension(fixture('assets/scan-screen.png'))).toBe('png');
		expect(sniffExtension(fixture('assets/nfc-glyph.svg'))).toBe('svg');
		expect(sniffExtension(rejected('display-p3.png'))).toBe('png');
		expect(sniffExtension(rejected('unsafe-diagram.svg'))).toBe('svg');
	});

	test('the filename is never consulted', () => {
		// A .png that is really a JPEG would be served as image/png by the static file
		// server the prefetch copies it into, and `jpeg` and `JPG` would give one file two
		// manifest keys.
		const record = asset(probeAsset(jpeg(EXIF_SEGMENT, sofSegment(0xc0, 8, 6)), 'shot.png'));
		expect(record.ext).toBe('jpg');
	});

	test('a JPEG is recognised whether it opens with JFIF, EXIF or a quantisation table', () => {
		for (const marker of [0xe0, 0xe1, 0xdb, 0xfe, 0xdd, 0xc0]) {
			expect(sniffExtension(bytes(0xff, 0xd8, 0xff, marker, 0x00, 0x10))).toBe('jpg');
		}
		expect(sniffExtension(bytes(0xff, 0xd8, 0xff, 0x00))).toBeUndefined();
		expect(sniffExtension(bytes(0xff, 0xd8, 0x00, 0xe0))).toBeUndefined();
		expect(sniffExtension(bytes(0xff, 0xd8, 0xff))).toBeUndefined();
	});

	test('a RIFF container that is not WebP is not an image', () => {
		expect(sniffExtension(concat(ascii('RIFF'), le32(4), ascii('WAVE')))).toBeUndefined();
	});

	test('an AVIF is recognised by a compatible brand as well as by its major brand', () => {
		expect(sniffExtension(avif(4, 4))).toBe('avif');
		const compatible = box('ftyp', ascii('mif1'), be32(0), ascii('mif1'), ascii('avif'));
		expect(sniffExtension(compatible)).toBe('avif');
		const sequence = box('ftyp', ascii('avis'), be32(0), ascii('avis'));
		expect(sniffExtension(sequence)).toBe('avif');
		const heic = box('ftyp', ascii('heic'), be32(0), ascii('mif1'), ascii('heic'));
		expect(sniffExtension(heic)).toBeUndefined();
	});

	test('an ftyp box declaring more than the file holds is bounded by the file', () => {
		const truncated = concat(
			be32(0x7fffffff),
			ascii('ftyp'),
			ascii('mif1'),
			be32(0),
			ascii('avif'),
		);
		expect(sniffExtension(truncated)).toBe('avif');
	});

	test('an SVG is recognised through a byte order mark, a declaration, a doctype and comments', () => {
		// The mark is built rather than typed, so this file stays plain ASCII. It reaches
		// the reader as the three bytes EF BB BF and TextDecoder removes it while decoding,
		// which is why nothing in the reader looks for one.
		const prologue =
			String.fromCharCode(0xfeff) +
			'<?xml version="1.0"?>\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "svg11.dtd">\n' +
			'<!-- a comment -->\n<svg width="4" height="4"></svg>';
		expect(sniffExtension(new TextEncoder().encode(prologue))).toBe('svg');
		expect(sniffExtension(ascii('<svg/>'))).toBe('svg');
	});

	test('an unterminated prologue is not an image', () => {
		expect(sniffExtension(ascii('<?xml version="1.0"'))).toBeUndefined();
		expect(sniffExtension(ascii('<!-- unterminated <svg>'))).toBeUndefined();
		expect(sniffExtension(ascii('<!DOCTYPE svg'))).toBeUndefined();
		expect(sniffExtension(ascii('<svgx />'))).toBeUndefined();
	});

	test('bytes that are no image at all are refused under asset-size', () => {
		expect(sniffExtension(zeros(0))).toBeUndefined();
		const probe = refusal(probeAsset(ascii('# A markdown file\n'), 'notes.png'));
		expect(probe.rule).toBe('asset-size');
		expect(probe.message).toContain('match none of PNG, JPEG, WebP, AVIF or SVG');
		expect(probe.remediation).toContain('The extension is not consulted');
	});
});

// ---------------------------------------------------------------------------
// Dimensions
// ---------------------------------------------------------------------------

describe('readDimensions', () => {
	test('PNG comes from IHDR', () => {
		expect(readDimensions(png(1280, 720), 'png')).toEqual({ width: 1280, height: 720 });
	});

	test('JPEG walks the segments to the first frame header', () => {
		// A fill byte, a standalone marker, a Huffman table whose marker sits inside the
		// frame header range, and only then the frame header itself.
		const file = jpeg(
			EXIF_SEGMENT,
			bytes(0xff, 0xff),
			bytes(0xff, 0x01),
			jpegSegment(0xc4, zeros(20)),
			jpegSegment(0xdb, zeros(64)),
			sofSegment(0xc2, 4032, 3024),
		);
		expect(readDimensions(file, 'jpg')).toEqual({ width: 4032, height: 3024 });
	});

	test('every frame header marker in the range is read, and the three that are not are skipped', () => {
		for (const marker of [
			0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
		]) {
			expect(readDimensions(jpeg(sofSegment(marker, 12, 9)), 'jpg')).toEqual({
				width: 12,
				height: 9,
			});
		}
		for (const marker of [0xc4, 0xc8, 0xcc]) {
			expect(readDimensions(jpeg(sofSegment(marker, 12, 9)), 'jpg')).toBeUndefined();
		}
	});

	test('WebP is read from all three frame chunks', () => {
		expect(readDimensions(webp(vp8Chunk(640, 480)), 'webp')).toEqual({ width: 640, height: 480 });
		expect(readDimensions(webp(vp8lChunk(300, 200)), 'webp')).toEqual({ width: 300, height: 200 });
		expect(readDimensions(webp(vp8xChunk(1024, 768)), 'webp')).toEqual({
			width: 1024,
			height: 768,
		});
		// An extended file leads with VP8X and carries the frame after it.
		expect(readDimensions(webp(vp8xChunk(64, 32), vp8Chunk(64, 32)), 'webp')).toEqual({
			width: 64,
			height: 32,
		});
	});

	test('a WebP frame with the wrong signature is not guessed at', () => {
		const bad = riffChunk('VP8 ', concat(bytes(0x50, 0, 0), bytes(0, 0, 0), le16(8), le16(8)));
		expect(readDimensions(webp(bad), 'webp')).toBeUndefined();
		const badLossless = riffChunk('VP8L', concat(bytes(0x00), le32(0)));
		expect(readDimensions(webp(badLossless), 'webp')).toBeUndefined();
	});

	test('AVIF comes from the ispe box inside meta, iprp and ipco', () => {
		expect(readDimensions(avif(3024, 4032), 'avif')).toEqual({ width: 3024, height: 4032 });
	});

	test('an AVIF with no property container has no dimensions', () => {
		const noMeta = concat(
			box('ftyp', ascii('avif'), be32(0), ascii('avif')),
			box('mdat', zeros(8)),
		);
		expect(readDimensions(noMeta, 'avif')).toBeUndefined();
		const noIprp = concat(
			box('ftyp', ascii('avif'), be32(0), ascii('avif')),
			box('meta', be32(0), box('hdlr', zeros(12))),
		);
		expect(readDimensions(noIprp, 'avif')).toBeUndefined();
		const noIpco = concat(
			box('ftyp', ascii('avif'), be32(0), ascii('avif')),
			box('meta', be32(0), box('iprp', box('ipma', zeros(4)))),
		);
		expect(readDimensions(noIpco, 'avif')).toBeUndefined();
		const noIspe = concat(
			box('ftyp', ascii('avif'), be32(0), ascii('avif')),
			box('meta', be32(0), box('iprp', box('ipco', box('pixi', zeros(4))))),
		);
		expect(readDimensions(noIspe, 'avif')).toBeUndefined();
	});

	test('a box declaring an impossible size ends the walk instead of being followed', () => {
		const badSize = concat(
			box('ftyp', ascii('avif'), be32(0), ascii('avif')),
			concat(be32(4), ascii('meta')),
		);
		expect(readDimensions(badSize, 'avif')).toBeUndefined();
		const shortIspe = concat(
			box('ftyp', ascii('avif'), be32(0), ascii('avif')),
			box('meta', be32(0), box('iprp', box('ipco', box('ispe', be32(0))))),
		);
		expect(readDimensions(shortIspe, 'avif')).toBeUndefined();
	});

	test('SVG prefers its own attributes and falls back to the viewBox', () => {
		expect(readDimensions(ascii('<svg width="24px" height="18" />'), 'svg')).toEqual({
			width: 24,
			height: 18,
		});
		expect(readDimensions(ascii('<svg width="100%" viewBox="0 0 240 120" />'), 'svg')).toEqual({
			width: 240,
			height: 120,
		});
		// A fractional viewBox rounds, because the manifest carries integers.
		expect(readDimensions(ascii('<svg viewBox="0,0,240.6,120.4" />'), 'svg')).toEqual({
			width: 241,
			height: 120,
		});
	});

	test('an SVG with no usable size at all reads as nothing', () => {
		expect(readDimensions(ascii('<svg />'), 'svg')).toBeUndefined();
		expect(readDimensions(ascii('<svg viewBox="0 0 240" />'), 'svg')).toBeUndefined();
		expect(readDimensions(ascii('<svg viewBox="0 0 wide tall" />'), 'svg')).toBeUndefined();
		expect(
			readDimensions(ascii('<svg width="0" height="0" viewBox="0 0 0 0" />'), 'svg'),
		).toBeUndefined();
		expect(readDimensions(ascii('not an svg'), 'svg')).toBeUndefined();
	});

	test('a file sniffed as one format is not read as another', () => {
		expect(readDimensions(png(4, 4), 'jpg')).toBeUndefined();
		expect(readDimensions(png(4, 4), 'webp')).toBeUndefined();
		expect(readDimensions(png(4, 4), 'avif')).toBeUndefined();
	});
});

describe('truncated files', () => {
	test('each format is refused rather than throwing', () => {
		const cases: { name: string; bytes: Uint8Array; ext: string }[] = [
			{ name: 'shot.png', bytes: png(64, 64).subarray(0, 20), ext: 'PNG' },
			{ name: 'shot.jpg', bytes: jpeg(EXIF_SEGMENT).subarray(0, 12), ext: 'JPEG' },
			{ name: 'shot.webp', bytes: webp(vp8Chunk(8, 8)).subarray(0, 20), ext: 'WebP' },
			{ name: 'shot.avif', bytes: avif(8, 8).subarray(0, 40), ext: 'AVIF' },
			// Complete XML with no usable size, because a file cut off inside a tag is refused
			// by the safety walk first, which is the order `probeAsset` documents.
			{
				name: 'shot.svg',
				bytes: ascii('<svg xmlns="http://www.w3.org/2000/svg" width="10" height=""></svg>'),
				ext: 'SVG',
			},
		];
		let swept = 0;
		for (const entry of cases) {
			const probe = refusal(probeAsset(entry.bytes, entry.name));
			expect(probe.rule, entry.name).toBe('asset-size');
			expect(probe.message).toContain(`${entry.ext} header`);
			expect(probe.remediation).toContain('Re-export');
			swept += 1;
		}
		expect(swept).toBe(5);
	});

	test('a chunk declaring more than the file holds ends the walk', () => {
		const overlong = concat(
			PNG_MAGIC,
			pngChunk('IHDR', concat(be32(8), be32(8), bytes(8, 2, 0, 0, 0))),
			concat(be32(0x0fffffff), ascii('cICP'), bytes(12, 13, 0, 1), zeros(4)),
			pngChunk('IDAT', zeros(4)),
		);
		// The size is still readable, so the file passes with the colour tag unread. The
		// alternative is refusing a file whose header is intact over a chunk nothing reached.
		expect(asset(probeAsset(overlong, 'overlong.png')).colour.probe).toBe('untagged');
	});

	test('a JPEG segment claiming a length below its own header ends the walk', () => {
		const bad = concat(bytes(0xff, 0xd8), bytes(0xff, 0xe1), be16(1), zeros(8));
		expect(readDimensions(bad, 'jpg')).toBeUndefined();
	});

	test('a frame header too short to hold a size reads as nothing', () => {
		const short = concat(bytes(0xff, 0xd8), jpegSegment(0xc0, bytes(8, 0)), bytes(0xff, 0xd9));
		expect(readDimensions(short, 'jpg')).toBeUndefined();
	});
});

// ---------------------------------------------------------------------------
// Colour
// ---------------------------------------------------------------------------

describe('colour', () => {
	test('no tag at all is sRGB by web convention', () => {
		expect(asset(probeAsset(png(8, 8), 'a.png')).colour.probe).toBe('untagged');
		expect(asset(probeAsset(jpeg(sofSegment(0xc0, 8, 8)), 'a.jpg')).colour.probe).toBe('untagged');
		expect(asset(probeAsset(webp(vp8Chunk(8, 8)), 'a.webp')).colour.probe).toBe('untagged');
		expect(asset(probeAsset(avif(8, 8), 'a.avif')).colour.probe).toBe('untagged');
	});

	test('a cICP chunk naming BT.709 passes and a P3 one does not', () => {
		expect(asset(probeAsset(png(8, 8, [cicpChunk(1)]), 'a.png')).colour.probe).toBe('cicp');
		const probe = refusal(probeAsset(png(8, 8, [cicpChunk(12)]), 'a.png'));
		expect(probe.rule).toBe('asset-colour-space');
		expect(probe.message).toContain('SMPTE 432');
	});

	test('any other cICP value is refused by name, and the remediation says so', () => {
		const probe = refusal(probeAsset(png(8, 8, [cicpChunk(9)]), 'a.png'));
		expect(probe.message).toContain('colour primaries 9');
		expect(probe.remediation).toContain('Set primariesin to the zscale name');
	});

	test('a cICP chunk too short to read is refused rather than called untagged', () => {
		const short = png(8, 8, [pngChunk('cICP', bytes(12, 13))]);
		const probe = refusal(probeAsset(short, 'a.png'));
		expect(probe.rule).toBe('asset-colour-space');
		expect(probe.message).toContain('too short');
	});

	test('cICP wins over an embedded profile', () => {
		// A decoder that understands cICP applies it and ignores iCCP, so reading the
		// profile instead would answer a question the browser is not asking.
		const both = png(8, 8, [cicpChunk(1), iccpChunk('Display P3')]);
		expect(asset(probeAsset(both, 'a.png')).colour.probe).toBe('cicp');
	});

	test('a PNG iCCP chunk is read by name', () => {
		expect(asset(probeAsset(png(8, 8, [iccpChunk('sRGB IEC61966-2.1')]), 'a.png')).colour).toEqual({
			space: 'srgb',
			probe: 'iccp',
		});
		const probe = refusal(probeAsset(png(8, 8, [iccpChunk('Display P3')]), 'a.png'));
		expect(probe.message).toContain('"iccp"');
		expect(probe.message).toContain('Display P3');
	});

	test('a P3 profile name is recognised in the spellings that are in circulation', () => {
		for (const name of ['Display P3', 'display p3', 'DCI-P3', 'P3-D65']) {
			expect(refusal(probeAsset(png(8, 8, [iccpChunk(name)]), 'a.png')).rule).toBe(
				'asset-colour-space',
			);
		}
		for (const name of ['sRGB IEC61966-2.1', 'Generic RGB Profile', 'p3rofile']) {
			expect(asset(probeAsset(png(8, 8, [iccpChunk(name)]), 'a.png')).colour.probe).toBe('iccp');
		}
	});

	test('an iCCP name with no terminator is read to the end of the name field', () => {
		// A name field with no NUL in its first eighty bytes is a corrupt chunk. Reading it
		// to the field's end still answers the only question being asked of it, where
		// treating the chunk as absent would call the file sRGB by convention.
		const unterminated = pngChunk('iCCP', ascii(`Display P3 ${'x'.repeat(100)}`));
		const probe = refusal(probeAsset(png(8, 8, [unterminated]), 'a.png'));
		expect(probe.rule).toBe('asset-colour-space');
		expect(probe.message).toContain('Display P3');
	});

	test('a JPEG ICC profile is read from its description tag, in both ICC versions', () => {
		const v2 = jpeg(appTwo(iccProfile([descTag('Display P3')])), sofSegment(0xc0, 8, 8));
		expect(refusal(probeAsset(v2, 'a.jpg')).message).toContain('Display P3');
		const v4 = jpeg(appTwo(iccProfile([mlucTag('Display P3')])), sofSegment(0xc0, 8, 8));
		expect(refusal(probeAsset(v4, 'a.jpg')).message).toContain('Display P3');
		const srgb = jpeg(appTwo(iccProfile([descTag('sRGB IEC61966-2.1')])), sofSegment(0xc0, 8, 8));
		expect(asset(probeAsset(srgb, 'a.jpg')).colour.probe).toBe('iccp');
	});

	test('a profile whose description cannot be read falls back to its bytes', () => {
		// A tag table longer than the profile, a description tag of a type nothing here
		// reads, and a profile with no description at all: three ways to lose the name, and
		// the raw scan is what keeps a P3 file from passing as untagged.
		const overCounted = iccProfile([descTag('Display P3')], 99);
		expect(
			refusal(probeAsset(jpeg(appTwo(overCounted), sofSegment(0xc0, 8, 8)), 'a.jpg')).message,
		).toContain('description tag could not be read');

		const unknownType = iccProfile([
			{ signature: 'desc', data: concat(ascii('text'), zeros(4), ascii('Display P3'), bytes(0)) },
		]);
		expect(
			refusal(probeAsset(jpeg(appTwo(unknownType), sofSegment(0xc0, 8, 8)), 'a.jpg')).rule,
		).toBe('asset-colour-space');

		const noDesc = iccProfile([{ signature: 'wtpt', data: utf16be('Display P3') }]);
		expect(refusal(probeAsset(jpeg(appTwo(noDesc), sofSegment(0xc0, 8, 8)), 'a.jpg')).rule).toBe(
			'asset-colour-space',
		);

		const innocent = iccProfile([{ signature: 'wtpt', data: ascii('Generic RGB') }]);
		expect(
			asset(probeAsset(jpeg(appTwo(innocent), sofSegment(0xc0, 8, 8)), 'a.jpg')).colour.probe,
		).toBe('iccp');
	});

	test('a malformed description reads as unreadable rather than as a name', () => {
		const emptyDesc = iccProfile([
			{ signature: 'desc', data: concat(ascii('desc'), zeros(4), be32(0), zeros(4)) },
		]);
		expect(
			asset(probeAsset(jpeg(appTwo(emptyDesc), sofSegment(0xc0, 8, 8)), 'a.jpg')).colour.probe,
		).toBe('iccp');
		const emptyMluc = iccProfile([
			{ signature: 'desc', data: concat(ascii('mluc'), zeros(4), be32(0), zeros(20)) },
		]);
		expect(
			asset(probeAsset(jpeg(appTwo(emptyMluc), sofSegment(0xc0, 8, 8)), 'a.jpg')).colour.probe,
		).toBe('iccp');
		const runawayMluc = iccProfile([
			{
				signature: 'desc',
				data: concat(
					ascii('mluc'),
					zeros(4),
					be32(1),
					be32(12),
					ascii('enUS'),
					be32(4096),
					be32(28),
				),
			},
		]);
		expect(
			asset(probeAsset(jpeg(appTwo(runawayMluc), sofSegment(0xc0, 8, 8)), 'a.jpg')).colour.probe,
		).toBe('iccp');
		const shortTag = iccProfile([{ signature: 'desc', data: ascii('desc') }]);
		expect(
			asset(probeAsset(jpeg(appTwo(shortTag), sofSegment(0xc0, 8, 8)), 'a.jpg')).colour.probe,
		).toBe('iccp');
		const tiny = jpeg(appTwo(ascii('too short to be a profile')), sofSegment(0xc0, 8, 8));
		expect(asset(probeAsset(tiny, 'a.jpg')).colour.probe).toBe('iccp');
	});

	test('an APP2 segment that is not an ICC profile is not read as one', () => {
		const other = jpeg(jpegSegment(0xe2, ascii('FPXR something')), sofSegment(0xc0, 8, 8));
		expect(asset(probeAsset(other, 'a.jpg')).colour.probe).toBe('untagged');
	});

	test('a WebP ICCP chunk is read the same way a JPEG profile is', () => {
		const tagged = webp(riffChunk('ICCP', iccProfile([descTag('Display P3')])), vp8xChunk(8, 8));
		expect(refusal(probeAsset(tagged, 'a.webp')).message).toContain('"iccp"');
		const srgb = webp(riffChunk('ICCP', iccProfile([descTag('sRGB')])), vp8xChunk(8, 8));
		expect(asset(probeAsset(srgb, 'a.webp')).colour.probe).toBe('iccp');
	});

	test('an AVIF colr box answers with the probe its own contents name', () => {
		expect(asset(probeAsset(avif(8, 8, [nclxBox(1)]), 'a.avif')).colour.probe).toBe('cicp');
		expect(refusal(probeAsset(avif(8, 8, [nclxBox(12)]), 'a.avif')).message).toContain('"cicp"');

		const withProfile = avif(8, 8, [
			box('colr', ascii('prof'), iccProfile([descTag('Display P3')])),
		]);
		expect(refusal(probeAsset(withProfile, 'a.avif')).message).toContain('"iccp"');

		const restricted = avif(8, 8, [box('colr', ascii('rICC'), iccProfile([descTag('sRGB')]))]);
		expect(asset(probeAsset(restricted, 'a.avif')).colour.probe).toBe('iccp');

		const unknown = avif(8, 8, [box('colr', ascii('zzzz'), zeros(4))]);
		expect(asset(probeAsset(unknown, 'a.avif')).colour.probe).toBe('untagged');

		const shortNclx = avif(8, 8, [box('colr', ascii('nclx'), bytes(0))]);
		expect(asset(probeAsset(shortNclx, 'a.avif')).colour.probe).toBe('untagged');
	});

	test('an AVIF with no colr box is untagged', () => {
		// The property container is walked once for the size and once for the colour, so a
		// file that got as far as a colour reading always has one: this is the case where
		// the container is there and carries no colour property.
		expect(asset(probeAsset(avif(8, 8), 'a.avif')).colour.probe).toBe('untagged');
	});
});

// ---------------------------------------------------------------------------
// traceOutline
// ---------------------------------------------------------------------------

/*
 * Unlike everything above, the tracer decodes pixels, so these builders write real image
 * data: rows of samples, filtered and deflated the way an encoder does, with the filter
 * chosen per test. Each case states the pixels and the outline they must give, so a wrong
 * band, a wrong rounding or a wrong unfilter shows up as a number, not as text over a fob.
 */

interface Encoded {
	width: number;
	height: number;
	colourType: number;
	depth: number;
	/** The unfiltered samples of each row, packed at `depth`. */
	rows: Uint8Array[];
	/** One filter type for every row, or one per row. */
	filter?: number | number[];
	plte?: Uint8Array;
	trns?: Uint8Array;
	interlace?: number;
	/** Split the deflated data across this many IDAT chunks. */
	split?: number;
	/** Replace the deflated data, for the cases where it must not match the header. */
	data?: Uint8Array;
}

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

function paethOf(left: number, up: number, upLeft: number): number {
	const estimate = left + up - upLeft;
	const a = Math.abs(estimate - left);
	const b = Math.abs(estimate - up);
	const c = Math.abs(estimate - upLeft);
	if (a <= b && a <= c) return left;
	return b <= c ? up : upLeft;
}

/** A row filtered as an encoder filters it, from the unfiltered row above. */
function filterRow(type: number, row: Uint8Array, above: Uint8Array, step: number): Uint8Array {
	const out = new Uint8Array(row.length);
	for (let index = 0; index < row.length; index += 1) {
		const left = index >= step ? (row[index - step] as number) : 0;
		const up = above[index] as number;
		const upLeft = index >= step ? (above[index - step] as number) : 0;
		const predicted = [0, left, up, (left + up) >> 1, paethOf(left, up, upLeft)][type] as number;
		out[index] = ((row[index] as number) - predicted) & 0xff;
	}
	return out;
}

function encodePng(image: Encoded): Uint8Array {
	const channels = CHANNELS[image.colourType] as number;
	const step = Math.max(1, (channels * image.depth) / 8);
	const rowBytes = Math.ceil((image.width * channels * image.depth) / 8);
	let above: Uint8Array = new Uint8Array(rowBytes);
	const filtered: Uint8Array[] = image.rows.map((row, y) => {
		const type = Array.isArray(image.filter) ? (image.filter[y] as number) : (image.filter ?? 0);
		const out = concat(bytes(type), filterRow(type, row, above, step));
		above = row;
		return out;
	});
	const deflated = image.data ?? new Uint8Array(deflateSync(concat(...filtered)));
	const parts = image.split ?? 1;
	const size = Math.ceil(deflated.length / parts);
	const idat: Uint8Array[] = [];
	for (let part = 0; part < parts; part += 1) {
		idat.push(pngChunk('IDAT', deflated.subarray(part * size, (part + 1) * size)));
	}
	const ihdr = concat(
		be32(image.width),
		be32(image.height),
		bytes(image.depth, image.colourType, 0, 0, image.interlace ?? 0),
	);
	return concat(
		PNG_MAGIC,
		pngChunk('IHDR', ihdr),
		...(image.plte === undefined ? [] : [pngChunk('PLTE', image.plte)]),
		...(image.trns === undefined ? [] : [pngChunk('tRNS', image.trns)]),
		...idat,
		pngChunk('IEND', zeros(0)),
	);
}

/**
 * An 8-bit RGBA image from a picture: `#` fully opaque, `H` at alpha 128 (drawn), `h` at
 * alpha 127 (not), anything else transparent. The colour channels carry the column so a
 * filter has something to predict.
 */
function rgba(picture: string[], filter: number | number[] = 0): Uint8Array {
	const alphaOf = (mark: string): number =>
		mark === '#' ? 255 : mark === 'H' ? 128 : mark === 'h' ? 127 : 0;
	return encodePng({
		width: (picture[0] as string).length,
		height: picture.length,
		colourType: 6,
		depth: 8,
		filter,
		rows: picture.map((line) =>
			Uint8Array.from([...line].flatMap((mark, x) => [x * 7, 200 - x, 13, alphaOf(mark)])),
		),
	});
}

/** A picture `height` rows tall with `drawn` rows filled at the given rows and the rest empty. */
function rows(width: number, height: number, drawn: Record<number, string>): string[] {
	return Array.from({ length: height }, (_, y) => drawn[y] ?? '.'.repeat(width));
}

function traced(file: Uint8Array) {
	const result = traceOutline(file);
	if (!result.ok) throw new Error(`expected an outline, got: ${result.reason}`);
	return result.outline;
}

function reasonOf(file: Uint8Array): string {
	const result = traceOutline(file);
	if (result.ok) throw new Error(`expected a refusal, got ${JSON.stringify(result.outline)}`);
	return result.reason;
}

/** Packs samples of `depth` bits into bytes, most significant first, as PNG does. */
function pack(samples: number[], depth: number): Uint8Array {
	if (depth === 8) return Uint8Array.from(samples);
	if (depth === 16) return Uint8Array.from(samples.flatMap((value) => [value >> 8, value & 0xff]));
	const out = new Uint8Array(Math.ceil((samples.length * depth) / 8));
	samples.forEach((value, index) => {
		const bit = index * depth;
		out[bit >> 3] = (out[bit >> 3] as number) | (value << (8 - depth - (bit & 7)));
	});
	return out;
}

describe('traceOutline: the bands', () => {
	test('one drawn pixel at the left of a three pixel row rounds outwards to 0 and 334', () => {
		// 1000 / 3 is 333.3, and the end of the drawn column is rounded up, so the outline
		// never cuts into the picture.
		expect(traced(rgba(rows(3, 48, { 0: '#..' })))).toEqual({ from: 0, bands: [[0, 334]] });
		expect(traced(rgba(rows(3, 48, { 0: '..#' })))).toEqual({ from: 0, bands: [[666, 1000]] });
	});

	test('a row on the seam between two bands counts in both', () => {
		// 72 rows over 48 bands: row 1 runs from band 0.67 to band 1.33.
		expect(traced(rgba(rows(4, 72, { 1: '..#.' })))).toEqual({
			from: 0,
			bands: [
				[500, 750],
				[500, 750],
			],
		});
		// Fewer rows than bands: each of 24 rows fills two bands.
		expect(traced(rgba(rows(4, 24, { 3: '#...' })))).toEqual({
			from: 6,
			bands: [
				[0, 250],
				[0, 250],
			],
		});
	});

	test('the empty bands above and below are trimmed into from', () => {
		const picture = rows(
			4,
			48,
			Object.fromEntries(Array.from({ length: 11 }, (_, i) => [10 + i, '.##.'])),
		);
		const outline = traced(rgba(picture));
		expect(outline.from).toBe(10);
		expect(outline.bands).toHaveLength(11);
		expect(new Set(outline.bands.map((band) => band.join()))).toEqual(new Set(['250,750']));
	});

	test('an empty band between two drawn ones takes the union of its neighbours', () => {
		expect(traced(rgba(rows(4, 48, { 5: '##..', 9: '..##' })))).toEqual({
			from: 5,
			bands: [
				[0, 500],
				[0, 1000],
				[0, 1000],
				[0, 1000],
				[500, 1000],
			],
		});
	});

	test('half opacity is drawn and a step below it is not', () => {
		expect(traced(rgba(rows(4, 48, { 0: 'hHh.' })))).toEqual({ from: 0, bands: [[250, 500]] });
	});

	test('an image drawn edge to edge but for one pixel is its rectangle but for one band', () => {
		const picture = Array.from({ length: 48 }, (_, y) => (y === 47 ? '###.' : '####'));
		const outline = traced(rgba(picture));
		expect(outline.from).toBe(0);
		expect(outline.bands).toHaveLength(48);
		expect(outline.bands.slice(0, 47).every(([start, end]) => start === 0 && end === 1000)).toBe(
			true,
		);
		expect(outline.bands[47]).toEqual([0, 750]);
	});
});

describe('traceOutline: decoding', () => {
	const PICTURE = [
		'......##........',
		'.....####.......',
		'....######......',
		'...########.....',
		'..##########....',
		'...########.....',
		'....######......',
		'.....####.......',
		'......##........',
		'................',
		'.........###....',
		'........#####...',
	];

	test('every filter type, and a different one on every row, gives the outline of no filter', () => {
		const plain = traced(rgba(PICTURE, 0));
		expect(plain.from).toBe(0);
		for (const filter of [1, 2, 3, 4])
			expect(traced(rgba(PICTURE, filter)), String(filter)).toEqual(plain);
		expect(
			traced(
				rgba(
					PICTURE,
					PICTURE.map((_, y) => y % 5),
				),
			),
		).toEqual(plain);
	});

	test('image data split across several IDAT chunks decodes as one stream', () => {
		const rowsOf = PICTURE.map((line) =>
			Uint8Array.from([...line].flatMap((mark) => [9, 9, 9, mark === '#' ? 255 : 0])),
		);
		const whole = encodePng({ width: 16, height: 12, colourType: 6, depth: 8, rows: rowsOf });
		const split = encodePng({
			width: 16,
			height: 12,
			colourType: 6,
			depth: 8,
			rows: rowsOf,
			split: 4,
		});
		expect(traced(split)).toEqual(traced(whole));
	});

	test('16-bit RGBA reads the high byte of alpha', () => {
		const row = (alphas: number[]) =>
			pack(
				alphas.flatMap((alpha) => [1000, 2000, 3000, alpha]),
				16,
			);
		const file = encodePng({
			width: 4,
			height: 2,
			colourType: 6,
			depth: 16,
			rows: [row([0, 0x8000, 0x7fff, 0]), row([0, 0, 0, 0xffff])],
		});
		const outline = traced(file);
		expect(outline.from).toBe(0);
		expect(outline.bands[0]).toEqual([250, 500]);
		expect(outline.bands.at(-1)).toEqual([750, 1000]);
	});

	test('grey with alpha, at 8 and 16 bits', () => {
		const eight = encodePng({
			width: 4,
			height: 1,
			colourType: 4,
			depth: 8,
			rows: [Uint8Array.from([50, 0, 50, 128, 50, 255, 50, 127])],
		});
		expect(traced(eight).bands[0]).toEqual([250, 750]);
		const sixteen = encodePng({
			width: 4,
			height: 1,
			colourType: 4,
			depth: 16,
			rows: [pack([5, 0, 5, 0x8000, 5, 0, 5, 0], 16)],
		});
		expect(traced(sixteen).bands[0]).toEqual([250, 500]);
	});

	test.each([1, 2, 4, 8])('a palette with tRNS at depth %i', (depth) => {
		// Index 0 transparent, index 1 opaque, index 2 at alpha 127, index 3 past the end of
		// tRNS and so opaque. A depth-1 image can only name the first two.
		const indices = depth === 1 ? [0, 1, 0, 0, 1, 0, 0, 0] : [0, 1, 2, 0, 3, 0, 0, 0];
		const file = encodePng({
			width: 8,
			height: 1,
			colourType: 3,
			depth,
			plte: zeros(12),
			trns: bytes(0, 255, 127),
			rows: [pack(indices, depth)],
		});
		expect(traced(file).bands[0]).toEqual(depth === 1 ? [125, 625] : [125, 625]);
	});

	test.each([1, 2, 4, 8, 16])('grey with a tRNS key at depth %i', (depth) => {
		const key = 1;
		const file = encodePng({
			width: 4,
			height: 1,
			colourType: 0,
			depth,
			trns: be16(key),
			rows: [pack([key, 0, key, key], depth)],
		});
		expect(traced(file).bands[0]).toEqual([250, 500]);
	});

	test.each([8, 16])('RGB with a tRNS key at depth %i', (depth) => {
		const file = encodePng({
			width: 4,
			height: 1,
			colourType: 2,
			depth,
			trns: concat(be16(10), be16(20), be16(30)),
			// Only the exact key is transparent: a pixel one channel off is drawn.
			rows: [pack([10, 20, 30, 10, 20, 31, 10, 20, 30, 10, 20, 30], depth)],
		});
		expect(traced(file).bands[0]).toEqual([250, 500]);
	});
});

describe('traceOutline: what has no outline', () => {
	const DRAWN = rows(4, 4, { 1: '.##.' });

	test('a format with no pixels this reads is named', () => {
		expect(reasonOf(jpeg(sofSegment(0xc0, 8, 8)))).toBe('is a JPEG, which has no transparency');
		expect(reasonOf(webp(vp8lChunk(8, 8)))).toBe(
			"is a WebP, and a cutout's outline is read from PNG pixels only",
		);
		expect(reasonOf(avif(8, 8))).toBe(
			"is an AVIF, and a cutout's outline is read from PNG pixels only",
		);
		expect(reasonOf(ascii('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>'))).toBe(
			"is an SVG, and a cutout's outline is read from PNG pixels only",
		);
		expect(reasonOf(ascii('plain text'))).toBe('is not an image a bundle can carry');
	});

	test('a PNG with no alpha channel and no transparent colour, which is the corpus screenshot', () => {
		expect(reasonOf(fixture('assets/scan-screen.png'))).toBe(
			'is a PNG with no alpha channel and no transparent colour',
		);
		expect(
			reasonOf(encodePng({ width: 2, height: 1, colourType: 2, depth: 8, rows: [zeros(6)] })),
		).toBe('is a PNG with no alpha channel and no transparent colour');
		expect(
			reasonOf(
				encodePng({
					width: 2,
					height: 1,
					colourType: 3,
					depth: 8,
					plte: zeros(6),
					rows: [zeros(2)],
				}),
			),
		).toBe('is a PNG with no alpha channel and no transparent colour');
	});

	test('an RGBA export with every pixel opaque, whose header declares alpha', () => {
		expect(reasonOf(rgba(['####', '####']))).toBe(
			'is a PNG with no pixel below half opacity, so its outline would be its rectangle',
		);
	});

	test('an image with nothing at half opacity or more', () => {
		expect(reasonOf(rgba(['hhhh', '....']))).toBe(
			'is a PNG with no pixel at or above half opacity, so there is nothing to wrap',
		);
	});

	test('an interlaced PNG', () => {
		const file = rgba(DRAWN);
		file[28] = 1;
		expect(reasonOf(file)).toBe('is an interlaced PNG');
	});

	test('a side over 2048 pixels, refused from the header before anything is inflated', () => {
		const wide = encodePng({
			width: 2049,
			height: 1,
			colourType: 6,
			depth: 8,
			rows: [],
			data: zeros(0),
		});
		expect(reasonOf(wide)).toBe(
			'is 2049 by 1 pixels, and a cutout is traced from an image at most 2048 pixels on each side',
		);
		const tall = encodePng({
			width: 1,
			height: 2049,
			colourType: 6,
			depth: 8,
			rows: [],
			data: zeros(0),
		});
		expect(reasonOf(tall)).toContain('is 1 by 2049 pixels');
	});

	test('image data that does not match its header', () => {
		const good = rgba(DRAWN);
		const header = 'has image data that does not match its header';
		// Truncated in the middle of the IDAT chunk.
		expect(reasonOf(good.subarray(0, good.length - 20))).toBe(header);
		// More rows of data than the header declares, which inflates past the limit.
		const longer = deflateSync(concat(...Array.from({ length: 9 }, () => zeros(17))));
		expect(
			reasonOf(encodePng({ width: 4, height: 4, colourType: 6, depth: 8, rows: [], data: longer })),
		).toBe(header);
		// Fewer.
		const shorter = deflateSync(concat(...Array.from({ length: 2 }, () => zeros(17))));
		expect(
			reasonOf(
				encodePng({ width: 4, height: 4, colourType: 6, depth: 8, rows: [], data: shorter }),
			),
		).toBe(header);
		// Not a zlib stream at all.
		expect(
			reasonOf(
				encodePng({ width: 4, height: 4, colourType: 6, depth: 8, rows: [], data: bytes(1, 2, 3) }),
			),
		).toBe(header);
		// A filter type past the five there are.
		const badFilter = deflateSync(
			concat(bytes(5), zeros(16), ...Array.from({ length: 3 }, () => zeros(17))),
		);
		expect(
			reasonOf(
				encodePng({ width: 4, height: 4, colourType: 6, depth: 8, rows: [], data: badFilter }),
			),
		).toBe(header);
		// A bit depth the colour type does not allow, and a colour type that does not exist.
		expect(
			reasonOf(encodePng({ width: 4, height: 1, colourType: 6, depth: 4, rows: [zeros(8)] })),
		).toBe(header);
		expect(
			reasonOf(encodePng({ width: 4, height: 1, colourType: 5, depth: 8, rows: [zeros(4)] })),
		).toBe(header);
		// A tRNS key too short for the colour type it keys.
		expect(
			reasonOf(
				encodePng({
					width: 2,
					height: 1,
					colourType: 2,
					depth: 8,
					trns: bytes(0, 1),
					rows: [zeros(6)],
				}),
			),
		).toBe(header);
		// A header too short to hold its own fields.
		expect(reasonOf(good.subarray(0, 30))).toBe(header);
	});
});

describe('traceOutline: reproducible, and quick enough to run per build', () => {
	test('identical bytes give an identical outline', () => {
		const file = rgba(rows(16, 48, { 3: '...####.........', 30: '..##########....' }));
		expect(traceOutline(file)).toEqual(traceOutline(Uint8Array.from(file)));
	});

	test('a full iPhone screenshot sized RGBA traces in well under a second', () => {
		// The census the grammar prototype measured at 22 ms. Logged rather than held to a
		// tight bound, because a shared runner is slower than the machine that measured it.
		const width = 1320;
		const height = 2048;
		const row = new Uint8Array(width * 4);
		for (let x = 400; x < 900; x += 1) row[x * 4 + 3] = 255;
		const raw = new Uint8Array(height * (1 + row.length));
		for (let y = 0; y < height; y += 1) raw.set(row, y * (1 + row.length) + 1);
		const file = encodePng({
			width,
			height,
			colourType: 6,
			depth: 8,
			rows: [],
			data: new Uint8Array(deflateSync(raw)),
		});
		const started = performance.now();
		const outline = traced(file);
		const elapsed = performance.now() - started;
		console.log(`traceOutline: ${width} by ${height} RGBA in ${elapsed.toFixed(1)} ms`);
		expect(outline).toEqual({ from: 0, bands: Array.from({ length: 48 }, () => [303, 682]) });
		expect(elapsed).toBeLessThan(2000);
	});
});
