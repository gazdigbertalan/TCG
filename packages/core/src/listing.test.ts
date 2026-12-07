import { describe, expect, it } from 'vitest';
import { classifyListing } from './listing-filter.js';
import { extractNumbers, matchListing, titleSetNames, type MatchCandidate } from './matcher.js';

describe('classifyListing', () => {
  it.each([
    ['Charizard 4/102 Base Set PSA 9', null],
    ['Pikachu 025/165 151 Reverse Holo NM', null],
    ['Pokemon card lot of 50 Holo Rare included', 'lot'],
    ['Pokemon 151 Booster Pack Sealed English', 'sealed'],
    ['Scarlet Violet 151 Elite Trainer Box ETB', 'sealed'],
    ['Charizard Base Set 4/102 PROXY custom art', 'fake'],
    ['Charizard Gold Metal Card', 'fake'],
    ['Pokemon 151 You Pick Your Card Holo Reverse', 'pick_your_card'],
    ['PSA 10 Charizard EMPTY SLAB', 'empty_slab'],
    ['Pokemon TCG Live Code Card 151', 'digital'],
    ['Ultra Pro Sleeves Pikachu 65ct', 'accessory'],
    ['Charizard ex 199/165 SIR + 3 bonus cards bundle', 'lot'],
  ])('%s → %s', (title, exclusion) => {
    expect(classifyListing(title).exclusion).toBe(exclusion);
  });

  it('detects language', () => {
    expect(classifyListing('Pikachu 025/165 Japanese 151 PSA 10').language).toBe('ja');
    expect(classifyListing('Glurak 4/102 Base Set Deutsch').language).toBe('de');
    expect(classifyListing('Mew ex Korean 151').language).toBe('ko');
    expect(classifyListing('Charizard 4/102 English Japanese-art promo').language).toBe('en');
    expect(classifyListing('Charizard 4/102').language).toBe('en');
  });
});

describe('extractNumbers', () => {
  it('finds slash and hash numbers', () => {
    expect(extractNumbers('Charizard 4/102 Base').pairs).toEqual([{ number: '4', total: 102 }]);
    expect(extractNumbers('Pikachu 025/165').pairs).toEqual([{ number: '25', total: 165 }]);
    expect(extractNumbers('Umbreon VMAX TG23/TG30').pairs).toEqual([{ number: 'tg23', total: null }]);
    expect(extractNumbers('Pikachu #58 Base').hashed).toContain('58');
    expect(extractNumbers('Pikachu Van Gogh SVP085').hashed).toContain('svp85');
  });
});

const C = (id: string, name: string, num: string, setName: string, total: number | null): MatchCandidate =>
  ({ id, name, numberNormalized: num, setName, setOfficialCount: total });

const charizards = [
  C('base1-4', 'Charizard', '4', 'Base Set', 102),
  C('base2-4', 'Charizard', '4', 'Base Set 2', 130),
  C('cg-4', 'Charizard δ', '4', 'Crystal Guardians', 100),
  C('dark-4', 'Dark Charizard', '4', 'Team Rocket', 82),
  C('mew-6', 'Charizard ex', '6', '151', 165),
  C('mew-199', 'Charizard ex', '199', '151', 165),
];

describe('matchListing', () => {
  it('matches by number + set size', () => {
    const r = matchListing('1999 Pokemon Base Set Charizard 4/102 Holo PSA 9', charizards);
    expect(r.candidate?.id).toBe('base1-4');
    expect(r.confidence).toBeGreaterThanOrEqual(0.9);
  });

  it('uses the set size to separate reprints', () => {
    expect(matchListing('Charizard 4/130 Base Set 2 Holo', charizards).candidate?.id).toBe('base2-4');
  });

  it('matches secret rares (number above set size)', () => {
    const r = matchListing('Charizard ex 199/165 SIR Pokemon 151 PSA 10', charizards);
    expect(r.candidate?.id).toBe('mew-199');
    expect(r.confidence).toBeGreaterThanOrEqual(0.9);
  });

  it('is unsure without a number', () => {
    const r = matchListing('Charizard Holo PSA 8 vintage', charizards);
    expect(r.confidence).toBeLessThanOrEqual(0.5);
  });

  it('rejects a listing for a different card number', () => {
    const r = matchListing('Charizard 11/108 Evolutions Holo', [charizards[0]!]);
    expect(r.confidence).toBeLessThan(0.5);
  });

  it('does not match when the name is missing', () => {
    expect(matchListing('Blastoise 2/102 Base Set', charizards).candidate).toBeNull();
  });

  it('puts Classic Collection reprints on the reprint card, never on the original', () => {
    const withReprints = [
      ...charizards,
      C('cel25cc-CC002', 'Charizard', 'cc2', 'Celebrations Classic Collection', 25),
      C('30th-c-001', 'Charizard', '1', '30th Classic Collection', 30),
    ];
    for (const t of [
      'Pokemon Charizard Celebrations Classic Coll.-Base Set Holo #4 PSA 9',
      'PSA 9 Charizard 4/102 Pokemon Celebrations Classic Collection Holo',
      'Charizard 4/102 Base Set Celebrations 25th Anniversary PSA 10',
    ]) {
      const r = matchListing(t, withReprints);
      expect(r.candidate?.id).toBe('cel25cc-CC002');
      expect(r.confidence).toBeGreaterThanOrEqual(0.85);
    }
    expect(matchListing('Charizard 4/102 30th Classic Collection PSA 10', withReprints).candidate?.id).toBe('30th-c-001');
    // the original stays the original
    expect(matchListing('1999 Pokemon Base Set Charizard 4/102 Holo PSA 9', withReprints).candidate?.id).toBe('base1-4');
    // the catalog may lack the reprint: then no match rather than the original
    expect(matchListing('PSA 9 Charizard 4/102 Celebrations Classic Collection', charizards).candidate?.id).not.toBe('base1-4');
  });
});

