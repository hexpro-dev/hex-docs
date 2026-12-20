import { describe, expect, test } from 'vitest';

import { outlinePolygon } from '../../src/render/outline.js';

describe('a cutout outline as the shape its text wraps', () => {
	test('down the start edges, then back up the end edges, as one closed polygon', () => {
		expect(
			outlinePolygon({
				from: 0,
				bands: [
					[250, 750],
					[100, 900],
				],
			}),
		).toBe(
			'polygon(25% 0%, 25% 2.083%, 10% 2.083%, 10% 4.167%, 90% 4.167%, 90% 2.083%, 75% 2.083%, 75% 0%) border-box',
		);
	});

	test('a percentage is exact at one decimal place across, and three down', () => {
		// Thousandths over ten is exact: 417 is 41.7%, and 400 is 40% with no trailing zero.
		// Band tops are 100 / 48 apart and are rounded at three places by toFixed, which the
		// language specifies exactly, so a server render and a browser render agree.
		const polygon = outlinePolygon({ from: 47, bands: [[417, 400 + 600]] });
		expect(polygon).toBe('polygon(41.7% 97.917%, 41.7% 100%, 100% 100%, 100% 97.917%) border-box');
		expect(outlinePolygon({ from: 24, bands: [[400, 1000]] })).toContain('40% 50%');
	});

	test('from moves every point down by whole bands', () => {
		const top = outlinePolygon({ from: 0, bands: [[0, 1000]] });
		const lower = outlinePolygon({ from: 12, bands: [[0, 1000]] });
		expect(top).toBe('polygon(0% 0%, 0% 2.083%, 100% 2.083%, 100% 0%) border-box');
		expect(lower).toBe('polygon(0% 25%, 0% 27.083%, 100% 27.083%, 100% 25%) border-box');
	});

	test('the reference box is the border box, which is exactly the drawn image', () => {
		expect(outlinePolygon({ from: 3, bands: [[1, 2]] }).endsWith(') border-box')).toBe(true);
	});

	test('the same outline gives the same string every time, and takes no direction', () => {
		const outline = {
			from: 5,
			bands: Array.from(
				{ length: 41 },
				(_, index) => [300 - index, 700 + index] as [number, number],
			),
		};
		const first = outlinePolygon(outline);
		expect(outlinePolygon(structuredClone(outline))).toBe(first);
		// Two points a band on each side: 41 bands make 164 points.
		expect(first.slice('polygon('.length, -') border-box'.length).split(', ')).toHaveLength(164);
		expect(outlinePolygon.length).toBe(1);
	});
});
