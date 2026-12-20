/**
 * A cutout's outline as the shape the text beside it wraps.
 *
 * The compiler traces the outline from the image's pixels into bands, and this turns the bands
 * into a CSS `polygon()` the renderer writes as the figure's `shape-outside`. Percentages of
 * the figure's border box, which is exactly the drawn image, so the shape scales with the
 * picture at whatever width the page draws it and needs no fetch of the image to be known.
 *
 * The points run down the start edge of every band and back up the end edge, so the polygon
 * is one closed shape with both sides of the picture traced. The image never mirrors, so the
 * same polygon is right for a float at either side of a page in either direction, and this
 * takes no direction.
 *
 * Pure and deterministic in every engine: `x` is thousandths divided by ten, exact at one
 * decimal place at most, and `y` goes through `toFixed`, which the language specifies
 * exactly. Two renders of one page, on a server and in a browser, write the same attribute.
 */

import { OUTLINE_BANDS, type FigureOutline } from '../contracts/ast.js';

/** The top of band `band`, as a percentage of the image's height. */
function bandTop(band: number): string {
	return `${Number(((band * 100) / OUTLINE_BANDS).toFixed(3))}%`;
}

/** A thousandth of the image's width, as a percentage of it. */
function across(thousandths: number): string {
	return `${thousandths / 10}%`;
}

export function outlinePolygon(outline: FigureOutline): string {
	const points: string[] = [];
	outline.bands.forEach(([start], index) => {
		const band = outline.from + index;
		points.push(`${across(start)} ${bandTop(band)}`, `${across(start)} ${bandTop(band + 1)}`);
	});
	for (let index = outline.bands.length - 1; index >= 0; index -= 1) {
		const band = outline.from + index;
		const end = (outline.bands[index] as [number, number])[1];
		points.push(`${across(end)} ${bandTop(band + 1)}`, `${across(end)} ${bandTop(band)}`);
	}
	return `polygon(${points.join(', ')}) border-box`;
}