describe('live eBay title formats (measurement 2026-12)', () => {
  const live: MatchCandidate[] = [
    { id: 'cc-1', name: 'Charizard', numberNormalized: '1', setName: '30th Classic Collection', setOfficialCount: 30 },
    { id: 'pbl-114', name: 'Mega Zeraora ex', numberNormalized: '114', setName: 'Pitch Black', setOfficialCount: 84, ptcgoCode: 'PBL' },
    { id: 'dr-114', name: 'Eevee', numberNormalized: '114', setName: 'Delta Reign', setOfficialCount: 103 },
    { id: 'dr-137', name: 'Mega Golurk ex', numberNormalized: '137', setName: 'Delta Reign', setOfficialCount: 103 },
  ];

  it('reads numbers in brackets, before dashes and next to emoji', () => {
    expect(matchListing('Mega Zeraora ex Holofoil [PBL - 114/084]NM', live).candidate?.id).toBe('pbl-114');
    expect(matchListing('Pokemon- Eevee - 114/103- Delta Reign Illustration Rare', live).confidence).toBeGreaterThanOrEqual(0.85);
    expect(matchListing('Mega Golurk ex 137/103🔥SIR🔥Delta Reign Pokemon Holo ENG', live).confidence).toBeGreaterThanOrEqual(0.85);
  });

  it('does not take "Charizard V" for the card "Charizard"', () => {
    const r = matchListing('Charizard V 001/030 MINT/NM Pokemon Cards Deck Promo 2', live);
    expect(r.confidence).toBeLessThan(0.85);
  });

  it('knows language names as German/French/Italian sellers write them', () => {
    expect(classifyListing('Charizard V 001/030 s0 Rayquaza Special Deck MINT HOLO/JAPANISCH').language).toBe('ja');
    expect(classifyListing('Pikachu carte Pokémon japonais').language).toBe('ja');
    expect(classifyListing('Sylveon ex 153/128 Full Art Englisch').language).toBe('en');
    expect(classifyListing('Mew ex 151/128 carta italiana inglese').language).toBe('en');
  });
});

describe('titles that name another set', () => {
  const gengar: MatchCandidate[] = [{ id: '30c-154', name: 'Gengar ex', numberNormalized: '154', setName: '30th Celebration', setOfficialCount: 128 }];
  const setNames = titleSetNames(['30th Celebration', 'Temporal Forces', 'Celebrations', 'Mega Evolution', 'Scarlet & Violet', '151', 'Pitch Black']);

  it('skips series names and number-only names', () => {
    expect(setNames).toEqual(['30th celebration', 'temporal forces', 'celebrations', 'pitch black']);
  });

  it('distrusts a title that names another set', () => {
    expect(matchListing('Pokémon TCG Gengar ex 154/128 Temporal Forces Ultra Rare Full Art Holo EN HP280', gengar, { setNames }).confidence).toBeLessThan(0.85);
  });

  it('still matches its own set, and the era name alone', () => {
    expect(matchListing('Gengar ex 154/128 Special Illustration Rare 30th Celebration', gengar, { setNames }).confidence).toBeGreaterThanOrEqual(0.85);
    expect(matchListing('Gengar ex 154/128 SIR Mega Evolution 30th Celebration TAG 10', gengar, { setNames }).confidence).toBeGreaterThanOrEqual(0.85);
    expect(matchListing('Gengar ex 154/128 SIR Mega Evolution Card', gengar, { setNames }).confidence).toBeGreaterThanOrEqual(0.85);
  });
});

