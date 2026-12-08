/**
 * Sealed products: which ones the catalog carries, and reading marketplace titles for them.
 * Pure functions; the caller loads sets and products from the database.
 */
import { titleForRules, titleLanguage, type ListingLanguage } from './listing-filter.js';
import { normalizeName } from './text.js';

export type ProductKind = 'booster_box' | 'etb' | 'booster_bundle' | 'booster_pack';
export const PRODUCT_KINDS: ProductKind[] = ['booster_box', 'etb', 'booster_bundle', 'booster_pack'];

export const PRODUCT_KIND_NAME: Record<ProductKind, string> = {
  booster_box: 'Booster Box',
  etb: 'Elite Trainer Box',
  booster_bundle: 'Booster Bundle',
  booster_pack: 'Booster Pack',
};

/** Boxed products: stable prices and enough listings for a hot deal. A single pack is too noisy (weighed, searched packs). */
export const BOXED_KINDS: ProductKind[] = ['booster_box', 'etb', 'booster_bundle'];

/**
 * Products a set is sold as, from its catalog code (TCGdex ids). Main sets come in booster boxes;
 * special sets (codes with a dot, e.g. 'sv08.5') do not. Booster bundles exist since Sword & Shield.
 * Sub-sets (trainer gallery, shiny vault, classic collection), promos and energy have no products.
 */
export function sealedKindsForSet(code: string): ProductKind[] {
  const c = code.toLowerCase();
  if (/(tg|gg|sv|cc)$/.test(c) || /p$/.test(c) || ['sve', 'mee', 'mfb', 'sma', 'det1', 'fut2020', '30th-c'].includes(c)) return [];
  const era = /^(sm|swsh|sv|me)/.exec(c)?.[1] ?? (c === 'cel25' ? 'swsh' : c === '30th' ? 'me' : null);
  if (!era) return [];
  const bundles = era !== 'sm';
  if (c === 'sm115') return ['etb', 'booster_pack']; // Hidden Fates: no booster box
  if (/^(sm|swsh|sv|me)\d+$/.test(c)) return ['booster_box', 'etb', ...(bundles ? ['booster_bundle' as const] : []), 'booster_pack'];
  if (c === 'sm3.5') return ['booster_pack'];
  return ['etb', ...(bundles ? ['booster_bundle' as const] : []), 'booster_pack'];
}

export const productName = (setName: string, kind: ProductKind) => `${setName} ${PRODUCT_KIND_NAME[kind]}`;

/** eBay keywords for a product, e.g. "pokemon Prismatic Evolutions elite trainer box". */
export const productQuery = (setName: string, kind: ProductKind) => `pokemon ${setName} ${PRODUCT_KIND_NAME[kind].toLowerCase()}`;

/** eBay keeps packs and boxes in different categories. */
export const sealedCategory = (kind: ProductKind): 'packs' | 'boxes' => (kind === 'booster_pack' ? 'packs' : 'boxes');

export type SealedExclusion =
  | 'case'        // several boxes in one listing
  | 'lot'         // several of the product
  | 'decoy'       // empty box, opened, wrapper, art card, repack ...
  | 'other_product' // tins, blisters, collection boxes, build & battle ...
  | 'variant'     // Pokémon Center exclusive ETB: another product at another price
  | 'unknown_kind';

export interface SealedClassification {
  kind: ProductKind | null;
  exclusion: SealedExclusion | null;
  language: ListingLanguage;
}

