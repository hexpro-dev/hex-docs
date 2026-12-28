/**
 * Every external command this package may run, as a fixed argv template.
 *
 * There is no argv parameter anywhere in `kit/src/exec`. `git clean -fd` is not denied,
 * it is unrepresentable: a caller names a recipe and supplies values for its holes, and
 * the flags are part of the template.
 *
 * That is the difference between this and the two weaker shapes it replaces. A binary
 * allowlist is what `hex-terraform/mcp/src/lib/exec.ts` ships, `new Set(["aws",
 * "terraform", "git"])` with no subcommand filter, and its `aws.ts` carries the comment
 * "Subcommand allowlist: ALL of these are read-only" describing wrapper functions rather
 * than a guard. Replayed against those predicates, `git clean -fd`, `git reset --hard
 * origin/main`, `aws s3 rm --recursive` and `terraform apply -auto-approve` all pass.
 * A subcommand allowlist closes most of that and leaves a residue, because the dangerous
 * form of a permitted subcommand is a flag: `git checkout -- .` is a `checkout`, and
 * `git -c core.hooksPath=/tmp/x log` is a `log` to anything reading `args[0]`.
 *
 * A recipe table has neither hole. The subcommand and every flag are literals in this
 * file, and the only thing a caller controls is a value in a position the template
 * chose.
 *
 * `kit/test/exec/recipes.test.ts` pins these ids in both directions, so widening the
 * table is a visible diff in a test rather than a line added to a set.
 */

/**
 * A value the caller supplies, in a position the template chose.
 *
 * A symbol rather than a string sentinel, so no argument value can ever be mistaken for
 * a hole. `'HOLE'` as a literal would be a real bucket name away from a template that
 * fills itself.
 */
export const HOLE = Symbol('hole');

export type Slot = string | typeof HOLE;

export interface Recipe {
	/**
	 * A binary on `PATH`, or the one binary this table names by path.
	 *
	 * `./node_modules/.bin/react-router` is relative on purpose and resolved against the
	 * cwd the caller passes, which for that recipe is the consuming site's own directory. It
	 * is that site's installed React Router, the version its build uses, and not whatever a
	 * machine happens to have on `PATH`: a route table evaluated by a different release is
	 * an answer about a different router.
	 */
	readonly bin: 'git' | 'aws' | 'gh' | './node_modules/.bin/react-router';
	readonly argv: readonly Slot[];
	/** One sentence: what this reads, and why running it is safe. */
	readonly why: string;
	/**
	 * The index, among the holes, of a local path the program writes a file to.
	 *
	 * Declared only by `FETCH_RECIPES`, and a declaration rather than something read out
	 * of the argv: `s3api get-object` takes its output path positionally, so nothing in
	 * the template marks that hole as a place a file lands. The MCP server's recipe set is
	 * tested to hold no recipe that declares one.
	 */
	readonly outputHole?: number;
	/**
	 * The program's standard output is taken through a scratch file rather than a pipe.
	 *
	 * For a program that exits straight after printing: on macOS a pipe drops whatever it has
	 * not taken when the process exits, so a long output arrives cut at 64 KiB. The file is
	 * the kit's own, made under the OS temp directory and removed after the run, and nothing
	 * is written where the program runs; `exec/capture.ts` has the measurement. Declared by
	 * `react-router.routes` alone, and tested to stay that way.
	 */
	readonly stdoutToFile?: true;
}

/**
 * The reads. None of them writes a file or changes a repository, a bucket or a remote.
 *
 * Two qualifications, because "a read" is true of each entry in a slightly different
 * sense and the difference is what the MCP server's annotations are derived from. The
 * `aws` and `gh` entries read over the network. `react-router.routes` writes nothing and
 * executes the consuming site's own route config, which is code the directory it runs in
 * chose. What these share is only that they change nothing; how far they reach is
 * `OPEN_WORLD` in `kit/src/mcp/server.ts`. The one file in this table's story is the kit's
 * own: `react-router.routes` hands its output back through a scratch file the kit makes
 * under the OS temp directory and removes after the run (`stdoutToFile`), and the program
 * writes nothing.
 *
 * The five `git` entries at the top are exactly the five calls `kit/src/compile/git.ts`
 * makes. It was the one place in the package that spawned a process directly, and it
 * moved behind this table rather than being exempted from it, because this repository
 * has exactly one exemption mechanism and it is scoped to `fixtures/`.
 */
