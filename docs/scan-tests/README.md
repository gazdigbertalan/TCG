# Szkenner-tesztek

Futtatás (a scriptet ideiglenesen az `apps/worker/src/` alá kell másolni, hogy a workspace-csomagok feloldódjanak; utána töröld):

```
cp docs/scan-tests/t28.ts apps/worker/src/ && cd apps/worker
DATABASE_URL=... HF_CACHE_DIR=/tmp/hf npx tsx src/t28.ts   # 28 valódi fotó, galéria-út (framed:false), Tesseract-OCR szöveggel (ocr28/)
TEXT=none|num|full npx tsx src/t100.ts                     # 97 katalóguskép, 3 torzítás (tiszta/fotó/sötét)
rm src/t28.ts src/t100.ts
```

- `photos28/` – a felhasználó 28 fotója, `TESZTLISTA.md` = helyes lapok.
- `ocr28/` – Tesseract `--psm 11` kimenet (a telefon ML Kitje jobb).
- `cards100/` – TCGdex low.webp + `manifest.csv`.
- Lokális DB kell pgvectorral és kiszámolt `card_embedding`-ekkel (worker `embed` job, ~19 800 lap).

Állapot 2026-12-11 (commit d1544a4): 28 fotó 19/28 elsőre jó, top3 21/28, csak kép 17/28, magabiztosan rossz 0.
100 lap: név+sorszám 96–97/97, csak sorszám 95–96/97, csak kép tiszta/fotó/sötét 89/78/57.

Állapot 2026-12-11, 3. kör (lapkereső, `packages/services/src/card-detect.ts`): 28 fotó 23/28 elsőre jó (javítva: a 02. Charizardnál a Base Set 2 4/130 tévesen jónak számított, helyesen 22/28), top3 25/28, csak kép 22/28, magabiztosan rossz 0.
100 lap: név+sorszám 96–97/97, csak sorszám 95/97, csak kép tiszta/fotó/sötét 89/76/56 (újraszámolt katalógussal a régi kód is 89/76/56).
Kép alapján nem megoldható: 26 (Victini SVP 208, nincs katalóguskép), 27 (kínai Mew VMAX, a 30th Classic Collection lapnak nincs képe), 28 (arany lap, a katalóguskép lapos rajz).


Állapot 2026-12-11, 4. kör (telefon, ML Kit, galériából egyesével, `telefon-4-kor-2026-12-11.csv`): 26/28 elsőre jó (93%), top3 27/28, magabiztosan rossz 0, mind a 28 kép alapján, 1,2–5,1 mp. Hiba: 24 Alakazam (2. tipp), 26 Victini (katalóguskép még hiányzott).

## Több lap egy képen (mappaoldal, asztal)

`tmulti-gen.ts` mesterséges képeket készít a `cards100` lapjaiból (8 db 3×3-as mappaoldal, 8 db asztalon szétszórt 2–4 lap, `OUT` mappába, `truth.json`-nal), `tmulti.ts` lefuttatja rajtuk a többlapos keresést (`detectAllCards`) és a képes felismerést.
2026-12-11: 91/95 lap név szerint jó (81/95 a pontos kiadás is; a többi újranyomás ugyanazzal a rajzzal), mappaoldalanként ~1 s keresés. Valódi mappafotókon még nincs mérve.

Valódi mappafotók (`binder8/`, Berci 8 fotója, 124 lap, `truth.json` a `tesztlista.xlsx`-ből; futtatás: `W=1024 npx tsx src/tbinder.ts`):
2026-12-11: mind a 124 lapot megtalálja. Csak B/32: 100/124 (81%), top3 109. B/32 + B/16 együtt + kirakós lapok (V-UNION, LEGEND) −0,04 (élesben ez fut): 116/124 (94%), top3 121/124, „biztos” 24, ebből rossz 0; a 45 kirakós lap maga (`tpieces.ts`) változatlanul felismerhető; ~11 s / oldal (helyben), „biztos” jelölés 30, ebből rossz 0; ~4 s / oldal.
A többlapos út középre igazított hasonlítást használ (a katalógus átlagképe kivonva), az egylapos út változatlan.