const DECOY = /\b(EMPTY|BOX ONLY|NO (CARDS|PACKS|BOOSTERS)|OPENED|UNSEALED|RESEALED|WRAPPERS?|PACK ART|ART CARDS?|DISPLAY ONLY|DIVIDERS?|INSERTS?|SLEEVES ONLY|DICE ONLY|PROMO ONLY|CODE CARDS?|PIN ONLY|REPACK|MYSTERY|GRAB BAG|CUSTOM|PROXY|FAKE|REPLICA|DAMAGED BOX ONLY|ACRYLIC|CASE FOR|PROTECTOR|MAGNETIC|STORAGE|DISPLAY CASE|LEER|VIDE|WEIGHED|SEARCHED|HEAVY PACK|LOOSE|OPEN(ED)? BOX|NO (SHRINK|SEAL|FOIL|WRAP)|WITHOUT (SHRINK|SEAL|FOIL|WRAP)\w*|UNSHRINK\w*|NOT SEALED|PACKS? REMOVED|INCOMPLETE|PARTIAL|GE(Ö|OE)FFNET|OHNE (FOLIE|SIEGEL)|OUVERT|APERT[OA]|ABIERT[OA])\b/;
const OTHER = /\b(TIN|MINI TIN|BLISTER|CHECKLANE|COLLECTION BOX|PREMIUM COLLECTION|SPECIAL COLLECTION|ULTRA PREMIUM|UPC|BUILD (&|AND) BATTLE|PRERELEASE|POSTER COLLECTION|BINDER COLLECTION|SURPRISE BOX|TECH STICKER|BATTLE DECK|THEME DECK|TRAINER KIT|GIFT BOX|ADVENT|SPINNER)\b/;
const CASE = /\b(CASE|SEALED CASE|MASTER CASE|DISPLAY CASE OF)\b/;
// "2x ETB" is two products; "6x booster packs" describes what is inside one
const LOT = /\b(LOT|BULK|BUNDLE OF \d+ (BOXES|ETBS)|([2-9]|1\d|20) (ETBS|BOXES|BOOSTER BOXES|ELITE TRAINER BOXES|BUNDLES|BOOSTER BUNDLES))\b|\b([2-9]|1\d|20) ?X\b(?! ?(SEALED )?(BOOSTER )?PACKS?\b)|\bX ?([2-9]|1\d)\b(?! ?(SEALED )?(BOOSTER )?PACKS?\b)/;

function kindOf(t: string): ProductKind | null {
  if (/\b(ELITE TRAINER BOX|ETB)\b/.test(t)) return 'etb';
  if (/\bBOOSTER BUNDLE\b|\b6 ?(BOOSTER )?PACK BUNDLE\b|\bBUNDLE (OF )?6 (BOOSTER )?PACKS\b/.test(t)) return 'booster_bundle';
  if (/\b(BOOSTER BOX|BOOSTER DISPLAY|DISPLAY BOX|36 (BOOSTER )?PACKS? BOX)\b/.test(t)) return 'booster_box';
  if (/\b(BOOSTER PACK|BOOSTER|PACK)\b/.test(t)) return 'booster_pack';
  return null;
}

export function classifySealed(title: string): SealedClassification {
  const t = titleForRules(title);
  const language = titleLanguage(t, title);
  const kind = kindOf(t);
  let exclusion: SealedExclusion | null = null;
  if (DECOY.test(t)) exclusion = 'decoy';
  else if (kind !== 'etb' && OTHER.test(t)) exclusion = 'other_product';
  else if (kind === 'etb' && /\b(POKEMON CENTER|POKÉMON CENTER|PC ETB|PC EXCLUSIVE|PLUS)\b/.test(t)) exclusion = 'variant';
  else if (CASE.test(t)) exclusion = 'case';
  else if (LOT.test(t)) exclusion = 'lot';
  else if (kind === 'booster_pack' && /\b([2-9]|\d{2,}) (SEALED )?(BOOSTER )?PACKS\b/.test(t)) exclusion = 'lot';
  else if (!kind) exclusion = 'unknown_kind';
  return { kind, exclusion, language };
}

/** What the sealed matcher needs to know about a product. */
export interface SealedCandidate {
  id: string;
  kind: ProductKind;
  setName: string;
  /** The set's name is also its series' name ("Scarlet & Violet"): titles use it for the era too */
  seriesBase?: boolean;
}

const setPattern = (name: string) => {
  const n = normalizeName(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ & /g, ' (?:&|and) ');
  return new RegExp(`(?:^|[^a-z0-9])${n}(?![a-z0-9])`);
};

/**
 * The product a title is for: same kind, and the title names the product's set.
 * A title naming two specific sets is a bundle of two products, not one.
 */
export function matchSealed(title: string, kind: ProductKind, candidates: SealedCandidate[]): { candidate: SealedCandidate | null; confidence: number } {
  const t = normalizeName(title).replace(/pokémon/g, 'pokemon');
  const named = candidates.filter((c) => c.kind === kind && setPattern(c.setName).test(t));
  const specific = named.filter((c) => !c.seriesBase);
  const pool = specific.length ? specific : named;
  // drop names contained in a longer named one ("Celebration" inside "30th Celebration")
  const top = pool.filter((c) => !pool.some((o) => o !== c && o.setName.length > c.setName.length && normalizeName(o.setName).includes(normalizeName(c.setName))));
  if (top.length !== 1) return { candidate: null, confidence: top.length ? 0.4 : 0 };
  return { candidate: top[0]!, confidence: 0.95 };
}