export const READ_RECIPES = {
	'git.head': {
		bin: 'git',
		argv: ['rev-parse', 'HEAD'],
		why: 'The commit a bundle is keyed by. Bundles are commit addressed.',
	},
	'git.head-date': {
		bin: 'git',
		argv: ['log', '-1', '--format=%cI'],
		why: 'The head committer date, which the manifest records.',
	},
	'git.is-shallow': {
		bin: 'git',
		argv: ['rev-parse', '--is-shallow-repository'],
		why: 'A shallow clone dates every file the same and makes the whole corpus read current.',
	},
	'git.log-walk': {
		bin: 'git',
		// U+0001 opens each commit's date line so the parse can tell it from a file name,
		// and it is written as an escape because the character itself is invisible in a
		// diff and this argv is the one thing a reviewer has to read literally. The parse
		// half is `COMMIT_MARKER` in `compile/git.ts`; the two are one decision.
		argv: ['log', '--format=\u0001%cI', '--name-only', '--diff-merges=combined'],
		why: 'One walk for every file date, instead of one process per file.',
	},
	'git.log-adds': {
		bin: 'git',
		// The second walk, for the date each file first appeared, and the same marker as the
		// first. Every flag is a decision `readRepository` depends on, so none is left to the
		// reader's git config: `--find-renames` because a page moved is the same page and
		// `diff.renames` can be switched off; `--diff-filter=AR` because an add and a rename are
		// the only entries the parse reads; `--diff-merges=off` so a file brought in by a merge
		// is dated by the commit that wrote it on its branch, which is what `git log --follow`
		// does; `--root` so the first commit's files are listed whatever `log.showRoot` says;
		// and `--date-order` so no commit is listed before its children, which the rename
		// tracking in the parse needs and git's default order does not promise.
		argv: [
			'log',
			'--date-order',
			'--format=\u0001%cI',
			'--name-status',
			'--find-renames',
			'--diff-filter=AR',
			'--diff-merges=off',
			'--root',
		],
		why: 'One walk for the date every file was added, following renames, instead of one process per file.',
	},
	'git.ls-files-stage': {
		bin: 'git',
		argv: ['ls-files', '-s', '--', HOLE],
		why: 'The gitlink mode of a path, which says whether a declared submodule is committed.',
	},
	'git.merge-base-is-ancestor': {
		bin: 'git',
		argv: ['merge-base', '--is-ancestor', HOLE, HOLE],
		why: 'Whether a commit being labelled is on the branch it claims to be on.',
	},
	'gh.api': {
		bin: 'gh',
		argv: ['api', HOLE],
		why: 'Ancestry against a remote, from a repository that does not contain the commit.',
	},
	'react-router.routes': {
		bin: './node_modules/.bin/react-router',
		// No hole, so the caller controls nothing but the cwd, and the cwd is not a small
		// thing to control. The binary is a path relative to it, so whoever chooses the cwd
		// chooses the binary as well as the route config it loads.
		//
		// This one is a read in a different sense from the others and the difference is worth
		// stating where somebody would look. It does not read a file: it runs the consuming
		// site's own route config through React Router's config loader, which executes
		// `app/routes.ts` and every module that file imports. That is the whole point, because
		// a text match over `routes.ts` passed a table that could not load at all (an import
		// the plugin-less loader cannot resolve, and duplicate route ids). Pointed at the
		// consuming site, it is the same code that site's own `react-router build` executes.
		// Pointed anywhere else, it is whatever that directory holds, which is why the MCP
		// server refuses a root outside the project it was started in before this can run.
		// It writes nothing: the command prints the table and exits.
		//
		// It exits with `process.exit` straight after printing, and on macOS a pipe drops what
		// it has not yet taken when that happens: a table over 64 KiB arrived cut at exactly
		// 65,536 bytes. So its output comes back through a scratch file the kit makes under the
		// OS temp directory and removes after the run. That file is the kit's, not the
		// program's, and nothing is written in the site.
		argv: ['routes', '--json'],
		stdoutToFile: true,
		why: "The consuming site's route table as its own React Router evaluates it, which executes that site's route config and writes nothing in the site.",
	},
	'aws.head-object': {
		bin: 'aws',
		// `--checksum-mode ENABLED` is not optional and its absence is silent. S3 returns
		// `ChecksumSHA256` on a head only when the request carries `x-amz-checksum-mode`,
		// and the CLI's own model has no `httpChecksum` block for HeadObject, so botocore's
		// handler never sets it by default. Measured against a real object on both spellings:
		// without the flag the response carried `ContentLength` and `ETag` and nothing else;
		// with it, `ChecksumSHA256` and `ChecksumType`. The publish preflight compares the
		// stored checksum against the manifest's, so without this every object reads as
		// stored-with-no-checksum, a re-run of an unchanged commit cannot tell identical
		// content from changed content, and the reconcile reports a mismatch on bytes that
		// are already correct.
		argv: [
			's3api',
			'head-object',
			'--bucket',
			HOLE,
			'--key',
			HOLE,
			'--checksum-mode',
			'ENABLED',
			'--output',
			'json',
		],
		why: 'The publish preflight, and resolving a labelled sha to a bundle that exists.',
	},
	'aws.list-objects': {
		bin: 'aws',
		argv: [
			's3api',
			'list-objects-v2',
			'--bucket',
			HOLE,
			'--prefix',
			HOLE,
			'--max-items',
			HOLE,
			'--output',
			'json',
		],
		why: 'Reconciling what a prefix already holds. Paginated: see the continuation hole below.',
	},
	'aws.list-objects-page': {
		bin: 'aws',
		argv: [
			's3api',
			'list-objects-v2',
			'--bucket',
			HOLE,
			'--prefix',
			HOLE,
			'--max-items',
			HOLE,
			'--starting-token',
			HOLE,
			'--output',
			'json',
		],
		why: 'The second and later pages. A full bundle crosses a thousand keys once a manual has sixty pages in seven locales, so a single unpaginated call would silently report the tail absent.',
	},
} as const satisfies Readonly<Record<string, Recipe>>;

