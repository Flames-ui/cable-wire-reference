#!/usr/bin/env node
// Pre-deploy audit of dist/: page count, favicon, US geo + technical SEO, AEO blocks,
// JSON-LD, internal linking (home <-> 100 sub-pages, 6 related), size and zero external CSS/JS (ads lazy-loaded near viewport).
'use strict';
const fs = require('fs'), path = require('path');
let BASE = process.env.BASE_URL || 'https://flames-ui.github.io/cable-wire-reference/';
if (!BASE.endsWith('/')) BASE += '/';
const DIST = path.join(__dirname, '..', 'dist');
const MAX_KB = 30;
const CFG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'site.config.json'), 'utf8'));
const SITE = CFG.site_name, YEAR = new Date().getUTCFullYear();
const SUB = process.env.SUBSCRIBE_URL || CFG.subscribe_endpoint || '';
const pages = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); fs.statSync(p).isDirectory() ? walk(p) : f === 'index.html' && pages.push(p); } })(DIST);
let errors = 0; const fail = (m) => { errors++; console.error('ERROR: ' + m); };
const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const sentences = (s) => s.replace(/\d\.\d/g, '0').replace(/\b(e\.g|i\.e|vs|approx|No|Ch|Inc|St|ft|in|U\.S)\./gi, 'X').split(/[.!?](?:\s|$)/).filter((x) => x.trim()).length;
const internal = (href) => { href = href.split('#')[0]; return href.startsWith(BASE) ? href : null; };
const exists = (href) => fs.existsSync(path.join(DIST, href.slice(BASE.length), href.endsWith('/') ? 'index.html' : ''));

if (pages.length !== 101) fail(`expected 101 pages, found ${pages.length}`);
for (const f of ['favicon.svg', 'favicon.ico', 'apple-touch-icon.png', 'og-image.png']) if (!fs.existsSync(path.join(DIST, f))) fail(`missing ${f}`);
const svg = fs.existsSync(path.join(DIST, 'favicon.svg')) ? fs.readFileSync(path.join(DIST, 'favicon.svg'), 'utf8') : '';
if (!/width="48" height="48"/.test(svg)) fail('favicon.svg is not 48x48');

