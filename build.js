#!/usr/bin/env node
// Zero-dependency static generator: data/*.json -> dist/*.html, sitemap.xml, robots.txt
'use strict';
const fs = require('fs');
const path = require('path');

const SITE_CFG = JSON.parse(fs.readFileSync(path.join(__dirname, 'site.config.json'), 'utf8'));
let BASE = process.env.BASE_URL || SITE_CFG.site_url;
if (!BASE.endsWith('/')) BASE += '/';
const BUILD_DATE = new Date().toISOString().slice(0, 10);
const DIST = path.join(__dirname, 'dist');
const SITE = SITE_CFG.site_name;

const load = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, 'data', f), 'utf8'));
const gauges = load('gauges.json');
const pinouts = load('pinouts.json');
const codes = load('wire-codes.json');
const comps = load('comparisons.json');
const conv = load('conversions.json');
const all = [...gauges, ...pinouts, ...codes, ...comps];
const bySlug = Object.fromEntries(all.map((p) => [p.slug, p]));

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const url = (p) => BASE + (p.path || '');
const link = (p, label) => `<a href="${url(p)}">${esc(label || p.name)}</a>`;
const amp = (v) => (v == null ? 'N/A' : v + 'A');
// HTML5 optional end tags (</td>, </th>, </tr>) omitted to stay under 25KB
const td = (cells, th) => '<tr>' + cells.map((c) => `<${th ? 'th' : 'td'}>${c}`).join('');
const table = (head, rows) => `<table border="1" cellpadding="3" cellspacing="0" style="width:100%; max-width:100%; border-collapse:collapse; font-size:clamp(10px, 2.9vw, 16px); overflow-wrap:break-word;">\n${td(head, true)}\n${rows.map((r) => td(r)).join('\n')}\n</table>`;
const kv = (pairs) => table(['Spec', 'Value'], pairs.map(([a, b]) => [esc(a), esc(b)]));

// ---------- related pages (always 6) ----------
const GAUGE_XLINKS = {
  awg: ['nm-b-romex', 'thhn', 'copper-vs-aluminum-wire', 'stranded-vs-solid-wire'],
  metric: ['copper-vs-aluminum-wire', 'pv-solar-wire', 'thhn', 'stranded-vs-solid-wire'],
};
function related(p) {
  const out = [];
  const push = (s) => { const q = typeof s === 'string' ? bySlug[s] : s; if (q && q.slug !== p.slug && !out.includes(q)) out.push(q); };
  (p.rel || []).forEach(push);
  if (p.type === 'awg' || p.type === 'metric') {
    const list = gauges.filter((g) => g.type === p.type);
    const i = list.indexOf(p);
    [list[i - 1], list[i + 1]].forEach((q) => q && push(q));
    if (p.type === 'metric') push(gauges.find((g) => g.alias === p.near_awg));
    if (p.type === 'awg' && p.mm2 > 1) push(gauges.filter((g) => g.type === 'metric').sort((a, b) => Math.abs(a.mm2 - p.mm2) - Math.abs(b.mm2 - p.mm2))[0]);
    const small = p.type === 'awg' && ['20', '22', '24', '26', '28'].includes(p.alias);
    const cord = p.type === 'awg' && ['16', '18'].includes(p.alias);
    (small ? ['ul-1007', 'ul-1061', 'cat5e', 'stranded-vs-solid-wire'] : p.a75 >= 85 ? ['ser-cable', 'xhhw-2', 'copper-vs-aluminum-wire', 'thwn-2'] : cord ? ['svt', 'sjoow', 'iec-c13-c14', 'trailer-4-pin'] : GAUGE_XLINKS[p.type]).forEach(push);
  }
  const same = all.filter((q) => q.type === p.type && (!p.group || q.group === p.group));
  same.forEach(push);
  all.filter((q) => q.type === p.type).forEach(push);
  return out.slice(0, 6);
}

