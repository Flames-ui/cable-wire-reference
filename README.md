# Cable & Wire Reference (US / NEC)

A blazing-fast, zero-design, pure-HTML reference directory: 1 master cheat sheet + 100 programmatic pages covering AWG/mm² wire gauges, connector pinouts, NEC/UL cable codes and "X vs Y" comparisons.

**Live:** https://flames-ui.github.io/cable-wire-reference/

- No CSS, no web fonts, no client-side JavaScript (only JSON-LD).
- Every page: `lang="en-US"`, geo.region US, canonical + hreflang, unique title/description, Quick Answer, 150-word overview, 3 FAQs, TechArticle + FAQPage JSON-LD, 6 related links, 3 ad slots.
- `sitemap.xml` and `robots.txt` generated with the GitHub Pages base URL.

## Master wire tables

Homepage and every AWG/metric page combine solid vs stranded dimensions (NEC Ch. 9 Table 8 + calculated 7/19/37-strand), NEC 310.16 copper vs aluminum ampacity (60C NM-B/UF-B, 75C THWN/XHHW/SER, 90C THHN/THWN-2/XHHW-2) and bidirectional AWG/kcmil (MCM) to mm2 conversion up to 1000 kcmil. Every other page links to these tables.

## Extra reference blocks

- RJ45 pages (T568A/B, crossover, Cat5e/6/6a, T568A vs B): inline SVG diagrams, Bell/USOC pair mapping, PoE Mode A/B pins and 802.3af/at/bt wattage, Cisco rollover and T1/E1 (RJ48C) pinouts.
- USB-C page: inline SVG, symmetrical A1-A12 / B12-B1 table, receptacle vs plug (VCONN), wire colors and CC resistor rules.
- THHN / THWN-2 / XHHW-2 pages: letter legend, dry/damp/wet temperature table, NEC 310.16 derating vs 75C termination rule.
- AWG pages: appliance and cable configuration list (e.g. 10/2 vs 10/3). Homepage: Applications by Wire Size (Romex) table.
- Data: data/applications.json, data/reference-tables.json.

## Structure

```
data/gauges.json       30 AWG + metric sizes
data/pinouts.json      30 connector pinouts
data/wire-codes.json   25 cable types
data/comparisons.json  15 comparisons
data/conversions.json  master table 28 AWG-1000 kcmil + IEC mm2 to AWG/kcmil
build.js               zero-dependency generator -> dist/
scripts/verify.js      checks 101 pages, links, size < 25KB, SEO tags
.github/workflows/deploy.yml  builds + deploys dist/ to GitHub Pages
```

## Build locally

```bash
node build.js            # BASE_URL env var overrides the base URL
node scripts/verify.js
```

## Ads

Paste ad tags into the `ad-top`, `ad-mid` and `ad-bottom` divs in `build.js` (marked `AD_SLOT_TOP`, `AD_SLOT_MID`, `AD_SLOT_BOTTOM`).

## Disclaimer

For reference only. Always verify against the NEC edition adopted by your local AHJ and manufacturer data.
