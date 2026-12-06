/** Every language has every key, with the same {placeholders} as English. Run: pnpm --filter @tcg/mobile i18n:check */
import { de } from '../src/i18n/de';
import { en } from '../src/i18n/en';
import { es } from '../src/i18n/es';
import { fr } from '../src/i18n/fr';
import { hu } from '../src/i18n/hu';
import { it } from '../src/i18n/it';
import { nl } from '../src/i18n/nl';
import { pl } from '../src/i18n/pl';
import { pt } from '../src/i18n/pt';
import { cs } from '../src/i18n/cs';
import { sk } from '../src/i18n/sk';
import { ro } from '../src/i18n/ro';
import { sv } from '../src/i18n/sv';
import { da } from '../src/i18n/da';
import { fi } from '../src/i18n/fi';
import { nb } from '../src/i18n/nb';
import { el } from '../src/i18n/el';
import { hr } from '../src/i18n/hr';
import { sl } from '../src/i18n/sl';
import { bg } from '../src/i18n/bg';
import { lt } from '../src/i18n/lt';
import { lv } from '../src/i18n/lv';
import { et } from '../src/i18n/et';

type Node = string | { [k: string]: Node };
const leaves = (n: Node, p = ''): [string, string][] =>
  typeof n === 'string' ? [[p, n]] : Object.entries(n).flatMap(([k, v]) => leaves(v, p ? `${p}.${k}` : k));
const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
// extra plural forms some languages need (Polish few/many) are fine
const extraPlural = (k: string) => /\.(zero|two|few|many)$/.test(k);

const base = new Map(leaves(en as Node));
let problems = 0;
for (const [code, dict] of Object.entries({ hu, de, fr, it, es, nl, pl, pt, cs, sk, ro, sv, da, fi, nb, el, hr, sl, bg, lt, lv, et })) {
  const got = new Map(leaves(dict as Node));
  for (const [k, v] of base) {
    const g = got.get(k);
    if (g == null) { console.log(`${code}: missing ${k}`); problems++; continue; }
    if (vars(g) !== vars(v)) { console.log(`${code}: ${k} has {${vars(g)}}, English has {${vars(v)}}`); problems++; }
  }
  for (const [k, g] of got) {
    if (base.has(k)) continue;
    if (!extraPlural(k)) { console.log(`${code}: unknown key ${k}`); problems++; continue; }
    const other = base.get(k.replace(/\.\w+$/, '.other'))!;
    if (vars(g) !== vars(other)) { console.log(`${code}: ${k} has {${vars(g)}}, English has {${vars(other)}}`); problems++; }
  }
}
console.log(problems ? `${problems} problem(s)` : 'all translations complete');
process.exit(problems ? 1 : 0);