// ---------- spec section per type ----------
function specs(p) {
  if (p.type === 'awg' || p.type === 'metric') {
    const rows = [
      ['Diameter (solid)', `${p.d_in} in (${p.d_mm} mm)`],
      ['Cross-sectional area', `${p.mm2} mm&sup2; / ${p.cmil.toLocaleString('en-US')} circular mils`],
      ['Resistance (copper, 20&deg;C / 68&deg;F)', `${p.r_kft} &Omega; per 1,000 ft / ${p.r_km} &Omega; per km`],
    ];
    if (p.type === 'metric') rows.push(['Nearest US size (not larger)', `${p.near_awg} AWG`], ['IEC 60364-5-52 typical rating (PVC, conduit in wall)', `${p.iec_amps} A`]);
    const lbl = p.type === 'metric' ? ` (as ${p.near_awg} AWG)` : '';
    rows.push(
      ['NEC ampacity @ 60&deg;C (140&deg;F)' + lbl, amp(p.a60)],
      ['NEC ampacity @ 75&deg;C (167&deg;F)' + lbl, amp(p.a75)],
      ['NEC ampacity @ 90&deg;C (194&deg;F)' + lbl, amp(p.a90)],
      ['Recommended breaker size', esc(p.breaker)],
      ['Common US applications', esc(p.apps)],
    );
    return `<h2>${esc(p.short)} Wire Specifications</h2>\n${table(['Property', 'Value'], rows)}\n<p><small>Ampacity per NEC Table 310.16 (not more than 3 current-carrying conductors, 30&deg;C/86&deg;F ambient). Diameter and resistance above are for solid annealed copper at 20&deg;C. Final sizing depends on terminations (NEC 110.14(C)), derating, and your local AHJ.</small></p>\n${strandTable(p)}\n${cuAlTable(p)}\n${configBlock(p)}\n${convTable(p)}`;
  }
  if (p.type === 'pinout') {
    let h = `<h2>${esc(p.name.replace(/ Pinout.*$/, ''))} Pinout Table</h2>\n` + table(['Pin', 'Wire Color (US)', 'Signal', 'Voltage / Current', 'Wiring Notes'], p.rows.map((r) => [esc(r.pin), esc(r.color), esc(r.signal), esc(r.volt), esc(r.notes)]));
    if (p.note) h += `\n<p><small>${esc(p.note)}</small></p>`;
    if (p.specs.length) h += `\n<h2>Key Specs</h2>\n` + kv(p.specs);
    return h;
  }
  if (p.type === 'cable') {
    return `<h2>${esc(p.name)} Specifications</h2>\n` + kv([
      ['Voltage rating', p.volt], ['Max temperature (dry / wet)', p.temp], ['Conductor material', p.cond],
      ['Insulation / jacket', p.ins], ['Impedance', p.imp], ['NEC / UL code & applications', p.code], ...p.extra]);
  }
  if (p.type === 'compare') {
    return `<h2>${esc(p.x)} vs ${esc(p.y)}: Side-by-Side</h2>\n` + table(['Attribute', esc(p.x), esc(p.y)], p.rows.map((r) => [`<b>${esc(r.attr)}</b>`, esc(r.x), esc(r.y)])) + `\n<p><b>Bottom line:</b> ${esc(p.verdict)}</p>`;
  }
}


// ---------- master-table sections for gauge pages ----------
const f3 = (v) => (v == null ? '-' : v);
function strandTable(p) {
  const t = p.nec_t8, rows = [];
  const lab = p.short;
  if (p.type === 'awg') {
    rows.push(['Solid', '1', `${t && t.solid_dia ? t.solid_dia : p.d_in} in (${((t && t.solid_dia ? t.solid_dia : p.d_in) * 25.4).toFixed(2)} mm)`, (t ? t.cmil : p.cmil).toLocaleString('en-US'), t && t.cu_solid ? t.cu_solid : '-', t && t.solid_dia ? 'NEC Ch. 9 Table 8' : 'Calculated (ASTM B258)']);
    if (t) rows.push([`Stranded (Class B)`, `${t.str_n}`, `${t.str_dia} in (${(t.str_dia * 25.4).toFixed(2)} mm)`, t.cmil.toLocaleString('en-US'), t.cu_str, 'NEC Ch. 9 Table 8']);
  } else {
    rows.push(['Solid (Class 1)', '1', `${p.d_in} in (${p.d_mm} mm)`, p.cmil.toLocaleString('en-US'), '-', 'Calculated']);
  }
  for (const c of p.constructions) rows.push([`${c.n}-strand concentric`, `${c.n} x ${c.strand_in} in (~${c.strand_awg} AWG)`, `${c.od_in} in (${c.od_mm} mm)`, p.cmil.toLocaleString('en-US'), '-', p.type === 'metric' ? `Calculated; IEC 60228 Class 2 min. ${p.iec_class2_strands} strands` : 'Calculated, uncompressed']);
  return `<h2 id="solid-stranded">${esc(lab)} Solid vs Stranded Dimensions</h2>\n` + table(['Construction', 'Strands', 'Overall Diameter', 'Area (cmil)', 'Cu DC &Omega;/1,000 ft @75&deg;C', 'Source'], rows) +
    `\n<p><small>Stranded wire has the same copper area (circular mils) and the same NEC ampacity as solid, but a larger overall diameter. Calculated rows use concentric lay geometry; compressed and compact strand is smaller. Check the manufacturer spec sheet for insulated OD.</small></p>`;
}
function cuAlTable(p) {
  const lbl = p.type === 'metric' ? ` (as ${p.near_awg} AWG)` : '';
  const r = (c, a) => [amp(c), a == null ? 'N/A' : a + 'A'];
  return `<h2 id="ampacity">${esc(p.short)} Copper vs Aluminum Ampacity${lbl}</h2>\n` + table(['NEC 310.16 Column / Cable Types', 'Copper', 'Aluminum'], [
    ['60&deg;C: NM-B (Romex), UF-B', ...r(p.a60, p.al60)],
    ['75&deg;C: THWN, XHHW, USE, SE/SER; most breaker terminals', ...r(p.a75, p.al75)],
    ['90&deg;C: THHN, THWN-2, XHHW-2 (derating base)', ...r(p.a90, p.al90)],
  ]) + `\n<p><small>NM-B and UF-B ampacity is limited to the 60&deg;C column (NEC 334.80, 340.80) even though conductors are 90&deg;C rated. Aluminum is not listed below 12 AWG. Overcurrent protection for 14, 12 and 10 AWG copper is capped at 15A, 20A and 30A (NEC 240.4(D)).</small></p>`;
}
function convTable(p) {
  let rows;
  if (p.type === 'awg') rows = [['AWG', p.alias], ['Circular mils', p.cmil.toLocaleString('en-US')], ['Exact metric area', p.mm2 + ' mm&sup2;'], ['Nearest IEC size below', p.iec_below ? p.iec_below + ' mm&sup2;' : 'Smaller than 0.5 mm&sup2;'], ['Nearest IEC size above', p.iec_above ? p.iec_above + ' mm&sup2;' : '-']];
  else { const i = conv.iec_to_awg.find((x) => x.mm2 === p.mm2); rows = [['Metric size', p.mm2 + ' mm&sup2;'], ['Circular mils', p.cmil.toLocaleString('en-US')], ['Nearest AWG', i.nearest], ['Next larger AWG/kcmil', i.next_larger], ['Not-larger AWG (used for NEC ampacity above)', p.near_awg + ' AWG']]; }
  return `<h2 id="conversion">${esc(p.short)} Metric / AWG Conversion</h2>\n` + table(['Conversion', 'Value'], rows) + `\n<p><small>Full bidirectional AWG, kcmil (MCM) and mm&sup2; chart from 28 AWG to 1000 kcmil: <a href="${BASE}#master">Master Wire Table</a>.</small></p>`;
}

