/**
 * The language contract.
 *
 * Everything else in this package takes a `Locale`, never a `string`. Locale codes
 * arrive from four places that spell them differently: URLs, front matter, Xcode
 * string catalogues (`zh-Hans`, `pt_BR`) and Android resource folders. They are
 * normalised exactly once, here, at whatever boundary they enter through.
 */

/**
 * The thirty languages the estate can publish, in the order `@hex-pro/i18n` declares them.
 *
 * The first seven are the ones every product shipped in first. The fourteen after them
 * are the secondary set and the last nine the tertiary set, so the order is the order
 * they were added in and a manifest compiled before the later ones existed lists its
 * languages exactly as it always did.
 *
 * Being in this list means the package has the language's strings, direction and plural
 * rules. It does not mean anybody publishes it: a project declares its own subset in
 * `i18n.locales`, and a website declares the languages it serves with the `languages`
 * option of `docsServer`. The consumer sweep parses every config beside this checkout
 * against the schemas derived from this list.
 */
export const LOCALES = [
	'en',
	'zh',
	'ar',
	'es',
	'ja',
	'fr',
	'pt-BR',
	'de',
	'ko',
	'zh-Hant',
	'it',
	'nl',
	'pl',
	'tr',
	'hi',
	'id',
	'vi',
	'th',
	'bn',
	'ur',
	'ms',
	'sv',
	'nb',
	'da',
	'fi',
	'he',
	'cs',
	'ro',
	'el',
	'uk',
] as const;

export type Locale = (typeof LOCALES)[number];

/**
 * Documentation is authored in English and translated outward. Translation
 * staleness is defined against this locale and nothing else.
 */
export const SOURCE_LOCALE: Locale = 'en';

/** Right-to-left languages: Arabic, Urdu and Hebrew. */
export const RTL_LOCALES = ['ar', 'ur', 'he'] as const satisfies readonly Locale[];

export type Direction = 'ltr' | 'rtl';

const RTL_SET: ReadonlySet<string> = new Set<string>(RTL_LOCALES);
const LOCALE_SET: ReadonlySet<string> = new Set<string>(LOCALES);

/**
 * Lower-cased spellings that mean one of ours. Keys are the result of
 * `canonicalise()`, so they are already lower case with hyphens.
 *
 * Deliberately narrow: only codes that genuinely appear in the estate. `zh-Hans` is
 * how `app/HexNFC/Localizable.xcstrings` spells Chinese, `pt_BR` is how Xcode and
 * Android resource paths spell Portuguese, and `pt-br` is what a lower-cased URL
 * carries. `iw` and `in` are what Android still calls Hebrew and Indonesian, `no` is
 * what the App Store calls Norwegian Bokmål, and Google Play names Traditional Chinese
 * by the places that read it.
 *
 * Traditional Chinese is one variant for Taiwan, Hong Kong and Macau, so all three
 * places resolve to it. None of them ever resolves to `zh`, which is Simplified.
 *
 * Regional variants we do not publish are not aliased. `pt-PT` folding to `pt-BR`
 * would be the same silent substitution as `zh-Hant` folding to `zh`: plausible,
 * undetectable downstream, and wrong for the reader. A route that wants to offer
 * the nearest published language can do that itself, where the decision is visible.
 */
const ALIASES: Readonly<Record<string, Locale>> = {
	'zh-hans': 'zh',
	'pt-br': 'pt-BR',
	'zh-tw': 'zh-Hant',
	'zh-hk': 'zh-Hant',
	'zh-mo': 'zh-Hant',
	'zh-hant-tw': 'zh-Hant',
	'zh-hant-hk': 'zh-Hant',
	'zh-hant-mo': 'zh-Hant',
	iw: 'he',
	in: 'id',
	no: 'nb',
};

export type LocaleRejection =
	/** A real language tag for a language this estate does not publish. */
	| 'unsupported-language'
	/** A real tag for a variant close to a language we publish, which is not that language. */
	| 'wrong-variant'
	/** Not a language tag at all. */
	| 'not-a-language-tag';

export type LocaleMatch =
	| { readonly ok: true; readonly locale: Locale; readonly canonical: boolean }
	| {
			readonly ok: false;
			readonly input: string;
			readonly reason: LocaleRejection;
			readonly message: string;
	  };