/**
 * The one recipe that writes a local file, at a path its caller chooses.
 *
 * Its own table, and the reason is the same one that gives the puts theirs. It used to sit
 * among the reads, and so it sat in the MCP server's set of recipes under a comment saying
 * that context could not write: nothing reached it from a tool, but a module that did
 * reach it through the server's context could have written a file anywhere the user can.
 * A `ReadRecipeId` cannot name it, a tool's declared recipes are `ReadRecipeId`s, and the
 * server runs nothing a tool did not declare, so that is now a typecheck rather than a
 * sentence. It is not a write in the sense `WRITE_RECIPES` means, which is changing the
 * bucket: what it changes is the local disk.
 */
export const FETCH_RECIPES = {
	'aws.get-object': {
		bin: 'aws',
		// The same flag, for a different reason. GetObject does declare a `httpChecksum`
		// block, so botocore sets the mode itself whenever `response_checksum_validation`
		// is `when_supported`, which is today's default. That default is a setting: measured,
		// `AWS_RESPONSE_CHECKSUM_VALIDATION=when_required` in the environment, or the same
		// line in `~/.aws/config`, removes `ChecksumSHA256` from the output with exit code 0
		// and no warning. A recipe is a closed template precisely so that what it does cannot
		// depend on the machine it runs on, so the flag is written here rather than inherited.
		argv: [
			's3api',
			'get-object',
			'--bucket',
			HOLE,
			'--key',
			HOLE,
			HOLE,
			'--checksum-mode',
			'ENABLED',
			'--output',
			'json',
		],
		why: 'Prefetch. The third hole is the output path, which s3api takes positionally and writes.',
		outputHole: 2,
	},
} as const satisfies Readonly<Record<string, Recipe>>;

/**
 * The one recipe that writes, in its own table and its own module-level constant.
 *
 * Split from the reads so the import-graph test has something to assert about: nothing
 * reachable from `kit/src/mcp/` may import this binding, and `kit/test/exec/no-write.test.ts`
 * walks the graph to prove it. A single table with a `mutates: true` flag would make
 * that a runtime property of a field somebody can edit.
 *
 * `--if-none-match '*'` is inside the template rather than assembled at the call site,
 * so a publish that omits server-side write-once does not typecheck into existence. It
 * is the third of three enforcements: `writeBundle` refuses locally, this refuses at
 * S3, and the preflight compares checksums before either.
 */
export const WRITE_RECIPES = {
	'aws.put-object': {
		bin: 'aws',
		argv: [
			's3api',
			'put-object',
			'--bucket',
			HOLE,
			'--key',
			HOLE,
			'--body',
			HOLE,
			'--content-type',
			HOLE,
			'--cache-control',
			'public, max-age=31536000, immutable',
			'--checksum-sha256',
			HOLE,
			'--if-none-match',
			'*',
			'--output',
			'json',
		],
		why: 'Publishing one object. The only write in the toolchain.',
	},
	/**
	 * The same put with a `Content-Encoding`.
	 *
	 * A separate recipe rather than a conditional flag, because a conditional would put
	 * a caller in charge of whether a gzipped member is labelled as one, and an
	 * unlabelled gzip member is served to a browser as bytes it cannot decode. Which one
	 * to use is decided by the key, in `s3/keys.ts`, from a table.
	 */
	'aws.put-object-gzip': {
		bin: 'aws',
		argv: [
			's3api',
			'put-object',
			'--bucket',
			HOLE,
			'--key',
			HOLE,
			'--body',
			HOLE,
			'--content-type',
			HOLE,
			'--content-encoding',
			'gzip',
			'--cache-control',
			'public, max-age=31536000, immutable',
			'--checksum-sha256',
			HOLE,
			'--if-none-match',
			'*',
			'--output',
			'json',
		],
		why: 'Publishing one gzipped object, labelled so a browser decodes it.',
	},
} as const satisfies Readonly<Record<string, Recipe>>;

export const ALL_RECIPES = { ...READ_RECIPES, ...FETCH_RECIPES, ...WRITE_RECIPES } as const;

export type ReadRecipeId = keyof typeof READ_RECIPES;
export type FetchRecipeId = keyof typeof FETCH_RECIPES;
export type WriteRecipeId = keyof typeof WRITE_RECIPES;
export type RecipeId = ReadRecipeId | FetchRecipeId | WriteRecipeId;

/** How many values a recipe expects. Derived, so it cannot disagree with the template. */
export function holeCount(id: RecipeId): number {
	return (ALL_RECIPES[id] as Recipe).argv.filter((slot) => slot === HOLE).length;
}
