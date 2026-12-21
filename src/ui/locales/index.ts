/**
 * Every language's shell strings, keyed by locale.
 *
 * For the server and the toolchain only. `shell.ts` says why the renderer must not reach it.
 */

import type { Locale } from '../../contracts/locales.js';
import type { ShellStrings } from '../shell.js';
import { ar } from './ar.js';
import { bn } from './bn.js';
import { cs } from './cs.js';
import { da } from './da.js';
import { de } from './de.js';
import { el } from './el.js';
import { en } from './en.js';
import { es } from './es.js';
import { fi } from './fi.js';
import { fr } from './fr.js';
import { he } from './he.js';
import { hi } from './hi.js';
import { id } from './id.js';
import { it } from './it.js';
import { ja } from './ja.js';
import { ko } from './ko.js';
import { ms } from './ms.js';
import { nb } from './nb.js';
import { nl } from './nl.js';
import { pl } from './pl.js';
import { ptBR } from './pt-BR.js';
import { ro } from './ro.js';
import { sv } from './sv.js';
import { th } from './th.js';
import { tr } from './tr.js';
import { uk } from './uk.js';
import { ur } from './ur.js';
import { vi } from './vi.js';
import { zh } from './zh.js';
import { zhHant } from './zh-Hant.js';

export const SHELLS: Record<Locale, ShellStrings> = {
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
