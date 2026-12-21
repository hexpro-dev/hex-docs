import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

import { describe, expect, test } from 'vitest';

import { scanImports } from '../../scripts/lib/scan-imports.mjs';
import { LOCALES } from '../../src/contracts/locales.js';
import { REPO_ROOT } from '../support/golden.js';

const SRC = join(REPO_ROOT, 'src');

/**
 * Resolve one relative specifier to a file on disk.
 *
 * Specifiers here carry a `.js` extension by house rule, and the file behind them is
 * `.ts` or `.tsx`. A `.css` specifier resolves to itself, which is the whole point: it
 * has to appear in the graph so the assertion below can see it.
 */
function resolveSpecifier(from: string, specifier: string): string | undefined {
	const base = resolve(dirname(from), specifier);
	for (const candidate of [
		base.replace(/\.js$/, '.ts'),
		base.replace(/\.js$/, '.tsx'),
		base,
		`${base}.ts`,
		`${base}.tsx`,
	]) {
		if (existsSync(candidate) && !candidate.endsWith('/')) return candidate;
	}
	return undefined;
}

interface Graph {
	/** Every file reachable from the entry point, repository-relative and sorted. */
	files: string[];
	/** Specifiers that resolved to nothing, so a broken walk is a failure rather than a short list. */
	unresolved: string[];
}

/**
 * A statement that is only a type, which the compiler erases.
 *
 * The whole-statement form alone. `import { a, type B }` still loads its module, and
 * `verbatimModuleSyntax` is what guarantees the two are told apart by how they are written.
 */
const TYPE_ONLY = /^(?:import|export)\s+type\s[^;]*;/gm;

/**
 * Every file reachable from an entry point, following relative imports only.
 *
 * With `shipped`, only the imports that are still there after compilation, which is what a
 * browser downloads: `page.tsx` takes its props' type from the server's route module, and that
 * is a fact about the source and not about the bundle.
 */
function graphFrom(entry: string, shipped = false): Graph {
	const seen = new Set<string>();
	const unresolved: string[] = [];
	const queue = [entry];
	while (queue.length > 0) {
		const file = queue.pop() as string;
		if (seen.has(file)) continue;
		seen.add(file);
		if (!/\.tsx?$/.test(file)) continue;
		const source = readFileSync(file, 'utf8');
		const records = scanImports(shipped ? source.replace(TYPE_ONLY, '') : source) as {
			specifier: string;
		}[];
		for (const { specifier } of records) {
			// A computed dynamic import carries no specifier, and there are none in this
			// package: the gate that would catch one is `scripts/check-imports.mjs`, which
			// reads the same records.
			if (typeof specifier !== 'string' || !specifier.startsWith('.')) continue;
			const resolved = resolveSpecifier(file, specifier);
			if (resolved === undefined) {
				unresolved.push(`${relative(REPO_ROOT, file)} imports "${specifier}"`);
				continue;
			}
			queue.push(resolved);
		}
	}
	return { files: [...seen].map((file) => relative(REPO_ROOT, file)).sort(), unresolved };
}

const barrel = graphFrom(join(SRC, 'index.ts'));
const renderer = graphFrom(join(SRC, 'render', 'index.ts'));
const BARREL = barrel.files;
const RENDERER = renderer.files;
const SHIPPED = graphFrom(join(SRC, 'render', 'index.ts'), true).files;