// ---------- extra reference blocks (RJ45, USB-C, THHN, AWG configs) ----------
const apps = load('applications.json');
const ref = load('reference-tables.json');
const coax = load('coax-tables.json');
const COAX_SLUGS = ['rg6-vs-rg59', 'rg58-vs-lmr-400', '50-ohm-vs-75-ohm-coax'];
const tbl = (head, rows) => table(head, rows.map((r) => r.map((c) => c)));
const WC = { O: '#f60', G: '#090', B: '#06c', N: '#741' };
const T568 = { A: ['wG', 'G', 'wO', 'B', 'wB', 'O', 'wN', 'N'], B: ['wO', 'O', 'wG', 'B', 'wB', 'G', 'wN', 'N'] };
function plug(std, x) {
  let s = `<g transform="translate(${x})"><text x="90" y="12" text-anchor="middle">T568${std}</text><rect x="5" y="18" width="170" height="92" fill="none" stroke="#000"/><rect x="60" y="110" width="60" height="10"/>`;
  T568[std].forEach((w, i) => {
    const px = 15 + i * 20, col = WC[w.slice(-1)];
    s += w[0] === 'w' ? `<rect x="${px}" y="26" width="14" height="70" fill="#fff" stroke="${col}"/><rect x="${px + 5}" y="26" width="4" height="70" fill="${col}"/>` : `<rect x="${px}" y="26" width="14" height="70" fill="${col}"/>`;
    s += `<text x="${px + 7}" y="106" text-anchor="middle">${i + 1}</text>`;
  });
  return s + '</g>';
}
function rj45Svg(stds, label) {
  const w = stds.length * 190;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="140" viewBox="0 0 ${w} 140" style="max-width:100%; height:auto;" role="img" aria-label="${label}" font-family="Arial" font-size="11"><title>${label}</title>${stds.map((s, i) => plug(s, i * 190)).join('')}<text x="${w / 2}" y="135" text-anchor="middle" font-size="9">Contacts up, clip facing down, cable toward you; pin 1 on the left</text></svg>`;
}
function usbcSvg() {
  const top = ref.usbc_sym.map((r) => [r[0], r[1]]), bot = ref.usbc_sym.map((r) => [r[3], r[2]]).reverse().reverse();
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="460" height="150" viewBox="0 0 460 150" style="max-width:100%; height:auto;" role="img" aria-label="USB-C 24-pin receptacle pinout diagram" font-family="Arial" font-size="7" text-anchor="middle"><title>USB-C 24-pin receptacle pinout, A1-A12 top row, B12-B1 bottom row</title><rect x="10" y="30" width="440" height="90" rx="45" fill="none" stroke="#000" stroke-width="2"/><rect x="40" y="68" width="380" height="14" fill="#ccc"/>`;
  for (let i = 0; i < 12; i++) {
    const x = 52 + i * 32;
    s += `<rect x="${x - 6}" y="52" width="12" height="16" fill="#c90"/><text x="${x}" y="48">${top[i][0]}</text><text x="${x}" y="22">${top[i][1]}</text>`;
    s += `<rect x="${x - 6}" y="82" width="12" height="16" fill="#c90"/><text x="${x}" y="108">${bot[i][0]}</text><text x="${x}" y="134">${bot[i][1]}</text>`;
  }
  return s + '<text x="230" y="147" font-size="8">Receptacle face view (looking into the port)</text></svg>';
}
const RJ45_SLUGS = ['rj45-t568a', 'rj45-t568b', 'rj45-crossover', 'cat5e', 'cat6', 'cat6a', 't568a-vs-t568b'];
function rj45Blocks(p) {
  const svg = p.slug === 'rj45-t568a' ? rj45Svg(['A'], 'RJ45 T568A pinout diagram') : p.slug === 'rj45-crossover' ? rj45Svg(['A', 'B'], 'RJ45 crossover cable diagram, T568A to T568B') : p.slug === 't568a-vs-t568b' ? rj45Svg(['A', 'B'], 'T568A vs T568B pinout diagram') : rj45Svg(['B'], 'RJ45 T568B pinout diagram');
  return `<h2 id="diagram">${p.slug === 'rj45-crossover' ? 'Crossover' : p.slug.includes('568a') && p.type === 'pinout' ? 'T568A' : p.slug === 't568a-vs-t568b' ? 'T568A vs T568B' : 'T568B'} Pinout Diagram</h2>\n${svg}
<h2 id="pairs">Pair Number Mapping (Bell / USOC Color Legend)</h2>
${tbl(['Pair', 'Color', 'Tip / Ring Wires', 'USOC Pins', 'T568B Pins', 'T568A Pins'], ref.rj45_pairs)}
<p><small>White-striped wire is the tip (+), solid color is the ring (-). Pair 1 (blue) always sits on center pins 4-5.</small></p>
<h2 id="poe">PoE (Power over Ethernet) Pins &amp; Wattage</h2>
${tbl(['Mode', 'Positive Pins', 'Negative Pins', 'Notes'], ref.poe_modes)}
${tbl(['Standard', 'Power at Switch (PSE)', 'Power at Device (PD)', 'Pairs', 'Voltage', 'Typical Devices'], ref.poe_levels)}
<p><small>Devices must accept either polarity and either mode. Use solid copper 24-23 AWG cable (not CCA) for PoE++, and keep runs within 100 m (328 ft).</small></p>
<h2 id="rollover">Rolled / Cisco Console (Rollover) Pinout</h2>
${tbl(['End 1 Pin', 'End 2 Pin', 'Console Signal (End 1)', 'Wire Color End 1 / End 2 (T568B)'], ref.rollover)}
<p><small>Pins 1-8 are reversed to 8-1. Used with an RJ45-to-DB9 adapter to configure Cisco and other network gear over RS-232.</small></p>
<h2 id="t1">T1 / E1 (RJ48C) Pinout</h2>
${tbl(['Pin', 'Signal', 'T568B Color', 'T1 Crossover To'], ref.t1)}
<p><small>T1/E1 uses only pins 1, 2, 4 and 5. A T1 crossover swaps 1-4 and 2-5.</small></p>`;
}
function usbcBlocks() {
  return `<h2 id="diagram">USB-C 24-Pin Diagram</h2>\n${usbcSvg()}
<h2 id="symmetric">Symmetrical 24-Pin Receptacle Table (A1-A12 vs B12-B1)</h2>
${tbl(['Pin A', 'Signal', 'Signal', 'Pin B'], ref.usbc_sym)}
<p><small>Each A pin sits directly opposite its B partner, so the plug works in either orientation.</small></p>
<h2 id="plug">Receptacle vs Plug Differences</h2>
${tbl(['Pin(s)', 'Receptacle', 'Plug / Cable', 'Why It Matters'], ref.usbc_plug)}
<h2 id="colors">USB-C Wire Color Code</h2>
${tbl(['Signal', 'Typical Wire Color', 'Function'], ref.usbc_colors)}
<p><small>Colors for VBUS, GND, D+ and D- follow USB convention; CC and VCONN colors vary by manufacturer. SuperSpeed pairs are usually individually shielded micro-coax.</small></p>
<h2 id="resistors">CC Pull-Up / Pull-Down Resistor Cheat Sheet</h2>
${tbl(['Cable / Device', 'Resistor', 'Effect'], ref.usbc_cc)}`;
}
function thhnBlocks(p) {
  let h = `<h2 id="letters">What the Letters Stand For</h2>\n${tbl(['Letter', 'Meaning', 'What It Means on the Wire'], ref.thhn_letters)}`;
  if (p.slug === 'thhn-vs-thwn-2' || p.slug === 'thhn' || p.slug === 'thwn-2') h += `\n<h2 id="temps">Temperature &amp; Location Comparison</h2>\n${tbl(['Type', 'Dry', 'Damp', 'Wet', 'Notes'], ref.thhn_temps)}`;
  if (p.slug === 'thhn-vs-thwn-2' || p.slug === 'thwn-2') h += `\n<h2 id="derating">NEC 310.16 Derating &amp; Termination Rule</h2>
<p>THWN-2 lets electricians start derating and ambient temperature correction from the <b>90&deg;C column</b> of NEC Table 310.16, even inside wet conduit. Final circuit ampacity is still limited to the <b>75&deg;C column</b> (or 60&deg;C for most equipment 100A and below and 14-1 AWG, per NEC 110.14(C)) unless the breaker lugs and equipment terminations are also rated 90&deg;C.</p>
${tbl(['Example: 4 current-carrying 10 AWG Cu THWN-2 in wet conduit', 'Value'], [['90&deg;C column ampacity', '40A'], ['80% adjustment for 4-6 conductors (310.15(C)(1))', '40A x 0.80 = 32A'], ['75&deg;C termination limit', '35A'], ['Usable ampacity (lower of the two)', '32A'], ['Max breaker (240.4(D))', '30A']])}`;
  return h;
}
function configBlock(p) {
  if (!p.configs) return '';
  return `<h2 id="uses">${esc(p.short)} Appliance &amp; Conductor Configurations</h2>\n${tbl(['Configuration', 'Cable Type', 'Typical US Household &amp; Solar Uses', 'Breaker'], p.configs.map((r) => r.map(esc)))}\n<p><small>"/2" = 2 insulated conductors + bare ground; "/3" = 3 insulated conductors + ground (needed for 120/240V loads like dryers and ranges). Confirm with the appliance nameplate and NEC 110.3(B).</small></p>`;
}
function coaxBlocks() {
  return `<h2 id="coax-specs">Side-by-Side Spec Comparison (RG6 vs. RG59 vs. RG11 vs. RG58)</h2>
${tbl(coax.spec_head, coax.spec.map((r) => [`<b>${r[0]}</b>`, ...r.slice(1)]))}
<h2 id="signal-loss">Signal Loss (Attenuation per 100 ft) Table</h2>
${tbl(coax.loss_head, coax.loss)}
<p><small>${esc(coax.loss_note)}</small></p>`;
}
function extraBlocks(p) {
  if (COAX_SLUGS.includes(p.slug)) return coaxBlocks();
  if (RJ45_SLUGS.includes(p.slug)) return rj45Blocks(p);
  if (p.slug === 'usb-c-24-pin') return usbcBlocks();
  if (['thhn-vs-thwn-2', 'thhn', 'thwn-2', 'xhhw-2'].includes(p.slug)) return thhnBlocks(p);
  return '';
}
function appsTable() {
  return `<h2 id="applications">Applications by Wire Size (NM-B / UF-B Romex)</h2>\n${tbl(['Cable', 'Breaker', 'What It Powers'], apps.rows.map((r) => [`<a href="${BASE}awg/${r.awg}-awg-wire-specs/">${r.cable}</a>`, r.breaker, esc(r.uses)]))}\n<p><small>${esc(apps.note)}</small></p>`;
}