describe('grouping audit 2026-12-06 (live eBay titles)', () => {
  it.each([
    ['Vintage Pokemon TCG Lugia 9/111 Neo Genesis Novelty Keychain', 'fake'],
    ['Lugia Neo Genesis 9/111 Pokemon Magnetic 🧲 Extended Art Case', 'accessory'],
    ['Pokemon TCG Extended Art Acryl Case Karte Lugia Holo Rare 9/111 Neo Genesis', 'accessory'],
    ['Umbreon VMAX 215/203 Pokemon Extended Artwork For PSA CGC BGS TAG RAW', 'accessory'],
    ['Pokemon Umbreon Vmax 215/203 095 PSA TAG GRADED Extended Artwork Framed Display', 'accessory'],
    ['Charizard ex MEW 199/165 CREDIT CARD SKIN', 'accessory'],
    ['The Pokemon Company Charizard ex 199/165 SV 151 Special Kreditkartenhülle', 'accessory'],
    ['Charizard 4/102 Pokemon Pokémon Karte Golden Kühlschrankmagnet 50x70mm Base Set WOTC', 'accessory'],
    ['Pokemon Trading Card - 25th Celebrations - Charizard & Pikachu Pin', 'accessory'],
    ['Charizard EX 199/165 SV: 151 Art Insert for PSA / Graded Guard No Card', 'accessory'],
    ['LESEN Pokemon Umbreon Vmax 215/203 weiche warme Plüschdecke 50x60', 'accessory'],
    ['Pokemon Charizard 4/102 Solid Metal Trading Card - Gold (A333)', 'fake'],
    ['Pokemon Metallkarte Glurak Charizard 4/102 1999 Base Set Goldcard', 'fake'],
    ['Charizard 4/102 Base Set Gold Card English Pokémon', 'fake'],
    ['Charizard Ex 199/165 Pokemon Premium Gold Metall Karte Sammlerstück', 'fake'],
    ['Wizards of the Coast Blastoise 2/102 Base Set Rare Alt Art Wood EN 1999', 'fake'],
    ['Mehrschichtige 3D Glurak (4/102 = Charizard) Pokemon Karte', 'fake'],
    ['Pokémon Company Charizard 11/108 XY Evolutions Full Art NON-TCG', 'fake'],
    ['Pokémon MystoKai Mystery Pack - WOTC Charizard 4/102 Base Set - BESCHREIBUNG LESEN', 'lot'],
    ['Shadowless Blastoise Line 2/102, 42/102, 63/102 WOTC 1999 Holo Pokémon Cards', 'lot'],
    ['Pokemon - Charizard 4/102 / Charmeleon 24/102/ Charmander 69/130 1st Edition...', 'lot'],
    ['3x Pikachu (Reverse Cosmos Holo) (Costco Exclusive) 025/165 W/Swirl Pokemon NM', 'lot'],
    // kept: the real card, and the real card sold with a display case
    ['Mega Gengar ex 284/217 TAG 10 Gem Mint Pokemon Ascended SIR 2026 Art/Case Incl.', null],
    ['2026 Pokémon Mega Gengar ex 284/217 SIR Ascended Heroes TAG 10 w/ Art Case', null],
    ['Mega Charizard Y ex 294/217 Me Ascended Heroes Holo PSA 9 GOLD CARD', null],
    ['Pikachu 025/165 Scarlet Violet 151 PSA 9 MINT', null],
    ['Pikachu - 025/165 - Pokemon 151 Reverse Cosmos Holo Rare Card NM', null],
    ['Special Metal Energy 95/105 Holo', null],
  ])('%s → %s', (title, exclusion) => {
    expect(classifyListing(title).exclusion).toBe(exclusion);
  });

  it.each([
    ['Lugia 9/111 Neo Genesis ITA - Pokemon TCG Italiana - Vintage Holo', 'it'],
    ['Lugia neo genesis 9/111 holo ita unlimited raw', 'it'],
    ['Pokémon Eevee 074/131 Prismatic Evolutions IT', 'it'],
    ['Pokemon Umbreon VMAX 215/203 Ethereal Evolutions GRAAD 8.5 2021 Card', 'it'],
    ['2023 Pokemon Mew DE Charizard ex Special Illustration Rare #199 PSA 9', 'de'],
    ['PSA 8 Lugia DE 186/195 Silver Stormwind', 'de'],
    ['Mega-Glurak X EX 125/094 PFL DE Special Illustration Rare PSA 9', 'de'],
    ['Lugia 9/111 Neo Genesis Pokémon Karte Fr', 'fr'],
    ['Pokemon Pikachu 025/165 ReverseEV3.5 151 FR', 'fr'],
    ['Pokemon Card Noctali VMAX 215/203 Celestial Evolution FR Alt / Negotiable', 'fr'],
    ['Umbreon VMAX 215/203 Spain Ilus KEIICHIRO ITO 2021 PS 310', 'es'],
    ['Charizard 4/102 Base Set Holo (Niederländisch)', 'nl'],
    ['PSA 10 Pikachu C Monster Ball Mirror SV2a 025/165 Pokemon Card 151', 'ja'],
    ['PSA 9 Pikachu Pokemon Card Japonés 025/165 C Holo 151 Master Ball Mirror LM42', 'ja'],
    ['Pokemon TCG Ascended Heroes Pikachu ex SIR 276/217 PT', 'pt'],
    // English stays English
    ['Pokemon Glurak Charizard 11/108 PSA 8 EN XY Evolutions Holo Arita 2016', 'en'],
    ['2016 POKEMON XY EVOLUTIONS #11 CHARIZARD-HOLO PSA 8 GET IT NOW', 'en'],
    ['Pokemon Card Pikachu Scarlet & Violet 151 Reverse Holo 025/165 Near Mint', 'en'],
    ['Pikachu 025/165 Pokemon Holiday Snowflake Stamped Promo / Sealed', 'en'],
  ])('language of %s → %s', (title, lang) => {
    expect(classifyListing(title).language).toBe(lang);
  });

  const R = (id: string, name: string, num: string, setName: string, total: number | null, releaseYear: number, ptcgoCode?: string): MatchCandidate =>
    ({ id, name, numberNormalized: num, setName, setOfficialCount: total, releaseYear, ptcgoCode });
  const cands = [
    R('base1-4', 'Charizard', '4', 'Base Set', 102, 1999),
    R('base1-2', 'Blastoise', '2', 'Base Set', 102, 1999),
    R('base1-15', 'Venusaur', '15', 'Base Set', 102, 1999),
    R('cel25cc-CC002', 'Charizard', 'cc2', 'Celebrations Classic Collection', 25, 2021),
    R('30th-c-001', 'Charizard', '1', '30th Classic Collection', 30, 2026),
    R('cel25-swsh133', "Lance's Charizard V", 'swsh133', 'SWSH Black Star Promos', null, 2020),
    R('evo-11', 'Charizard', '11', 'Evolutions', 108, 2016),
    R('mew-199', 'Charizard ex', '199', '151', 165, 2023, 'MEW'),
    R('pfl-125', 'Mega Charizard X ex', '125', 'Phantasmal Flames', 94, 2025, 'PFL'),
  ];
  const id = (t: string) => {
    const r = matchListing(t, cands);
    return r.confidence >= 0.7 ? r.candidate?.id ?? null : null;
  };

  it('keeps reprints off the original', () => {
    expect(id('Blastoise Holofoil [CCC - 2/102] NM')).toBeNull();
    // "Classic Sammlung" names a Classic Collection but not which one: not the original, not a guess
    expect(id('Pokémon Charizard Holo Rare 4/102 Base Set Classic Sammlung Karte 120 HP')).toBeNull();
    expect(id('Carta Pokémon Blastoise CEL BS 2/102 Gran Fiesta 25th Casi Nueva Holo')).toBeNull();
    expect(id('Pokémon Blastoise Holo 2025 2/102')).toBeNull();
    expect(id('Venusaur 15/102 Base Set Holo / / Pokemon TCG - 2021 / CGC 10 Gem Mint')).toBeNull();
    expect(id('Pokemon TCG Venusaur Base Set 15/102 Holo Rare Stage 2 100 HP EN 1999 25th')).toBeNull();
    expect(id('ACE 10 Charizard Holo 4/102 Classic - 30th Anniversary Pokemon')).not.toBe('base1-4');
    expect(id('1999 Pokemon Base Set Blastoise 2/102 Holo Rare Unlimited WOTC 1999-2000')).toBe('base1-2');
  });

  it('keeps the 2021 and 2026 Classic Collections apart', () => {
    expect(id('Pokemon Karte Charizard 4/102 30th Celebration Classic Sammlung 30C NM/M')).toBe('30th-c-001');
    expect(id('2026 Pokemon 30th Celebration Charizard Holo #4/102 CGC 10 Gem Mint')).not.toBe('cel25cc-CC002');
    expect(id('Charizard 4/102 30th Celebrations Classic Collection fresh pull NM+')).toBe('30th-c-001');
    expect(id('2021 Pokemon Celebrations Classic Collection Charizard Holo Classic PSA 9 #4')).toBe('cel25cc-CC002');
  });

  it('does not put other Charizards on the Classic Collection one', () => {
    expect(id("Lance's Charizard V SWSH133 Black Star Promo Celebrations Pokémon 2021")).not.toBe('cel25cc-CC002');
    expect(id('POKEMON ROCKET\'S ZAPDOS CELEBRATION 15/132 ITA NM NO GOLD STAR SHINING CHARIZARD')).toBeNull();
    expect(id('Charizard MA6 168/130 Base Set Classic 30th Celebration Pokemon TCG Indonesien')).toBeNull();
  });

  it('reads slab-label titles', () => {
    expect(id('2023 POKEMON 151 #199 CHARIZARD EX CGC 10 GEM MINT')).toBe('mew-199');
    expect(id('#1 2025 Pokemon PFL En Special Illustration Rare #125 Mega Charizard Ex PSA 10')).toBe('pfl-125');
  });
});