const titles = new Map(), descs = new Map();
let maxKb = 0, totalLinks = 0;
for (const f of pages) {
  const html = fs.readFileSync(f, 'utf8'), rel = path.relative(DIST, f);
  const dir = path.relative(DIST, path.dirname(f)).split(path.sep).join('/');
  const pageUrl = BASE + (dir ? dir + '/' : '');
  const isHome = !dir;
  const kb = Buffer.byteLength(html) / 1024; maxKb = Math.max(maxKb, kb);
  if (kb >= MAX_KB) fail(`${rel} is ${kb.toFixed(1)}KB (limit ${MAX_KB}KB)`);
  const head = (html.match(/<head>([\s\S]*?)<\/head>/) || [])[1] || '';

  // 1. favicon + social preview
  if (!head.includes(`<meta property="og:image" content="${BASE}og-image.png">`)) fail(`${rel} missing og:image`);
  if (!head.includes('<meta name="twitter:card" content="summary_large_image">')) fail(`${rel} missing twitter:card`);
  if (!head.includes(`<link rel="icon" href="${BASE}favicon.svg" type="image/svg+xml">`)) fail(`${rel} missing favicon.svg link`);
  if (!head.includes(`<link rel="icon" href="${BASE}favicon.ico"`)) fail(`${rel} missing favicon.ico link`);

  // 2. US geo + technical SEO with exact live URL
  if (!html.includes('<html lang="en-US">')) fail(`${rel} missing lang="en-US"`);
  if (!head.includes('<meta name="geo.region" content="US">')) fail(`${rel} missing geo.region`);
  if (!head.includes(`<link rel="canonical" href="${pageUrl}">`)) fail(`${rel} canonical is not ${pageUrl}`);
  if (!head.includes(`<link rel="alternate" hreflang="en-US" href="${pageUrl}">`)) fail(`${rel} hreflang is not ${pageUrl}`);
  const t = (head.match(/<title>(.*?)<\/title>/) || [])[1] || '';
  const d = (head.match(/<meta name="description" content="(.*?)">/) || [])[1] || '';
  if (!t) fail(`${rel} empty title`); if (!d) fail(`${rel} empty description`);
  if (titles.has(t)) fail(`duplicate title "${t}" in ${rel} and ${titles.get(t)}`); titles.set(t, rel);
  if (descs.has(d)) fail(`duplicate description in ${rel} and ${descs.get(d)}`); descs.set(d, rel);

  // 3. AEO: bold 2-sentence Quick Answer right under <h1>, FAQ with 3 Q&As matching JSON-LD
  const qa = html.match(/<\/h1>\n<table[^>]*><tr><td><b>Quick Answer: (.*?)<\/b><\/td><\/tr><\/table>/);
  if (!qa) fail(`${rel} Quick Answer is not a bold block directly under <h1>`);
  else if (sentences(unesc(qa[1])) !== 2) fail(`${rel} Quick Answer is not exactly 2 sentences`);
  const faqHtml = (html.split('<h2>Frequently Asked Questions</h2>')[1] || '');
  if (!faqHtml) fail(`${rel} missing <h2>Frequently Asked Questions</h2>`);
  const vis = [...faqHtml.matchAll(/<h3>(.*?)<\/h3>\n<p>(.*?)<\/p>/g)].map((m) => [unesc(m[1]), unesc(m[2])]);
  if (vis.length !== 3) fail(`${rel} has ${vis.length} visible FAQs, expected 3`);
  const ldm = head.match(/<script type="application\/ld\+json">(.*?)<\/script>/s);
  let ld = null; try { ld = JSON.parse(ldm[1]); } catch (e) { fail(`${rel} invalid JSON-LD`); }
  if (ld) {
    const g = ld['@graph'] || [];
    const art = g.find((x) => x['@type'] === 'TechArticle'), faq = g.find((x) => x['@type'] === 'FAQPage');
    if (!art || art.url !== pageUrl || art.headline !== unesc(t) || art.publisher.name !== SITE) fail(`${rel} TechArticle missing or mismatched`);
    if (isHome && !g.find((x) => x['@type'] === 'WebSite' && x.name === SITE && x.url === BASE)) fail('homepage WebSite schema missing');
    if (!faq || !Array.isArray(faq.mainEntity) || faq.mainEntity.length !== 3) fail(`${rel} FAQPage missing or not 3 questions`);
    else faq.mainEntity.forEach((q, i) => { if (!vis[i] || q.name !== vis[i][0] || q.acceptedAnswer.text !== vis[i][1]) fail(`${rel} FAQ ${i + 1} JSON-LD does not exactly match visible Q&A`); });
  }

  // 4. Zero external CSS/JS
  if (/<link[^>]+rel="stylesheet"/i.test(html) || /<style[\s>]/i.test(html)) fail(`${rel} has CSS includes`);
  const noAds = html.replace(/<!-- AD_CODE_START -->[\s\S]*?<!-- AD_CODE_END -->/g, '');
  const scripts = [...noAds.matchAll(/<script([^>]*)>/g)].map((m) => m[1]);
  if (scripts.some((a) => /src=/.test(a))) fail(`${rel} loads an external script`);
  if (scripts.filter((a) => !/ld\+json/.test(a)).length !== 1 || !/<script>\n[\s\S]*<\/script>\n<\/body>/.test(noAds)) fail(`${rel} must have exactly one inline script at the end of <body>`);

  // 5. Bookmark/Share bar, ad slots in order, subscribe box, brand
  for (const need of ['onclick="bookmarkPage()">&#9733; Bookmark Reference</button>', 'onclick="sharePage()">&#8599; Share / Copy Link</button>', '<small id="action-status"></small>', 'function bookmarkPage()', 'function sharePage()'])
    if (!html.includes(need)) fail(`${rel} missing bookmark/share piece: ${need}`);
  if (html.indexOf('Bookmark Reference') > html.indexOf('<h1>')) fail(`${rel} utility bar is not above the content`);
  const pos = (k) => html.indexOf(k);
  for (const id of ['ad-top', 'ad-mid', 'ad-bottom']) if (html.split(`id="${id}"`).length !== 2) fail(`${rel} must have exactly one #${id}`);
  if (!html.includes('id="ad-top" data-ad="native"')) fail(`${rel} #ad-top is not the native banner slot`);
  if (!html.includes('id="ad-mid" data-ad="banner"') || !html.includes('id="ad-bottom" data-ad="banner"')) fail(`${rel} #ad-mid/#ad-bottom are not 300x250 banner slots`);
  if (!html.includes("N='65f235406828826e1dde5d5ff74b450c'") || !html.includes("K='317badf1f9fdc80321195acefcf10a9c'") || !html.includes('IntersectionObserver')) fail(`${rel} lazy ad loader missing`);
  if (!(pos('Quick Answer:') < pos('id="ad-top"') && pos('id="ad-top"') < pos('<h2>Overview</h2>') && pos('<h2>Overview</h2>') < pos('id="ad-mid"') && pos('id="ad-mid"') < pos('<h2>Frequently Asked Questions</h2>') && pos('<h2>Frequently Asked Questions</h2>') < pos('id="ad-bottom"') && pos('id="ad-bottom"') < pos('<hr>\n<p><small>&copy;'))) fail(`${rel} ad slots are out of order`);
  if (!isHome && pos('id="ad-bottom"') > pos('Related Cable &amp; Wire Specs')) fail(`${rel} #ad-bottom is not above Related links`);
  if (SUB) { if (!html.includes('id="subscribe-form"') || !html.includes(SUB) || pos('id="subscribe-box"') < pos('id="ad-bottom"')) fail(`${rel} subscribe form missing or misplaced`); }
  else if (html.includes('subscribe-form')) fail(`${rel} has a subscribe form but no endpoint is configured`);
  if (!unesc(t).endsWith(` | ${SITE}`)) fail(`${rel} title missing "| ${SITE}" suffix`);
  if (!html.includes(`&copy; ${YEAR} ${SITE}`)) fail(`${rel} footer missing © ${YEAR} ${SITE}`);
  for (const m of html.matchAll(/<(?:img|iframe|video|audio)[^>]+src="(https?:[^"]*)"/gi)) if (!m[1].startsWith(BASE)) fail(`${rel} loads external media ${m[1]}`);

  // 4. Links: every href internal, absolute and resolving
  const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  for (const href of hrefs) {
    totalLinks++;
    const h = internal(href);
    if (!h) { fail(`${rel} non-internal or non-absolute link ${href}`); continue; }
    if (!exists(h)) fail(`${rel} broken link ${href}`);
  }
  if (!isHome) {
    if (!hrefs.includes(BASE)) fail(`${rel} does not link back to the homepage`);
    const relBlock = (html.match(/<h3>Related Cable &amp; Wire Specs<\/h3>\n<ul>\n([\s\S]*?)<\/ul>/) || [])[1] || '';
    const relLinks = new Set([...relBlock.matchAll(/href="([^"]+)"/g)].map((m) => m[1]).filter((h) => h !== BASE && h !== pageUrl));
    if (relLinks.size !== 6) fail(`${rel} has ${relLinks.size} related sub-page links, expected 6`);
  }
}

const home = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
if (!home.includes(`<h1>${SITE}: `)) fail('homepage <h1> missing brand');
let homeLinked = 0;
for (const f of pages) { const rel = path.relative(DIST, path.dirname(f)); if (!rel) continue; if (home.includes(`href="${BASE}${rel.split(path.sep).join('/')}/"`)) homeLinked++; else fail(`homepage does not link to ${rel}`); }
if (homeLinked !== 100) fail(`homepage links to ${homeLinked} of 100 sub-pages`);

// Coax comparison data tables
for (const slug of ['rg6-vs-rg59', 'rg58-vs-lmr-400', '50-ohm-vs-75-ohm-coax']) {
  const h = fs.readFileSync(path.join(DIST, 'compare', slug, 'index.html'), 'utf8');
  if (!h.includes('Side-by-Side Spec Comparison (RG6 vs. RG59 vs. RG11 vs. RG58)') || !h.includes('Signal Loss (Attenuation per 100 ft) Table')) fail(`compare/${slug} missing coax tables`);
}

const sm = fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
const locs = [...sm.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
if (locs.length !== 101 || new Set(locs).size !== 101) fail('sitemap does not list 101 unique URLs');
for (const u of locs) if (!u.startsWith(BASE) || !exists(u)) fail(`sitemap URL does not resolve: ${u}`);
if (!fs.readFileSync(path.join(DIST, 'robots.txt'), 'utf8').includes(`Sitemap: ${BASE}sitemap.xml`)) fail('robots.txt sitemap line');
const rss = fs.readFileSync(path.join(DIST, 'feed.xml'), 'utf8');
const rlinks = [...rss.matchAll(/<item><title>[^<]*<\/title><link>([^<]+)<\/link>/g)].map((m) => m[1]);
if (rlinks.length !== 101 || new Set(rlinks).size !== 101) fail('feed.xml does not list 101 unique items');
for (const u of rlinks) if (!locs.includes(u)) fail(`feed item not in sitemap: ${u}`);
if (errors) { console.error(`${errors} problem(s)`); process.exit(1); }
console.log(`OK: ${pages.length} pages | favicon.svg + favicon.ico | canonical/hreflang/geo on all | ${titles.size} unique titles, ${descs.size} unique descriptions | Quick Answer + 3 FAQs + TechArticle/FAQPage JSON-LD on all | ${totalLinks} links, 0 broken | homepage -> ${homeLinked} sub-pages, every sub-page -> home + 6 related | largest page ${maxKb.toFixed(1)}KB, zero external CSS/JS (ads lazy-loaded near viewport) | bookmark/share + #ad-top/#ad-mid/#ad-bottom on all | wire logo + og:image on all | brand ${SITE} | subscribe form ${SUB ? 'ON' : 'OFF (no endpoint yet)'}`);