// ---------- page shell ----------
function jsonld(p, c, pageUrl, isHome) {
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'TechArticle', headline: c.title, description: c.description, url: pageUrl, inLanguage: 'en-US',
        datePublished: BUILD_DATE, dateModified: BUILD_DATE, mainEntityOfPage: pageUrl,
        author: { '@type': 'Organization', name: SITE, url: BASE }, publisher: { '@type': 'Organization', name: SITE, url: BASE },
        about: p.name, audience: { '@type': 'Audience', geographicArea: { '@type': 'Country', name: 'United States' } } },
      ...(isHome ? [{ '@type': 'WebSite', name: SITE, url: BASE, inLanguage: 'en-US', publisher: { '@type': 'Organization', name: SITE, url: BASE } }] : []),
      { '@type': 'FAQPage', mainEntity: c.faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
    ],
  }).replace(/</g, '\\u003c');
}
const SUBSCRIBE_URL = process.env.SUBSCRIBE_URL || SITE_CFG.subscribe_endpoint || '';
const UTIL_BAR = `<p>
<button type="button" onclick="bookmarkPage()">&#9733; Bookmark Reference</button>
<button type="button" onclick="sharePage()">&#8599; Share / Copy Link</button>
<small id="action-status"></small>
</p>`;
const AD_TOP = `<!-- AD_SLOT_TOP -->
<hr>
<div align="center" id="ad-top" data-ad="native" style="clear:both; width:100%; max-width:100%; box-sizing:border-box; overflow:hidden; text-align:center; margin:24px 0; padding:0 4px; min-height:100px;"></div>
<hr>`;
const AD_MID = `<!-- AD_SLOT_MID -->
<div align="center" id="ad-mid" data-ad="banner" style="clear:both; width:100%; max-width:100%; box-sizing:border-box; overflow:hidden; text-align:center; margin:24px 0; padding:0 4px; min-height:250px;"></div>`;
const AD_BOTTOM = `<!-- AD_SLOT_BOTTOM -->
<div align="center" id="ad-bottom" data-ad="banner" style="clear:both; width:100%; max-width:100%; box-sizing:border-box; overflow:hidden; text-align:center; margin:24px 0; padding:0 4px; min-height:250px;"></div>`;
const SUBSCRIBE_BOX = `<hr>
<div align="center" id="subscribe-box">
<p><b>Get New NEC Ampacity &amp; Pinout Updates:</b> Enter your email to receive alerts when we add new wiring tables and offline reference sheets.</p>
<form id="subscribe-form" onsubmit="submitEmail(event)">
<input type="email" id="sub-email" name="email" placeholder="you@example.com" required>
<button type="submit">Subscribe</button>
</form>
<p><small id="sub-status"></small></p>
</div>`;
const SCRIPT = `<script>
function bookmarkPage(){var m=navigator.platform.toUpperCase().indexOf('MAC')>=0;document.getElementById('action-status').textContent=' Press '+(m?'Cmd+D':'Ctrl+D')+' (or tap browser menu -> Add Bookmark) to save.';}
function sharePage(){var s=document.getElementById('action-status');if(navigator.share){navigator.share({title:document.title,url:location.href}).catch(function(){});}else if(navigator.clipboard){navigator.clipboard.writeText(location.href).then(function(){s.textContent=' Link copied to clipboard!';});}else{s.textContent=' Copy this link: '+location.href;}}
${SUBSCRIBE_URL ? `function submitEmail(e){e.preventDefault();var i=document.getElementById('sub-email'),s=document.getElementById('sub-status');s.textContent=' Saving...';fetch('${SUBSCRIBE_URL}',{method:'POST',mode:'no-cors',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({email:i.value,source:location.href})}).then(function(){s.textContent=' Subscribed! Thanks for joining.';i.value='';}).catch(function(){s.textContent=' Error saving email. Please try again.';});}\n` : ''}(function(){var S='scr'+'ipt',T='sty'+'le',N='65f235406828826e1dde5d5ff74b450c',K='317badf1f9fdc80321195acefcf10a9c';
function load(el){if(el.getAttribute('data-ad')==='native'){var d=document.createElement('div');d.id='container-'+N;d.style.width='100%';d.style.maxWidth='100%';d.style.overflow='hidden';el.appendChild(d);var s=document.createElement(S);s.async=true;s.setAttribute('data-cfasync','false');s.src='https://bicea.org/21/'+N;el.appendChild(s);}else{var f=document.createElement('iframe');f.width='300';f.height='250';f.title='Advertisement';f.setAttribute('scrolling','no');f.setAttribute('frameborder','0');f.style.border='0';f.style.display='block';f.style.transformOrigin='0 0';var w=document.createElement('div');w.style.margin='0 auto';w.style.width='300px';w.style.height='250px';w.style.overflow='hidden';w.appendChild(f);var fit=function(){var a=el.clientWidth-8,s=a<300?a/300:1;w.style.width=(300*s)+'px';w.style.height=(250*s)+'px';el.style.minHeight=(250*s)+'px';f.style.transform=s<1?'scale('+s+')':'';};fit();window.addEventListener('resize',fit);f.srcdoc='<!DOCTYPE html><html><head><'+T+'>html,body{margin:0;padding:0;overflow:hidden}</'+T+'></head><body><'+S+'>atOptions={"key":"'+K+'","format":"iframe","height":250,"width":300,"params":{}};</'+S+'><'+S+' data-cfasync="false" src="https://bicea.org/22/'+K+'"></'+S+'></body></html>';el.appendChild(w);}}
var els=[].slice.call(document.querySelectorAll('[data-ad]'));
if('IntersectionObserver' in window){var io=new IntersectionObserver(function(es){es.forEach(function(x){if(x.isIntersecting){io.unobserve(x.target);load(x.target);}});},{rootMargin:'300px 0px'});els.forEach(function(el){io.observe(el);});}else{els.forEach(load);}})();
</script>`;
const YEAR = BUILD_DATE.slice(0, 4);
const FEED = [];
function page({ p, c, pageUrl, body, isHome }) {
  const title = `${c.title} | ${SITE}`;
  FEED.push({ title: c.title, description: c.description, url: pageUrl, category: p.category || p.type || (isHome ? 'Home' : '') });
  return `<!DOCTYPE html>
<html lang="en-US">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="google-site-verification" content="TPdBwSddVhn7c5NyU_bNYVCob-6CyyUWEP79Iuq-ook" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(c.description)}">
<meta name="geo.region" content="US">
<link rel="icon" href="${BASE}favicon.svg" type="image/svg+xml">
<link rel="icon" href="${BASE}favicon.ico" sizes="48x48">
<link rel="apple-touch-icon" href="${BASE}apple-touch-icon.png">
<meta property="og:type" content="${isHome ? 'website' : 'article'}">
<meta property="og:site_name" content="${SITE}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(c.description)}">
<meta property="og:url" content="${pageUrl}">
<meta property="og:image" content="${BASE}og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${SITE} logo: free US wiring reference charts">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${BASE}og-image.png">
<link rel="alternate" type="application/rss+xml" title="${esc(SITE)} RSS" href="${BASE}feed.xml">
<link rel="canonical" href="${pageUrl}">
<link rel="alternate" hreflang="en-US" href="${pageUrl}">
<script type="application/ld+json">${jsonld(p, { ...c, title }, pageUrl, isHome)}</script>
</head>
<body>
<p><a href="${BASE}"><img src="${BASE}favicon.svg" width="32" height="32" alt="${SITE} logo" align="absmiddle"> <b>${SITE}</b></a></p>
${isHome ? '' : `<p><a href="${BASE}">[&larr; Back to ${SITE} Master Cable Cheat Sheet]</a></p>\n`}${UTIL_BAR}
<h1>${esc(isHome ? SITE + ': Master Cable & Wire Cheat Sheet (US / NEC)' : p.name)}</h1>
<table border="1" cellpadding="8" cellspacing="0" style="width:100%; max-width:100%; border-collapse:collapse; overflow-wrap:anywhere;"><tr><td><b>Quick Answer: ${esc(c.quick_answer)}</b></td></tr></table>
${AD_TOP}
${body}
${AD_MID}
<h2>Frequently Asked Questions</h2>
${c.faqs.map((f) => `<h3>${esc(f.q)}</h3>\n<p>${esc(f.a)}</p>`).join('\n')}
${AD_BOTTOM}
${isHome ? '' : `<p><small>Master wire tables: <a href="${BASE}#master">Solid/Stranded + Cu/Al Ampacity</a> | <a href="${BASE}#metric">Metric &harr; AWG/MCM</a></small></p>\n<h3>Related Cable &amp; Wire Specs</h3>\n<ul>\n${related(p).map((q) => `<li>${link(q)}</li>`).join('\n')}\n</ul>\n`}${SUBSCRIBE_URL ? SUBSCRIBE_BOX + '\n' : ''}<hr>
<p><small>&copy; ${YEAR} ${SITE} &middot; US reference based on NEC (NFPA 70), TIA/EIA and UL standards. For information only; verify with the current code adopted by your local AHJ and a licensed electrician. Updated ${BUILD_DATE}. <a href="${BASE}">Home</a></small></p>
${SCRIPT}
</body>
</html>
`;
}
function subpage(p) {
  const c = p.content;
  if (!c) throw new Error('Missing content for ' + p.path);
  const body = `<h2>Overview</h2>\n<p>${esc(c.overview)}</p>\n${specs(p)}\n${extraBlocks(p)}`;
  return page({ p, c, pageUrl: url(p), body });
}