describe('the two entry points', () => {
	/**
	 * The barrel has to stay importable from bare node.
	 *
	 * `hex-web` imports this package from places with no bundler at all: its hand-run
	 * `.mjs` guards, its sitemap generation and `hexdocs sync` all run under plain node,
	 * where a `.css` specifier throws before anything else happens. The failure is not a
	 * broken page, it is a build that dies inside a submodule during a deploy, and the
	 * cause is one convenient re-export somebody adds a year from now.
	 */
	test('nothing reachable from src/index.ts imports a stylesheet', () => {
		expect(BARREL.filter((file) => file.endsWith('.css'))).toEqual([]);
	});

	test('nothing reachable from src/index.ts is a component', () => {
		// JSX is the other half of the same property. A `.tsx` file compiles under a
		// consumer's bundler and not under `node --experimental-strip-types`, and it drags
		// `react/jsx-runtime` in with it.
		expect(BARREL.filter((file) => file.endsWith('.tsx'))).toEqual([]);
	});

	test('the walk actually reached the barrel, so the two assertions above mean something', () => {
		// The positive control. Both assertions are satisfied by an empty list, which is
		// what a resolver that silently failed would produce.
		expect(BARREL.length).toBeGreaterThan(15);
		expect(BARREL).toContain('src/index.ts');
		expect(BARREL).toContain('src/site/address.ts');
		expect(BARREL).toContain('src/ui/strings.ts');
	});

	test('the docs server and the root read are reachable from the barrel', () => {
		// The two modules a consuming site imports from a server module and from `root.tsx`.
		// Both have to be in the graph the assertions above hold to, because a route config
		// that reaches a stylesheet fails to load before any route renders.
		expect(BARREL).toContain('src/site/serve.ts');
		expect(BARREL).toContain('src/site/seo.ts');
		expect(BARREL).toContain('src/site/route.ts');
	});

	test('the renderer entry point does reach the stylesheet and the components', () => {
		// The other direction, and the reason the split is not simply "no CSS anywhere":
		// the package does ship a stylesheet, and it is imported by the entry point that a
		// bundler compiles rather than by the one node reads.
		expect(RENDERER).toContain('src/render/docs.css');
		expect(RENDERER.filter((file) => file.endsWith('.tsx')).length).toBeGreaterThan(3);
	});

	test('the renderer reaches the barrel modules, so the split costs no duplication', () => {
		// The renderer imports the address rules and the string functions rather than carrying
		// its own copies, which is what makes the two entry points a boundary rather than a
		// fork.
		expect(RENDERER).toContain('src/site/address.ts');
		expect(RENDERER).toContain('src/ui/shell.ts');
	});

	test('the renderer never reaches the languages, so a browser is sent one and not thirty', () => {
		// The page data carries the reader's set. One convenient `uiString(locale, ...)` in a
		// component would bring every language back into the script of every docs page, and
		// nothing on the page would look any different.
		const tables = (files: string[]): string[] =>
			files.filter(
				(file) =>
					file === 'src/ui/strings.ts' ||
					file === 'src/ui/status.ts' ||
					file.startsWith('src/ui/locales/'),
			);
		expect(tables(SHIPPED)).toEqual([]);
		// A walk that dropped too much would pass that: the components and the functions that
		// read a set are still in it.
		expect(SHIPPED).toContain('src/render/page.tsx');
		expect(SHIPPED).toContain('src/ui/shell.ts');
		// The barrel does reach them, one file a language and the index, so the pattern matches.
		expect(tables(BARREL).length).toBe(2 + LOCALES.length + 1);
	});

	test('package.json declares the stylesheets as the only side effects, and nothing else', () => {
		// Without the declaration a consumer's bundler has to assume every module has a side
		// effect, and keeps modules a page never calls because of their top-level statements:
		// measured on kcalc, the docs slice of a client chunk went from 3,061 to 1,692 bytes
		// gzipped with it. The two ways to get it wrong are both silent. `false` lets a
		// bundler drop `import './docs.css'`, which ships the shell unstyled, and a pattern
		// that matched `.ts` files would keep everything and save nothing.
		const manifest = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')) as {
			sideEffects?: unknown;
		};
		expect(manifest.sideEffects).toEqual(['**/*.css']);
		// And the one module imported for its effect alone is a file that pattern keeps.
		const reachable = [...new Set([...BARREL, ...RENDERER])];
		expect(reachable.filter((file) => file.endsWith('.css'))).toEqual(['src/render/docs.css']);
	});

	test('every relative import in the package resolves to a file that exists', () => {
		// A specifier that resolves to nothing would silently prune the graph below it, and
		// every assertion above is satisfied by a graph that stopped early.
		expect([...barrel.unresolved, ...renderer.unresolved]).toEqual([]);
		expect(new Set([...BARREL, ...RENDERER]).size).toBeGreaterThan(20);
	});
});