Tükröződés (6. fotó, 8/16): képszűrők (normalise, CLAHE, gamma, telítettség), „hub”-büntetés (CSLS), szerver oldali névolvasás (tesseract.js 1024 px-en) és laponkénti kivágás + szöveg nem javított. Próba: CLIP ViT-B/16 (finomabb képfelbontás) ugyanazokon a jelölteken sima koszinusszal 89 → 97/124, a 6. fotón 5 → 11/16 – ehhez a teljes katalógust újra kellene ágyazni.

Második, független mappakészlet (`binder10/`, Berci 10 új fotója, 95 lap: 9 mappaoldal + 1 asztal, `SET=binder10`), a beállítások nem rajta készültek:
2026-12-11 (japán lapok külön, `binder10/japanese.json`; fő eredmény nélkülük: 75/92 = 82%, top3 80/92; japán 2/3): 69/95 (73%) elsőre jó az első mérésen; az asztali (hézag nélkül egymás mellé tett lapok) 7/15 – ott a lapkereső fél lapokat vágott ki. Javítás után (hézag nélküli elrendezésnél a kivágásokat a hasonlóság választja): 77/95 (81%), az asztali 15/15, a mappaoldalak és a binder8 (116/124) változatlan. A hézag-küszöb (0,015) egyetlen asztali fotón alapul. Az üres zsebbe a rácsból kitalált lap 0,85-ös küszöbbel már nem kerül be.
A listában két lapot a fotó alapján javítottam: 5. fotó N's Zoroark ex (nem Hisuian Zoroark ex), 9. fotó Mewtwo EX (nem Hawlucha ex).

Laponkénti szövegolvasás mappaoldalon (`/v1/scan/rerank`, az app csoportos módja): a telefon minden nem biztos lapot kivág a saját teljes felbontású fotójából, ML Kittel elolvassa, és a szöveg a lap saját (legfeljebb 10) képes tippje közül választ. Szimuláció Tesseracttal (`trerank.ts`): binder8 1 javítás, 0 rontás; binder10 0 változás (a Tesseract alig olvas a kis lapokról). Valódi mérés: telefonon, az első build után.

Harmadik készlet (`binder-set3/`, 9 fotó, 86 lap, japán 2 külön; `SET=binder-set3`), beállítás nélkül mérve:
2026-12-11: 60/84 (71%) elsőre jó, top3 64/84, „biztos” 6 (0 rossz); japán 1/2. Új fotók (1., 2., 6., 9.): 27/42; a 2. készlet újrafotózott oldalai (3–5., 7–8.): 33/42.
Gyenge pontok: 9. fotó (151-es lappaklik asztalon, elcsúszott példányokkal) – 14-ből csak 7 lapot talált meg, de mind a 7 jó (javítva: a vonalak által kihagyott, lapra egyértelműen hasonlító kivágások felvétele → 13/14, a készlet 66/84 = 79%; binder8 és binder10 változatlan); 6. fotó (Pikachu ex tokban, erős tükröződés) 2/9.
A listában a 6. fotó 6. lapja Oricorio ex (nem Ho-Oh ex) a fotó alapján.

MEP-promóképek (Limitless, 117 lap) után, 2026-12-11:
- 1. készlet 115/124 (93%), biztos 22, rossz 0
- 2. készlet 76/92 (83%), biztos 12, rossz 0; japán külön 3/3
- 3. készlet 70/84 (83%), biztos 6, rossz 0; japán külön 2/2 (6. fotó 2/9 → 6/9)
- t28 (Tesseract): 23/28 (Victini már jó)
- t100: szöveggel 96–97/97, rossz magabiztos 0; szöveg nélkül 89/76/56, a fotószerűben 1 rossz magabiztos
  (Base Set 2 Pikachu a Base Set helyett) — ez a promóképek nélkül is ugyanígy van, nem ettől jött.

