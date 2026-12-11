# Képalapú kártyafelismerés: terv

A mostani szkenner a lap szövegét olvassa (ML Kit OCR → `parseScanText` → `matchScan`). Arany, holo és stilizált
lapoknál ez gyenge. A cél: képalapú keresés, a szöveg csak a holtversenyt dönti el.

## Felépítés
1. **Ujjlenyomatok (egyszer, offline):** az összes `card.image_url` letöltése, CLIP-szerű képbeágyazás
   (pl. `@huggingface/transformers` + `Xenova/clip-vit-base-patch32` vagy MobileCLIP, ONNX, CPU), 512-dim,
   L2-normalizált vektor. A képet utána eldobjuk.
   Tárolás: Neon `pgvector`, új tábla `card_embedding(card_id uuid pk, model text, v vector(512))`,
   HNSW index (`vector_cosine_ops`). Kb. 40 MB.
   Script: `apps/worker/src/jobs/embed-cards.ts`, újrafuttatható (csak a hiányzó lapokat dolgozza fel); a worker
   az új szettek után naponta futtatja.
2. **Szerver:** `POST /v1/scan/image` (multipart JPEG, max ~400 KB). A modell lustán töltődik be, és
   10 perc tétlenség után felszabadul. Beágyazás → top 20 koszinusz-szomszéd → rangsorolás:
   `0.7·kép + 0.3·szöveg` (a meglévő `matchScan` pontszámából, ha az OCR-sorok is jönnek).
   Confident: a legjobb kép-hasonlóság ≥ küszöb, és a második legalább δ-val mögötte (kalibrálni).
3. **App (`apps/mobile/src/app/scan.tsx`):** a fotót a keretre vágja (`expo-image-manipulator`, kb. 512 px a hosszabbik
   oldal), és az OCR-sorokkal együtt küldi. Ha az új végpont nem elérhető, a régi szöveges út a tartalék.
4. **Adatvédelem:** `apps/api/src/legal/content.ts` + az app szövege (`scan.privacy`, 23 nyelv): a fotó
   csak a felismeréshez kerül a szerverre, nem tároljuk.

## Teendők a környezetben
- Hálózati hozzáférés kell a modellhez és a képekhez: `huggingface.co` (+ a letöltés CDN-je),
  `assets.tcgdex.net`, `images.pokemontcg.io`.
- Neon: `create extension if not exists vector;` (a Neon támogatja).
- Railway: a szolgáltatás memóriája +~300 MB.

## Tesztlapok
Mega Charizard X ex PFL 125/094 (felismerés közben „25/90”-nek olvasta), Mega Greninja ex CRI 122/086 (arany),
Mew ex, Mega Rayquaza, plusz a régi esetek (`apps/worker` szimulációs script a `matchScan`-hoz).

## Állapot (2026-12-10): kész
- Modell: `Xenova/clip-vit-base-patch32` (q8). A DINOv2-small és a szürkeárnyalatos változat nem volt jobb.
- A kép egészét (nem vágva) szürke négyzetbe illesztjük, a katalógusképeknél és a fotóknál is ugyanígy.
- Pontszám: kép-hasonlóság + 0,03 × szöveges pontszám (legfeljebb 6). A szöveggel talált lapok akkor is
  versenybe kerülnek, ha képre nincsenek a 40 legközelebbi között. Kép nélküli lap: a legjobb hasonlóság − 0,03.
- 30 valódi fotón: csak képpel 20/30 első helyen, képpel és szöveggel 29/30 (magabiztosan téves nincs).
  A gyenge pont az arany lapok (a katalóguskép lapos sárga): ott a szöveg menti meg.
- Az ujjlenyomatokat a worker `embed` feladata számolja (10 percenként 400 lap, `EMBED_BATCH`).

## 100 lapos teszt (2026-12-11)
97 lap (TCGdex low.webp), három változat: tiszta; „fotó” (±5° dőlés, háttér, elmosás, 12% ráhagyás, JPEG 65); „sötét” (sötét, színeltolás, csillogó folt, erősebb elmosás).

| Szöveg | tiszta | fotó | sötét |
|---|---|---|---|
| nincs (csak kép), ráhagyás nélkül vágva | 92 | 45 | 38 |
| nincs (csak kép), ráhagyás levágva | 92 | 76 | 57 |
| csak sorszám | 95 | 96 | 95 |
| név + sorszám | 96 | 97 | 97 |

Rossz lapra magabiztosan ugrás: 0–1. A csak képes hibák többsége ugyanaz a rajz más szettben (Base Set / Base Set 2 / Legendary Collection); ezeket a sorszám dönti el.