/**
 * Codes we refuse by name, with the reason, rather than letting them fall through
 * to a generic "unknown locale".
 *
 * Each is a code somebody could plausibly put on a directory believing it is close
 * enough. European Portuguese and Nynorsk are written differently from the Portuguese
 * and the Norwegian this estate publishes, and folding either would serve the wrong
 * words with nothing downstream to notice: the page would render, the locale would
 * validate, and only a reader would know. Filipino was planned and then dropped, so a
 * directory for it is a leftover rather than a language.
 */
const REFUSED: Readonly<Record<string, { reason: LocaleRejection; message: string }>> = {
	'pt-pt': {
		reason: 'wrong-variant',
		message:
			'European Portuguese is not published. Do not fold it into "pt-BR": that would serve Brazilian text to readers in Portugal with nothing to flag it.',
	},
	nn: {
		reason: 'wrong-variant',
		message:
			'Norwegian Nynorsk is not published. Do not fold it into "nb": Bokmål and Nynorsk are two written languages.',
	},
	fil: {
		reason: 'unsupported-language',
		message:
			'Filipino is not a published language. Remove the directory, or add "fil" to LOCALES with its strings first.',
	},
};

/** A BCP 47 subtag sequence, loosely: the shape a tag has, not whether it exists. */
const TAG_SHAPE = /^[a-z]{2,8}(?:-[a-z0-9]{2,8})*$/;

/**
 * Case-folds and normalises separators without deciding anything. Xcode writes
 * `pt_BR`, URLs arrive lower cased, front matter arrives however it was typed.
 */
function canonicalise(input: string): string {
	return input.trim().replaceAll('_', '-').toLowerCase();
}

/** Narrowing guard for values that are already claimed to be locales. */
export function isLocale(value: unknown): value is Locale {
	return typeof value === 'string' && LOCALE_SET.has(value);
}

/**
 * The one place a locale string becomes a `Locale`.
 *
 * `canonical` is true when the input was already spelled the way we spell it, which
 * is what lets a URL route answer "this needs a 301" without a second comparison.
 */
export function matchLocale(input: string): LocaleMatch {
	if (isLocale(input)) return { ok: true, locale: input, canonical: true };

	const folded = canonicalise(input);

	const refused = REFUSED[folded];
	if (refused) {
		return { ok: false, input, reason: refused.reason, message: refused.message };
	}

	const aliased = ALIASES[folded];
	if (aliased) return { ok: true, locale: aliased, canonical: false };

	for (const locale of LOCALES) {
		if (locale.toLowerCase() === folded) return { ok: true, locale, canonical: false };
	}

	if (!TAG_SHAPE.test(folded)) {
		return {
			ok: false,
			input,
			reason: 'not-a-language-tag',
			message: `"${input}" is not a language tag. Expected one of: ${LOCALES.join(', ')}.`,
		};
	}

	return {
		ok: false,
		input,
		reason: 'unsupported-language',
		message: `"${input}" is not a published language. Expected one of: ${LOCALES.join(', ')}.`,
	};
}

/** `matchLocale` for callers that only care whether it resolved. */
export function normaliseLocale(input: string): Locale | undefined {
	const match = matchLocale(input);
	return match.ok ? match.locale : undefined;
}

/**
 * `matchLocale` for callers on a path where an unknown locale is a bug rather than
 * user input. `context` becomes the first half of the message, so the thrower says
 * where the bad code came from and the matcher says what was wrong with it.
 */
export function requireLocale(input: string, context: string): Locale {
	const match = matchLocale(input);
	if (match.ok) return match.locale;
	throw new Error(`${context}: ${match.message}`);
}

export function directionOf(locale: Locale): Direction {
	return RTL_SET.has(locale) ? 'rtl' : 'ltr';
}

/**
 * Sorts locales into the canonical order regardless of how a caller collected them,
 * so a manifest built from a `readdir` and one built from a config produce byte
 * identical JSON. Re-running a publish on the same commit has to write the same
 * bytes, and directory order is not stable across filesystems.
 */
export function sortLocales(input: Iterable<Locale>): Locale[] {
	const present = new Set(input);
	return LOCALES.filter((locale) => present.has(locale));
}
