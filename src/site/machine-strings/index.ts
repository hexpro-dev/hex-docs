/**
 * Every language's machine text, keyed by locale, and the one accessor `site/machine.ts` uses.
 *
 * `types.ts` says what these lines are and why they are not in `ShellStrings`.
 */

import type { Locale } from '../../contracts/locales.js';
import { ar } from './locales/ar.js';
import { bn } from './locales/bn.js';
import { cs } from './locales/cs.js';
import { da } from './locales/da.js';
import { de } from './locales/de.js';
import { el } from './locales/el.js';
import { en } from './locales/en.js';
import { es } from './locales/es.js';
import { fi } from './locales/fi.js';
import { fr } from './locales/fr.js';
import { he } from './locales/he.js';
import { hi } from './locales/hi.js';
import { id } from './locales/id.js';
import { it } from './locales/it.js';
import { ja } from './locales/ja.js';
import { ko } from './locales/ko.js';
import { ms } from './locales/ms.js';
import { nb } from './locales/nb.js';
import { nl } from './locales/nl.js';
import { pl } from './locales/pl.js';
import { ptBR } from './locales/pt-BR.js';
import { ro } from './locales/ro.js';
import { sv } from './locales/sv.js';
import { th } from './locales/th.js';
import { tr } from './locales/tr.js';
import { uk } from './locales/uk.js';
import { ur } from './locales/ur.js';
import { vi } from './locales/vi.js';
import { zh } from './locales/zh.js';
import { zhHant } from './locales/zh-Hant.js';
import type { MachineStrings } from './types.js';

export type { MachineStrings } from './types.js';

export const MACHINE_STRINGS: Record<Locale, MachineStrings> = {
	en,
	zh,
	ar,
	es,
	ja,
	fr,
	'pt-BR': ptBR,
	de,
	ko,
	'zh-Hant': zhHant,
	it,
	nl,
	pl,
	tr,
	hi,
	id,
	vi,
	th,
	bn,
	ur,
	ms,
	sv,
	nb,
	da,
	fi,
	he,
	cs,
	ro,
	el,
	uk,
};

/** One language's lines. Total: every locale carries every entry. */
export function machineStrings(locale: Locale): MachineStrings {
	return MACHINE_STRINGS[locale];
}