describe('grouping audit 2026-12-06 17:48 (live eBay titles)', () => {
  it.each([
    ['Pokemon Cards Celebrations Singles - Classic Collection - You Choose - Charizard', 'pick_your_card'],
    ['2021 Pokemon Celebrations Classic Kollektion - Wählen Sie Ihre Karte! Holo V VMAX', 'pick_your_card'],
    ['/102 BASE SET WOTC ~ NON HOLOS ~ EINZELKARTEN SELBER AUSSUCHEN ~ Pokemon Karten', 'pick_your_card'],
    ['Pokémon Celebrations 25th Anniversary Set Cards! Holo Full Art Charizard Card NM', 'pick_your_card'],
    ['Charizard 120hp Gold Pokemon Card 4/102', 'fake'],
    ['Pokemon Charizard 4/102 Solid MetalPTrading Card - Gold - 1st Edition PokémonPok', 'fake'],
    ['Lugia V Alternative 186/195 Silbersturm - Vitrine', 'accessory'],
    ['#290 MEGA DRAGONITE EX SIR & #271 MEGA DRAGONITE EX MAR PSA 10 SEQUENTIAL SET', 'lot'],
    ['Charzard EX 151 Full Art 199/165 Ultra Rare Sir 1-100! *Read!!!', 'lot'],
    ['POKEMON TCG EXTENDED ART CASE CHARIZARD HOLO RARE 11/108 XY - Evolutions EVO CCG', 'accessory'],
    ['Pokemon TCG Extended Art Case Karte Umbreon VMAX SR 215/203 SWSH07 Evolving Skies', 'accessory'],
    ['2016 POKEMON XY # 11 CHARIZARD - HOLO PSA 9 MINT # 55945076 EVOLUTIONS', null],
    ['Mega Charizard Y ex PSA 10 - 294/217 - Gold Hyper Rare - Ascended Heroes', null],
  ])('%s → %s', (title, exclusion) => {
    expect(classifyListing(title).exclusion).toBe(exclusion);
  });

  it.each([
    ['Lugia 9/111 Neo Genesis Rare Cosmo Holo Foil Italiana 2001 wotc vintage exc 151', 'it'],
    ['Umbreon VMAX 215/203 España Ilus KEIICHIRO ITO 2021 PS 310', 'es'],
    ['🇫🇷 Lugia 9/111 Holo Neo Genesis Vintage Pokémon Karte 2001 GRADED 8 PSA', 'fr'],
    ['PIKACHU REVERSE - POKEMON 025/165 EV3.5 SCARLET AND PURPLE MEW 151 NEW FR', 'fr'],
    ['Pokemon Card PIKACHU 025/165 REVERSE EV3.5 MEW 151 FR NEW', 'fr'],
    ['Pikachu C 025/165 REVERSE HOLO Pokemon Card 151 SV2aJapanese MB SWDI Gem Mint 10', 'ja'],
    ['Pokemon 151 Pikachu Masterball Reverse Holo 025/165', 'ja'],
    ['Pikachu (Poke Ball Pattern)-025/165-SV2a: Pokemon Card 151-NM-Common', 'ja'],
    ['Pikachu EX 276/217 SAR - ASC Heroischer Aufstieg - AiGrading 9,5 MINT+', 'de'],
    ['CGC 10 Pokemon TCG Mega Dragoran EX 2026 SIR 290/217', 'de'],
    ['Pokemon Umbreon VMAX 215/203 Ätherische Evolutions GRAAD 8.5 2021 Karte', 'it'],
    // English stays English
    ['🇬🇧 4/102 Charizard, 1999 Base Set. PSA 5 Graded Card. Vintage Pokemon', 'en'],
    ['PIKACHU REVERSE - POKÉMON 025/165 EV3.5 SCARLET AND VIOLET MEW 151 NEW EN', 'en'],
    ['Eevee (Poke Ball Pattern) 074/131 Holo Common Prismatic Evolutions Pokemon NM', 'en'],
    ['Charizard 4/102 Base Set Holo PSA 4 Vintage Grail Rare', 'en'],
  ])('language of %s → %s', (title, lang) => {
    expect(classifyListing(title).language).toBe(lang);
  });

  const R = (id: string, name: string, num: string, setName: string, total: number | null, releaseYear: number, ptcgoCode?: string, rarity?: string): MatchCandidate =>
    ({ id, name, numberNormalized: num, setName, setOfficialCount: total, releaseYear, ptcgoCode, rarity });
  const cands = [
    R('base1-4', 'Charizard', '4', 'Base Set', 102, 1999),
    R('base1-2', 'Blastoise', '2', 'Base Set', 102, 1999),
    R('base4-4', 'Charizard', '4', 'Base Set 2', 130, 2000),
    R('base4-2', 'Blastoise', '2', 'Base Set 2', 130, 2000),
    R('cel25cc-CC002', 'Charizard', 'cc2', 'Celebrations Classic Collection', 25, 2021),
    R('evo-11', 'Charizard', '11', 'Evolutions', 108, 2016),
    R('evo-12', 'Charizard-EX', '12', 'Evolutions', 108, 2016),
    R('sit-186', 'Lugia V', '186', 'Silver Tempest', 195, 2022, 'SIT', 'Ultra Rare'),
    R('sit-138', 'Lugia V', '138', 'Silver Tempest', 195, 2022, 'SIT', 'Ultra Rare'),
    R('mew-199', 'Charizard ex', '199', '151', 165, 2023, 'MEW', 'Special Illustration Rare'),
    R('mew-183', 'Charizard ex', '183', '151', 165, 2023, 'MEW', 'Ultra Rare'),
    R('mew-6', 'Charizard ex', '6', '151', 165, 2023, 'MEW', 'Double Rare'),
    R('pfl-125', 'Mega Charizard X ex', '125', 'Phantasmal Flames', 94, 2025, 'PFL', 'Special Illustration Rare'),
    R('pfl-13', 'Mega Charizard X ex', '13', 'Phantasmal Flames', 94, 2025, 'PFL', 'Double Rare'),
    R('asc-294', 'Mega Charizard Y ex', '294', 'Ascended Heroes', 217, 2026, 'ASC', 'Mega Hyper Rare'),
    R('asc-290', 'Mega Dragonite ex', '290', 'Ascended Heroes', 217, 2026, 'ASC', 'Special Illustration Rare'),
    R('asc-150', 'Mega Dragonite ex', '150', 'Ascended Heroes', 217, 2026, 'ASC', 'Double Rare'),
    R('30c-g', 'Mew', 'g', '30th Celebration', 128, 2026),
    R('30c-r', 'Mew', 'r', '30th Celebration', 128, 2026),
    R('30c-b', 'Mew', 'b', '30th Celebration', 128, 2026),
  ];
  const setNames = titleSetNames(cands.map((c) => c.setName));
  const id = (t: string) => {
    const r = matchListing(t, cands, { setNames });
    return r.confidence >= 0.7 ? r.candidate?.id ?? null : null;
  };

  it('tells Base Set from Base Set 2 on slab labels', () => {
    expect(id('2000 POKEMON BASE SET 2 #4 CHARIZARD HOLO PSA 7')).toBe('base4-4');
    expect(id('2000 POKEMON GAME CHARIZARD-HOLO BASE II PSA 6')).toBe('base4-4');
    expect(id('2000 Charizard Base Set 2 Pokemon PSA 7 NM Holo Rare WOTC')).toBe('base4-4');
    expect(id('1999 POKEMON GAME #4 CHARIZARD-HOLO SHADOWLESS PSA 6 EX-MT')).toBe('base1-4');
    expect(id('147366242 Charizard 1999 Pokemon Unlimited #4 Rare Holo PSA 3')).toBe('base1-4');
    expect(id('1999 Pokemon Base Unlimited Blastoise Holo #2 BGS 8 NM-MT WOTC Vintage Low Pop')).toBe('base1-2');
    expect(id('2000 Pokémon Game Base Set II Charizard-Holo #4 CGC 6.5 EX-NM+')).toBe('base4-4');
    expect(id('Pokemon Blastoise 2/102 Holo No Stage Error Base Set')).toBe('base1-2');
  });

  it('reads bare numbers and rarities next to the set name', () => {
    expect(id('2022 Pokemon Sword & Shield Silver Tempest 186 Lugia V PSA 5 160568902')).toBe('sit-186');
    expect(id('Lugia V 186 Ultra Rare Holo Silver Tempest SGC 9.5 Mint+LOW POP')).toBe('sit-186');
    expect(id('2023 Pokemon MEW EN Special Illustration Rare 199 Charizard EX 151')).toBe('mew-199');
    expect(id('2023 Pokemon Scarlet & Violet 151 Charizard EX Special Illustration Rare PSA 9')).toBe('mew-199');
    expect(id('2026 POKEMON ASCENDED HEROES SPECIAL ILLUSTRATION RARE MEGA DRAGONITE EX PSA 10')).toBe('asc-290');
    expect(id('2026 POKEMON ASC EN-ASCENDED HEROES MEGA HYPER RARE MEGA CHARIZARD Y EX PSA 10')).toBe('asc-294');
    expect(id('2025 POKEMON PHANTASMAL FLAMES SPECIAL ILLUSTRATION MEGA CHARIZARD X EX PSA 10')).toBe('pfl-125');
    expect(id('2016 POKEMON XY # 11 CHARIZARD - HOLO PSA 9 MINT # 55945076 EVOLUTIONS')).toBe('evo-11');
    expect(id('(GREEN FLAME ERROR) 2016 POKEMON XY CHARIZARD - HOLO EVOLUTIONS PSA 8 (RARE)')).toBe('evo-11');
    // not enough: same name twice in the set, nothing telling them apart
    expect(id('2022 POKEMON SILVER TEMPEST ALTERNATE ART LUGIA V BGS 9.5')).toBeNull();
    expect(id('Lugia V Silver Tempest PSA 10')).toBeNull();
  });

  it('keeps other cards off', () => {
    expect(id('Misprint Pokémon TCG Mega Charizard X EX 294/217 Full Art Holo 360')).toBeNull();
    expect(id('Fire Energy (#11 Charizard Stamped) Promo Battle Academy Pokemon Near Mint')).toBeNull();
    expect(id('Charizard 120hp Gold Pokemon Card 4/102')).toBeNull();
    expect(id('Charizard 4/102 Gold Rare Pokémon Card – Near Mint – 25th Anniversary Collectors')).toBeNull();
    expect(id('Pokemon Mega Charizard Y ex 294/217 Gold Mega Hyper Rare Ascended Heroes MHR')).toBe('asc-294');
    expect(id('2014 Pokemon XY Flashfire #11 Charizard EX PSA 9')).toBeNull();
  });

  it('reads lettered numbers ("Mew B/RGB")', () => {
    expect(id('Mew B/RGB Blue 30th Celebration PSA 10')).toBe('30c-b');
    expect(id('Pokemon Mew G/RGB 30th Celebration Holo NM')).toBe('30c-g');
    expect(id('Mew Red 30th Celebration Pokemon Card')).toBe('30c-r');
  });
});