2026-12-12: 754 ellenőrzött pokemontcg.io-kép (Shiny Vault, Dragon Majesty, Shining Legends, Galarian Gallery,
Trainer Gallery, promók stb.), pontos keresés egylapos képnél, azonos rajzú lapokra „biztos” tiltás (0,03):
- t28 (Tesseract): 23/28
- t100: szöveggel 96–97/97, rossz magabiztos 0; szöveg nélkül 89/76/58 (top 3: 97/94/87), rossz magabiztos 0
- 1. készlet 115/124 (93%), 2. készlet 73/92 (79%), 3. készlet 69/84 (82%); rossz „biztos” mindenhol 0
  A mappakészletek 1–3 lapot vesztettek: több lap van a katalógusban, ami hasonlíthat (Salamence GX a Dragon
  Majestyből, Galarian Zapdos V a Trainer Galleryből). Cserébe 754 lap egyáltalán felismerhetővé vált.
- Ok, amiért az egylapos képnél pontos keresés kell: a közelítő index a Victini SVP 208-at (0,901, a legközelebbi
  lap) nem adta vissza, miután 750 lap bekerült.

2026-12-12: telefonos mappafotó (binder-phone/foto1.jpg, 12 tokos lap). A Jirachi ex kivágása csak a lap belső kerete
volt; a túl kicsi kivágás most a sora többi lapjához igazodik (fitToNeighbours). A három mappakészleten nem
változtat (115/124, 73/92, 69/84, rossz „biztos” 0), a telefonos fotón a Jirachi kivágása helyes lesz, de a lap így
is csak a 23. tipp (tokos, csillogó).

2026-12-12 este (Muse listája alapján):
- Megtalált, de gyengén hasonlító lap nem esik ki (KEEP_SCORE 0,5 / KEEP_MIN 0,6): az Articuno visszakerült.
- Túl nagy keret (szomszéd zsebbel) visszavágva a tipikus lapméretre (SHRINK).
  Mappakészletek név szerint: 3. 69→70/84, 2. 73→74/92, 1. 115→114/124; rossz „biztos” 0.
- Szövegalapú kiegészítés: ha a lap szövege egy olyan Pokémont nevez meg, ami nincs a képes tippek között, az
  ilyen nevű lapok közül a kivágott kép választ (NAMED_SLACK 0,08). Tesseract-szimulációval: javított 1, rontott 0.

Facebook-minőségű készlet (`binder-fb/`, 5 kép, 49 lap, Facebookról mentett hirdetésképek; `SET=binder-fb W=1024`).
A truth.json a pontos kiadást is tartalmazza („Név#szettkód#szám”), a teszt ezt is pontozza.
Kiinduló mérés (2026-12-12, szerveren, szöveg nélkül): név elsőre 43/49 (88%), név top 3 45/49,
pontos kiadás elsőre 36/49 (73%), pontos top 3 40/49; biztos 7, ebből rossz 0.

2026-12-13: mappaoldal 2048 px-en (MULTI_PX 2048, az app 2048 px-es képet küld). Név szerint, rossz „biztos” mindenhol 0:
| készlet | 1024 px | 2048 px | biztos |
|---|---|---|---|
| binder10 (független) | 74/92 | 81/92 | 13 → 20 |
| binder-set3 | 70/84 | 75/84 | 6 → 17 |
| binder8 | 114/124 | 118/124 | 22 → 42 |
| binder-fb (név / pontos) | 52 / 45 (top3 49) /58 | 53 / 45 (top3 51) /58 | 9 → 18 |

2026-12-13: HP és képesség/támadásnevek a szöveges keresésben (TEXT_EXTRA). t28 (Tesseract) 23 → 24/28 (Lugia Aquapolis
149 a Facebook-képernyőképen), t100 szöveggel változatlan, mappák (szöveggel, K=50) változatlan, rossz „biztos” 0.
Top 50 tipp a lap szövegének (K=10 vs 50): Tesseract-szimulációval nincs különbség, rontás 0.

Lapszél-igazítás (SNAP, 2026-12-13, 2048 px, név szerint; rossz „biztos” mindenhol 0):
binder10 81→83/92, binder-set3 75→76/84, binder8 118→119/124, binder-fb 53→55/58 (pontos kiadás 45→46/58, top 3 51→53).
Alapból bekapcsolva (`SNAP=0` kikapcsolja).