// ---------- homepage ----------
function home() {
  const awg = gauges.filter((g) => g.type === 'awg');
  const met = gauges.filter((g) => g.type === 'metric');
  const t568b = bySlug['rj45-t568b'].rows, t568a = bySlug['rj45-t568a'].rows;
  const c = {
    title: 'Cable & Wire Cheat Sheet: AWG Chart, Pinouts & Color Codes',
    description: 'Free US cable and wire cheat sheet: AWG to mm2 chart, NEC ampacity, RJ45 T568A/B, USB, HDMI and audio pinouts, AC/DC color codes, coax and fiber specs.',
    quick_answer: 'For US copper building wire, 14 AWG is protected at 15A, 12 AWG at 20A and 10 AWG at 30A under NEC 240.4(D). This one-page cheat sheet links to 100 detailed wire gauge, pinout, cable code and comparison references.',
    faqs: [
      { q: 'What size wire do I need for a 20 amp circuit?', a: 'Use 12 AWG copper for a 20A branch circuit. NEC 240.4(D) limits 12 AWG copper to a 20A overcurrent device, and 14 AWG is limited to 15A.' },
      { q: 'What is the difference between T568A and T568B?', a: 'Only the orange and green pairs swap positions (pins 1-2 and 3-6). Performance is identical; use the same standard on both ends of a straight-through cable.' },
      { q: 'What are the standard US electrical wire colors?', a: 'For 120/240V: black and red are hot, white or gray is neutral, and green or bare copper is ground. For 277/480V, brown, orange and yellow hots with gray neutral are common practice.' },
    ],
  };
  const sec = (title, type, group) => `<h3>${title}</h3>\n<p>` + all.filter((p) => p.type === type && (!group || p.group === group)).map((p) => link(p, p.short || p.name.replace(/ (Pinout|Wiring Diagram|Cable Pinout & Specs|Coaxial Cable).*$/, ''))).join(' | ') + '</p>';
  const body = `<h2>Overview</h2>
<p>Text-only US reference for electricians and DIYers, per NEC (NFPA 70), TIA-568 and UL. Imperial first, metric in parentheses. Click any link for full specs and FAQs.</p>
<h2 id="master">Master Wire Table: Solid/Stranded, Cu/Al Ampacity, mm&sup2; (28 AWG to 1000 kcmil)</h2>
<p><small>Ampacity 60/75/90&deg;C per NEC 310.16 (60&deg;C = NM-B/UF-B, 75&deg;C = THWN/XHHW/SER, 90&deg;C = THHN/THWN-2/XHHW-2). Diameters per NEC Ch. 9 Table 8 (bare). 14/12/10 AWG Cu breakers max 15/20/30A.</small></p>
${table(['Size', 'cmil', 'mm&sup2;', 'Solid in', 'Strand n / in', 'Cu A', 'Al A', 'IEC'], conv.master.map((r) => [r.slug ? `<a href="${BASE}awg/${r.slug}/">${r.size}</a>` : r.size + ' kcmil', r.cmil.toLocaleString('en-US'), r.mm2, r.solid_in || '-', `${r.str_n}/${r.str_in}`, r.cu ? r.cu.join('/') : '-', r.al ? r.al.join('/') : '-', r.iec]))}
<h2 id="metric">Metric mm&sup2; to AWG / kcmil</h2>
${table(['mm&sup2;', 'cmil', 'Nearest', 'Next larger'], conv.iec_to_awg.map((r) => { const m = gauges.find((g) => g.type === 'metric' && g.mm2 === r.mm2); return [m ? `<a href="${url(m)}">${r.mm2}</a>` : r.mm2, r.cmil.toLocaleString('en-US'), r.nearest, r.next_larger]; }))}
${appsTable()}
<h2>RJ45 T568A vs T568B</h2>
<p><small>Pinout diagrams: <a href="${url(bySlug['rj45-t568b'])}#diagram">T568B</a> | <a href="${url(bySlug['rj45-t568a'])}#diagram">T568A</a> | <a href="${url(bySlug['rj45-crossover'])}#diagram">Crossover</a> | <a href="${url(bySlug['usb-c-24-pin'])}#diagram">USB-C</a></small></p>
${table(['Pin', 'T568A', 'T568B'], t568a.map((r, i) => [r.pin, r.color, t568b[i].color]))}
<h2>USB Pinouts</h2>
${table(['Pin', 'USB 2.0 Type-A', 'Micro-B'], [['1', 'VBUS +5V (red)', 'VBUS +5V (red)'], ['2', 'D- (white)', 'D- (white)'], ['3', 'D+ (green)', 'D+ (green)'], ['4', 'GND (black)', 'ID (OTG)'], ['5', '-', 'GND (black)']])}
<h2>Audio / Video Quick Reference</h2>
${table(['Connector', 'Pin / Color', 'Signal'], [['XLR 3-pin', '1 / 2 / 3', 'Shield / Hot (+) / Cold (-)'], ['TRS 3.5mm', 'Tip / Ring / Sleeve', 'Left / Right / Ground'], ['TRRS CTIA', 'T / R1 / R2 / S', 'L / R / Ground / Mic'], ['RCA composite', 'Yellow / White / Red', 'Video / Left / Right'], ['RCA component', 'Green / Blue / Red', 'Y / Pb / Pr']])}
<h2>US AC &amp; DC Wire Color Codes</h2>
${table(['System', 'Hot / Positive', 'Neutral / Negative', 'Ground'], [['120/240V AC (NEC 200.6, 250.119)', 'Black, Red (Blue)', 'White or Gray', 'Green or bare'], ['120/208V 3-phase (common practice)', 'Black, Red, Blue', 'White', 'Green'], ['277/480V 3-phase (common practice)', 'Brown, Orange, Yellow', 'Gray', 'Green'], ['DC (automotive / solar)', 'Red (+)', 'Black (-)', 'Green or bare'], ['Trailer 4-pin', 'Brown tail, Yellow L, Green R', 'White ground', '-']])}
<h2>Coax &amp; Fiber Quick Reference</h2>
${table(['Cable', 'Impedance / Core', 'Typical Use'], [['RG6', '75 &Omega;', 'Cable TV, satellite, internet'], ['RG59', '75 &Omega;', 'Analog CCTV'], ['RG58', '50 &Omega;', 'Lab, CB jumpers'], ['LMR-400', '50 &Omega;', 'Antenna feedlines'], ['OS2 fiber', '9/125 &micro;m, yellow', 'Long-haul, campus'], ['OM3/OM4 fiber', '50/125 &micro;m, aqua', 'Data center, 10G to 300-400 m']].map((r) => r.map((x) => x)))}
<h2>All 100 Cable &amp; Wire Reference Pages</h2>
<p><small>All 20 AWG and 10 metric wire pages are linked from the Master Wire Table and Metric table above.</small></p>
${sec('Networking Pinouts', 'pinout', 'Networking')}
${sec('USB &amp; Data Pinouts', 'pinout', 'USB & Data')}
${sec('Audio &amp; Video Pinouts', 'pinout', 'Audio & Video')}
${sec('Auto &amp; Power Pinouts', 'pinout', 'Auto & Power')}
${sec('Building Wire', 'cable', 'Building Wire')}
${sec('Cords &amp; Hook-Up Wire', 'cable', 'Cords & Hook-Up')}
${sec('Coax &amp; Fiber', 'cable', 'Coax & Fiber')}
${sec('Cable Comparisons', 'compare')}`;
  return page({ p: { name: 'Cable and wire reference', path: '' }, c, pageUrl: BASE, body, isHome: true });
}