describe('grouping audit 2026-12-06 18:17 (live eBay titles)', () => {
  it.each([
    ['POKEMON - BASE SET - EINZELKARTEN - Auswahl aus dem Menü (Garizard - Blastoise) #BS', 'pick_your_card'],
    ['Pokemon Karten Celebrations Einzeln - Classic Sammlung - Sie wählen - Charizard', 'pick_your_card'],
    ['POKELOTTO 10X: Pokemon Karte Charizard/Blastoise/Venusaur/Base Set/HOLO/NO PSA', 'lot'],
    ['Pair Sequentially Graded Neo Genesis Lugia English And Japanese PSA 6 And PSA 8', 'lot'],
    ['Lugia Metallmünze Neo Genesis Pokémon 2000 WOTC Vintage', 'accessory'],
    ['Mini Magnetrahmen Display 2000 Pokemon Neo Genesis Lugia 1. Edition⚡', 'accessory'],
    ['1. Edition Neo Genesis Lugia Pack Art leer ohne Karten', 'accessory'],
    ['Charizard 120 HP / 1. Edition Holo Base Set / English (FanMade)', 'fake'],
    ['*Pokemon - Einzelkarte - 056/103 Mew - 30th Celebration CH - NM - TCG', null],
  ])('%s → %s', (title, exclusion) => {
    expect(classifyListing(title).exclusion).toBe(exclusion);
  });

  it.each([
    ['Mew R/RGB FR Near Mint', 'fr'],
    ['Pokemon TCG Venusaur Carte Holo Rare 003 Base Set 1996 Japon', 'ja'],
  ])('language of %s → %s', (title, lang) => {
    expect(classifyListing(title).language).toBe(lang);
  });

  const R = (id: string, name: string, num: string, setName: string, total: number | null, releaseYear: number, ptcgoCode?: string, rarity?: string): MatchCandidate =>
    ({ id, name, numberNormalized: num, setName, setOfficialCount: total, releaseYear, ptcgoCode, rarity });
  const cands = [
    R('neo1-9', 'Lugia', '9', 'Neo Genesis', 111, 2000),
    R('evo-11', 'Charizard', '11', 'Evolutions', 108, 2016),
    R('evo-75', 'Charizard Spirit Link', '75', 'Evolutions', 108, 2016),
    R('pre-74', 'Eevee', '74', 'Prismatic Evolutions', 131, 2025, 'PRE'),
    R('asc-284', 'Mega Gengar ex', '284', 'Ascended Heroes', 217, 2026, 'ASC', 'Special Illustration Rare'),
    R('asc-269', 'Mega Gengar ex', '269', 'Ascended Heroes', 217, 2026, 'ASC', 'Mega Attack Rare'),
    R('asc-290', 'Mega Dragonite ex', '290', 'Ascended Heroes', 217, 2026, 'ASC', 'Special Illustration Rare'),
    R('asc-271', 'Mega Dragonite ex', '271', 'Ascended Heroes', 217, 2026, 'ASC', 'Mega Attack Rare'),
    R('30c-b', 'Mew', 'b', '30th Celebration', 128, 2026),
  ];
  const setNames = titleSetNames([...cands.map((c) => c.setName), 'Dragon', 'SVP Black Star Promos']);
  const id = (t: string) => {
    const r = matchListing(t, cands, { setNames });
    return r.confidence >= 0.7 ? r.candidate?.id ?? null : null;
  };

  it('reads a bare number before "PSA" and set names only as whole words', () => {
    expect(id('MEGA GENGAR EX POKEMON ASCENDED HEROES SPECIAL ILL RARE EN 2026 284 PSA 10')).toBe('asc-284');
    // "Dragon" (a 2003 set) is not named by "Dragonite"
    expect(id('2026 Pokémon Special Illustration Rare #290 Mega Dragonite EX Gem Mint PSA 10')).toBe('asc-290');
  });

  it('keeps other cards off', () => {
    expect(id('2016 Pokemon XY Evolutions #75 Charizard Spirit Link - Reverse Foil PSA 8')).toBe('evo-75');
    expect(id('Pokemon TCG Charizard SWSH261 Evolutions Holo Rare EN Stage 2 150 HP')).toBeNull();
    expect(id('Jumpluff Neo Genesis NM- Pokémon nicht Lugia shining Charizard')).toBeNull();
    expect(id('Pokemon Prismatic Evolutions Vaporeon Aquana Black Star Promo 168 ES Eevee Holo')).toBeNull();
    expect(id('2025 Pokemon Kanto Full House - Blue Holo - Mew #151 B11')).toBeNull();
    expect(id('Mew B/RGB Blue 30th Celebration PSA 10')).toBe('30c-b');
    expect(id('Lugia 9/111 Neo Genesis Holo PSA 7')).toBe('neo1-9');
    expect(id('Pokemon RGB Mew (B/RGB) - 30th Celebrations - ENG')).toBe('30c-b');
  });
});

