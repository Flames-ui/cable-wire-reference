#!/usr/bin/env node
// Verifies internal links, page count, sizes and required SEO tags in dist/
'use strict';
const fs = require('fs'), path = require('path');
let BASE = process.env.BASE_URL || 'https://flames-ui.github.io/cable-wire-reference/';
if (!BASE.endsWith('/')) BASE += '/';
const DIST = path.join(__dirname, '..', 'dist');
const pages = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); fs.statSync(p).isDirectory() ? walk(p) : f === 'index.html' && pages.push(p); } })(DIST);
let errors = 0; const fail = (m) => { errors++; console.error('ERROR: ' + m); };
if (pages.length !== 101) fail(`expected 101 pages, found ${pages.length}`);
const titles = new Set(), descs = new Set();
for (const f of pages) {
  const html = fs.readFileSync(f, 'utf8'), rel = path.relative(DIST, f);
  const kb = Buffer.byteLength(html) / 1024; if (kb >= 25) fail(`${rel} is ${kb.toFixed(1)}KB`);
  for (const need of ['<html lang="en-US">', 'name="geo.region" content="US"', 'rel="canonical"', 'hreflang="en-US"', 'application/ld+json', 'AD_SLOT_TOP', 'AD_SLOT_MID', 'AD_SLOT_BOTTOM', 'Frequently Asked Questions', 'Quick Answer'])
    if (!html.includes(need)) fail(`${rel} missing ${need}`);
  const t = (html.match(/<title>(.*?)<\/title>/) || [])[1] || ''; const d = (html.match(/name="description" content="(.*?)"/) || [])[1] || '';
  if (titles.has(t)) fail(`duplicate title ${t}`); titles.add(t);
  if (descs.has(d)) fail(`duplicate description in ${rel}`); descs.add(d);
  const ld = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s); try { JSON.parse(ld[1]); } catch (e) { fail(`${rel} invalid JSON-LD`); }
  for (let [, href] of html.matchAll(/href="([^"]+)"/g)) {
    href = href.split('#')[0];
    if (!href.startsWith(BASE)) { fail(`${rel} non-internal or non-absolute link ${href}`); continue; }
    const target = path.join(DIST, href.slice(BASE.length), href.endsWith('/') ? 'index.html' : '');
    if (!fs.existsSync(target)) fail(`${rel} broken link ${href}`);
  }
}
const home = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
for (const f of pages) { const rel = path.relative(DIST, path.dirname(f)); if (rel && !home.includes(`href="${BASE}${rel.split(path.sep).join('/')}/"`)) fail(`homepage does not link to ${rel}`); }
const sm = fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
if ((sm.match(/<loc>/g) || []).length !== 101) fail('sitemap does not list 101 URLs');
if (!fs.readFileSync(path.join(DIST, 'robots.txt'), 'utf8').includes(`Sitemap: ${BASE}sitemap.xml`)) fail('robots.txt sitemap line');
if (errors) { console.error(`${errors} problem(s)`); process.exit(1); }
console.log(`OK: ${pages.length} pages, 0 broken internal links, all pages < 25KB`);