// ---------- write ----------
fs.rmSync(DIST, { recursive: true, force: true });
const write = (rel, s) => { const f = path.join(DIST, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
write('index.html', home());
for (const p of all) write(p.path + 'index.html', subpage(p));
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  [BASE, ...all.map(url)].map((u) => `<url><loc>${u}</loc><lastmod>${BUILD_DATE}</lastmod></url>`).join('\n') + '\n</urlset>\n');
// RSS 2.0 feed of every page (Google accepts RSS 2.0 as a sitemap; WebSub hub for instant pings)
const PUB = new Date().toUTCString();
const xesc = (t) => esc(String(t || '').replace(/&(amp|lt|gt|quot|#39|nbsp|Omega|micro|deg|times|plusmn|ndash|mdash);/g, (m, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ', Omega: 'Ω', micro: 'µ', deg: '°', times: '×', plusmn: '±', ndash: '–', mdash: '—' })[e]));
const home0 = FEED.find((f) => f.url === BASE);
write('feed.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n<channel>\n` +
  `<title>${xesc(SITE)}</title>\n<link>${BASE}</link>\n<description>${xesc(home0 ? home0.description : SITE)}</description>\n<language>en-us</language>\n` +
  `<lastBuildDate>${PUB}</lastBuildDate>\n<pubDate>${PUB}</pubDate>\n<ttl>1440</ttl>\n` +
  `<atom:link href="${BASE}feed.xml" rel="self" type="application/rss+xml"/>\n<atom:link href="https://pubsubhubbub.appspot.com/" rel="hub"/>\n` +
  `<image><url>${BASE}apple-touch-icon.png</url><title>${xesc(SITE)}</title><link>${BASE}</link></image>\n` +
  FEED.map((f) => `<item><title>${xesc(f.title)}</title><link>${f.url}</link><guid isPermaLink="true">${f.url}</guid>` +
    (f.category ? `<category>${xesc(f.category)}</category>` : '') + `<description>${xesc(f.description)}</description><pubDate>${PUB}</pubDate></item>`).join('\n') +
  `\n</channel>\n</rss>\n`);
write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${BASE}sitemap.xml\nSitemap: ${BASE}feed.xml\n`);
write('.nojekyll', '');
for (const f of fs.readdirSync(path.join(__dirname, 'static'))) fs.copyFileSync(path.join(__dirname, 'static', f), path.join(DIST, f));
console.log(`Built ${all.length + 1} pages for ${BASE} on ${BUILD_DATE}`);