describe('grouping audit 2026-12-06 18:32 (live eBay titles)', () => {
  it.each([
    ['1st ed unli /111 LUGIA FERALIGATOR NEO GENESIS SET HOLO RARE NR MT POKEMON KARTEN', 'pick_your_card'],
    ['Lugia Legend Top + Bottom- 113+114/123 - Pokemon HeartGold SoulSilver Card! MP', 'lot'],
    ['Dark Charizard 4/82 Team Rocket Rare Unlimited Regular 80 HP 50x English', 'lot'],
    ['Charizard, Blastoise, Venusaur Reverse Holo #6/165 #4 #30 Expedition PSA 8 SEQ', 'lot'],
    ['30th Anniversary Lugia & Charizard Classic Collection 2x Card Set — NM Condition', 'lot'],
    ['Charizard (Cosmos Holo) 020/149 Promo Blister Exclusives Pokemon LP/MP', null],
    ['Giratina V 186/196 Doujin Card Eng Art ** READ *', 'fake'],
    ['Neuheit Pokemon Art Karte (R17): Shining Charizard 107/105, Green Foil', 'fake'],
    ['Gold Heavy Métal Pokemon Card - Charizard GX - HP250 - English -SV49/SV94', 'fake'],
    ['Rare Rainbow Gold Charizard GX Card 150/147', 'fake'],
    ['POKEMON NEO REVELATION #65 SHINING GYARADOS Homage (4 X 6) Hand-Painted With COA', 'fake'],
    ['Rayquaza Vmax 218/203 - Präsentationsvitrine', 'accessory'],
    ['Charizard 11/108 X/Y Evolutions Reverse holo', null],
    ['Pokemon / Mega Dragonite Ex / SIR / 290/217 / ACE 10', null],
  ])('%s → %s', (title, exclusion) => {
    expect(classifyListing(title).exclusion).toBe(exclusion);
  });

  const R = (id: string, name: string, num: string, setName: string, total: number | null, releaseYear: number, ptcgoCode?: string): MatchCandidate =>
    ({ id, name, numberNormalized: num, setName, setOfficialCount: total, releaseYear, ptcgoCode });
  const cands = [
    R('base1-2', 'Blastoise', '2', 'Base Set', 102, 1999),
    R('base2-2', 'Blastoise', '2', 'Base Set 2', 130, 2000),
    R('asc-290', 'Mega Dragonite ex', '290', 'Ascended Heroes', 217, 2026, 'ASC'),
    R('asc-294', 'Mega Charizard Y ex', '294', 'Ascended Heroes', 217, 2026, 'ASC'),
    R('base6-60', 'Pikachu', '60', 'Jungle', 64, 1999),
    R('swsh9-154', 'Charizard V', '154', 'Brilliant Stars', 172, 2022),
    R('swsh9-18', 'Charizard VSTAR', '18', 'Brilliant Stars', 172, 2022),
    R('sv3-223', 'Charizard ex', '223', 'Obsidian Flames', 197, 2023),
  ];
  const setNames = titleSetNames(cands.map((c) => c.setName));
  const id = (t: string) => {
    const r = matchListing(t, cands, { setNames });
    return r.confidence >= 0.7 ? r.candidate?.id ?? null : null;
  };

  it('matches what the 18:32 audit left unmatched', () => {
    // "Base Set 2/102" is Base Set's #2, not Base Set 2
    expect(id('1999 Pokemon Blastoise Base Set 2/102 Holo Shadowless PSA 2')).toBe('base1-2');
    // "Hero's" is not a trainer owning the card
    expect(id('Pokemon Ascended Hero’s Mega Dragonite EX 290/217 SIR CHASE CARD')).toBe('asc-290');
    // "ex 294": the "ex" belongs to the name, not to an EX grade
    expect(id('ASCENDED HEROES MEGA CHARIZARD Y EX 294 PSA 9')).toBe('asc-294');
    // a gold W stamp is a real promo, not a fan-made gold card
    expect(id('PIKACHU (GOLD W-STAMP) 60/64 1st Edition Jungle Promo 1999 - Pokemon WoTC')).toBe('base6-60');
  });

  it('keeps other cards off', () => {
    expect(id('Pokémon TCG Charizard VSTAR Brilliant Stars 154/172')).toBeNull();
    expect(id('Mega Charizard X ex #223 - PSA 9 - 156075556 - live')).toBeNull();
  });
});
