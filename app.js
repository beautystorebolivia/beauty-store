{
/* ============ utilidades ============ */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
const SS = {
  get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }
};
async function sha(s) {
  try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
  catch (e) { return 'plain:' + s; }
}

/* ============ configuración (editable desde el panel) ============ */
const DEF = { rate: 12, markup: 1, round: 1, wa: '59175247340', passHash: '', qr: '', gsheet: '', banner: '', deliv: 10, dcut: 16, paqs: [{ n: 'LA CLAVE', z: 'Centro', l: 'https://vt.tiktok.com/ZSGm1ARjJ/' }, { n: 'TU PUNTO', z: 'Zona Sur', l: 'https://vt.tiktok.com/ZSGm17LJu/' }, { n: 'LA ESQUINA', z: 'El Alto', l: 'https://vt.tiktok.com/ZSGm1S3gQ/' }], bank: '', bankHolder: '', bankAcct: '', bankType: '', bankCI: '', cupones: 'BIENVENIDA10:10', ...(window.BS_CONFIG || {}) };
let CFG = { ...DEF, ...LS.get('bs_cfg_srv', {}) };
if (!CFG.gsheet) CFG.gsheet = DEF.gsheet;
if (!CFG.passHash) CFG.passHash = DEF.passHash;
let OVR = LS.get('bs_ovr_srv', {});            // ajustes por producto: usd, stock, hidden, img, imgs{}, video
let cart = LS.get('bs_cart', []);
let favs = LS.get('bs_favs', []);
let myOrders = LS.get('bs_orders', []);
let allOrdersLocal = LS.get('bs_orders_all', []);
let alerts = LS.get('bs_alerts', { brands: ['rhode', 'skin1004'], items: [], promos: true, restock: true });
let profile = LS.get('bs_profile', { name: '', phone: '' });
let db = null, assets = null, adminOrders = null, ordersSub = false;

/* ============ catálogo ============ */
const BR = Object.fromEntries(BRANDS.map(b => [b.id, b]));
const PRODS = P.map(a => {
  const [id, brand, name, cat, type, usd, size, finish, opt, desc, keys, img, cur, orig] = a;
  const opts = opt.split('|').map(s => {
    if (s.includes('@')) { const [n, u] = s.split('@'); return { n, usd: +u }; }
    const i = s.lastIndexOf(':'); return { n: s.slice(0, i), hex: s.slice(i + 1) };
  });
  return { id, brand, name, cat, type, usd, size, finish, img, cur, orig, opts, optType: opts[0].hex ? 'Tono' : 'Tamaño', desc, keys: keys.split(' · ') };
});
const PM = Object.fromEntries(PRODS.map(p => [p.id, p]));
const CATS = ['Labios', 'Rostro', 'Mejillas', 'Ojos', 'Skincare', 'Fragancias', 'Cuerpo', 'Accesorios'];
const ORIGIN = { dior: 'Francia', rare: 'Estados Unidos', rhode: 'Estados Unidos', elf: 'Estados Unidos', skin1004: 'Corea del Sur', fenty: 'Estados Unidos' };
const PERF = { 'dior-miss-edp': '#f4b0c0', 'dior-miss-bouquet': '#f8cdd6', 'dior-jadore-intense': '#f0c869', 'dior-hypnotic': '#8e1d3f', 'dior-sauvage-edt': '#2d4f86', 'dior-sauvage-edp': '#1f3864', 'dior-homme-intense': '#6a4432', 'fenty-edp': '#c88a4f', 'dior-capture-serum': '#f3e2c4' };
const BRCONT = { dior: '#f1e3d3', rare: '#f3dcd2', rhode: '#efe2d8', elf: '#e9e4f2', skin1004: '#f3e6bf', fenty: '#f0d9c4' };
const POP = ['dior-on-stage', 'rare-soft-pinch-mini', 'rhode-peptide-present', 's1004-ampoule-kit', 'fenty-gloss-prismatic', 'elf-halo-skin-tint', 'dior-miss-edp', 'rare-luminizer', 'dior-rouge', 'elf-power-grip-spray', 's1004-cloudy-mist', 'rhode-pocket-blush'];

const usdOf = (p, i = 0) => {
  const o = OVR[p.id] || {};
  const f = (o.usd && +o.usd > 0) ? (+o.usd / p.usd) : 1;
  return (p.opts[i]?.usd ?? p.usd) * f;
};
const bs = usd => { const r = +CFG.round || 1; return Math.ceil(usd * (+CFG.rate || 12) * (+CFG.markup || 1) / r) * r; };
const priceOf = (p, i = 0) => { const o = OVR[p.id]; if (o && +o.bs > 0) { const b0 = bs(usdOf(p, 0)); return i === 0 || !b0 ? Math.round(+o.bs) : Math.round(+o.bs * bs(usdOf(p, i)) / b0); } return bs(usdOf(p, i)); };
const fmt = n => 'Bs ' + Math.round(n).toLocaleString('es-BO');
const minPrice = p => Math.min(...p.opts.map((o, i) => priceOf(p, i)));
const priceLabel = p => (p.optType === 'Tamaño' && p.opts.length > 1 ? 'Desde ' : '') + fmt(minPrice(p));
const stockOf = p => { const o = OVR[p.id]; if (o && o.stock !== undefined && o.stock !== '' && o.stock !== null) return +o.stock; return STOCK_DEFAULT[p.id] ?? 10; };
const visible = p => !(OVR[p.id] && OVR[p.id].hidden);
const LIVE = () => PRODS.filter(visible);
const stockBadge = p => { const s = stockOf(p); return s <= 0 ? '<span class="badge out">Agotado · reservable</span>' : s <= 3 ? `<span class="badge low">Quedan ${s}</span>` : '<span class="badge ok">Disponible</span>'; };

/* ============ color ============ */
const hx = h => { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16)); };
const toHex = a => '#' + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const lt = (h, a) => toHex(hx(h).map(v => v + (255 - v) * a));
const dk = (h, a) => toHex(hx(h).map(v => v * (1 - a)));
const lum = h => { const [r, g, b] = hx(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
const hsl = h => {
  let [r, g, b] = hx(h).map(v => v / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let H = 0, S = 0; const L = (mx + mn) / 2;
  if (mx !== mn) { const d = mx - mn; S = L > .5 ? d / (2 - mx - mn) : d / (mx + mn);
    H = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; H *= 60; }
  return [H, S, L];
};
const pColor = (p, i = 0) => p.opts[i]?.hex || PERF[p.id] || BRCONT[p.brand] || '#f1d9dc';

/* ============ ilustraciones de producto (SVG) ============ */
let U = 0;
function drawP(p, i = 0, scene = false) {
  const b = BR[p.brand], c = pColor(p, i), k = b.pack, k2 = b.pack2, id = 'g' + (++U);
  const ink = lum(k) < .5 ? '#ffffff' : '#3a2a24';
  const lbl = `<text x="100" y="__Y__" text-anchor="middle" font-family="${b.id === 'dior' || b.id === 'fenty' ? 'DM Serif Display,serif' : 'Manrope,sans-serif'}" font-size="__S__" font-weight="700" fill="${ink}" letter-spacing=".5">${esc(b.id === 'rhode' ? 'rhode' : b.id === 'elf' ? 'e.l.f.' : b.name.toUpperCase())}</text>`;
  const L = (y, s = 11) => lbl.replace('__Y__', y).replace('__S__', s);
  const defs = `<defs>
<linearGradient id="${id}m" x1="0" x2="1"><stop offset="0" stop-color="${dk(k2, .3)}"/><stop offset=".45" stop-color="${lt(k2, .45)}"/><stop offset="1" stop-color="${dk(k2, .35)}"/></linearGradient>
<linearGradient id="${id}k" x1="0" x2="1"><stop offset="0" stop-color="${dk(k, .18)}"/><stop offset=".5" stop-color="${lt(k, .14)}"/><stop offset="1" stop-color="${dk(k, .25)}"/></linearGradient>
<linearGradient id="${id}c" x1="0" x2="1"><stop offset="0" stop-color="${dk(c, .22)}"/><stop offset=".45" stop-color="${lt(c, .28)}"/><stop offset="1" stop-color="${dk(c, .28)}"/></linearGradient>
<linearGradient id="${id}g" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".25" stop-color="#fff" stop-opacity=".08"/><stop offset=".8" stop-color="#fff" stop-opacity=".05"/><stop offset="1" stop-color="#fff" stop-opacity=".4"/></linearGradient>
</defs><ellipse cx="100" cy="229" rx="62" ry="7" fill="#000" opacity=".13"/>`;
  const M = `url(#${id}m)`, K = `url(#${id}k)`, C = `url(#${id}c)`, G = `url(#${id}g)`;
  const shine = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${w / 2}" fill="#fff" opacity=".35"/>`;
  let s = '';
  switch (p.type) {
    case 'lipstick': case 'balm': {
      const bullet = p.type === 'lipstick'
        ? `<path d="M80 132 L80 74 Q80 60 93 54 L120 40 L120 132 Z" fill="${C}"/>${shine(86, 66, 6, 50)}`
        : `<path d="M80 132 L80 72 Q80 46 100 44 Q120 46 120 72 L120 132 Z" fill="${C}" opacity=".93"/>${shine(87, 58, 6, 56)}`;
      s = `<g class="${scene ? 'rise' : ''}">${bullet}</g>
<rect x="76" y="104" width="48" height="34" fill="${M}"/>
<rect x="68" y="134" width="64" height="16" rx="3" fill="${M}"/>
<rect x="70" y="148" width="60" height="76" rx="5" fill="${K}"/>${L(192, 10)}
${scene ? `<g class="cap"><rect x="70" y="30" width="60" height="100" rx="6" fill="${K}"/><rect x="70" y="112" width="60" height="10" fill="${M}"/>${shine(78, 40, 5, 64)}</g>` : ''}`;
      break;
    }
    case 'gloss': case 'concealer': case 'wand': {
      const W = p.type === 'wand' ? 60 : p.type === 'concealer' ? 40 : 44, x = 100 - W / 2;
      const top = p.type === 'wand' ? 128 : 92, capH = p.type === 'wand' ? 92 : 70, capY = top - capH + 6;
      s = `<rect x="${x}" y="${top}" width="${W}" height="${224 - top}" rx="${p.type === 'wand' ? 24 : 16}" fill="${C}"/>
<rect x="${x}" y="${top}" width="${W}" height="${224 - top}" rx="${p.type === 'wand' ? 24 : 16}" fill="${G}"/>
${L(top + 40, 9)}
<g class="${scene ? 'cap' : ''}">${scene ? `<rect x="97" y="${top}" width="6" height="${p.type === 'wand' ? 56 : 80}" fill="${dk(c, .2)}"/><ellipse cx="100" cy="${top + (p.type === 'wand' ? 60 : 84)}" rx="7" ry="11" fill="${dk(c, .1)}"/>` : ''}
<rect x="${x + 4}" y="${capY}" width="${W - 8}" height="${capH}" rx="${p.type === 'wand' ? 20 : 8}" fill="${K}"/>${shine(x + 10, capY + 8, 5, capH - 22)}</g>`;
      break;
    }
    case 'foundation':
      s = `<rect x="60" y="92" width="80" height="132" rx="16" fill="#fff" opacity=".55"/>
<rect x="66" y="108" width="68" height="110" rx="12" fill="${C}"/>
<rect x="60" y="92" width="80" height="132" rx="16" fill="${G}"/>
<rect x="72" y="150" width="56" height="30" rx="4" fill="#fff" opacity=".85"/>${L(170, 10).replace(`fill="${ink}"`, 'fill="#3a2a24"')}
<g class="${scene ? 'cap' : ''}"><rect x="88" y="78" width="24" height="18" fill="${M}"/><rect x="80" y="36" width="40" height="46" rx="8" fill="${K}"/>${shine(86, 42, 5, 32)}</g>`;
      break;
    case 'compact':
      s = `<g class="${scene ? 'cap' : ''}"><ellipse cx="100" cy="78" rx="60" ry="56" fill="${K}"/><ellipse cx="100" cy="78" rx="48" ry="44" fill="${M}" opacity=".85"/><ellipse cx="88" cy="64" rx="18" ry="10" fill="#fff" opacity=".35"/></g>
<ellipse cx="100" cy="166" rx="64" ry="58" fill="${K}"/>
<ellipse cx="100" cy="166" rx="50" ry="45" fill="${C}"/>
<path d="M62 166 Q100 140 138 166 M70 180 Q100 160 130 180 M74 152 Q100 130 126 152" stroke="#fff" stroke-opacity=".28" stroke-width="3" fill="none"/>
<ellipse cx="84" cy="150" rx="14" ry="8" fill="#fff" opacity=".3"/>`;
      break;
    case 'stick':
      s = `<path d="M74 84 Q74 60 100 58 Q126 60 126 84 Z" fill="${C}"/>
<rect x="74" y="80" width="52" height="144" rx="10" fill="${K}"/>${shine(80, 92, 6, 110)}
<rect x="74" y="80" width="52" height="10" fill="${M}"/>${L(160, 9)}`;
      break;
    case 'tube': {
      const body = p.brand === 'rhode' && p.opts[0].hex ? lt(c, .05) : k;
      const ink2 = lum(body) < .5 ? '#fff' : '#3a2a24';
      s = `<path d="M62 34 L138 34 L130 190 L70 190 Z" fill="${body}"/><path d="M62 34 L138 34 L130 190 L70 190 Z" fill="${G}"/>
<rect x="60" y="28" width="80" height="10" rx="2" fill="${dk(body, .12)}"/>
${L(112, 11).replace(`fill="${ink}"`, `fill="${ink2}"`)}
${p.opts[0].hex ? `<circle cx="100" cy="140" r="9" fill="${c}" stroke="#fff" stroke-width="2"/>` : `<rect x="80" y="128" width="40" height="3" rx="1.5" fill="${ink2}" opacity=".5"/>`}
<rect x="72" y="188" width="56" height="36" rx="8" fill="${p.brand === 'rhode' ? dk(body, .08) : M}"/>`;
      break;
    }
    case 'serum':
      s = `<rect x="64" y="112" width="72" height="112" rx="16" fill="${C}" opacity=".9"/>
<rect x="64" y="112" width="72" height="112" rx="16" fill="${G}"/>
<rect x="74" y="150" width="52" height="34" rx="4" fill="#fff" opacity=".88"/>${L(171, 9).replace(`fill="${ink}"`, 'fill="#3a2a24"')}
<g class="${scene ? 'cap' : ''}"><rect x="82" y="92" width="36" height="24" rx="4" fill="${M}"/><rect x="88" y="38" width="24" height="58" rx="12" fill="${K}"/>${scene ? `<rect x="98" y="112" width="4" height="60" fill="#fff" opacity=".7"/>` : ''}</g>`;
      break;
    case 'cream':
      s = `<rect x="46" y="140" width="108" height="84" rx="18" fill="${p.brand === 'skin1004' ? '#f7faf9' : K}"/>
<rect x="46" y="140" width="108" height="84" rx="18" fill="${G}"/>
${L(190, 11).replace(`fill="${ink}"`, p.brand === 'skin1004' ? 'fill="#2f6b63"' : `fill="${ink}"`)}
<g class="${scene ? 'cap' : ''}"><rect x="42" y="108" width="116" height="36" rx="10" fill="${p.brand === 'skin1004' ? '#3d7f9f' : M}"/>${shine(52, 116, 60, 5)}</g>`;
      break;
    case 'spray':
      s = `<rect x="68" y="84" width="64" height="140" rx="16" fill="${C}" opacity=".85"/>
<rect x="68" y="84" width="64" height="140" rx="16" fill="${G}"/>
<rect x="76" y="140" width="48" height="40" rx="4" fill="#fff" opacity=".86"/>${L(164, 9).replace(`fill="${ink}"`, 'fill="#3a2a24"')}
<rect x="88" y="68" width="24" height="20" fill="${M}"/>
<rect x="84" y="42" width="32" height="30" rx="6" fill="${K}"/><rect x="114" y="52" width="10" height="6" rx="2" fill="${K}"/>`;
      break;
    case 'perfume':
      s = `<path d="M54 104 L146 104 L154 120 L154 210 Q154 224 140 224 L60 224 Q46 224 46 210 L46 120 Z" fill="${C}" opacity=".88"/>
<path d="M54 104 L146 104 L154 120 L154 210 Q154 224 140 224 L60 224 Q46 224 46 210 L46 120 Z" fill="${G}"/>
<path d="M60 118 L140 118 L140 212 L60 212 Z" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>
<rect x="70" y="150" width="60" height="30" rx="3" fill="#fff" opacity=".85"/>${L(170, 10).replace(`fill="${ink}"`, 'fill="#3a2a24"')}
<g class="${scene ? 'cap' : ''}"><rect x="86" y="90" width="28" height="18" fill="${M}"/><rect x="76" y="30" width="48" height="64" rx="6" fill="${M}"/>${shine(84, 38, 6, 46)}</g>`;
      break;
    case 'mascara':
      s = `<rect x="82" y="96" width="36" height="128" rx="10" fill="${K}"/>${shine(88, 108, 5, 100)}${L(170, 8)}
<g class="${scene ? 'cap' : ''}">${scene ? `<rect x="98" y="96" width="4" height="60" fill="#555"/><rect x="93" y="150" width="14" height="40" rx="6" fill="#111"/>` : ''}<rect x="84" y="28" width="32" height="72" rx="8" fill="${M}"/></g>`;
      break;
    case 'pencil':
      s = `<g transform="rotate(-32 100 120)"><rect x="90" y="40" width="20" height="160" rx="4" fill="${K}"/>${shine(94, 50, 4, 130)}
<path d="M90 40 L100 10 L110 40 Z" fill="${lt(k2, .3)}"/><path d="M96 22 L100 10 L104 22 Z" fill="${c}"/><rect x="90" y="196" width="20" height="16" rx="3" fill="${M}"/></g>`;
      break;
    case 'palette': {
      const sh = [lt(c, .45), lt(c, .2), c, dk(c, .3)];
      s = `<g class="${scene ? 'cap' : ''}"><rect x="30" y="30" width="140" height="80" rx="12" fill="${K}"/><rect x="40" y="40" width="120" height="60" rx="8" fill="${M}" opacity=".8"/></g>
<rect x="30" y="110" width="140" height="114" rx="12" fill="${K}"/>
${sh.map((col, j) => `<rect x="${42 + (j % 2) * 62}" y="${122 + Math.floor(j / 2) * 50}" width="54" height="42" rx="7" fill="${col}"/><rect x="${46 + (j % 2) * 62}" y="${126 + Math.floor(j / 2) * 50}" width="20" height="5" rx="2" fill="#fff" opacity=".35"/>`).join('')}`;
      break;
    }
    case 'case':
      s = `<rect x="56" y="16" width="88" height="210" rx="22" fill="${c}"/><rect x="56" y="16" width="88" height="210" rx="22" fill="${G}"/>
<rect x="66" y="26" width="36" height="40" rx="10" fill="${dk(c, .1)}"/><circle cx="76" cy="38" r="6" fill="#333"/><circle cx="92" cy="54" r="6" fill="#333"/>
<rect x="104" y="150" width="28" height="64" rx="8" fill="${dk(c, .12)}"/><rect x="108" y="156" width="20" height="52" rx="6" fill="#f4e2d8"/>${L(120, 12).replace(`fill="${ink}"`, 'fill="#5b4a40"')}`;
      break;
    default:
      s = `<rect x="60" y="60" width="80" height="164" rx="16" fill="${C}"/>`;
  }
  return defs + s;
}
const svgP = (p, i = 0, cls = '') => `<svg viewBox="0 0 200 240" class="${cls}" role="img" aria-label="${esc(p.name)}">${drawP(p, i)}</svg>`;
const okImg = u => u && (String(u).startsWith('https://') || String(u).startsWith('/_blob/') || String(u).startsWith('data:image/') || /^img\/[a-z0-9-]+\.(jpg|png|webp)$/.test(String(u)));
/* fotos guardadas en tu hoja (bs:…): se piden una vez y quedan en memoria */
const BSIMG = {}, BSWAIT = {};
function bsImg(u) {
  if (!u || !String(u).startsWith('bs:')) return u;
  if (BSIMG[u]) return BSIMG[u];
  if (!BSWAIT[u]) { BSWAIT[u] = 1; (async () => { try { const d = await jsonp({ a: 'archivo', key: u.slice(3), k: akey() }, 40000); if (d && d.ok && d.data) { BSIMG[u] = d.data; softRender(true); } } catch (e) {} setTimeout(() => { delete BSWAIT[u]; }, 30000); })(); }
  return '';
}
const imgFor = (p, i = 0) => { const o = OVR[p.id] || {}; let u = (o.imgs && o.imgs[i]) || o.img; if (u && String(u).startsWith('bs:')) u = bsImg(u) || p.img; u = u || p.img; return okImg(u) ? u : null; };
/* ---------- recolor: pinta el producto de la foto con el tono elegido ---------- */
const RC = new Map(), RCP = new Map();
const rgbHsl = (r, g, b) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0; if (mx !== mn) { const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; } return [h, s, l]; };
const hslRgb = (h, s, l) => { const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = n => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)); return [f(0) * 255, f(8) * 255, f(4) * 255]; };
const hueD = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const canRC = (p, i) => i > 0 && p.optType === 'Tono' && p.opts[i] && p.opts[i].hex && p.opts[0].hex && !!imgFor(p, i) && !(OVR[p.id] && OVR[p.id].imgs && OVR[p.id].imgs[i]);
const rcKey = (p, i) => p.id + '|' + i;
function recolorURL(p, i) {
  const key = rcKey(p, i); if (RC.has(key)) return Promise.resolve(RC.get(key)); if (RCP.has(key)) return RCP.get(key);
  const pr = new Promise(res => {
    const im = new Image();
    im.onload = () => {
      try {
        const k = Math.min(1, 720 / Math.max(im.naturalWidth, im.naturalHeight)), W = Math.round(im.naturalWidth * k), H = Math.round(im.naturalHeight * k);
        const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, W, H);
        const id = x.getImageData(0, 0, W, H), d = id.data, n = W * H;
        const hs = new Float32Array(n), ss = new Float32Array(n), ls = new Float32Array(n), ws = new Float32Array(n);
        const ref = rgbHsl(...hx(p.opts[0].hex)), hist = new Float32Array(36);
        for (let j = 0, q = 0; q < n; j += 4, q++) {
          const r = d[j], g = d[j + 1], b = d[j + 2], c = Math.max(r, g, b) - Math.min(r, g, b), [h, s, l] = rgbHsl(r, g, b);
          hs[q] = h; ss[q] = s; ls[q] = l; ws[q] = sstep(24, 58, c) * (1 - sstep(.9, .96, l)) * sstep(.04, .1, l); hist[Math.floor(h / 10) % 36] += ws[q];
        }
        // tono base del producto: cerca del primer tono del catálogo; si casi no hay, el color dominante de la foto
        let base = ref[0], near = 0, tot = 0; for (let b = 0; b < 36; b++) { tot += hist[b]; if (hueD(b * 10 + 5, ref[0]) < 40) near += hist[b]; }
        if (near < tot * .12) { let mb = 0; for (let b = 1; b < 36; b++) if (hist[b] > hist[mb]) mb = b; base = mb * 10 + 5; }
        let sw = 0, sl = 0, sS = 0;
        const gate = p.type !== 'palette'; for (let q = 0; q < n; q++) { if (gate) ws[q] *= 1 - sstep(32, 55, hueD(hs[q], base)); sw += ws[q]; sl += ls[q] * ws[q]; sS += ss[q] * ws[q]; }
        if (sw < n * .002) { res(null); return; }
        const aL = sl / sw, aS = sS / sw, [th, ts, tl] = rgbHsl(...hx(p.opts[i].hex));
        for (let j = 0, q = 0; q < n; j += 4, q++) {
          const w = ws[q]; if (w <= .01) continue;
          const nl = Math.max(.02, Math.min(.96, ls[q] + (tl - aL) * .9)), ns = Math.max(0, Math.min(1, ts * (aS > .05 ? ss[q] / aS : 1)));
          const [nr, ng, nb] = hslRgb(th, ns, nl);
          d[j] = d[j] + (nr - d[j]) * w; d[j + 1] = d[j + 1] + (ng - d[j + 1]) * w; d[j + 2] = d[j + 2] + (nb - d[j + 2]) * w;
        }
        x.putImageData(id, 0, 0); res(cv.toDataURL('image/jpeg', .88));
      } catch (e) { res(null); }
    };
    im.onerror = () => res(null); im.src = imgFor(p, 0);
  });
  RCP.set(key, pr); pr.then(u => { if (u) RC.set(key, u); });
  return pr;
}
function recolorPass(root = document) {
  root.querySelectorAll('[data-rc]').forEach(el => {
    const [id, si] = el.dataset.rc.split('|'), p = PM[id], i = +si; if (!p) return;
    const set = u => { if (!u || el.dataset.rc !== id + '|' + si) return; if (el.tagName === 'image') el.setAttribute('href', u); else { el.src = u; } el.classList.remove('rcing'); el.classList.add('rcd'); };
    if (RC.has(rcKey(p, i))) set(RC.get(rcKey(p, i))); else { el.classList.add('rcing'); recolorURL(p, i).then(set); }
  });
}
const visual = (p, i = 0) => { const u = imgFor(p, i); if (!u) return svgP(p, i); if (canRC(p, i)) { const k = rcKey(p, i), c = RC.get(k); return `<img src="${esc(c || imgFor(p, 0))}" ${c ? '' : `data-rc="${k}"`} alt="${esc(p.name + ' · ' + p.opts[i].n)}" loading="lazy">`; } return `<img src="${esc(u)}" alt="${esc(p.name)}" loading="lazy">`; };
const tint = (p, i = 0) => `background:radial-gradient(circle at 50% 40%,${lt(pColor(p, i), .7)},${lt(BR[p.brand].soft, .2)} 70%)`;

/* escena animada tipo reel */
function scene(p, i = 0, o = {}) {
  const b = BR[p.brand], c = pColor(p, i), id = 's' + (++U);
  const t = p.type, lipLike = ['lipstick', 'balm', 'gloss', 'wand', 'stick', 'pencil', 'concealer'].includes(t);
  const tw = [[40, 90], [310, 140], [60, 300], [300, 330], [180, 60], [250, 250]].map(([x, y], j) => `<path class="tw" style="animation-delay:${j * .4}s" d="M${x} ${y - 8}L${x + 2} ${y - 2}L${x + 8} ${y}L${x + 2} ${y + 2}L${x} ${y + 8}L${x - 2} ${y + 2}L${x - 8} ${y}L${x - 2} ${y - 2}Z" fill="#fff"/>`).join('');
  let act = '';
  if (t === 'perfume' || t === 'spray') act = [0, .5, 1, 1.5, 2, 2.5].map(d => `<circle class="mist" style="animation-delay:${d}s" cx="${t === 'perfume' ? 205 : 230}" cy="${t === 'perfume' ? 130 : 160}" r="${10 + d * 3}" fill="#fff" opacity=".7"/>`).join('');
  else if (t === 'serum') act = `<ellipse class="blob" cx="180" cy="470" rx="80" ry="20" fill="${lt(c, .3)}" opacity=".9"/><circle class="dropa" cx="180" cy="340" r="9" fill="${lt(c, .2)}"/><ellipse class="ripple" cx="180" cy="452" rx="30" ry="8" fill="none" stroke="#fff" stroke-width="2"/>`;
  else if (t === 'mascara') act = `<g><path class="swp" d="M110 450 Q180 400 250 450" stroke="#111" stroke-width="6" fill="none" stroke-linecap="round"/>${[0, 1, 2, 3, 4, 5, 6].map(j => `<path class="swp" d="M${120 + j * 20} ${440 - Math.sin(j / 6 * Math.PI) * 26} l${-6 + j * 2} -26" stroke="#111" stroke-width="4" stroke-linecap="round" fill="none"/>`).join('')}</g>`;
  else if (lipLike) act = `<path class="swp" d="M50 460 C120 410 180 500 310 440" stroke="${c}" stroke-width="38" stroke-linecap="round" fill="none"/><path class="swp" d="M70 452 C130 420 180 486 290 444" stroke="#fff" stroke-opacity=".35" stroke-width="6" stroke-linecap="round" fill="none"/>`;
  else act = `<ellipse class="blob" cx="180" cy="465" rx="95" ry="26" fill="${c}"/><ellipse class="blob" cx="160" cy="458" rx="30" ry="6" fill="#fff" opacity=".35"/>`;
  const k1 = p.keys[0] || '', price = fmt(priceOf(p, i)); const rcK = canRC(p, i) ? rcKey(p, i) : '', ph = (rcK && RC.get(rcK)) || imgFor(p, i), rcA = rcK && !RC.has(rcK) ? ` data-rc="${rcK}"` : '';
  const mini = (q, x, y, d) => { const u = imgFor(q); return u ? `<g class="fl2" style="animation-delay:${d}s"><clipPath id="${id}m${x}"><circle cx="${x}" cy="${y}" r="46"/></clipPath><circle cx="${x}" cy="${y}" r="50" fill="#fff"/><image href="${esc(u)}" x="${x - 46}" y="${y - 46}" width="92" height="92" clip-path="url(#${id}m${x})" preserveAspectRatio="xMidYMid slice"/></g>` : ''; };
  const extra = o.hero ? mini(PM['rhode-pocket-blush'], 300, 400, 0) + mini(PM['dior-miss-edp'], 62, 380, -3) : '';
  return `<svg class="scene" viewBox="0 0 360 540" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Animación de ${esc(p.name)}">
<defs><radialGradient id="${id}r" cx="50%" cy="38%" r="70%"><stop offset="0" stop-color="${lt(c, .35)}"/><stop offset=".55" stop-color="${dk(c, .25)}"/><stop offset="1" stop-color="${dk(b.color === '#111111' ? '#3a0a18' : b.color, .35)}"/></radialGradient></defs>
<rect width="360" height="540" fill="url(#${id}r)"/>
<circle cx="180" cy="230" r="130" fill="#fff" opacity=".1"/><circle cx="180" cy="230" r="90" fill="#fff" opacity=".08"/>
${tw}${act}${extra}
${ph ? `<clipPath id="${id}c"><rect x="50" y="${o.hero ? 118 : 105}" width="260" height="260" rx="34"/></clipPath><g class="fl"><rect x="46" y="${o.hero ? 114 : 101}" width="268" height="268" rx="38" fill="#fff" opacity=".35"/><image${rcA} href="${esc(ph)}" x="50" y="${o.hero ? 118 : 105}" width="260" height="260" clip-path="url(#${id}c)" preserveAspectRatio="xMidYMid slice"/>${p.optType === 'Tono' ? `<circle cx="296" cy="${o.hero ? 132 : 119}" r="20" fill="${c}" stroke="#fff" stroke-width="5"/>` : ''}</g>` : `<g class="fl"><svg x="80" y="${o.hero ? 70 : 110}" width="200" height="${o.hero ? 260 : 240}" viewBox="0 0 200 240">${drawP(p, i, true)}</svg></g>`}
${o.nocap ? '' : `<g font-family="Manrope,sans-serif" fill="#fff">
<g class="c1"><text x="24" y="52" font-size="13" font-weight="800" opacity=".85">${esc(b.name)}</text><text x="24" y="80" font-size="${p.name.length > 26 ? 17 : 22}" font-family="DM Serif Display,serif">${esc(p.name.length > 34 ? p.name.slice(0, 32) + '…' : p.name)}</text></g>
<g class="c2"><text x="24" y="52" font-size="13" font-weight="800" opacity=".85">${esc(p.optType === 'Tono' ? 'Tono ' + p.opts[i].n : p.opts[i].n)}</text><text x="24" y="80" font-size="${k1.length > 28 ? 16 : 20}" font-family="DM Serif Display,serif">${esc(k1)}</text></g>
<g class="c3"><text x="24" y="52" font-size="13" font-weight="800" opacity=".85">Disponible en Beauty Store</text><text x="24" y="82" font-size="26" font-family="DM Serif Display,serif">${esc(price)}</text></g></g>`}
</svg>`;
}
const stageBox = (inner, label = 'Reel') => `<div class="stagewrap" style="position:absolute;inset:0">${inner}<span class="hlabel">${label}</span><div class="ctrl"><button data-act="play" aria-label="Pausar o reproducir">❚❚</button><div class="bar"><i></i></div></div></div>`;

/* ============ iconos ============ */
const IC = {
  tiktok: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M16.6 3c.4 2.2 1.8 3.6 4 3.8v3.1a7 7 0 0 1-4-1.3v6.2a5.8 5.8 0 1 1-5.8-5.8h.6v3.2a2.7 2.7 0 1 0 2.1 2.6V3z"/></svg>',
  instagram: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor"/></svg>',
  facebook: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M14 8h3V4h-3a4 4 0 0 0-4 4v2H8v4h2v8h4v-8h3l1-4h-4V8z"/></svg>',
  web: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
  wa: '<svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm4.5 12.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.9 11.9 0 0 0 4.6 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.2c0-.1-.2-.2-.4-.3z"/></svg>',
  heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s-7.5-4.6-9.5-9.3C1 8 3.4 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.6 0 6 3.5 4.5 7.2C19.5 16.4 12 21 12 21z"/></svg>',
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
  shop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  cam: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="4"/></svg>',
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/></svg>',
  bag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 7h14l-1.2 12.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>',
  phone: '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="10" y="3" width="20" height="34" rx="4"/><path d="M17 32h6"/><circle cx="20" cy="17" r="5"/></svg>'
};
const socLinks = b => [['tiktok', 'TikTok'], ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['web', 'Sitio oficial']].filter(([k]) => b[k]).map(([k, n]) => `<a href="${esc(b[k])}" target="_blank" rel="noopener">${IC[k]}${n}</a>`).join('');

/* ============ estado de navegación ============ */
let inApp = false;
const L = h => '#' + (inApp ? (h === 'inicio' ? 'app' : 'app-' + h) : h);
const st = { sel: {}, qty: 1, tab: 'desc', pv: 'foto', hshade: 0, f: { q: '', brand: '', cat: '', sort: 'pop' }, atab: 'pedidos', aq: '', abrand: '' };
let ck = { step: 1, name: profile.name, phone: profile.phone, note: '', pct: 100, proofs: [], dept: profile.dept || '', ship: '', addr: '', meth: 'qr', when: '', paq: '', pday: '', cup: '', cupin: '' };

/* ============ componentes ============ */
function card(p) {
  const f = favs.includes(p.id);
  return `<article class="pc">
<span class="st">${stockOf(p) <= 3 ? stockBadge(p) : ''}</span>
<button class="fav ${f ? 'on' : ''}" data-act="fav" data-id="${p.id}" aria-label="Favorito">${IC.heart}</button>
<a class="pim" href="${L('p-' + p.id)}" style="${tint(p)}">${visual(p)}</a>
<div class="pb"><span class="br">${esc(BR[p.brand].name)}</span><a class="nm" href="${L('p-' + p.id)}">${esc(p.name)}</a>
${p.optType === 'Tono' ? `<div class="dots">${p.opts.slice(0, 6).map(o => `<i style="background:${o.hex}" title="${esc(o.n)}"></i>`).join('')}</div>` : `<span class="xs mut">${esc(p.opts.map(o => o.n).join(' · '))}</span>`}
<div class="row"><span class="pr">${priceLabel(p)}</span><button class="add" data-act="add" data-id="${p.id}" aria-label="Añadir al carrito">+</button></div></div></article>`;
}
const grid = list => list.length ? `<div class="grid">${list.map((p, k) => card(p).replace('<article class="pc"', `<article class="pc" style="--d:${Math.min(k, 12) * 40}ms"`)).join('')}</div>` : `<div class="empty"><b>Sin resultados con esos filtros</b><p class="mut">Prueba otra categoría o escríbenos y lo buscamos por ti.</p><button class="btn ghost" data-act="freset">Ver todo el catálogo</button></div>`;
const rail = list => `<div class="scroll rail">${list.map(card).join('')}</div>`;
const reelCard = (p, i = 0) => `<a class="reel" href="${L('p-' + p.id)}">${scene(p, i, { nocap: true })}<span class="rp">▶ Reel</span><span class="rl">${esc(BR[p.brand].name)} · ${esc(p.name)}</span></a>`;
const appBand = () => `<div class="appband2">
<div class="abtxt"><span class="kicker light">App Beauty Store</span>
<h2>¿Quieres probarte el tono en vivo o recibir alertas personalizadas?</h2>
<ul class="abl"><li><span>📷</span><div><b>Probador virtual</b><small>Labiales, rubores y bases con tu cámara o una foto.</small></div></li>
<li><span>🔔</span><div><b>Alertas a tu medida</b><small>Te avisamos cuando vuelve tu producto o llega tu marca.</small></div></li>
<li><span>🧾</span><div><b>Tus pedidos y favoritos</b><small>Reservas, pagos y estado en un solo lugar.</small></div></li></ul>
<a class="btn light shine" href="#app">Descarga nuestra app aquí <span class="arr">→</span></a></div>
<div class="abvis"><div class="aphone"><div class="anoti"><b>Beauty Store</b><span>Volvió a stock: Soft Pinch Mini 💕</span></div>
<div class="ascr"><div class="ahd">Beauty <i>Store</i></div><div class="astr">${BRANDS.map(b => `<span style="background:${b.color}">${esc(b.name[0].toUpperCase())}</span>`).join('')}</div>
<div class="atry"><div class="aface">${faceSVG('#c3172a', '#ef8f8f', null, .7)}</div><div class="asw">${PM['dior-rouge'].opts.map(o => `<i style="background:${o.hex}"></i>`).join('')}</div></div>
<div class="arow">${['rhode-glazing-milk', 'fenty-gloss-prismatic'].map(id => `<div>${ph(id)}<b>${fmt(minPrice(PM[id]))}</b></div>`).join('')}</div></div></div></div></div>`;

/* ============ vistas web ============ */
const CATPIC = { Labios: 'dior-rouge', Rostro: 'fenty-fluid-flex', Mejillas: 'rhode-pocket-blush', Ojos: 'dior-5-couleurs', Skincare: 's1004-ampoule-kit', Fragancias: 'dior-miss-edp' };
const words = (t, d = 0) => t.split(' ').map((w, k) => `<span class="wd"><span style="--d:${d + k * 70}ms">${w}</span></span>`).join(' ');
const ph = (id, cls = '', i = 0) => { const p = PM[id]; return p ? `<img class="${cls}" src="${esc(imgFor(p, i) || '')}" alt="${esc(p.name)}" loading="lazy">` : ''; };
function cartNudge() {
  if (!cart.length) return '';
  const n = cart.reduce((a, c) => a + c.q, 0), p = PM[cart[0].id];
  return `<a class="cartnudge" href="${L('carrito')}">${p ? `<span class="cnimg">${ph(p.id)}</span>` : ''}<span><b>🛍️ Tu carrito te espera</b><small>${n} producto${n > 1 ? 's' : ''} · ${fmt(cartTotal())}. Puedes reservar con el 50%${cupList().length ? ' y usar tu cupón ' + esc(cupList()[0].c) : ''}.</small></span><em>Terminar compra →</em></a>`;
}
function vHome() {
  const hp = PM['dior-rouge'], hs = st.hshade, c = hp.opts[hs].hex;
  const tab = st.htab || '';
  const best = POP.map(id => PM[id]).filter(p => p && visible(p) && (!tab || p.brand === tab));
  const bestL = best.length >= 4 ? best : [...best, ...LIVE().filter(p => (!tab || p.brand === tab) && !best.includes(p))].slice(0, 10);
  return `<section class="xhero" style="--sc:${c}">
<div class="blobs" aria-hidden="true"><i></i><i></i><i></i></div>
<div class="wrap">
<div class="xcopy">
<span class="eyebrow" data-in1>Importado · Original · Precios en bolivianos</span>
<h1>${words('Maquillaje y skincare')} <em>${words('original', 210)}</em> ${words('para toda Bolivia', 290)}</h1>
<p class="lead" data-in1 style="--d:520ms">Dior, Rare Beauty, rhode, e.l.f., SKIN1004 y Fenty Beauty. Elige tu tono, paga con QR o reserva con el 50% y te lo enviamos a tu ciudad.</p>
<div class="cta" data-in1 style="--d:640ms"><a class="btn shine" href="#catalogo">Ver catálogo <span class="arr">→</span></a><a class="btn ghost" href="#app-probar">Probar tonos en la app</a></div>
<ul class="trust" data-in1 style="--d:760ms"><li><b>${PRODS.length}</b><span>productos</span></li><li><b>6</b><span>marcas</span></li><li><b>50%</b><span>para reservar</span></li><li><b>QR</b><span>pago al instante</span></li></ul>
</div>
<div class="xstage" id="hstage">
<div class="xmain" style="--bg:${lt(c, .82)}">${visual(hp, hs)}
<div class="xtag"><span class="xs">Dior</span><b>Rouge Dior</b><span class="pr">${fmt(priceOf(hp, hs))}</span></div>
<div class="xshades" role="group" aria-label="Tonos de Rouge Dior">${hp.opts.map((o, i) => `<button class="${i === hs ? 'on' : ''}" style="background:${o.hex}" data-act="hshade" data-i="${i}" aria-label="${esc(o.n)}"></button>`).join('')}</div>
<span class="xchip"><i style="background:${c}"></i><span>${esc(hp.opts[hs].n)}</span></span></div>
<a class="xfl f1" href="#p-dior-miss-edp">${ph('dior-miss-edp')}<span>Miss Dior · ${fmt(minPrice(PM['dior-miss-edp']))}</span></a>
<a class="xfl f2" href="#p-rhode-pocket-blush">${ph('rhode-pocket-blush')}<span>rhode · ${fmt(minPrice(PM['rhode-pocket-blush']))}</span></a>
<a class="xfl f3" href="#p-s1004-ampoule-kit">${ph('s1004-ampoule-kit')}<span>SKIN1004 · ${fmt(minPrice(PM['s1004-ampoule-kit']))}</span></a>
</div></div>
<a class="scrollcue" href="#marquee" aria-label="Bajar"><span></span></a>
</section>
${cart.length ? `<div class="wrap" style="margin-top:18px">${cartNudge()}</div>` : ''}

<div class="marquee" id="marquee" aria-label="Marcas"><div class="mtrack">${[0, 1].map(() => BRANDS.map(b => `<a href="#marca-${b.id}" style="font-family:${b.font}">${esc(b.name)}</a><i>✦</i>`).join('')).join('')}</div></div>

<section class="sec"><div class="wrap">
<div class="shead"><div><span class="kicker">Compra por categoría</span><h2>¿Qué buscas hoy?</h2></div><a class="lnk" href="#catalogo">Ver todo el catálogo →</a></div>
<div class="cats">${Object.entries(CATPIC).map(([cat, id], k) => `<a class="ctile" href="#catalogo" data-act="gocat" data-v="${cat}" style="--d:${k * 60}ms">${ph(id)}<span class="ctx"><b>${cat}</b><small>${LIVE().filter(p => p.cat === cat).length} productos</small></span><span class="go">→</span></a>`).join('')}</div>
</div></section>

<section class="sec soft"><div class="wrap">
<div class="shead"><div><span class="kicker">Favoritos de nuestras clientas</span><h2>Lo más pedido</h2></div>
<div class="seg" role="tablist"><button class="${tab ? '' : 'on'}" data-act="htab" data-v="">Todas</button>${BRANDS.map(b => `<button class="${tab === b.id ? 'on' : ''}" data-act="htab" data-v="${b.id}">${esc(b.name.split(' ')[0])}</button>`).join('')}</div></div>
<div id="hbest">${rail(bestL.slice(0, 10))}</div>
</div></section>

<section class="sec"><div class="wrap">
<div class="shead"><div><span class="kicker">6 marcas</span><h2>Nuestras marcas</h2></div><a class="lnk" href="#marcas">Ver todas →</a></div>
<div class="bgrid">${BRANDS.map(b => { const l = LIVE().filter(p => p.brand === b.id); return `<a class="bfan" href="#marca-${b.id}" style="--bc:${b.color}"><div class="fan">${l.slice(0, 3).map((p, k) => `<span class="fc fc${k}">${visual(p)}</span>`).join('')}</div><div class="bft"><b style="font-family:${b.font}">${esc(b.name)}</b><small>${esc(b.tag)} · ${l.length} productos</small></div></a>`; }).join('')}</div>
</div></section>

<section class="sec howto"><div class="wrap">
<div class="shead"><div><span class="kicker">Así compras</span><h2>Cuatro pasos y listo</h2></div></div>
<div class="chap">
<div class="chapvis"><div class="cphone"><div class="pscr">
<div class="payst on" data-s="0">${ph('rare-soft-pinch-mini', 'pimg')}<div class="pcap"><b>Soft Pinch Mini</b><span>${fmt(minPrice(PM['rare-soft-pinch-mini']))}</span></div><div class="pdots">${PM['rare-soft-pinch-mini'].opts.slice(0, 5).map(o => `<i style="background:${o.hex}"></i>`).join('')}</div></div>
<div class="pst" data-s="1"><div class="pcart">${['rare-soft-pinch-mini', 'dior-rouge', 'rhode-pocket-blush'].map(id => `<div>${ph(id)}<span>${esc(PM[id].name)}</span><b>${fmt(minPrice(PM[id]))}</b></div>`).join('')}<div class="ptot"><span>Total</span><b>${fmt(minPrice(PM['rare-soft-pinch-mini']) + minPrice(PM['dior-rouge']) + minPrice(PM['rhode-pocket-blush']))}</b></div></div></div>
<div class="pst" data-s="2"><div class="pqr"><div class="qrbox"><i></i></div><b>Escanea y paga</b><span>100% o 50% de reserva</span><div class="upl">Comprobante subido ✓</div></div></div>
<div class="pst" data-s="3"><div class="pwa"><div class="b1">Hola, tu pago está confirmado 💕 ¿A qué ciudad te lo enviamos?</div><div class="b2">A Cochabamba, por favor</div><div class="b1">¡Perfecto! Te paso los datos del envío.</div></div></div>
</div></div></div>
<ol class="chapsteps">
<li data-s="0" class="on"><span class="n">01</span><div><h3>Elige tu producto y tono</h3><p class="mut">Mira la foto, toca cada tono y compara precios en bolivianos. Si dudas, Bella te ayuda a elegir.</p></div></li>
<li data-s="1"><span class="n">02</span><div><h3>Compra o reserva</h3><p class="mut">Paga el 100% o aparta tu producto con el 50% de adelanto. También puedes reservar lo que está agotado.</p></div></li>
<li data-s="2"><span class="n">03</span><div><h3>Paga con QR</h3><p class="mut">Escanea el QR desde la app de tu banco y sube la foto del comprobante. Lo verificamos al momento.</p></div></li>
<li data-s="3"><span class="n">04</span><div><h3>Te lo enviamos</h3><p class="mut">Te escribimos por WhatsApp para coordinar la entrega o el envío a cualquier ciudad de Bolivia.</p></div></li>
</ol></div></div></section>

<section class="sec soft"><div class="wrap">
<div class="shead"><div><span class="kicker">En movimiento</span><h2>Reels de producto</h2></div></div>
<div class="scroll reels">${['dior-on-stage', 'rare-soft-pinch-mini', 'dior-miss-edp', 's1004-ampoule-kit', 'fenty-gloss-prismatic', 'rhode-pocket-blush', 'elf-halo-skin-tint'].map((id, j) => reelCard(PM[id], j % 2)).join('')}</div>
</div></section>

<section class="sec"><div class="wrap"><div class="resband">
<div><span class="kicker light">Reserva inteligente</span><h2>Aparta tu favorito con el 50%</h2><p>¿Está agotado o quieres asegurarlo? Adelanta la mitad por QR y paga el resto cuando lo recibes.</p><a class="btn light" href="#catalogo">Elegir productos</a></div>
<div class="rsplit"><div class="bar"><i class="a">50% hoy por QR</i><i class="b">50% al recibir</i></div><p class="sm">Ejemplo: ${esc(hp.name)} de ${fmt(priceOf(hp))}. Hoy pagas ${fmt(Math.ceil(priceOf(hp) / 2))} y el resto en la entrega.</p></div>
</div></div></section>

<section class="sec"><div class="wrap">${appBand()}</div></section>

<section class="sec"><div class="wrap"><div class="perks">
<div><span class="pi">✦</span><b>100% original</b><p class="mut sm">Sellado, en su empaque de fábrica.</p></div>
<div><span class="pi">⚡</span><b>Pago con QR</b><p class="mut sm">Desde la app de cualquier banco.</p></div>
<div><span class="pi">♡</span><b>Reserva con 50%</b><p class="mut sm">Paga el resto al recibir.</p></div>
<div><span class="pi">➜</span><b>Envíos a toda Bolivia</b><p class="mut sm">Coordinamos por WhatsApp.</p></div>
</div></div></section>`;
}
function brandCard(b) {
  const p = PRODS.find(x => x.brand === b.id && x.opts[0].hex) || PRODS.find(x => x.brand === b.id);
  return `<a class="bcard" href="${L('marca-' + b.id)}" style="background:${b.color}"><div><div class="bn" style="font-family:${b.font}">${esc(b.name)}</div><small>${esc(b.tag)}</small></div><small>${PRODS.filter(x => x.brand === b.id && visible(x)).length} productos →</small>${svgP(p, 0)}</a>`;
}
const vBrands = () => `<div class="wrap pg"><h1>Marcas</h1><p class="mut" style="max-width:40em">Seis marcas reconocidas de maquillaje, skincare y perfumes. Entra a cada una para ver su historia, sus redes oficiales y todos sus productos.</p><div class="brands" style="margin-top:24px">${BRANDS.map(brandCard).join('')}</div></div>`;

function vBrand(id) {
  const b = BR[id]; if (!b) return vBrands();
  const list = LIVE().filter(p => p.brand === id);
  const cats = [...new Set(list.map(p => p.cat))];
  const cf = st.bcat && cats.includes(st.bcat) ? st.bcat : '';
  const hero = list.find(p => p.opts[0].hex) || list[0];
  return `<section class="bhero" style="background:linear-gradient(135deg,${b.color},${dk(b.color === '#111111' ? '#3a0a18' : b.color, .35)})"><div class="wrap">
<div><span class="badge" style="background:rgba(255,255,255,.16);color:#fff">${esc(b.since)}</span>
<h1 style="font-family:${b.font};margin-top:12px">${esc(b.name)}</h1><p style="font-size:19px;opacity:.92">${esc(b.tag)}</p>
<p style="opacity:.85;max-width:36em">${esc(b.story)}</p>
<ul class="focus">${b.focus.map(f => `<li>${esc(f)}</li>`).join('')}</ul>
<p class="sm" style="margin:18px 0 0;opacity:.8">Redes oficiales de la marca</p><div class="soc" style="margin-top:8px">${socLinks(b)}</div>
<div class="cta"><a class="btn wa" href="${waLink(`Hola Beauty Store, tengo una consulta sobre productos ${b.name}.`)}" target="_blank" rel="noopener">${IC.wa}Consultar por WhatsApp</a></div></div>
<div class="stg">${stageBox(scene(hero, 0), 'Reel · ' + esc(hero.name))}</div></div></section>
<div class="wrap pg" style="padding-top:28px"><div class="shead"><h2>${list.length} productos ${esc(b.name)}</h2></div>
<div class="chips"><button class="chip ${cf ? '' : 'on'}" data-act="bcat" data-v="">Todo</button>${cats.map(c => `<button class="chip ${cf === c ? 'on' : ''}" data-act="bcat" data-v="${c}">${c}</button>`).join('')}</div>
${grid(list.filter(p => !cf || p.cat === cf))}</div>`;
}

function filtered() {
  const f = st.f, q = norm(f.q).trim();
  let l = LIVE().filter(p => (!f.brand || p.brand === f.brand) && (!f.cat || p.cat === f.cat) &&
    (!q || norm(p.name + ' ' + BR[p.brand].name + ' ' + p.cat + ' ' + p.opts.map(o => o.n).join(' ') + ' ' + p.keys.join(' ')).includes(q)));
  if (f.sort === 'asc') l.sort((a, b) => minPrice(a) - minPrice(b));
  else if (f.sort === 'desc') l.sort((a, b) => minPrice(b) - minPrice(a));
  else if (f.sort === 'az') l.sort((a, b) => a.name.localeCompare(b.name));
  else l.sort((a, b) => (POP.includes(b.id) - POP.includes(a.id)));
  return l;
}
function vCatalog() {
  const f = st.f;
  return `<div class="wrap"><div class="cat"><aside class="filters">
<h1 style="font-size:38px;margin:0">Catálogo</h1>
<input id="q" data-in="q" placeholder="Buscar: labial rosado, Centella…" value="${esc(f.q)}" aria-label="Buscar">
<div><h4>Marca</h4><div class="chips"><button class="chip ${f.brand ? '' : 'on'}" data-act="f" data-k="brand" data-v="">Todas</button>${BRANDS.map(b => `<button class="chip ${f.brand === b.id ? 'on' : ''}" data-act="f" data-k="brand" data-v="${b.id}">${esc(b.name)}</button>`).join('')}</div></div>
<div><h4>Categoría</h4><div class="chips"><button class="chip ${f.cat ? '' : 'on'}" data-act="f" data-k="cat" data-v="">Todas</button>${CATS.map(c => `<button class="chip ${f.cat === c ? 'on' : ''}" data-act="f" data-k="cat" data-v="${c}">${c}</button>`).join('')}</div></div>
<div><h4>Ordenar</h4><select data-in="sort" aria-label="Ordenar"><option value="pop">Más pedidos</option><option value="asc" ${f.sort === 'asc' ? 'selected' : ''}>Precio: menor a mayor</option><option value="desc" ${f.sort === 'desc' ? 'selected' : ''}>Precio: mayor a menor</option><option value="az" ${f.sort === 'az' ? 'selected' : ''}>Nombre A–Z</option></select></div>
</aside><div><p class="mut sm" id="ccount"></p><div id="cgrid"></div></div></div></div>`;
}
function catCount(k, v) { const f = { ...st.f, [k]: v }, q = norm(f.q).trim(); return LIVE().filter(p => (!f.brand || p.brand === f.brand) && (!f.cat || p.cat === f.cat) && (!q || norm(p.name + ' ' + BR[p.brand].name + ' ' + p.cat + ' ' + p.opts.map(o => o.n).join(' ') + ' ' + p.keys.join(' ')).includes(q))).length; }
function syncChips() {
  // una categoría sin productos para la marca elegida se apaga; si estaba elegida, vuelve a "Todas"
  if (st.f.cat && !catCount('cat', st.f.cat)) st.f.cat = '';
  document.querySelectorAll('.chip[data-act="f"]').forEach(c => {
    const k = c.dataset.k, v = c.dataset.v, n = catCount(k, v);
    c.classList.toggle('on', st.f[k] === v); c.disabled = !!v && !n;
    let s = c.querySelector('.cn'); if (!s) { s = document.createElement('span'); s.className = 'cn'; c.appendChild(s); } s.textContent = n;
  });
}
function fillCatalog() { syncChips(); const l = filtered(); const g = $('#cgrid'); if (g) g.innerHTML = grid(l); const c = $('#ccount'); if (c) c.textContent = l.length + ' productos'; }

function vProduct(id) {
  const p = PM[id]; if (!p || !visible(p)) return `<div class="wrap pg"><h1>Producto no disponible</h1><a class="btn" href="${L('catalogo')}">Volver al catálogo</a></div>`;
  const b = BR[p.brand], i = Math.min(st.sel[id] || 0, p.opts.length - 1), pr = priceOf(p, i), s = stockOf(p), o = OVR[p.id] || {};
  const video = o.video && (String(o.video).startsWith('/_blob/') || String(o.video).startsWith('https://') || String(o.video).startsWith('blob:')) ? o.video : '';
  const related = LIVE().filter(x => x.id !== p.id && (x.brand === p.brand || x.cat === p.cat)).slice(0, 8);
  const waTxt = `Hola Beauty Store, quiero comprar: ${p.name} (${b.name}) · ${p.optType}: ${p.opts[i].n} · ${fmt(pr)}. ¿Está disponible?`;
  const tabs = { desc: 'Descripción', keys: 'Beneficios e ingredientes', spec: 'Ficha técnica', use: 'Modo de uso' };
  const tabBody = st.tab === 'keys' ? `<ul class="keys">${p.keys.map(k => `<li>${esc(k)}</li>`).join('')}</ul>`
    : st.tab === 'spec' ? `<table class="spec"><tbody>
<tr><td>Marca</td><td>${esc(b.name)}</td></tr><tr><td>Producto</td><td>${esc(p.name)}</td></tr><tr><td>Categoría</td><td>${p.cat}</td></tr>
<tr><td>Contenido</td><td>${esc(p.optType === 'Tamaño' ? p.opts[i].n : p.size)}</td></tr><tr><td>Acabado / tipo</td><td>${esc(p.finish)}</td></tr>
<tr><td>${p.optType === 'Tono' ? 'Tonos disponibles' : 'Presentaciones'}</td><td>${esc(p.opts.map(x => x.n).join(', '))}</td></tr>
<tr><td>Origen de la marca</td><td>${ORIGIN[p.brand]}</td></tr><tr><td>Precio de referencia</td><td>${p.cur && p.cur !== 'USD' && i === 0 && !(OVR[p.id] && OVR[p.id].usd) ? (p.cur === 'MXN' ? 'Mex$ ' : 'Bs (tipo oficial) ') + p.orig.toLocaleString('es-BO') + ' = ' : ''}US$ ${usdOf(p, i).toFixed(0)} × Bs ${CFG.rate}${+CFG.markup !== 1 ? ' × ' + CFG.markup : ''} = ${fmt(pr)}</td></tr>
<tr><td>Código</td><td>${p.id.toUpperCase()}</td></tr></tbody></table>`
    : st.tab === 'use' ? `<p>${esc(CAT_USE[p.cat] || '')}</p>`
    : `<p>${esc(p.desc)}</p><p class="mut sm">Más información del producto en las redes oficiales de ${esc(b.name)}:</p><div class="msoc">${socLinks(b)}</div>`;
  return `<div class="wrap"><div class="crumb"><a href="${L('inicio')}">Inicio</a> / <a href="${L('marca-' + b.id)}">${esc(b.name)}</a> / ${esc(p.name)}</div>
<div class="pd"><div class="pv">
<div class="pvbox" style="${tint(p, i)}">${st.pv === 'video' ? (video ? `<video src="${esc(video)}" autoplay muted loop playsinline controls></video>` : `<div class="stage">${stageBox(scene(p, i), 'Reel · ' + esc(p.opts[i].n))}</div>`) : visual(p, i) + (p.optType === 'Tono' ? `<span class="shchip"><i style="background:${p.opts[i].hex}"></i>${esc(p.opts[i].n)}</span>` : '')}
<button class="fav ${favs.includes(p.id) ? 'on' : ''}" data-act="fav" data-id="${p.id}" aria-label="Favorito" style="z-index:4">${IC.heart}</button></div>
<div class="pvtabs"><button class="btn ${st.pv === 'foto' ? 'dark' : 'ghost'}" data-act="pv" data-v="foto">Producto</button><button class="btn ${st.pv === 'video' ? 'dark' : 'ghost'}" data-act="pv" data-v="video">▶ Ver video</button></div></div>
<div class="pi"><a class="bn" href="${L('marca-' + b.id)}">${esc(b.name)}</a><h1>${esc(p.name)}</h1>
<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">${stockBadge(p)}<span class="mut sm">${esc([p.finish, p.optType === 'Tamaño' ? p.opts[i].n : p.size].filter(Boolean).join(' · '))}</span></div>
<p class="price" style="margin:16px 0 4px">${fmt(pr)}</p><p class="mut sm">Reserva hoy con ${fmt(Math.ceil(pr / 2))} (50%)</p>
${(() => { const o = myOrders.find(o => o.items.some(x => x.id === p.id)); return o ? `<a class="owned" href="${L('pedido-' + o.code)}"><span>✓</span><span><b>Ya ${o.pct === 50 ? 'reservaste' : 'compraste'} este producto</b><small>Pedido ${esc(o.code)} · ${esc(o.status || 'Por verificar')} · Ver pedido</small></span></a>` : ''; })()}
<p style="margin:16px 0 0;font-weight:700">${p.optType}: <span style="font-weight:500">${esc(p.opts[i].n)}</span></p>
<div class="opts">${p.opts.map((x, j) => x.hex ? `<button class="sw ${j === i ? 'on' : ''}" style="background:${x.hex}" data-act="opt" data-id="${p.id}" data-i="${j}" aria-label="${esc(x.n)}" title="${esc(x.n)}"></button>` : `<button class="szo ${j === i ? 'on' : ''}" data-act="opt" data-id="${p.id}" data-i="${j}">${esc(x.n)} · ${fmt(priceOf(p, j))}</button>`).join('')}</div>
<div class="buy"><div class="qty"><button data-act="qty" data-d="-1" aria-label="Menos">−</button><span>${st.qty}</span><button data-act="qty" data-d="1" aria-label="Más">+</button></div>
${s > 0 ? `<button class="btn" data-act="add" data-id="${p.id}" data-i="${i}" data-q="1">Añadir al carrito</button>` : `<button class="btn" data-act="reserve" data-id="${p.id}" data-i="${i}">Reservar con 50%</button>`}</div>
<div class="buy2">${s > 0 ? `<button class="btn dark" data-act="buynow" data-id="${p.id}" data-i="${i}">Comprar ahora</button><button class="btn ghost" data-act="reserve" data-id="${p.id}" data-i="${i}">Reservar (50%)</button>` : `<button class="btn ghost" data-act="alertme" data-id="${p.id}">Avísame cuando llegue</button><span></span>`}</div>
<a class="btn wa block" style="margin-top:10px" href="${waLink(waTxt)}" target="_blank" rel="noopener">${IC.wa}Quiero comprar · hablar por WhatsApp</a>
${p.cat === 'Labios' || p.cat === 'Mejillas' || p.cat === 'Rostro' ? `<a class="appcta" href="#app-probar" data-act="tryp" data-id="${p.id}" data-i="${i}"><span style="color:var(--red)">${IC.phone}</span><span><b>¿Quieres probarte el tono en vivo?</b><br><span class="sm mut">${inApp ? 'Ábrelo en el probador virtual' : 'Descarga nuestra app aquí y pruébatelo con tu cámara'}</span></span></a>` : ''}
<div class="tabs">${Object.entries(tabs).map(([k, n]) => `<button class="${st.tab === k ? 'on' : ''}" data-act="tab" data-v="${k}">${n}</button>`).join('')}</div><div class="tabp">${tabBody}</div>
</div></div>
<section style="padding:10px 0 50px"><h2>También te puede gustar</h2>${rail(related)}</section></div>`;
}

/* ============ carrito y checkout ============ */
const saveCart = () => { LS.set('bs_cart', cart); badges(); };
function addCart(id, i = 0, q = 1, res = false) {
  const p = PM[id]; if (!p) return;
  const ex = cart.find(c => c.id === id && c.i === i && !!c.res === res);
  if (ex) ex.q += q; else cart.push({ id, i, q, res });
  saveCart();
  toast(`${res ? 'Reservado' : 'Añadido'}: ${p.name} · ${p.opts[i].n}`, L('carrito'), 'Ver carrito');
}
const DEPTS = ['La Paz', 'El Alto', 'Cochabamba', 'Santa Cruz', 'Oruro', 'Potosí', 'Chuquisaca (Sucre)', 'Tarija', 'Beni', 'Pando'];
const isLP = d => d === 'La Paz' || d === 'El Alto';
const shipCost = () => isLP(ck.dept) && ck.ship === 'delivery' ? (+CFG.deliv || 0) : 0;
const shipName = o => o.ship === 'delivery' ? 'Delivery a domicilio' + (o.when === 'hoy' ? ' · hoy mismo' : o.when === 'manana' ? ' · mañana' : '') : o.ship === 'paqueteria' ? (isLP(o.dept) ? 'Paquetería' + (o.paq ? ' ' + o.paq : ' (La Paz)') + (o.pday ? ' · ' + o.pday : '') : 'Envío por paquetería') : '';
const paqList = () => (Array.isArray(CFG.paqs) ? CFG.paqs : DEF.paqs).filter(x => x && x.n);
const lpHour = () => { try { return +new Intl.DateTimeFormat('en-GB', { timeZone: 'America/La_Paz', hour: 'numeric', hourCycle: 'h23' }).format(new Date()); } catch (e) { return new Date().getHours(); } };
const todayOk = () => lpHour() < (+CFG.dcut || 16);
const coordBtn = txt => `<p class="sm mut" style="margin:14px 0 0;text-align:center">Para más información o para mayor coordinación, escríbenos al WhatsApp <b>+${esc(CFG.wa)}</b></p><a class="btn wa block" style="margin-top:8px;min-height:44px" href="${waLink(txt)}" target="_blank" rel="noopener">${IC.wa}Escribir por WhatsApp</a>`;
/* días en que se deja en paquetería: jueves y viernes, con la fecha más próxima */
const PDAYS = [[4, 'Jueves'], [5, 'Viernes']];
function nextDay(dow) {
  const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/La_Paz' }));
  let add = (dow - d.getDay() + 7) % 7; if (add === 0 && !todayOk()) add = 7;
  d.setDate(d.getDate() + add); return d;
}
const pdayLabel = n => { const e = PDAYS.find(x => x[1] === n); if (!e) return n; const d = nextDay(e[0]); return `${n} ${d.getDate()}/${d.getMonth() + 1}`; };
const mapLink = l => `https://maps.google.com/?q=${l.lat},${l.lng}`;
const hasBank = () => !!(CFG.bankAcct && CFG.bank);
const cartTotal = () => cart.reduce((s, c) => PM[c.id] ? s + priceOf(PM[c.id], c.i) * c.q : s, 0);
function vCart() {
  cart = cart.filter(c => PM[c.id]);
  if (!cart.length) return `<div class="wrap empty"><h1>Tu carrito está vacío</h1><p class="mut">Explora las marcas y añade tus favoritos.</p><a class="btn" href="${L('catalogo')}">Ver catálogo</a></div>`;
  const t = cartTotal(), hasRes = cart.some(c => c.res || stockOf(PM[c.id]) <= 0);
  return `<div class="wrap"><div class="cart"><div><h1>Carrito</h1>
${cart.map((c, k) => { const p = PM[c.id]; return `<div class="line"><a class="th" href="${L('p-' + p.id)}" style="${tint(p, c.i)}">${visual(p, c.i)}</a>
<div><span class="xs mut" style="font-weight:800">${esc(BR[p.brand].name)}</span><div style="font-weight:700;line-height:1.25">${esc(p.name)}</div><div class="sm mut">${p.optType}: ${esc(p.opts[c.i].n)} ${c.res || stockOf(p) <= 0 ? '<span class="badge low">Reserva</span>' : ''}</div>
<div style="display:flex;gap:10px;align-items:center;margin-top:6px"><div class="qty"><button data-act="cq" data-k="${k}" data-d="-1" aria-label="Menos">−</button><span>${c.q}</span><button data-act="cq" data-k="${k}" data-d="1" aria-label="Más">+</button></div><button class="x" data-act="crm" data-k="${k}">Quitar</button></div></div>
<b>${fmt(priceOf(p, c.i) * c.q)}</b></div>`; }).join('')}</div>
<aside class="sum"><h3>Resumen</h3><div class="r"><span>Productos (${cart.reduce((s, c) => s + c.q, 0)})</span><span>${fmt(t)}</span></div>
<div class="r mut sm"><span>Entrega</span><span>Se coordina por WhatsApp</span></div>
<div class="r t"><span>Total</span><span>${fmt(t)}</span></div>
<div class="r sm"><span>Reserva (50%)</span><span>${fmt(Math.ceil(t / 2))}</span></div>
${hasRes ? '<p class="note">Tu carrito tiene productos para reservar: puedes adelantar el 50%.</p>' : ''}
<a class="btn block" href="${L('checkout')}" style="margin-top:12px">Continuar al pago</a>
<a class="btn ghost block" href="${L('catalogo')}" style="margin-top:8px">Seguir comprando</a></aside></div></div>`;
}
function vCheckout() {
  if (!cart.length) return vCart();
  const sc = shipCost(), dc = discount(), t = cartTotal() - dc + sc, pay = ck.pct === 50 ? Math.ceil(t / 2) : t, s = ck.step;
  if (ck.meth === 'banco' && !hasBank()) ck.meth = 'qr';
  const qrB = bsImg(CFG.qr), qrSrc = qrB && (qrB.startsWith('/_blob/') || qrB.startsWith('data:image/') || qrB.startsWith('https://')) ? qrB : 'qr.png';
  return `<div class="wrap"><div class="ck"><h1>Finalizar compra</h1><div class="prog">${[1, 2, 3].map(n => `<div class="${n <= s ? 'on' : ''}"></div>`).join('')}</div>
${s === 1 ? `<div class="box"><h3>1. Tus datos</h3><div class="fg">
<label>Nombre completo<input data-ck="name" value="${esc(ck.name)}" autocomplete="name" placeholder="Ej. Ana Mamani"></label>
<label>Celular (WhatsApp)<input data-ck="phone" value="${esc(ck.phone)}" inputmode="tel" autocomplete="tel" placeholder="Ej. 70000000"></label>
<label class="full">¿De qué departamento eres?<select data-ck="dept"><option value="">Elige tu departamento</option>${DEPTS.map(d => `<option ${ck.dept === d ? 'selected' : ''}>${d}</option>`).join('')}</select></label></div>
${ck.dept ? `<h3 style="margin-top:18px">¿Cómo quieres recibir tu pedido?</h3><div class="pick">${isLP(ck.dept) ? `
<label><input type="radio" name="ship" value="delivery" data-act="ship" ${ck.ship === 'delivery' ? 'checked' : ''}><span class="sm" style="font-weight:700">🛵 Delivery a tu domicilio</span><b>+ ${fmt(+CFG.deliv || 0)}</b><span class="xs mut">Te lo llevamos a tu casa o trabajo</span></label>
<label><input type="radio" name="ship" value="paqueteria" data-act="ship" ${ck.ship === 'paqueteria' ? 'checked' : ''}><span class="sm" style="font-weight:700">📦 Dejar en paquetería</span><b>Sin costo extra</b><span class="xs mut">Lo dejamos en la paquetería y lo recoges</span></label>` : `
<label><input type="radio" name="ship" value="paqueteria" data-act="ship" ${ck.ship === 'paqueteria' ? 'checked' : ''}><span class="sm" style="font-weight:700">📦 Envío por paquetería a ${esc(ck.dept)}</span><b>Pagas el envío al recoger</b><span class="xs mut">Lo enviamos desde La Paz a tu ciudad</span></label>`}</div>
${ck.ship === 'delivery' ? `<label class="full" style="display:block;margin-top:12px">Dirección o zona para el delivery<input data-ck="addr" value="${esc(ck.addr)}" placeholder="Ej. Sopocachi, calle Belisario Salinas 123"></label>
<p class="sm" style="font-weight:700;margin:14px 0 8px">¿Cuándo lo quieres recibir?</p><div class="pick">
<label class="${todayOk() ? '' : 'off'}"><input type="radio" name="when" value="hoy" data-act="when" ${ck.when === 'hoy' && todayOk() ? 'checked' : ''} ${todayOk() ? '' : 'disabled'}><span class="sm" style="font-weight:700">Hoy mismo</span><span class="xs mut">${todayOk() ? `Pedidos hasta las ${+CFG.dcut || 16}:00` : `Ya pasó la hora (hasta las ${+CFG.dcut || 16}:00)`}</span></label>
<label><input type="radio" name="when" value="manana" data-act="when" ${ck.when === 'manana' ? 'checked' : ''}><span class="sm" style="font-weight:700">Mañana</span><span class="xs mut">Te escribimos para la hora</span></label></div>
<div class="geo">${ck.loc ? `<span class="geook">📍 Ubicación compartida ✓</span> <a class="lnkb" href="${mapLink(ck.loc)}" target="_blank" rel="noopener">Ver en el mapa</a> · <button class="lnkb" data-act="geo">Actualizar</button> · <button class="lnkb" data-act="geox">Quitar</button>` : `<button class="btn ghost" data-act="geo">📍 Compartir mi ubicación</button><span class="xs mut">Opcional · así el delivery llega más fácil</span>`}</div>` : ''}
${ck.ship === 'paqueteria' && isLP(ck.dept) ? `<p class="sm" style="font-weight:700;margin:14px 0 8px">Elige la paquetería que te queda más cerca</p><div class="paqs">${paqList().map(x => `<label><input type="radio" name="paq" value="${esc(x.n)}" data-act="paq" ${ck.paq === x.n ? 'checked' : ''}><span><b>📦 ${esc(x.n)}</b><small>${esc(x.z || '')}</small></span>${x.l && /^https:\/\//.test(x.l) ? `<a class="lnkb" href="${esc(x.l)}" target="_blank" rel="noopener">Ver dónde queda</a>` : ''}</label>`).join('')}</div>
<p class="sm" style="font-weight:700;margin:14px 0 8px">¿Qué día quieres que lo dejemos en la paquetería?</p><div class="pick">${PDAYS.map(([, n]) => `<label><input type="radio" name="pday" value="${n}" data-act="pday" ${ck.pday === n ? 'checked' : ''}><span class="sm" style="font-weight:700">${n}</span><span class="xs mut">${pdayLabel(n)}</span></label>`).join('')}</div>
<p class="xs mut" style="margin:8px 0 0">Dejamos los pedidos en paquetería solo los jueves y viernes. Te avisamos por WhatsApp cuando ya esté listo para recoger.</p>
${coordBtn('Hola Beauty Store, quiero coordinar el recojo de mi pedido en la paquetería' + (ck.paq ? ' ' + ck.paq : '') + (ck.pday ? ' el ' + pdayLabel(ck.pday) : '') + '.')}` : ''}
${ck.ship === 'paqueteria' && !isLP(ck.dept) ? `<label class="full" style="display:block;margin-top:12px">Paquetería de tu preferencia (opcional)<input data-ck="addr" value="${esc(ck.addr)}" placeholder="Ej. la que llega a tu ciudad"></label>${coordBtn('Hola Beauty Store, soy de ' + ck.dept + ' y quiero coordinar el envío de mi pedido por paquetería.')}` : ''}` : ''}
<label class="full" style="display:block;margin-top:12px">Nota (opcional)<textarea data-ck="note" rows="2" placeholder="Ej. horario que te conviene">${esc(ck.note)}</textarea></label>
<button class="btn block" data-act="ck" data-d="1">Continuar</button></div>` : ''}
${s === 2 ? `<div class="box"><h3>2. ¿Cuánto quieres pagar hoy?</h3><div class="pick">
<label><input type="radio" name="pct" value="100" data-act="pct" ${ck.pct === 100 ? 'checked' : ''}><span class="sm" style="font-weight:700">Pago completo (100%)</span><b>${fmt(t)}</b><span class="xs mut">Compra confirmada</span></label>
<label><input type="radio" name="pct" value="50" data-act="pct" ${ck.pct === 50 ? 'checked' : ''}><span class="sm" style="font-weight:700">Reserva · adelanto 50%</span><b>${fmt(Math.ceil(t / 2))}</b><span class="xs mut">El resto (${fmt(t - Math.ceil(t / 2))}) al recibir</span></label></div>
<div class="cupbox">${ck.cup && cupOf(ck.cup) ? `<span class="cupok">🎟️ Cupón <b>${esc(cupOf(ck.cup).c)}</b> aplicado · −${cupOf(ck.cup).p}% (−${fmt(dc)})</span> <button class="lnkb" data-act="cupx">Quitar</button>` : `<label>¿Tienes un cupón de descuento?<span class="cuprow"><input data-ck="cupin" value="${esc(ck.cupin || '')}" placeholder="Ej. BIENVENIDA10" autocapitalize="characters"><button class="btn ghost" data-act="cup">Aplicar</button></span></label>`}</div>
<div style="display:flex;gap:10px;margin-top:16px"><button class="btn ghost" data-act="ck" data-d="-1">Atrás</button><button class="btn" style="flex:1" data-act="ck" data-d="1">Ir a pagar</button></div></div>` : ''}
${s === 3 ? `<div class="box"><h3>3. Paga tu pedido</h3>
${hasBank() ? `<div class="pmeth"><button class="${ck.meth === 'qr' ? 'on' : ''}" data-act="pmeth" data-v="qr">📱 Pago con QR</button><button class="${ck.meth === 'banco' ? 'on' : ''}" data-act="pmeth" data-v="banco">🏦 Transferencia bancaria</button></div>` : ''}
${ck.meth === 'banco' ? `<div class="bankbox"><p class="mut sm" style="margin:0">Monto a transferir ${ck.pct === 50 ? '(50% de reserva)' : '(100%)'}</p><p class="topay">${fmt(pay)}</p>
<dl><dt>Banco</dt><dd>${esc(CFG.bank)}</dd><dt>Titular</dt><dd>${esc(CFG.bankHolder)}</dd><dt>${esc(CFG.bankType || 'Cuenta')}</dt><dd><b>${esc(CFG.bankAcct)}</b> <button class="lnkb" data-act="copyacct">Copiar</button></dd>${CFG.bankCI ? `<dt>CI / NIT</dt><dd>${esc(CFG.bankCI)}</dd>` : ''}</dl>
<ol class="sm" style="padding-left:18px;margin:10px 0"><li>Transfiere el monto exacto: <b>${fmt(pay)}</b>.</li><li>En la glosa o referencia pon tu nombre.</li><li>Sube aquí la foto o captura de tu comprobante.</li></ol></div>` : `<div class="qrw"><img src="${esc(qrSrc)}" alt="Código QR de cobro de Beauty Store">
<div><p class="mut sm" style="margin:0">Monto a pagar ${ck.pct === 50 ? '(50% de reserva)' : '(100%)'}</p><p class="topay">${fmt(pay)}</p>
<ol class="sm" style="padding-left:18px;margin:10px 0"><li>Abre la app de tu banco y escanea el QR.</li><li>Escribe el monto exacto: <b>${fmt(pay)}</b>.</li><li>En la glosa pon tu nombre.</li><li>Sube aquí la foto o captura de tu comprobante.</li></ol></div></div>`}
${(ck.proofs || []).length ? `<div class="prfs">${ck.proofs.map((p, k) => `<div class="prf"><img src="${p.data}" alt="Comprobante ${k + 1}"><span>Recibido ✓</span><button data-act="proofrm" data-i="${k}" aria-label="Quitar">×</button></div>`).join('')}</div>` : ''}
${payBox(pay)}
<label class="drop" style="margin-top:14px"><input type="file" accept="image/*" data-in="proof"><b>${(ck.proofs || []).length ? 'Agregar otro comprobante' : 'Subir comprobante de pago'}</b><br><span class="sm mut">Foto o captura de pantalla</span></label>
<div style="display:flex;gap:10px;margin-top:16px"><button class="btn ghost" data-act="ck" data-d="-1">Atrás</button><button class="btn" style="flex:1" data-act="confirm" ${payState().k === 'ok' ? '' : 'disabled'}>Confirmar pedido</button></div></div>` : ''}
<div class="box"><h3>Tu pedido</h3>${cart.map(c => { const p = PM[c.id]; return `<div class="r" style="display:flex;justify-content:space-between;gap:10px;padding:4px 0"><span>${c.q}× ${esc(p.name)} · ${esc(p.opts[c.i].n)}</span><b>${fmt(priceOf(p, c.i) * c.q)}</b></div>`; }).join('')}
${dc ? `<div class="r" style="display:flex;justify-content:space-between;gap:10px;padding:4px 0;color:#1f9d55"><span>🎟️ Cupón ${esc(cupOf(ck.cup).c)} (−${cupOf(ck.cup).p}%)</span><b>−${fmt(dc)}</b></div>` : ''}${sc ? `<div class="r" style="display:flex;justify-content:space-between;gap:10px;padding:4px 0"><span>🛵 Delivery</span><b>${fmt(sc)}</b></div>` : ''}
<div style="display:flex;justify-content:space-between;border-top:1px solid var(--line);margin-top:8px;padding-top:10px;font-weight:800"><span>Total</span><span>${fmt(t)}</span></div>${ck.dept && ck.ship ? `<p class="xs mut" style="margin:8px 0 0">📍 ${esc(ck.dept)} · ${esc(shipName(ck))}</p>` : ''}</div></div></div>`;
}
function orderText(o) {
  return `Hola Beauty Store, acabo de hacer mi pedido ${o.code}.\nNombre: ${o.name}\nCelular: ${o.phone}\n` + o.items.map(x => `• ${x.qty}× ${x.name} (${x.brand}) · ${x.opt} · ${fmt(x.price * x.qty)}`).join('\n') +
    (o.discount ? `\n• Cupón ${o.coupon} · −${fmt(o.discount)}` : '') + (o.shipCost ? `\n• Delivery · ${fmt(o.shipCost)}` : '') + (o.dept ? `\nDepartamento: ${o.dept}\nEntrega: ${shipName(o)}${o.addr ? ' · ' + o.addr : ''}${o.loc ? '\nUbicación: ' + mapLink(o.loc) : ''}` : '') + (o.method ? `\nPago: ${o.method}` : '') +
    `\nTotal: ${fmt(o.total)}\n${o.pct === 50 ? `Reserva: pagué el 50% (${fmt(o.toPay)}). Saldo: ${fmt(o.rest)}` : `Pagué el 100% (${fmt(o.toPay)})`}\nYa subí mi comprobante. ¿Coordinamos la entrega?`;
}
function vOk(code) {
  const o = myOrders.find(x => x.code === code);
  if (!o) return `<div class="wrap empty"><h1>Pedido no encontrado</h1><a class="btn" href="${L('inicio')}">Ir al inicio</a></div>`;
  return `<div class="wrap"><div class="ck ok"><div class="tick"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3"><path d="M5 12l5 5 9-10"/></svg></div>
<h1>${o.pct === 50 ? '¡Reserva confirmada!' : '¡Compra confirmada!'}</h1><p class="mut">Gracias, ${esc(o.name.split(' ')[0])}. ${o.pct === 50 ? 'Reservaste' : 'Compraste'} ${o.items.length > 1 ? 'estos productos' : 'este producto'}. Recibimos tu comprobante: lo verificamos y te escribimos por WhatsApp.</p>
<div class="okthumbs">${o.items.map(x => { const p = PM[x.id]; const u = p && imgFor(p); return u ? `<img src="${esc(u)}" alt="${esc(x.name)}">` : ''; }).join('')}</div>
<p class="sm mut" style="margin:14px 0 2px">Tu código de pedido</p><p class="code">${esc(o.code)}</p>
<div class="box" style="text-align:left">${o.items.map(x => `<div style="display:flex;justify-content:space-between;gap:10px;padding:4px 0"><span>${x.qty}× ${esc(x.name)} · ${esc(x.opt)}</span><b>${fmt(x.price * x.qty)}</b></div>`).join('')}
${o.discount ? `<div style="display:flex;justify-content:space-between;gap:10px;padding:4px 0;color:#1f9d55"><span>🎟️ Cupón ${esc(o.coupon)}</span><b>−${fmt(o.discount)}</b></div>` : ''}${o.shipCost ? `<div style="display:flex;justify-content:space-between;gap:10px;padding:4px 0"><span>🛵 Delivery</span><b>${fmt(o.shipCost)}</b></div>` : ''}${o.dept ? `<div class="sm mut" style="padding:4px 0">📍 ${esc(o.dept)} · ${esc(shipName(o))}${o.addr ? ' · ' + esc(o.addr) : ''}${o.loc ? ' · ubicación compartida ✓' : ''}${o.method ? ' · Pago: ' + esc(o.method) : ''}</div>` : ''}
<div style="border-top:1px solid var(--line);margin-top:8px;padding-top:8px"><div style="display:flex;justify-content:space-between"><span>Pagado ${o.pct === 50 ? '(50%)' : '(100%)'}</span><b>${fmt(o.toPay)}</b></div>${o.rest ? `<div style="display:flex;justify-content:space-between"><span>Saldo al recibir</span><b>${fmt(o.rest)}</b></div>` : ''}<div class="sm mut" style="margin-top:6px">Estado: Por verificar · ${esc(o.date)}</div></div></div>
${o.when === 'hoy' ? '<p class="payst ok" style="text-align:left">🛵 Tu delivery llega <b>hoy mismo</b>. Te escribimos por WhatsApp cuando salga.</p>' : o.when === 'manana' ? '<p class="payst ok" style="text-align:left">🛵 Tu delivery llega <b>mañana</b>. Te escribimos por WhatsApp para la hora.</p>' : ''}
<a class="btn wa block" href="${waLink(orderText(o))}" target="_blank" rel="noopener">${IC.wa}Enviar mi pedido por WhatsApp para coordinar la entrega</a>
<a class="btn ghost block" style="margin-top:10px" href="${inApp ? '#app-perfil' : '#mispedidos'}">Ver mis pedidos</a></div></div>`;
}
async function compress(file, max = 1000, q = .72) {
  const url = URL.createObjectURL(file);
  const img = await new Promise((r, j) => { const im = new Image(); im.onload = () => r(im); im.onerror = j; im.src = url; });
  const sc = Math.min(1, max / Math.max(img.width, img.height));
  const cv = document.createElement('canvas'); cv.width = Math.round(img.width * sc); cv.height = Math.round(img.height * sc);
  cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
  const data = cv.toDataURL('image/jpeg', q);
  const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', q));
  return { data, blob };
}
/* comprobante: solo se recibe la foto; el monto lo revisa la dueña en su panel */
function payState() { return (ck.proofs || []).length ? { k: 'ok' } : { k: 'none' }; }
function payBox() {
  return payState().k === 'ok' ? '<div class="payst ok">✓ Comprobante recibido. Ya puedes confirmar tu pedido; revisamos tu pago y te escribimos por WhatsApp.</div>' : '';
}
async function addProof(file) {
  let c; try { c = await compress(file, 1400, .8); } catch (x) { toast('No se pudo leer la imagen. Intenta con otra.'); return; }
  ck.proofs = [...(ck.proofs || []), { data: c.data }]; softRender(true);
}
/* cupones: la dueña los escribe en Ajustes como CODIGO:porcentaje */
function cupList() { return String(CFG.cupones || '').split(/[,\n;]+/).map(x => { const m = x.trim().match(/^([A-Za-z0-9]{3,20})\s*[:=]\s*(\d{1,2})\s*%?$/); return m ? { c: m[1].toUpperCase(), p: +m[2] } : null; }).filter(x => x && x.p > 0); }
const cupOf = c => cupList().find(x => x.c === String(c || '').trim().toUpperCase());
const discount = () => { const c = cupOf(ck.cup); return c ? Math.round(cartTotal() * c.p / 100) : 0; };

async function sendSheet(d) {
  if (!CFG.gsheet || !/^https:\/\/script\.google\.com\//.test(CFG.gsheet)) return false;
  const body = JSON.stringify(d);
  try {
    await Promise.race([fetch(CFG.gsheet, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body }), new Promise(r => setTimeout(r, 9000))]);
    return true;
  } catch (e) {
    try { return navigator.sendBeacon(CFG.gsheet, new Blob([body], { type: 'text/plain' })); } catch (x) { return false; }
  }
}
async function confirmOrder() {
  if (payState().k !== 'ok') { toast('Sube la foto de tu comprobante para confirmar.'); return; }
  const sc = shipCost(), dc = discount(), t = cartTotal() - dc + sc, pay = ck.pct === 50 ? Math.ceil(t / 2) : t, now = new Date();
  const code = 'BS-' + now.getFullYear().toString().slice(2) + String(now.getMonth() + 1).padStart(2, '0') + String(now.getDate()).padStart(2, '0') + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
  const o = { code, ts: now.getTime(), date: now.toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' }), name: ck.name.trim(), phone: ck.phone.trim(), note: ck.note.trim(), pct: ck.pct,
    items: cart.map(c => { const p = PM[c.id]; return { id: p.id, name: p.name, brand: BR[p.brand].name, opt: p.opts[c.i].n, qty: c.q, price: priceOf(p, c.i), res: !!c.res }; }),
    total: t, toPay: pay, rest: t - pay, status: 'Por verificar', src: inApp ? 'App' : 'Web', proof: '', proofData: '',
    dept: ck.dept, ship: ck.ship, addr: (ck.addr || '').trim(), when: ck.ship === 'delivery' ? ck.when : '', paq: ck.ship === 'paqueteria' && isLP(ck.dept) ? ck.paq : '', pday: ck.ship === 'paqueteria' && isLP(ck.dept) && ck.pday ? pdayLabel(ck.pday) : '', paqZone: ck.ship === 'paqueteria' && isLP(ck.dept) ? ((paqList().find(x => x.n === ck.paq) || {}).z || '') : '', loc: ck.ship === 'delivery' && ck.loc ? ck.loc : null, shipCost: sc, coupon: dc ? cupOf(ck.cup).c : '', discount: dc, method: ck.meth === 'banco' ? 'Transferencia bancaria' : 'QR' };
  profile = { name: o.name, phone: o.phone, dept: o.dept }; LS.set('bs_profile', profile);
  const btn = document.querySelector('[data-act=confirm]'); if (btn) { btn.disabled = true; btn.textContent = 'Enviando…'; }
  let synced = false;
  if (db) { try { await db.doc('orders/' + code).set(o); synced = true; } catch (e) {} }
  o.synced = synced;
  if (CFG.gsheet && /^https:\/\/script\.google\.com\//.test(CFG.gsheet)) {
    const body = { ...o, proofs: (ck.proofs || []).map(p => p.data) };
    addPending(body);
    await sendSheet(body);
    setTimeout(flushPending, 20000);
  }
  const local = { ...o }; if (local.proofData && local.proofData.length > 150000) local.proofData = '';
  myOrders.unshift(local); LS.set('bs_orders', myOrders.slice(0, 40));
  allOrdersLocal.unshift(local); LS.set('bs_orders_all', allOrdersLocal.slice(0, 200));
  cart = []; saveCart(); ck = { step: 1, name: profile.name, phone: profile.phone, note: '', pct: 100, proofs: [], dept: profile.dept || '', ship: '', addr: '', meth: 'qr', when: '', paq: '', pday: '', cup: '', cupin: '' };
  location.hash = L('pedido-' + code);
}

/* ============ páginas informativas ============ */
const FAQ = [
  ['¿Los productos son originales?', 'Sí. Importo los productos directamente de tiendas y distribuidores de cada marca. Cada producto llega sellado en su empaque original.'],
  ['¿Cómo pago?', 'Con mi código QR. En el último paso del pedido ves el QR y el monto exacto; lo escaneas desde la app de tu banco y subes la foto de tu comprobante.'],
  ['¿Puedo reservar un producto?', 'Sí. Adelanta el 50% del total con QR y paga el resto cuando lo recibas. Si el producto está agotado, la reserva te asegura uno en el próximo pedido.'],
  ['¿Cómo se calcula el precio en bolivianos?', `Partimos del precio de referencia en dólares de la tienda oficial de la marca y lo convertimos al tipo de cambio de Bs ${CFG.rate} por dólar.`],
  ['¿Hacen entregas?', 'Sí, a toda Bolivia. Después de tu pago te escribo por WhatsApp para coordinar la entrega o el envío a tu ciudad.'],
  ['¿Cuánto tarda un producto reservado?', 'Depende del próximo pedido de importación. Te aviso por WhatsApp y por la app la fecha estimada cuando haces tu reserva.'],
  ['¿Puedo cambiar el tono?', 'Si el producto está sellado y sin uso, puedes cambiarlo por otro tono dentro de los 3 días siguientes a la entrega. Escríbeme por WhatsApp.'],
  ['¿Para qué sirve la app?', 'En la app puedes probarte tonos con tu cámara o una foto, recibir alertas cuando vuelve tu producto y ver tu historial de pedidos y reservas.'],
  ['¿Qué pasa después de subir mi comprobante?', 'Tu pedido queda “Por verificar”. Reviso el pago y te confirmo por WhatsApp. En la entrega se revisa que todo esté correcto.']
];
const vFaq = () => `<div class="wrap pg" style="max-width:860px"><h1>Preguntas frecuentes</h1><p class="mut">¿No encuentras tu respuesta? Pregúntale a Bella, la asistente, o escríbeme por WhatsApp.</p>${FAQ.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}
<div class="cta"><button class="btn dark" data-act="chat">Preguntar a Bella</button><a class="btn wa" data-wa="general" href="#" target="_blank" rel="noopener">${IC.wa}WhatsApp</a></div></div>`;
const vAbout = () => `<div class="wrap pg"><div class="two"><div><h1>Sobre mí</h1>
<p>Beauty Store es mi emprendimiento boliviano. Soy importadora y distribuidora de maquillaje, skincare y perfumes de marcas que amo y uso: Dior, Rare Beauty, rhode, e.l.f., SKIN1004 y Fenty Beauty.</p>
<p>Mi objetivo es que puedas comprar productos originales sin complicarte: precios claros en bolivianos, pago con QR, la opción de reservar con el 50% y atención personal por WhatsApp.</p>
<p>Cada pedido lo reviso yo misma, y te acompaño para elegir el tono o la rutina que va contigo.</p>
<div class="cta"><a class="btn" href="#catalogo">Ver catálogo</a><a class="btn wa" data-wa="general" href="#" target="_blank" rel="noopener">${IC.wa}Escríbeme</a></div></div>
<div class="hstage" style="aspect-ratio:4/5">${scene(PM['rare-soft-pinch-mini'], 1, { nocap: true })}</div></div>
<div class="steps" style="margin-top:40px"><div><b>Original</b><span class="mut sm">Productos sellados de cada marca.</span></div><div><b>Precio claro</b><span class="mut sm">Todo en bolivianos, sin sorpresas.</span></div><div><b>Reserva fácil</b><span class="mut sm">Aparta con el 50%.</span></div><div><b>Atención personal</b><span class="mut sm">Te respondo yo por WhatsApp.</span></div></div></div>`;
const vContact = () => `<div class="wrap pg"><div class="two"><div><h1>Contacto</h1><p class="mut">Para comprar, reservar, coordinar entregas o resolver dudas, escríbeme por WhatsApp.</p>
<p style="font-family:var(--serif);font-size:34px;color:var(--g);margin:10px 0" data-wanum></p>
<a class="btn wa" data-wa="general" href="#" target="_blank" rel="noopener">${IC.wa}Abrir WhatsApp</a>
<div class="box" style="margin-top:24px"><h3>Entregas</h3><p class="mut" style="margin:0">A toda Bolivia. Coordinamos la entrega o el envío a tu ciudad por WhatsApp después del pago.</p></div></div>
<div><div class="box"><h3>Redes de las marcas</h3>${BRANDS.map(b => `<div style="padding:10px 0;border-bottom:1px solid var(--line)"><b>${esc(b.name)}</b><div class="msoc">${socLinks(b)}</div></div>`).join('')}</div></div></div></div>`;
const ordLabel = o => o.pct === 50 ? 'Reservado · pagaste 50%' : 'Comprado · pagaste 100%';
function vMyOrders() {
  if (!myOrders.length) return `<div class="wrap pg"><h1>Mis pedidos</h1><p class="mut">Aún no tienes pedidos en este celular. Cuando compres o reserves, tu pedido aparece aquí con su código.</p><a class="btn" href="${L('catalogo')}">Ver catálogo</a></div>`;
  return `<div class="wrap pg"><h1>Mis pedidos</h1><p class="mut">Tus compras y reservas hechas desde este celular.</p><div class="myord">${myOrders.map(o => `<a class="mo" href="${L('pedido-' + o.code)}">
<div class="moimg">${o.items.slice(0, 3).map(x => { const p = PM[x.id]; const u = p && imgFor(p); return u ? `<img src="${esc(u)}" alt="">` : ''; }).join('')}</div>
<div class="motx"><span class="motag ${o.pct === 50 ? 'res' : 'buy'}">${ordLabel(o)}</span><b>${esc(o.items.map(x => x.name).join(', '))}</b><small>${esc(o.code)} · ${esc(o.date || '')}</small><small>Total ${fmt(o.total)}${o.rest ? ` · Saldo al recibir ${fmt(o.rest)}` : ''} · Estado: ${esc(o.status || 'Por verificar')}</small></div><span class="ar">→</span></a>`).join('')}</div></div>`;
}
const vFavs = () => { const l = favs.map(id => PM[id]).filter(Boolean); return `<div class="wrap pg"><h1>Favoritos</h1>${l.length ? grid(l) : `<p class="mut">Toca el corazón de un producto para guardarlo aquí.</p><a class="btn" href="${L('catalogo')}">Explorar</a>`}</div>`; };

/* ============ servidor: tu hoja de Google (Apps Script) ============ */
/* Lee con JSONP (etiqueta script) y escribe con POST. Sin servidor propio y gratis. */
function jsonp(params, ms = 20000) {
  return new Promise((res, rej) => {
    if (!CFG.gsheet) return rej(new Error('sin conexión'));
    const cb = '__bs' + Date.now() + Math.floor(Math.random() * 1e5), s = document.createElement('script');
    const done = () => { clearTimeout(t); try { delete window[cb]; } catch (e) { window[cb] = undefined; } s.remove(); };
    const t = setTimeout(() => { done(); rej(new Error('tiempo')); }, ms);
    window[cb] = d => { done(); res(d); };
    s.onerror = () => { done(); rej(new Error('red')); };
    s.src = CFG.gsheet + '?' + new URLSearchParams({ ...params, cb });
    document.head.appendChild(s);
  });
}
const akey = () => SS.get('bs_akey') || '';
const SRV_CFG = ['rate', 'markup', 'round', 'wa', 'banner', 'qr', 'deliv', 'dcut', 'paqs', 'bank', 'bankHolder', 'bankAcct', 'bankType', 'bankCI', 'cupones'];
function applyStore(d) {
  if (!d || !d.ok) return false;
  OVR = d.ovr || {}; LS.set('bs_ovr_srv', OVR);
  const c = {}; SRV_CFG.forEach(k => { if (d.cfg && d.cfg[k] !== undefined && d.cfg[k] !== '') c[k] = d.cfg[k]; });
  CFG = { ...DEF, ...c }; LS.set('bs_cfg_srv', c);
  return true;
}
async function syncStore(force) {
  try { const d = await jsonp({ a: 'tienda' }); if (applyStore(d)) { srv.store = 'ok'; softRender(force); } else srv.store = 'old'; }
  catch (e) { srv.store = 'off'; }
}
/* pedidos enviados que aún no aparecen en la hoja: se reintentan solos */
function addPending(b) {
  const l = LS.get('bs_pend', []).filter(x => x.b.code !== b.code); l.push({ b, n: 0 });
  try { localStorage.setItem('bs_pend', JSON.stringify(l)); } catch (e) { try { l[l.length - 1].b = { ...b, proofs: [], note: ((b.note || '') + ' [Comprobante enviado, no se pudo reenviar la foto]').trim() }; localStorage.setItem('bs_pend', JSON.stringify(l)); } catch (x) {} }
}
let pendBusy = false;
async function flushPending() {
  let l = LS.get('bs_pend', []); if (!l.length || pendBusy || !CFG.gsheet) return; pendBusy = true;
  try {
    const d = await jsonp({ a: 'estado', codes: l.map(x => x.b.code).join(',') });
    if (d && d.ok && d.estados) {
      l = l.filter(x => !d.estados[x.b.code]);
      for (const x of l) { x.n++; await sendSheet(x.b); }
      l = l.filter(x => x.n < 8);
      try { localStorage.setItem('bs_pend', JSON.stringify(l)); } catch (e) {}
      if (l.length) setTimeout(flushPending, 60000);
    }
  } catch (e) {}
  pendBusy = false;
}
async function syncStatuses() {
  const codes = myOrders.map(o => o.code).filter(c => c && !/PRUEBA/.test(c)).slice(0, 30); if (!codes.length) return;
  try {
    const d = await jsonp({ a: 'estado', codes: codes.join(',') });
    if (!d || !d.ok || !d.estados) return;
    const pg = d.pagos || {};
    let ch = false; myOrders = myOrders.map(o => {
      let n = o;
      if (d.estados[o.code] && d.estados[o.code] !== o.status) n = { ...n, status: d.estados[o.code] };
      const q = pg[o.code]; if (q && q[0] !== '' && q[0] != null && (+q[0] !== +o.toPay || +q[1] !== +o.rest)) n = { ...n, toPay: +q[0], rest: +q[1] || 0 };
      if (n !== o) ch = true; return n;
    });
    if (ch) { LS.set('bs_orders', myOrders); softRender(true); }
  } catch (e) {}
}
const srv = { store: '', orders: '', ordersAt: 0, err: '' };

/* ============ panel de administración ============ */
const ATABS = { pedidos: ['Ver pedidos', '🧾'], productos: ['Productos y precios', '💄'], ajustes: ['Ajustes', '⚙️'], conexion: ['Conexión', '🔗'] };
function vAdmin() {
  if (SS.get('bs_admin') !== '1') return `<div class="alogin"><div class="alcard"><div class="allogo">B<i></i></div><h1>Panel de administración</h1><p class="mut">Beauty Store Bolivia · solo para la dueña de la tienda</p>
<form id="loginF"><label class="sm" style="font-weight:700">Contraseña<input type="password" id="apass" autocomplete="current-password" style="margin-top:6px"></label><button class="btn block" style="margin-top:14px">Entrar</button><p class="xs" id="aerr" style="margin:10px 0 0;color:var(--red2)"></p></form>
<a class="sm" href="#inicio" style="display:inline-block;margin-top:14px">← Volver a la tienda</a></div></div>`;
  if (!ATABS[st.atab]) st.atab = 'pedidos';
  const pend = (adminOrders || []).filter(o => o.status === 'Por verificar').length;
  return `<div class="adm2"><aside class="aside"><div class="abrand"><span class="allogo sm">B<i></i></span><div><b>Beauty Store</b><small>Administración</small></div></div>
<nav>${Object.entries(ATABS).map(([k, [n, ic]]) => `<button class="${st.atab === k ? 'on' : ''}" data-act="atab" data-v="${k}"><span>${ic}</span>${n}${k === 'pedidos' && pend ? `<em>${pend}</em>` : ''}</button>`).join('')}</nav>
<div class="aside-ft"><a class="btn ghost block" href="#inicio" target="_blank" rel="noopener">Ver mi tienda ↗</a><button class="btn ghost block" data-act="logout">Salir</button></div></aside>
<section class="amain"><div class="atop"><div><h1>${ATABS[st.atab][0]}</h1><p class="sm mut">${srvLine()}</p></div>${st.atab === 'pedidos' ? '<button class="btn dark" data-act="areload">Actualizar</button>' : ''}</div>
<div id="apane">${st.atab === 'productos' ? aProducts() : st.atab === 'ajustes' ? aSettings() : st.atab === 'conexion' ? aConn() : aOrders()}</div></section></div>`;
}
function srvLine() {
  if (!CFG.gsheet) return '⚠️ Sin conexión: los pedidos de tus clientas no llegan. Revisa la pestaña Conexión.';
  if (srv.orders === 'old') return '⚠️ Tu hoja tiene el código antiguo. Ve a Conexión y actualízalo (2 minutos) para ver aquí los pedidos de todas tus clientas.';
  if (srv.orders === 'key') return '⚠️ La clave del código no coincide. Ve a Conexión, copia el código otra vez y actualízalo.';
  if (srv.orders === 'off') return '⚠️ Los pedidos de tus otras clientas aún no llegan aquí: falta un paso (ve a Conexión).';
  if (srv.orders === 'ok') return '✓ Conectado · pedidos de todas tus clientas, desde cualquier celular · actualizado ' + new Date(srv.ordersAt).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' });
  return 'Conectando con tu hoja…';
}
async function loadOrders() {
  if (!CFG.gsheet || srv.loading) return;
  srv.orders = srv.orders || 'loading'; srv.loading = true; srv.tried = Date.now();
  try {
    const d = await jsonp({ a: 'pedidos', k: akey() });
    if (d && d.ok && Array.isArray(d.pedidos)) { rescueLocal(d.pedidos); const nw = adminOrders && srv.orders === 'ok' ? d.pedidos.filter(o => !adminOrders.some(x => x.code === o.code)).length : 0; if (nw) toast(nw === 1 ? '🛍️ ¡Llegó un pedido nuevo!' : `🛍️ ¡Llegaron ${nw} pedidos nuevos!`); adminOrders = d.pedidos; srv.orders = 'ok'; srv.ordersAt = Date.now(); }
    else if (d && d.error === 'clave') srv.orders = 'key';
    else srv.orders = 'old';
  } catch (e) { srv.orders = e && e.message === 'tiempo' ? 'old' : 'off'; }
  srv.loading = false; if (adminOrders === null && srv.orders !== 'ok') adminOrders = [];
  if (cur() === 'admin') softRender(true);
}
/* pedidos guardados solo en este navegador: se suben solos a la hoja cuando ya está conectada */
let rescued = false;
async function rescueLocal(srvList) {
  if (rescued) return; rescued = true;
  const have = new Set(srvList.map(o => o.code)); let n = 0;
  for (const o of [...allOrdersLocal, ...myOrders]) if (o.code && !have.has(o.code) && !/PRUEBA/.test(o.code)) {
    have.add(o.code); n++;
    await sendSheet({ ...o, proofs: [], note: ((o.note || '') + ' [Pedido anterior: pídele la foto del comprobante por WhatsApp]').trim() });
  }
  if (n) setTimeout(loadOrders, 6000);
}
function ordersList() {
  const m = new Map();
  (adminOrders || []).forEach(o => { if (o.code !== 'BS-PRUEBA-CLAUDE') m.set(o.code, o); });
  if (srv.orders !== 'ok') allOrdersLocal.forEach(o => { if (!m.has(o.code)) m.set(o.code, o); });
  return [...m.values()].sort((a, b) => b.ts - a.ts);
}
const STATES = ['Por verificar', 'Verificado', 'En camino', 'Entregado', 'Cancelado'];
function aOrders() {
  const all = ordersList(), f = st.of || 'todos';
  const l = f === 'todos' ? all : all.filter(o => o.status === f);
  const pend = all.filter(o => o.status === 'Por verificar');
  const sold = all.filter(o => o.status !== 'Cancelado').reduce((s, o) => s + (+o.toPay || 0), 0), rest = all.filter(o => o.status !== 'Cancelado' && o.status !== 'Entregado').reduce((s, o) => s + (+o.rest || 0), 0);
  const warn = srv.orders === 'old' || srv.orders === 'key' || srv.orders === 'off' ? `<div class="box" style="border:2px solid #e0a100;background:#fff8e6;margin-bottom:14px"><b>⚠️ Los pedidos de tus clientas todavía no llegan a este panel.</b><p class="sm" style="margin:6px 0 10px">Falta actualizar el código de tu hoja de Google (una sola vez). Sin eso, los pedidos nuevos no se registran aquí.</p><button class="btn" data-act="atab" data-v="conexion">Ver los pasos</button></div>` : '';
  return `${warn}<div class="kpis"><div><b>${all.length}</b><span class="sm mut">pedidos</span></div><div><b style="color:var(--red2)">${pend.length}</b><span class="sm mut">por verificar</span></div><div><b>${fmt(sold)}</b><span class="sm mut">cobrado por QR</span></div><div><b>${fmt(rest)}</b><span class="sm mut">saldos por cobrar</span></div></div>
<div class="ofil">${['todos', ...STATES].map(s => `<button class="chip ${f === s ? 'on' : ''}" data-act="ofil" data-v="${s}">${s === 'todos' ? 'Todos' : s}</button>`).join('')}</div>
${adminOrders === null && CFG.gsheet ? '<div class="ocards"><div class="ocard sk"></div><div class="ocard sk"></div></div>' : l.length ? `<div class="ocards">${l.map(oCard).join('')}</div>` : `<div class="box"><p style="margin:0">${all.length ? 'No hay pedidos con este estado.' : 'Aún no hay pedidos. Cuando una clienta confirme su pago, aparecerá aquí con su nombre, celular, productos y comprobante.'}</p></div>`}`;
}
function oCard(o) {
  const ph = String(o.phone || '').replace(/\D/g, '').replace(/^591/, '');
  const pr = (o.proofs && o.proofs.length ? o.proofs : [proofSrc(o)]).map(bsImg).filter(Boolean);
  const need = +o.toPay || 0;
  const msg = `Hola ${String(o.name || '').split(' ')[0]}, te escribo de Beauty Store por tu pedido ${o.code}. `;
  return `<article class="ocard st-${norm(o.status || '').replace(/\s+/g, '-')}">
<div class="oh"><div><b>${esc(o.code)}</b><small>${esc(o.date || '')} · ${esc(o.src || '')}</small></div><span class="motag ${o.pct == 50 ? 'res' : 'buy'}">${o.pct == 50 ? 'Reserva 50%' : 'Compra 100%'}</span></div>
<div class="ocl"><b>${esc(o.name)}</b><a href="https://wa.me/591${esc(ph)}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener" class="owa">${IC.wa} ${esc(o.phone)}</a>${o.note ? `<small>${esc(o.note)}</small>` : ''}</div>
${o.dept ? `<div class="oship"><span>📍 <b>${esc(o.dept)}</b></span><span>${o.ship === 'delivery' ? '🛵' : '📦'} ${esc(shipName(o))}${o.paqZone ? ' · ' + esc(o.paqZone) : ''}${+o.shipCost ? ' (+' + fmt(+o.shipCost) + ')' : ''}</span>${o.addr ? `<span>🏠 ${esc(o.addr)}</span>` : ''}${o.loc && o.loc.lat ? `<a class="omap" href="${mapLink(o.loc)}" target="_blank" rel="noopener">🗺️ Ver ubicación en el mapa</a>` : ''}<span>${o.method === 'Transferencia bancaria' ? '🏦' : '📱'} ${esc(o.method || 'QR')}</span>${o.coupon ? `<span>🎟️ ${esc(o.coupon)} −${fmt(+o.discount || 0)}</span>` : ''}</div>` : ''}
<div class="oit">${(o.items || []).map(x => { const p = PM[x.id]; const u = p && imgFor(p); return `<div>${u ? `<img src="${esc(u)}" alt="">` : '<span class="ph"></span>'}<span>${esc(x.qty)}× ${esc(x.name)}<small>${esc(x.opt || '')}</small></span></div>`; }).join('')}</div>
<div class="omn"><div><span>Total</span><b>${fmt(+o.total || 0)}</b></div><div><span>Pagó (Bs)</span><input class="opaid" type="number" min="0" step="1" inputmode="numeric" value="${esc(String(need))}" data-in="opaid" data-code="${esc(o.code)}" data-total="${esc(String(+o.total || 0))}" aria-label="Cuánto pagó"></div><div><span>Saldo</span><b data-saldo="${esc(o.code)}">${fmt(Math.max(0, (+o.total || 0) - need))}</b></div></div>
<small class="xs mut ohint">Mira el comprobante. ¿Pagó otro monto? Corrige "Pagó" y el saldo se calcula solo; tu clienta lo ve en Mis pedidos.</small>
<div class="opr">${pr.length ? pr.map(u => `<img src="${esc(u)}" alt="Comprobante" data-act="zoom" data-src="${esc(u)}">`).join('') : '<span class="xs mut">Sin comprobante</span>'}</div>
<label class="ost">Estado<select data-in="ostatus" data-code="${esc(o.code)}">${STATES.map(s => `<option ${o.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label></article>`;
}
const proofSrc = o => { const u = o.proof || o.proofData || ''; return (u.startsWith('/_blob/') || u.startsWith('https://') || u.startsWith('data:image/')) ? u : ''; };
function aProducts() {
  const q = norm(st.aq), l = PRODS.filter(p => (!st.abrand || p.brand === st.abrand) && (!q || norm(p.name).includes(q)));
  return `<div class="afil"><input data-in="aq" value="${esc(st.aq)}" placeholder="Buscar producto" aria-label="Buscar producto"><select data-in="abrand" aria-label="Marca"><option value="">Todas las marcas</option>${BRANDS.map(b => `<option value="${b.id}" ${st.abrand === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></div>
<p class="sm mut">Escribe el precio en bolivianos y toca fuera del cuadro: se guarda solo y lo ven todas tus clientas. Toca la foto para cambiarla.</p>
<div class="pcards">${l.map(p => { const o = OVR[p.id] || {}; const u = imgFor(p); return `<article class="pcad ${o.hidden ? 'off' : ''}">
<label class="pimg" title="Cambiar foto">${u ? `<img src="${esc(u)}" alt="">` : '<span class="ph"></span>'}<span class="pcam">${IC.cam} Cambiar foto</span><input type="file" accept="image/*" data-in="pimg" data-id="${p.id}" hidden></label>
<div class="pin"><small>${esc(BR[p.brand].name)}</small><b>${esc(p.name)}</b>
<div class="pfl"><label>Precio Bs<input type="number" min="1" step="1" value="${priceOf(p)}" data-in="ovr" data-id="${p.id}" data-k="bs" inputmode="numeric"></label><label>Stock<input type="number" min="0" step="1" value="${stockOf(p)}" data-in="ovr" data-id="${p.id}" data-k="stock" inputmode="numeric"></label></div>
<label class="pvis"><input type="checkbox" ${o.hidden ? '' : 'checked'} data-in="ovr" data-id="${p.id}" data-k="hidden"> Visible en la tienda</label>
${o.img ? `<button class="lnkb" data-act="pimgrm" data-id="${p.id}">Volver a la foto original</button>` : ''}</div></article>`; }).join('')}</div>`;
}
function aSettings() {
  const ex = PM['dior-rouge'];
  return `<div class="box"><h3>Precios de todo el catálogo</h3><p class="sm mut" style="margin-top:0">Se aplican a los productos a los que no les pusiste un precio a mano.</p><div class="fg">
<label>Tipo de cambio (Bs por 1 US$)<input type="number" step="0.01" min="1" id="s_rate" value="${esc(CFG.rate)}"></label>
<label>Tu ganancia (%)<input type="number" step="1" min="0" id="s_markup" value="${Math.round(((+CFG.markup || 1) - 1) * 100)}"></label>
<label>Redondear precios a<select id="s_round"><option value="1">Bs 1</option><option value="5" ${+CFG.round === 5 ? 'selected' : ''}>Bs 5</option><option value="10" ${+CFG.round === 10 ? 'selected' : ''}>Bs 10</option></select></label>
<label>Ejemplo<input disabled value="${esc(ex.name)}: ${fmt(priceOf(ex))}"></label></div></div>
<div class="box"><h3>Cobro y contacto</h3><div class="fg">
<label>Número de WhatsApp (con 591)<input id="s_wa" value="${esc(CFG.wa)}" inputmode="tel"></label>
<label>Texto de la franja superior (opcional)<input id="s_banner" value="${esc(CFG.banner)}" placeholder="Ej. Llegó nuevo pedido de rhode"></label>
<div class="full"><span class="sm" style="font-weight:700">Tu código QR de cobro</span><div style="display:flex;gap:14px;align-items:center;margin-top:8px;flex-wrap:wrap"><img src="${esc(qrSrc())}" alt="QR actual" style="width:110px;border-radius:12px;border:1px solid var(--line)"><label class="btn ghost" style="cursor:pointer">Cambiar QR<input type="file" accept="image/*" data-in="qrimg" hidden></label></div></div></div></div>
<div class="box"><h3>Envíos</h3><div class="fg">
<label>Costo del delivery en La Paz y El Alto (Bs)<input type="number" step="1" min="0" id="s_deliv" value="${esc(CFG.deliv)}"></label>
<label>Delivery el mismo día: pedidos hasta las (hora)<input type="number" step="1" min="0" max="24" id="s_dcut" value="${esc(CFG.dcut)}"></label></div>
<p class="sm" style="font-weight:700;margin:16px 0 6px">Tus paqueterías en La Paz</p>
${[0, 1, 2].map(i => { const x = paqList()[i] || {}; return `<div class="fg paqrow"><label>Nombre<input id="s_pn${i}" value="${esc(x.n || '')}" placeholder="Ej. LA CLAVE"></label><label>Zona<select id="s_pz${i}">${['Centro', 'Zona Sur', 'El Alto', 'Miraflores', 'Otra'].map(z => `<option ${x.z === z ? 'selected' : ''}>${z}</option>`).join('')}</select></label><label class="full">Enlace de ubicación o video (opcional)<input id="s_pl${i}" value="${esc(x.l || '')}" placeholder="https://…"></label></div>`; }).join('')}
<p class="xs mut" style="margin:8px 0 0">Para dejar una paquetería sin usar, borra su nombre. A otros departamentos se envía por paquetería y la clienta paga el envío al recoger.</p></div>
<div class="box"><h3>Transferencia bancaria</h3><p class="sm mut" style="margin-top:0">Si llenas el banco y el número de cuenta, tus clientas podrán elegir pagar por transferencia además del QR.</p><div class="fg">
<label>Banco<input id="s_bank" value="${esc(CFG.bank)}" placeholder="Ej. Banco Unión"></label>
<label>Titular de la cuenta<input id="s_bankHolder" value="${esc(CFG.bankHolder)}" placeholder="Nombre completo"></label>
<label>Tipo de cuenta<select id="s_bankType">${['Caja de ahorro', 'Cuenta corriente'].map(x => `<option ${CFG.bankType === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
<label>Número de cuenta<input id="s_bankAcct" value="${esc(CFG.bankAcct)}" inputmode="numeric"></label>
<label>CI o NIT del titular (opcional)<input id="s_bankCI" value="${esc(CFG.bankCI)}"></label></div></div>
<div class="box"><h3>Cupones de descuento</h3><p class="sm mut" style="margin-top:0">Escribe un cupón por línea: CÓDIGO:porcentaje. Ej. <b>BIENVENIDA10:10</b> o <b>AMIGA15:15</b>. Para desactivar uno, bórralo.</p>
<textarea id="s_cup" rows="3" placeholder="BIENVENIDA10:10">${esc(String(CFG.cupones || '').split(/[,;]+/).map(x => x.trim()).join('\n'))}</textarea></div>
<button class="btn" data-act="savecfg">Guardar ajustes</button>`;
}
const qrSrc = () => { const q = bsImg(CFG.qr); return q && /^(https:\/\/|data:image\/|\/_blob\/)/.test(q) ? q : 'qr.png'; };
const GS_CODE = k => `// Beauty Store Bolivia · servidor de pedidos (Google Apps Script)
// Pegar en tu hoja: Extensiones > Apps Script. No compartas este código: tiene tu clave.
const CLAVE = '${k}';
const COLS = ['Código','Fecha y hora','Nombre','Celular','Productos','Total Bs','Tipo','Pagó Bs','Saldo Bs','Monto en comprobante','Comprobantes','Estado','Origen','Nota','Datos'];

function autorizar() {
  // Toca Ejecutar con esta función elegida y acepta los permisos (una sola vez).
  hoja_(); archivos_();
  Logger.log('Listo: permisos aceptados. Ya puedes implementar la nueva versión.');
}
function probar() { nuevo_({ code: 'BS-PRUEBA', ts: Date.now(), name: 'Prueba', phone: '70000000', items: [{ qty: 1, name: 'Producto de prueba', opt: 'Tono' }], total: 100, pct: 50, toPay: 50, rest: 50, src: 'Prueba' }); }

// La hoja de pedidos: sirve aunque el código no esté dentro de una hoja (la crea sola la primera vez)
function libro_() {
  const p = props_(), id = p.getProperty('ssid');
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) {} }
  let ss = null; try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) {}
  if (!ss) ss = SpreadsheetApp.create('Pedidos Beauty Store');
  p.setProperty('ssid', ss.getId());
  return ss;
}
function hoja_() {
  const ss = libro_();
  let sh = ss.getSheetByName('Pedidos');
  let viejos = [];
  if (sh && sh.getLastRow() > 0 && sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].length !== COLS.length) {
    if (sh.getLastRow() > 1) viejos = sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getValues();
    sh.setName('Pedidos anteriores ' + Date.now()); sh = null;
  }
  if (!sh) sh = ss.insertSheet('Pedidos', 0);
  if (sh.getLastRow() === 0) { sh.appendRow(COLS); sh.setFrozenRows(1); sh.getRange(1, 1, 1, COLS.length).setFontWeight('bold'); }
  viejos.forEach(r => { try { pasar_(sh, r); } catch (x) {} });
  return sh;
}
// Copia un pedido hecho con el código antiguo al formato nuevo, para que se vea en el panel
function pasar_(sh, r) {
  if (!r[0]) return;
  const dt = r[1] instanceof Date ? r[1] : new Date(r[1]);
  const pct = /50/.test(String(r[6])) ? 50 : 100;
  const items = String(r[4] || '').split(/,\\s*(?=\\d+x )/).filter(String).map(t => {
    const m = t.match(/^(\\d+)x (.*?)(?: \\(([^)]*)\\))?$/); return m ? { qty: +m[1], name: m[2], opt: m[3] || '' } : { qty: 1, name: t, opt: '' };
  });
  const link = String(r[9] || '').indexOf('http') === 0 ? String(r[9]) : '';
  const d = { code: String(r[0]), ts: isNaN(dt) ? Date.now() : dt.getTime(), date: isNaN(dt) ? '' : Utilities.formatDate(dt, 'America/La_Paz', 'dd/MM/yy HH:mm'),
    name: String(r[2] || ''), phone: String(r[3] || ''), items: items, total: +r[5] || 0, pct: pct, toPay: +r[7] || 0, rest: +r[8] || 0,
    proofs: link ? [link] : [], status: r[10] || 'Por verificar', src: String(r[11] || '') };
  sh.appendRow([d.code, dt, d.name, "'" + d.phone, r[4], d.total, pct == 50 ? 'Reserva 50%' : 'Compra 100%', d.toPay, d.rest, 'Ver comprobante', link, d.status, d.src, '', JSON.stringify(d)]);
}
function salida_(o, cb) {
  const s = JSON.stringify(o);
  return cb ? ContentService.createTextOutput(cb + '(' + s + ')').setMimeType(ContentService.MimeType.JAVASCRIPT)
            : ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.JSON);
}
function clave_(k) { if (k !== CLAVE) throw new Error('clave'); }
function props_() { return PropertiesService.getScriptProperties(); }
function pedidos_() {
  const sh = hoja_(), n = sh.getLastRow() - 1; if (n < 1) return [];
  return sh.getRange(2, 1, n, COLS.length).getValues().map(r => {
    let d = {}; try { d = JSON.parse(r[14] || '{}'); } catch (e) {}
    d.status = r[11] || d.status || 'Por verificar';
    if (r[7] !== '' && !isNaN(+r[7])) d.toPay = +r[7];
    if (r[8] !== '' && !isNaN(+r[8])) d.rest = +r[8];
    return d;
  }).filter(d => d.code).reverse();
}
function doGet(e) {
  const p = (e && e.parameter) || {};
  try {
    if (p.a === 'pedidos') { clave_(p.k); return salida_({ ok: true, pedidos: pedidos_() }, p.cb); }
    if (p.a === 'estado') {
      const want = String(p.codes || '').split(',').slice(0, 40), m = {}, pg = {};
      pedidos_().forEach(o => { if (want.indexOf(o.code) >= 0) { m[o.code] = o.status; pg[o.code] = [o.toPay, o.rest]; } });
      return salida_({ ok: true, estados: m, pagos: pg }, p.cb);
    }
    if (p.a === 'archivo') {
      const key = String(p.key || '');
      if (key.indexOf('BS-') === 0) clave_(p.k);   // los comprobantes solo los ves tú
      return salida_({ ok: true, data: leerArchivo_(key) }, p.cb);
    }
    if (p.a === 'tienda') {
      const all = props_().getProperties(), ovr = {};
      Object.keys(all).forEach(k => { if (k.indexOf('ovr_') === 0) { try { ovr[k.slice(4)] = JSON.parse(all[k]); } catch (x) {} } });
      return salida_({ ok: true, ovr: ovr, cfg: JSON.parse(all.cfg || '{}') }, p.cb);
    }
    return salida_({ ok: true, msg: 'Beauty Store conectado' }, p.cb);
  } catch (err) { return salida_({ ok: false, error: String(err.message || err) }, p.cb); }
}
function doPost(e) {
  if (!e || !e.postData) return salida_({ ok: false, error: 'sin datos' });
  const d = JSON.parse(e.postData.contents);
  const lock = LockService.getScriptLock(); lock.waitLock(25000);
  try {
    if (d.a === 'estado') { clave_(d.k); estado_(d.code, d.status); }
    else if (d.a === 'pago') { clave_(d.k); pago_(d.code, +d.paid); }
    else if (d.a === 'ovr') { clave_(d.k); guardar_('ovr_' + d.id, d.v, 'img'); }
    else if (d.a === 'cfg') { clave_(d.k); guardar_('cfg', d.v, 'qr'); }
    else if (d.a === 'img') {
      clave_(d.k);
      const url = archivo_(d.data, (d.id || 'foto') + '.jpg');
      if (d.id === '_qr') { const c = JSON.parse(props_().getProperty('cfg') || '{}'); c.qr = url; props_().setProperty('cfg', JSON.stringify(c)); }
      else { const o = JSON.parse(props_().getProperty('ovr_' + d.id) || '{}'); o.img = url; props_().setProperty('ovr_' + d.id, JSON.stringify(o)); }
    }
    else nuevo_(d);
  } catch (err) { return salida_({ ok: false, error: String(err.message || err) }); }
  finally { lock.releaseLock(); }
  return salida_({ ok: true });
}
function guardar_(key, v, foto) {
  v = v || {}; const old = JSON.parse(props_().getProperty(key) || '{}');
  if (!(foto in v) && old[foto]) v[foto] = old[foto];
  if (v[foto] === null) delete v[foto];
  props_().setProperty(key, JSON.stringify(v));
}
// Fotos (comprobantes, productos, QR) se guardan dentro de la misma hoja, en la pestaña "Archivos". Sin Drive.
function archivos_() {
  const ss = libro_(); let sh = ss.getSheetByName('Archivos');
  if (!sh) { sh = ss.insertSheet('Archivos'); sh.appendRow(['Archivo', 'Parte', 'Datos']); }
  return sh;
}
function archivo_(dataUrl, nombre) {
  const s = String(dataUrl || ''); if (s.indexOf('data:image/') !== 0) return '';
  const key = String(nombre).replace(/[^A-Za-z0-9_.-]/g, '') + '-' + Date.now(), sh = archivos_(), rows = [];
  for (let i = 0; i * 45000 < s.length; i++) rows.push([key, i, s.slice(i * 45000, (i + 1) * 45000)]);
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, 3).setValues(rows);
  return 'bs:' + key;
}
function leerArchivo_(key) {
  const sh = archivos_(), n = sh.getLastRow() - 1; if (n < 1) return '';
  return sh.getRange(2, 1, n, 3).getValues().filter(r => r[0] === key).sort((a, b) => a[1] - b[1]).map(r => r[2]).join('');
}
function nuevo_(d) {
  const sh = hoja_();
  if (pedidos_().some(o => o.code === d.code)) return;
  const links = (d.proofs || []).map((u, i) => { try { return archivo_(u, d.code + '-' + (i + 1) + '.jpg'); } catch (x) { return ''; } }).filter(String);
  if ((d.proofs || []).length && !links.length) d.note = ((d.note || '') + ' [Comprobante no se pudo guardar en Drive: pídeselo por WhatsApp]').trim();
  delete d.proofs; delete d.proofData; d.proofs = links; d.status = 'Por verificar';
  const items = (d.items || []).map(i => i.qty + 'x ' + i.name + ' (' + i.opt + ')').join(', ');
  sh.appendRow([d.code, new Date(d.ts), d.name, "'" + d.phone, items, d.total, d.pct == 50 ? 'Reserva 50%' : 'Compra 100%', d.toPay, d.rest,
    'Ver comprobante', links.join(' '), 'Por verificar', d.src || '', d.note || '', JSON.stringify(d)]);
}
function estado_(code, s) {
  const sh = hoja_(), n = sh.getLastRow() - 1; if (n < 1) return;
  const codes = sh.getRange(2, 1, n, 1).getValues();
  for (let i = 0; i < n; i++) if (codes[i][0] === code) { sh.getRange(i + 2, 12).setValue(s); return; }
}
function pago_(code, paid) {
  if (!(paid >= 0)) return;
  const sh = hoja_(), n = sh.getLastRow() - 1; if (n < 1) return;
  const codes = sh.getRange(2, 1, n, 1).getValues();
  for (let i = 0; i < n; i++) if (codes[i][0] === code) {
    const total = +sh.getRange(i + 2, 6).getValue() || 0;
    sh.getRange(i + 2, 8, 1, 2).setValues([[paid, Math.max(0, Math.round((total - paid) * 100) / 100)]]); return;
  }
}`;
function aConn() {
  const ok = srv.orders === 'ok';
  return `<div class="box">${ok ? '<p class="okline">✓ Todo conectado. Los pedidos, precios, fotos y ajustes se guardan en tu hoja de Google y los ven todas tus clientas.</p>' : '<p class="warnline">Falta un paso: actualiza el código de tu hoja de Google (una sola vez, 2 minutos).</p>'}
<ol class="sm" style="padding-left:18px;line-height:1.9;margin:10px 0 0">
<li>Toca <b>Copiar código</b> (abajo).</li>
<li>Abre tu hoja <b>Pedidos Beauty Store</b> → <b>Extensiones › Apps Script</b>.</li>
<li>Borra todo, pega el código y guarda 💾.</li>
<li>Arriba, junto al botón <b>Ejecutar</b>, elige la función <b>autorizar</b> y toca <b>Ejecutar</b>. Acepta los permisos (Revisar permisos → tu cuenta → Configuración avanzada → Ir a … → Permitir).</li>
<li>Toca <b>Implementar › Administrar implementaciones</b> → el lápiz ✏️ → en <b>Versión</b> elige <b>Nueva versión</b>. Revisa que diga <b>Ejecutar como: Yo</b> y <b>Quién tiene acceso: Cualquier usuario</b> → <b>Implementar</b>. Si te pide permisos, acéptalos.</li>
<li>Vuelve aquí y toca <b>Ver pedidos › Actualizar</b>.</li></ol>
<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:14px"><button class="btn" data-act="copygs">Copiar código</button><button class="btn dark" data-act="testgs">Enviar pedido de prueba</button></div>
<p class="xs mut" style="margin-top:10px">El código lleva tu clave secreta. No lo compartas con nadie.</p></div>`;
}
async function saveOvr(id, patch) {
  const o = { ...(OVR[id] || {}), ...patch, id };
  OVR = { ...OVR, [id]: o }; LS.set('bs_ovr_srv', OVR);
  const v = { ...o }; if (typeof v.img === 'string' && v.img.startsWith('data:')) delete v.img; delete v.video;
  const ok = await sendSheet({ a: 'ovr', k: akey(), id, v });
  if (!ok) toast('No se pudo guardar. Revisa tu internet.');
  return ok;
}
async function saveCfg(patch) {
  CFG = { ...CFG, ...patch };
  const v = {}; SRV_CFG.forEach(k => { if (CFG[k] !== undefined) v[k] = CFG[k]; }); LS.set('bs_cfg_srv', v);
  if (!v.qr || String(v.qr).startsWith('data:')) delete v.qr;
  const ok = await sendSheet({ a: 'cfg', k: akey(), v });
  toast(ok ? 'Ajustes guardados para todas tus clientas' : 'No se pudo guardar. Revisa tu internet.');
}
async function uploadImg(file, id, max = 1100) {
  const c = await compress(file, max, .82);
  const ok = await sendSheet({ a: 'img', k: akey(), id, data: c.data });
  return ok ? c.data : '';
}
function subOrders() { if (!srv.loading && Date.now() - (srv.tried || 0) > 30000) loadOrders(); }

/* ============ chatbot (Bella) ============ */
const CHIPS = ['¿Cómo pago con QR?', 'Reservar con 50%', 'Envíos a toda Bolivia', '¿Son originales?', 'Labiales rosados', 'Hablar por WhatsApp'];
const KB = [
  { k: ['hola', 'buenas', 'buenos dias', 'buenas tardes', 'buenas noches', 'holi', 'que tal', 'hey'], a: () => '¡Hola! Soy Bella, la asistente de Beauty Store. Te ayudo con productos, precios, tonos, pagos con QR, reservas y envíos a toda Bolivia. ¿Qué estás buscando?' },
  { k: ['gracias', 'genial', 'perfecto', 'excelente', 'muy amable', 'buenisimo'], a: () => '¡Con gusto! Si necesitas algo más, aquí estoy.' },
  { k: ['chau', 'adios', 'hasta luego', 'nos vemos'], a: () => '¡Hasta pronto! Que tengas un lindo día.' },
  { k: ['pago', 'pagos', 'pagar', 'qr', 'transferencia', 'deposito', 'metodo', 'tarjeta', 'efectivo', 'como pago', 'cobro', 'banco'], a: () => 'Pagas con mi código QR:\n1. Al finalizar tu compra ves el QR y el monto exacto.\n2. Lo escaneas con la app de tu banco.\n3. Subes la foto de tu comprobante.\nPuedes pagar el 100% o adelantar el 50% como reserva. Por ahora no aceptamos tarjeta.' },
  { k: ['reserva', 'reservas', 'reservo', 'reservar', 'apartar', 'adelanto', 'anticipo', 'separar', '50', 'mitad'], a: () => 'Para reservar, adelantas el 50% del total con QR y pagas el resto al recibir tu producto. También puedes reservar productos agotados: te guardo uno del próximo pedido.' },
  { k: ['entrega', 'entregas', 'envios', 'entregan', 'envian', 'envio', 'delivery', 'recojo', 'recoger', 'ubicacion', 'donde estan', 'zona', 'direccion', 'domicilio'], a: () => 'Hacemos entregas y envíos a toda Bolivia. Después de tu pago te escribimos por WhatsApp para coordinar el lugar, la hora o el envío a tu ciudad.' },
  { k: ['el alto', 'santa cruz', 'cochabamba', 'oruro', 'sucre', 'tarija', 'potosi', 'provincia', 'otra ciudad', 'interior'], a: () => 'Sí, enviamos a toda Bolivia. Escríbenos por WhatsApp con tu ciudad y coordinamos el envío.', wa: true },
  { k: ['original', 'originales', 'autentico', 'falso', 'replica', 'copia', 'garantia', 'confiable'], a: () => 'Sí, todos los productos son originales. Los importamos de tiendas y distribuidores de cada marca y llegan sellados en su empaque.' },
  { k: ['tipo de cambio', 'dolar', 'dolares', 'cambio', 'conversion', 'por que cuesta', 'caro'], a: () => `Los precios parten del precio de referencia en dólares de la tienda oficial de cada marca, convertido a Bs ${CFG.rate} por dólar. Así ves todo en bolivianos.` },
  { k: ['cuanto tarda', 'demora', 'cuando llega', 'tiempo', 'dias', 'importacion', 'proximo pedido'], a: () => 'Si el producto está disponible, lo coordinamos apenas confirmamos tu pago. Si es una reserva, depende del próximo pedido de importación; te avisamos la fecha estimada por WhatsApp y por la app.' },
  { k: ['devolucion', 'devolver', 'reembolso', 'cambiar', 'cambio de tono'], a: () => 'Si el producto está sellado y sin uso, puedes cambiarlo por otro tono dentro de los 3 días siguientes a la entrega. Escríbenos por WhatsApp.' },
  { k: ['horario', 'atienden', 'abierto', 'hora'], a: () => 'La tienda online está abierta las 24 horas. Respondemos por WhatsApp lo antes posible y coordinamos las entregas en horario de día.' },
  { k: ['app', 'aplicacion', 'descargar', 'probador', 'probar', 'camara', 'try on', 'virtual', 'notificacion', 'alerta'], a: () => 'En la app Beauty Store puedes probarte labiales, rubores y bases con tu cámara o una foto, recibir alertas cuando vuelve un producto y ver tus pedidos y reservas.', link: ['Abrir la app', '#app'] },
  { k: ['marcas', 'que marcas', 'que venden', 'que tienen', 'catalogo'], a: () => 'Tenemos 6 marcas: Dior, Rare Beauty, rhode, e.l.f. Cosmetics, SKIN1004 (Centella) y Fenty Beauty. Hay maquillaje, skincare y perfumes.', link: ['Ver marcas', '#marcas'] },
  { k: ['descuento', 'promo', 'promocion', 'oferta', 'cupon', 'rebaja', 'barato'], a: () => { const l = cupList(); return l.length ? 'Sí 🎟️ Usa el cupón ' + l[0].c + ' y tienes ' + l[0].p + '% de descuento. Lo escribes en el paso 2 del pago, donde dice "¿Tienes un cupón?". Y también puedes reservar con el 50%.' : 'Ahora no hay cupones activos, pero la reserva con 50% te ayuda a pagar en dos partes. Activa las alertas en la app para enterarte de las promociones.'; } },
  { k: ['regalo', 'regalar', 'cumpleanos', 'aniversario', 'para mi mama', 'para mi novia', 'para mi novio'], a: () => 'Para regalar, los más elegidos son los perfumes Dior (Miss Dior o J’adore Intense), los sets de regalo de rhode y Rare Beauty y el Rouge Dior.', ids: ['dior-miss-edp', 'dior-jadore-intense', 'rhode-peptide-present', 'rare-cheek-lip-trio', 'dior-rouge'] },
  { k: ['piel grasa', 'grasa', 'brillo en la cara', 'poros'], a: () => 'Para piel grasa te recomiendo la línea Poremizing de SKIN1004 y un primer matificante.', ids: ['s1004-poremizing-kit', 's1004-pore-routine', 'dior-velvet-veil', 'elf-halo-serum-primer'] },
  { k: ['piel seca', 'reseca', 'deshidratada', 'tirante', 'frio'], a: () => 'Para piel seca (y el frío del altiplano) van muy bien estas cremas y sérums hidratantes:', ids: ['rhode-glazing-milk', 's1004-hydration-set', 's1004-probio-cream', 's1004-cream'] },
  { k: ['sensible', 'rojeces', 'irritada', 'rosacea', 'calmar'], a: () => 'Para piel sensible, la Centella de SKIN1004 es ideal: calma y repara.', ids: ['s1004-ampoule-kit', 's1004-cream', 's1004-relief-duo'] },
  { k: ['acne', 'granos', 'granitos', 'espinillas'], a: () => 'Para granitos, la línea Tea-Trica (árbol de té y Centella) ayuda a calmar y purificar.', ids: ['s1004-teatrica-set', 's1004-teatrica-sos', 's1004-double-cleansing'] },
  { k: ['manchas', 'iluminar', 'tono desigual', 'opaca'], a: () => 'Para manchas y piel opaca te sugiero:', ids: ['s1004-toning-toner', 's1004-antiaging-set', 'elf-halo-serum-primer'] },
  { k: ['protector', 'bloqueador', 'solar', 'spf', 'fps', 'sol fuerte'], a: () => 'En Bolivia el sol es fuerte por la altura: usa protector todos los días. Estos te ayudan:', ids: ['fenty-hydra-vizor', 'fenty-build-spf', 'elf-halo-skin-tint', 'dior-skin-veil'] },
  { k: ['piel clara', 'piel morena', 'que tono', 'mi tono', 'tono de base', 'subtono'], a: () => 'Para elegir tono de base: si tus venas se ven verdosas tu subtono es cálido (W), si se ven azuladas es frío (C) y si no estás segura, neutro (N). En la app puedes probarte el tono con una foto. También puedes mandarme una foto con luz natural por WhatsApp y te ayudo.', link: ['Probar en la app', '#app-probar'] },
  { k: ['whatsapp', 'hablar con alguien', 'humano', 'persona', 'asesora', 'numero', 'telefono', 'contacto', 'llamar', 'duena'], a: () => 'Claro, te paso con la dueña de la tienda por WhatsApp.', wa: true },
  { k: ['como compro', 'como comprar', 'pasos', 'como hago', 'como pido', 'pedido'], a: () => 'Es fácil:\n1. Elige tu producto y tono.\n2. Toca “Añadir al carrito” o “Reservar”.\n3. Escribe tus datos y elige pagar 100% o 50%.\n4. Paga con QR y sube tu comprobante.\n5. Te escribimos por WhatsApp para la entrega.' },
  { k: ['stock', 'disponible', 'disponibles', 'agotado', 'agotados'], a: () => 'Cada producto muestra si está disponible, si quedan pocas unidades o si está agotado (en ese caso lo puedes reservar). Dime qué producto buscas y lo reviso.' },
  { k: ['no carga', 'error', 'no funciona', 'no puedo', 'problema', 'falla', 'no me deja'], a: () => 'Siento el inconveniente. Prueba recargar la página. Si el problema sigue, escríbenos por WhatsApp con una captura y te ayudamos a terminar tu compra.', wa: true },
  { k: ['quien eres', 'eres un robot', 'eres real', 'bot', 'inteligencia artificial', 'eres humana'], a: () => 'Soy Bella, la asistente virtual de Beauty Store. Respondo dudas sobre la tienda y los productos. Para algo más personal, te paso con la dueña por WhatsApp.' },
  { k: ['perfume hombre', 'para hombre', 'masculino', 'caballero'], a: () => 'Por ahora el catálogo de perfumes es femenino (Miss Dior y J’adore). Si buscas uno para hombre, escríbenos por WhatsApp y lo cotizamos.', wa: true },
  { k: ['perfume', 'perfumes', 'fragancias', 'fragancia', 'colonia', 'aroma'], a: () => 'Estos son nuestros perfumes:', ids: ['dior-miss-edp', 'dior-jadore-intense', 'dior-miss-essence', 'dior-miss-parfum', 'dior-blooming', 'dior-rose-roses', 'dior-mini-miss'] }
];
const FALLBACK = [
  'Mmm, eso no lo sé. Yo sé de maquillaje, skincare, perfumes y de cómo comprar en Beauty Store. ¿Te ayudo con algo de eso?',
  'Esa pregunta se sale de lo mío. Puedo ayudarte con productos, tonos, precios, pagos con QR, reservas o entregas.',
  'No tengo esa información. Si es sobre tu pedido o algo especial, escríbele a la dueña por WhatsApp.'
];
const CATW = { labial: 'Labios', labiales: 'Labios', labios: 'Labios', gloss: 'Labios', balsamo: 'Labios', rubor: 'Mejillas', rubores: 'Mejillas', blush: 'Mejillas', base: 'Rostro', bases: 'Rostro', corrector: 'Rostro', polvo: 'Rostro', iluminador: 'Rostro', primer: 'Rostro', mascara: 'Ojos', rimel: 'Ojos', pestanas: 'Ojos', delineador: 'Ojos', cejas: 'Ojos', sombras: 'Ojos', serum: 'Skincare', crema: 'Skincare', skincare: 'Skincare', limpiador: 'Skincare', tonico: 'Skincare', centella: 'Skincare', ampolla: 'Skincare', perfume: 'Fragancias', perfumes: 'Fragancias' };
const COLW = { rojo: h => (h[0] < 12 || h[0] > 340) && h[1] > .5 && h[2] < .55, roja: null, rosado: h => (h[0] > 320 || h[0] < 12) && h[2] >= .5, rosa: null, rosada: null, nude: h => h[1] < .45 && h[2] > .45, coral: h => h[0] >= 5 && h[0] <= 25 && h[2] > .55, durazno: null, malva: h => (h[0] > 300 || h[0] < 5) && h[1] < .45 && h[2] < .6, cafe: h => h[0] < 35 && h[2] < .4, marron: null, dorado: h => h[0] > 30 && h[0] < 55 };
COLW.roja = COLW.rojo; COLW.rosa = COLW.rosado; COLW.rosada = COLW.rosado; COLW.durazno = COLW.coral; COLW.marron = COLW.cafe;
function findProducts(q) {
  const words = q.split(/[^a-z0-9$]+/).filter(w => w.length > 2);
  const cats = [...new Set(words.map(w => CATW[w] || CATW[w.replace(/e?s$/, '')]).filter(Boolean))];
  const cols = words.map(w => COLW[w] || COLW[w.replace(/s$/, '')]).filter(Boolean);
  const brand = BRANDS.find(b => q.includes(norm(b.name)) || q.includes(b.id) || (b.id === 'skin1004' && q.includes('skin')) || (b.id === 'elf' && /\belf\b/.test(q)));
  const scored = LIVE().map(p => {
    let s = 0; const n = norm(p.name);
    words.forEach(w => { if (!['los', 'las', 'que', 'una', 'con', 'para', 'del', 'por', 'hay', 'tienen', 'cuanto', 'cuesta', 'precio', 'quiero'].includes(w) && n.includes(w)) s += 2; });
    if (brand && p.brand === brand.id) s += 2;
    if (cats.length && cats.includes(p.cat)) s += 2;
    let shade = -1;
    if (cols.length) { shade = p.opts.findIndex(o => o.hex && cols.some(f => f(hsl(o.hex)))); if (shade >= 0) s += 2; else if (cats.length) s -= 3; }
    return { p, s, shade };
  }).filter(x => x.s >= 2).sort((a, b) => b.s - a.s);
  return { list: scored.slice(0, 5), cats, cols, brand };
}
const hasW = (q, k) => new RegExp('(^|[^a-z0-9])' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(q);
function botAnswer(raw) {
  const q = norm(raw);
  let best = null, bs2 = 0;
  KB.forEach(it => { const sc = it.k.reduce((s, k) => s + (hasW(q, k) ? k.length : 0), 0); if (sc > bs2) { bs2 = sc; best = it; } });
  const fp = findProducts(q), wantsPrice = /cuanto|precio|cuesta|vale|costo/.test(q);
  const pl = items => `<div class="pl">${items.map(({ p, shade }) => `<a href="${L('p-' + p.id)}" data-pid="${p.id}" data-i="${Math.max(0, shade)}"><span>${esc(p.name)}${shade >= 0 ? ' · ' + esc(p.opts[shade].n) : ''}</span><b>${fmt(priceOf(p, Math.max(0, shade)))}</b></a>`).join('')}</div>`;
  const waBtn = `<div class="pl"><a href="${waLink('Hola Beauty Store, tengo una consulta.')}" target="_blank" rel="noopener"><span>Abrir WhatsApp</span><b>→</b></a></div>`;
  const productIntent = fp.list.length && (fp.cats.length || fp.cols.length || fp.brand || wantsPrice || fp.list[0].s >= 4);
  if (productIntent && (!best || bs2 < 8 || wantsPrice || fp.cats.length || fp.cols.length)) {
    const top = fp.list[0];
    let txt = wantsPrice && top.s >= 4 ? `El ${top.p.name} cuesta ${fmt(priceOf(top.p, Math.max(0, top.shade)))}${top.p.opts.length > 1 ? ` (${top.p.optType.toLowerCase()} ${top.p.opts[Math.max(0, top.shade)].n})` : ''}. ${stockOf(top.p) > 0 ? 'Está disponible.' : 'Ahora está agotado, pero lo puedes reservar con el 50%.'}`
      : `Esto encontré${fp.cols.length ? ' en ese color' : ''}${fp.brand ? ' de ' + fp.brand.name : ''}:`;
    return esc(txt) + pcards(fp.list);
  }
  if (best) {
    let h = esc(best.a());
    if (best.ids) h += pcards(best.ids.map(id => ({ p: PM[id], shade: -1 })).filter(x => x.p && visible(x.p)));
    if (best.link) h += `<div class="pl"><a href="${best.link[1]}"><span>${esc(best.link[0])}</span><b>→</b></a></div>`;
    if (best.wa) h += waBtn;
    return h;
  }
  if (fp.list.length) return 'Quizás buscas alguno de estos:' + pcards(fp.list);
  return esc(FALLBACK[Math.floor(Math.random() * FALLBACK.length)]) + waBtn;
}
/* ---------- Bella 2.0: ventanas, tarjetas de producto, quiz y seguimiento ---------- */
const pcards = items => `<div class="pcar">${items.map(({ p, shade }) => { const i = Math.max(0, shade); return `<div class="pcc"><a href="${L('p-' + p.id)}" class="pci" data-act="chatgo">${visual(p, i)}</a><div class="pcb"><small>${esc(BR[p.brand].name)}</small><a href="${L('p-' + p.id)}" data-act="chatgo"><b>${esc(p.name)}</b></a>${p.optType === 'Tono' ? `<span class="xs mut"><i class="sdot" style="background:${p.opts[i].hex}"></i>${esc(p.opts[i].n)}</span>` : ''}<div class="pcf"><span class="pr">${fmt(priceOf(p, i))}</span><button class="pcadd" data-act="add" data-id="${p.id}" data-i="${i}" aria-label="Añadir ${esc(p.name)}">+</button></div></div></div>`; }).join('')}</div>`;
const nowT = () => new Date().toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' });
const CHAT_NEXT = {
  def: ['Ayúdame a elegir', '¿Cómo pago con QR?', 'Reservar con 50%', 'Envíos a toda Bolivia', '¿Son originales?', 'Hablar por WhatsApp'],
  prod: ['Ver más opciones', '¿Cómo pago con QR?', 'Reservar con 50%', 'Probar el tono en la app'],
  pay: ['Reservar con 50%', 'Envíos a toda Bolivia', 'Ayúdame a elegir']
};
function setChips(k = 'def') { const q = $('#qchips'); if (q) q.innerHTML = (CHAT_NEXT[k] || CHAT_NEXT.def).map((c, j) => `<button data-act="ask" data-q="${esc(c)}" style="--d:${j * 50}ms">${esc(c)}</button>`).join(''); }
function saveChat() { try { sessionStorage.setItem('bs_chat', $('#msgs').innerHTML); } catch (e) {} }
function ctab(v) {
  document.querySelectorAll('#ctabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  const on = $('#ctabs button.on'), ind = $('#ctabs .ind'); if (on && ind) { ind.style.width = on.offsetWidth + 'px'; ind.style.transform = `translateX(${on.offsetLeft}px)`; }
  document.querySelectorAll('.cpane').forEach(p => p.classList.toggle('on', p.dataset.pane === v));
  if (v === 'quiz') renderQuiz(); if (v === 'pedido') renderPed(); if (v === 'ayuda') renderAyuda();
}
/* quiz "Elegir conmigo" */
const QZ = { step: 0, cat: '', budget: '', pref: '' };
const QOPT = {
  cat: [['Labios', '💄'], ['Rostro', '✨'], ['Mejillas', '🌸'], ['Ojos', '👁️'], ['Skincare', '🧴'], ['Fragancias', '🌹']],
  budget: [['hasta 200', 'Hasta Bs 200'], ['200-500', 'Bs 200 a 500'], ['mas de 500', 'Más de Bs 500'], ['', 'No importa']],
  makeup: [['nude', 'Nude'], ['rosado', 'Rosado'], ['rojo', 'Rojo'], ['coral', 'Coral o durazno'], ['malva', 'Malva o berry'], ['', 'Sorpréndeme']],
  skin: [['grasa', 'Piel grasa o poros'], ['seca', 'Piel seca'], ['sensible', 'Piel sensible'], ['acne', 'Granitos'], ['', 'Rutina completa']],
  scent: [['floral', 'Floral romántico'], ['intenso', 'Intenso y cálido'], ['fresco', 'Fresco y ligero'], ['', 'Sorpréndeme']]
};
function quizPick() {
  let l = LIVE().filter(p => p.cat === QZ.cat);
  const inB = p => { const v = minPrice(p); return !QZ.budget || (QZ.budget === 'hasta 200' ? v <= 200 : QZ.budget === '200-500' ? v > 200 && v <= 500 : v > 500); };
  let out = l.map(p => { let s = inB(p) ? 3 : 0, shade = -1; const t = norm(p.name + ' ' + p.desc + ' ' + p.keys.join(' '));
    if (QZ.pref && COLW[QZ.pref] && p.opts[0].hex) { shade = p.opts.findIndex(o => o.hex && COLW[QZ.pref](hsl(o.hex))); if (shade >= 0) s += 3; }
    const sk = { grasa: /poro|grasa|mate|poremizing/, seca: /hidrat|ceramid|crema|glazing|milk/, sensible: /centella|calma|sensible|relief/, acne: /tea-?trica|granit|acne|purific/, floral: /rosa|floral|peonia|jazmin/, intenso: /intens|vainilla|essence|amader/, fresco: /fresc|toilette|ligera|blooming/ };
    if (QZ.pref && sk[QZ.pref] && sk[QZ.pref].test(t)) s += 3;
    if (POP.includes(p.id)) s += 1; return { p, s, shade }; }).sort((a, b) => b.s - a.s);
  return out.slice(0, 6);
}
function renderQuiz() {
  const box = $('#cquiz'); if (!box) return;
  const prefKey = QZ.cat === 'Skincare' ? 'skin' : QZ.cat === 'Fragancias' ? 'scent' : 'makeup';
  const steps = [['¿Qué te gustaría comprar?', 'cat', QOPT.cat.map(([v, e]) => [v, e + ' ' + v])], ['¿Cuánto quieres invertir?', 'budget', QOPT.budget], [QZ.cat === 'Skincare' ? '¿Qué necesita tu piel?' : QZ.cat === 'Fragancias' ? '¿Qué aroma te gusta?' : '¿Qué color te gusta?', 'pref', QOPT[prefKey]]];
  const prog = `<div class="qprog">${[0, 1, 2, 3].map(k => `<i class="${k <= QZ.step ? 'on' : ''}"></i>`).join('')}</div>`;
  if (QZ.step < 3) {
    const [t, k, ops] = steps[QZ.step];
    box.innerHTML = `${prog}<div class="qq" key="${QZ.step}"><span class="xs mut">Paso ${QZ.step + 1} de 3</span><h3>${esc(t)}</h3><div class="qops">${ops.map(([v, lbl], j) => `<button data-act="qz" data-k="${k}" data-v="${esc(v)}" style="--d:${j * 45}ms">${esc(lbl)}</button>`).join('')}</div>${QZ.step ? '<button class="qback" data-act="qzback">← Atrás</button>' : ''}</div>`;
  } else {
    const r = quizPick();
    box.innerHTML = `${prog}<div class="qq"><span class="xs mut">Tu selección</span><h3>Te recomiendo estos</h3><p class="sm mut">${esc(QZ.cat)}${QZ.budget ? ' · ' + esc(QOPT.budget.find(b => b[0] === QZ.budget)[1]) : ''}</p>${r.length ? pcards(r) : '<p>No encontré opciones con esos filtros. Escríbenos y lo buscamos.</p>'}<div class="qend"><button class="btn ghost" data-act="qzreset">Empezar de nuevo</button><a class="btn wa" href="${waLink('Hola Beauty Store, quiero ayuda para elegir ' + QZ.cat.toLowerCase() + '.')}" target="_blank" rel="noopener">${IC.wa}Asesoría</a></div></div>`;
  }
}
/* Mi pedido */
function renderPed() {
  const box = $('#cped'); if (!box) return;
  const l = myOrders.slice().reverse();
  box.innerHTML = `<div class="qq"><h3>Sigue tu pedido</h3><p class="sm mut">Escribe tu código (empieza con BS-) o elige uno de tus pedidos.</p>
<form class="pform" data-pform><input name="code" placeholder="BS-251216-ABCD" aria-label="Código de pedido" autocomplete="off"><button class="btn">Buscar</button></form><div id="pres"></div>
${l.length ? `<div class="olist">${l.slice(0, 5).map(o => `<button data-act="pedshow" data-v="${esc(o.code)}"><span><b>${esc(o.code)}</b><small>${esc(o.date || '')} · ${o.items.length} producto${o.items.length > 1 ? 's' : ''}</small></span><em class="ost">${esc(o.status || 'Por verificar')}</em></button>`).join('')}</div>` : '<p class="sm mut">Aún no tienes pedidos en este celular.</p>'}</div>`;
  const f = box.querySelector('[data-pform]'); f.addEventListener('submit', e => { e.preventDefault(); pedShow(f.code.value.trim().toUpperCase()); });
}
function pedShow(code) {
  const r = $('#pres'); if (!r) return; const o = myOrders.find(x => x.code === code);
  if (!o) { r.innerHTML = `<div class="pcard"><b>No encontré ese código aquí.</b><p class="sm mut">Si hiciste el pedido en otro celular, escríbenos y lo revisamos.</p><a class="btn wa" href="${waLink('Hola Beauty Store, quiero saber el estado de mi pedido ' + code)}" target="_blank" rel="noopener">${IC.wa}Consultar por WhatsApp</a></div>`; return; }
  const stages = [['Por verificar', 'Por verificar'], ['Verificado', 'Pago verificado'], ['En camino', 'En camino'], ['Entregado', 'Entregado']];
  const at = Math.max(0, stages.findIndex(s => norm(s[0]) === norm(o.status || '')));
  r.innerHTML = `<div class="pcard"><b>${esc(o.code)}</b><div class="tl">${stages.map((s, k) => `<div class="${k <= at ? 'on' : ''}"><i></i><span>${s[1]}</span></div>`).join('')}</div>
<p class="sm">${o.items.map(i => `${i.qty} × ${esc(i.name)} (${esc(i.opt)})`).join('<br>')}</p><p class="sm"><b>Total ${fmt(o.total)}</b> · pagado ${fmt(o.toPay)}${o.rest ? ' · saldo ' + fmt(o.rest) : ''}</p>
<a class="btn wa" href="${waLink('Hola Beauty Store, consulto por mi pedido ' + o.code)}" target="_blank" rel="noopener">${IC.wa}Preguntar por WhatsApp</a></div>`;
}
/* Ayuda */
function renderAyuda() {
  const box = $('#cayuda'); if (!box || box.dataset.ok) return; box.dataset.ok = 1;
  box.innerHTML = `<div class="qq"><h3>Preguntas frecuentes</h3>${FAQ.map(([q, a]) => `<details class="acc"><summary>${esc(q)}</summary><p class="sm mut">${esc(a)}</p></details>`).join('')}
<div class="hcards"><a href="${waLink('Hola Beauty Store, quiero hacer una consulta.')}" target="_blank" rel="noopener"><span>💬</span><b>WhatsApp</b><small>Respuesta personal</small></a><a href="#app-probar" data-act="chatgo"><span>📷</span><b>Probador</b><small>Prueba tonos en la app</small></a><a href="#catalogo" data-act="chatgo"><span>🛍️</span><b>Catálogo</b><small>${PRODS.length} productos</small></a></div></div>`;
}
function botSay(html, who = 'b') {
  const m = document.createElement('div'); m.className = 'mw ' + who;
  const b = document.createElement('div'); b.className = 'm ' + who;
  if (who === 'u') b.textContent = html; else b.innerHTML = html;
  m.appendChild(b); const t = document.createElement('time'); t.textContent = nowT(); m.appendChild(t);
  $('#msgs').appendChild(m); $('#msgs').scrollTo({ top: 1e6, behavior: 'smooth' }); saveChat();
}
function ask(text) {
  if (!text.trim()) return;
  ctab('chat');
  const q = norm(text);
  if (/ayudame a elegir|elegir conmigo|recomiend|no se que comprar/.test(q)) { botSay(text, 'u'); setTimeout(() => { botSay('¡Me encanta! Te hago 3 preguntas rápidas y te muestro lo ideal para ti.'); setTimeout(() => ctab('quiz'), 700); }, 400); return; }
  if (/probar el tono/.test(q)) { botSay(text, 'u'); botSay('Abre el probador virtual de la app: eliges el tono y lo ves en tu foto.<div class="pl"><a href="#app-probar" data-act="chatgo"><span>Abrir el probador</span><b>→</b></a></div>'); return; }
  botSay(text, 'u');
  const t = document.createElement('div'); t.className = 'mw b'; t.innerHTML = '<div class="m b typing"><span></span><span></span><span></span></div>';
  $('#msgs').appendChild(t); $('#msgs').scrollTop = 1e6;
  setTimeout(() => { t.remove(); const h = botAnswer(text === 'Ver más opciones' ? (st.lastQ || 'labiales') : text); botSay(h); if (!/ver mas/.test(q)) st.lastQ = text; setChips(/pcar/.test(h) ? 'prod' : /qr|pago|pagar/.test(q) ? 'pay' : 'def'); }, 650 + Math.random() * 500);
}
function initChat() {
  let saved = null; try { saved = sessionStorage.getItem('bs_chat'); } catch (e) {}
  if (saved) $('#msgs').innerHTML = saved;
  else botSay('¡Hola! Soy <b>Bella</b> 💕, la asistente de Beauty Store. Te ayudo a encontrar tu tono, ver precios en bolivianos, pagar con QR, reservar con el 50% o seguir tu pedido. ¿Qué buscas hoy?');
  setChips();
  $('#chatForm').addEventListener('submit', e => { e.preventDefault(); const v = $('#chatIn').value; $('#chatIn').value = ''; ask(v); });
  try { if (!sessionStorage.getItem('bs_teaser')) setTimeout(() => { if (!$('#chat').classList.contains('open') && !inApp && !/^(checkout|pedido-|mispedidos|carrito|admin)/.test(cur())) { $('#cteaser').classList.add('show'); sessionStorage.setItem('bs_teaser', '1'); } }, 6500); } catch (e) {}
}

/* ============ APP ============ */
function faceSVG(lip, blush, base, inten = .6) {
  return `<svg viewBox="0 0 300 400" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Modelo para probar tonos">
<defs><radialGradient id="fbg" cx="50%" cy="30%" r="80%"><stop offset="0" stop-color="#fde6ea"/><stop offset="1" stop-color="#e9b9c4"/></radialGradient>
<radialGradient id="fch"><stop offset="0" stop-color="${blush || 'transparent'}" stop-opacity="${blush ? inten * .9 : 0}"/><stop offset="1" stop-color="${blush || 'transparent'}" stop-opacity="0"/></radialGradient>
<linearGradient id="flp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${lip ? dk(lip, .12) : '#c98476'}"/><stop offset="1" stop-color="${lip || '#d79a8c'}"/></linearGradient></defs>
<rect width="300" height="400" fill="url(#fbg)"/>
<path d="M60 400 Q60 300 150 290 Q240 300 240 400Z" fill="#c98f6b"/>
<path d="M40 210 Q30 60 150 50 Q270 60 260 210 Q262 300 230 330 L70 330 Q38 300 40 210Z" fill="#3a2119"/>
<ellipse cx="150" cy="190" rx="82" ry="108" fill="#e3ac86"/>
${base ? `<ellipse cx="150" cy="190" rx="82" ry="108" fill="${base}" opacity="${.18 + inten * .3}"/>` : ''}
<path d="M68 150 Q70 70 150 72 Q232 70 232 150 Q210 100 150 104 Q92 100 68 150Z" fill="#3a2119"/>
<ellipse cx="104" cy="222" rx="30" ry="20" fill="url(#fch)"/><ellipse cx="196" cy="222" rx="30" ry="20" fill="url(#fch)"/>
<path d="M94 160 Q110 150 128 158" stroke="#3a2119" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M172 158 Q190 150 206 160" stroke="#3a2119" stroke-width="5" fill="none" stroke-linecap="round"/>
<path d="M98 186 Q112 196 128 186" stroke="#2b1712" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M172 186 Q188 196 202 186" stroke="#2b1712" stroke-width="3.5" fill="none" stroke-linecap="round"/>
<path d="M100 190l-4 6M108 193l-2 6M118 193l0 6M182 193l0 6M192 193l2 6M200 190l4 6" stroke="#2b1712" stroke-width="2" stroke-linecap="round"/>
<path d="M150 190 Q146 222 140 230 Q150 236 160 230" stroke="#c48a68" stroke-width="3" fill="none" stroke-linecap="round"/>
<path d="M118 258 Q132 246 144 250 Q150 246 156 250 Q168 246 182 258 Q166 264 150 263 Q134 264 118 258Z" fill="url(#flp)"/>
<path d="M118 258 Q134 284 150 284 Q166 284 182 258 Q166 266 150 266 Q134 266 118 258Z" fill="url(#flp)"/>
<path d="M136 272 Q150 278 164 272" stroke="#fff" stroke-opacity="${lip ? .35 : .2}" stroke-width="3" fill="none" stroke-linecap="round"/>
<path d="M120 258 Q150 268 180 258" stroke="${lip ? dk(lip, .35) : '#a86a5c'}" stroke-width="1.5" fill="none" opacity=".6"/></svg>`;
}
const T = { mode: 'Labios', pid: 'dior-rouge', i: 0, loading: false, inten: .65, size: 1, photo: null, lips: null, cheeks: [], before: false, live: null };
const tryList = m => LIVE().filter(p => p.opts[0].hex && (m === 'Labios' ? p.cat === 'Labios' : m === 'Mejillas' ? p.cat === 'Mejillas' : ['foundation', 'concealer'].includes(p.type) || p.id === 'elf-halo-skin-tint'));
function aTry() {
  const l = tryList(T.mode); if (!l.find(p => p.id === T.pid)) { T.pid = l[0].id; T.i = 0; }
  const p = PM[T.pid], c = p.opts[T.i].hex;
  return `<div class="tryon"><div><h1 style="margin:0">Probador virtual</h1><p class="sm mut" style="margin:4px 0 0">Elige un producto y un tono. Usa la modelo, tu foto o la cámara.</p></div>
<div class="tmodes">${['Labios', 'Mejillas', 'Base'].map(m => `<button class="${T.mode === m ? 'on' : ''}" data-act="tmode" data-v="${m}">${m === 'Mejillas' ? 'Rubor' : m}</button>`).join('')}</div>
<div class="tcams"><button class="tcam main ${T.live ? 'on' : ''}" data-act="tlive">${IC.cam.replace('<svg', '<svg width="20" height="20"')}<span>${T.live ? 'Cámara activa' : 'Cámara en vivo'}</span></button><label class="tcam"><input type="file" accept="image/*" capture="user" data-in="tphoto" hidden><span>Tomar foto</span></label><label class="tcam"><input type="file" accept="image/*" data-in="tphoto" hidden><span>Galería</span></label></div>
${T.loading ? '<p class="sm" style="margin:0;color:var(--red);text-align:center">Cargando tu foto…</p>' : ''}
<div class="tbox" id="tbox">${T.photo || T.live ? '<canvas id="tcv" width="600" height="800"></canvas>' : faceSVG(T.mode === 'Labios' && !T.before ? c : null, T.mode === 'Mejillas' && !T.before ? c : null, T.mode === 'Base' && !T.before ? c : null, T.inten)}
<div class="hint" id="thint" style="display:none"></div>
<button class="cmp" data-act="before">${T.before ? 'Ver con tono' : 'Antes / después'}</button></div>
<div id="tsug"></div>
<div class="tprods">${l.map(x => `<button class="${x.id === T.pid ? 'on' : ''}" data-act="tprod" data-id="${x.id}"><span class="xs mut">${esc(BR[x.brand].name)}</span><br>${esc(x.name.length > 26 ? x.name.slice(0, 25) + '…' : x.name)}</button>`).join('')}</div>
<div><b class="sm">${esc(p.opts[T.i].n)}</b><div class="opts">${p.opts.map((o, j) => `<button class="sw ${j === T.i ? 'on' : ''}" style="background:${o.hex}" data-act="topt" data-i="${j}" aria-label="${esc(o.n)}"></button>`).join('')}</div></div>
<label class="range">Intensidad<input type="range" min="0.2" max="1" step="0.05" value="${T.inten}" data-in="tinten"></label>
${T.photo && T.mode === 'Labios' ? `<label class="range">Tamaño<input type="range" min="0.5" max="1.8" step="0.05" value="${T.size}" data-in="tsize"></label>` : ''}
${T.photo || T.live ? `<button class="btn ghost" data-act="tmodel">Volver a la modelo</button>` : ''}
<div class="buy2"><button class="btn" data-act="add" data-id="${p.id}" data-i="${T.i}">Añadir · ${fmt(priceOf(p, T.i))}</button><a class="btn ghost" href="#app-p-${p.id}" data-act="tryp" data-id="${p.id}" data-i="${T.i}">Ver producto</a></div>
<p class="xs mut">Tu foto se procesa solo en tu celular; no se sube a ningún lado.</p></div>`;
}
/* ===== probador con reconocimiento de rostro (MediaPipe Face Landmarker, archivos en /mp) ===== */
const FM = { lm: null, loading: false, ready: false, fail: false, pts: null, seen: 0, skin: null, sugT: 0, t: 0 };
const LIP_O = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
const LIP_I = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];
const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const EYE_L = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
const EYE_R = [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398];
const BROW_L = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46];
const BROW_R = [300, 293, 334, 296, 336, 285, 295, 282, 283, 276];
async function faceInit() {
  if (FM.ready || FM.loading || FM.fail) return FM.ready;
  FM.loading = true; tryHint();
  try {
    const v = await import(new URL('mp/vision_bundle.mjs', location.href).href);
    const fs = await v.FilesetResolver.forVisionTasks(new URL('mp/wasm', location.href).href);
    const mk = d => v.FaceLandmarker.createFromOptions(fs, { baseOptions: { modelAssetPath: new URL('mp/face_landmarker.task', location.href).href, delegate: d }, runningMode: 'VIDEO', numFaces: 1, minFaceDetectionConfidence: .4, minTrackingConfidence: .4 });
    try { FM.lm = await mk('GPU'); } catch (e) { FM.lm = await mk('CPU'); }
    FM.ready = true;
  } catch (e) { FM.fail = true; console.warn('face', e); }
  FM.loading = false; tryHint(); if (T.photo) detectPhoto(); else drawTry();
  return FM.ready;
}
/* calcula dónde cae la fuente dentro del lienzo (recorte tipo cover) */
function fit(W, H, sw, sh) { const sc = Math.max(W / sw, H / sh), dw = sw * sc, dh = sh * sc; return { ox: (W - dw) / 2, oy: (H - dh) / 2, dw, dh }; }
function setPts(res, W, H, sw, sh, mirror, smooth) {
  const f = res && res.faceLandmarks && res.faceLandmarks[0];
  if (!f) { FM.seen++; if (FM.seen > 8) FM.pts = null; return; }
  FM.seen = 0; const g = fit(W, H, sw, sh);
  const n = f.map(p => { let x = g.ox + p.x * g.dw; if (mirror) x = W - x; return { x, y: g.oy + p.y * g.dh }; });
  if (smooth && FM.pts && FM.pts.length === n.length) { const k = .55; FM.pts = n.map((p, i) => ({ x: FM.pts[i].x * (1 - k) + p.x * k, y: FM.pts[i].y * (1 - k) + p.y * k })); }
  else FM.pts = n;
}
function detectPhoto() {
  if (!FM.ready || !T.photo) return drawTry();
  try { for (let k = 0; k < 3; k++) { FM.t = Math.max(FM.t + 1, performance.now()); setPts(FM.lm.detectForVideo(T.photo, FM.t), 600, 800, T.photo.width, T.photo.height, false, false); } } catch (e) { FM.pts = null; }
  FM.skin = null; drawTry(); tryHint();
}
function tryHint() {
  const h = $('#thint'); if (!h) return;
  let t = '';
  if (T.live || T.photo) {
    if (FM.loading) t = 'Preparando el probador… (solo la primera vez)';
    else if (FM.ready && !FM.pts) t = 'Pon tu cara de frente, con buena luz';
    else if (!FM.ready && T.photo) t = T.mode === 'Labios' ? (T.lips ? 'Toca otra vez para mover el color' : 'Toca el centro de tus labios') : T.mode === 'Mejillas' ? (T.cheeks.length < 2 ? 'Toca tus mejillas' : 'Listo') : '';
  }
  h.textContent = t; h.style.display = t ? '' : 'none';
}
/* máscara suave: se dibuja pequeña y se agranda, así los bordes quedan difuminados (funciona en todos los iPhone) */
const MK = { m: null, c: null };
function softMask(W, H, draw, q) {
  const s = q || 4; if (!MK.m) { MK.m = document.createElement('canvas'); MK.c = document.createElement('canvas'); }
  const m = MK.m; m.width = Math.ceil(W / s); m.height = Math.ceil(H / s);
  const x = m.getContext('2d'); x.setTransform(1 / s, 0, 0, 1 / s, 0, 0); x.fillStyle = '#fff'; draw(x);
  return m;
}
function layer(W, H, color, mask) {
  const c = MK.c; c.width = W; c.height = H; const x = c.getContext('2d');
  x.fillStyle = color; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'destination-in'; x.imageSmoothingEnabled = true; x.drawImage(mask, 0, 0, W, H); x.globalCompositeOperation = 'source-over';
  return c;
}
const poly = (x, P, ids) => { ids.forEach((i, k) => k ? x.lineTo(P[i].x, P[i].y) : x.moveTo(P[i].x, P[i].y)); x.closePath(); };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function hexRgb(h) { h = h.replace('#', ''); return [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16)); }
function luma([r, g, b]) { return .299 * r + .587 * g + .114 * b; }
function sampleSkin(x, P) {
  let r = 0, g = 0, b = 0, n = 0;
  [50, 280, 151, 101, 330].forEach(i => { const p = P[i]; try { const d = x.getImageData(Math.round(p.x) - 4, Math.round(p.y) - 4, 9, 9).data; for (let k = 0; k < d.length; k += 4) { r += d[k]; g += d[k + 1]; b += d[k + 2]; n++; } } catch (e) {} });
  return n ? [r / n, g / n, b / n] : null;
}
/* tono de base sugerido: compara la luz y el matiz de tu piel con los tonos del producto */
function suggest(p, skin) {
  if (!skin || !p) return -1; let best = -1, bd = 1e9; const L = luma(skin), rr = skin[0] / (skin[2] + 1);
  p.opts.forEach((o, i) => { if (!o.hex) return; const c = hexRgb(o.hex); const d = Math.abs(luma(c) - L * 1.08) + 25 * Math.abs(c[0] / (c[2] + 1) - rr); if (d < bd) { bd = d; best = i; } });
  return best;
}
function showSug() {
  const el = $('#tsug'); if (!el) return; const p = PM[T.pid]; const i = T.mode === 'Base' ? suggest(p, FM.skin) : -1;
  if (i < 0) { el.innerHTML = ''; return; }
  el.innerHTML = `<button class="tsug ${i === T.i ? 'on' : ''}" data-act="topt" data-i="${i}"><span style="background:${p.opts[i].hex}"></span>Tono sugerido para ti: <b>${esc(p.opts[i].n)}</b>${i === T.i ? ' ✓' : ' · Probar'}</button>`;
}
function drawTry() {
  const cv = $('#tcv'); if (!cv) return; const x = cv.getContext('2d'), W = cv.width, H = cv.height;
  const src = T.live ? $('#tvid') : T.photo; if (!src) return;
  const sw = src.videoWidth || src.width, sh = src.videoHeight || src.height; if (!sw) return;
  if (T.live && FM.ready && src.readyState >= 2) { try { FM.t = Math.max(FM.t + 1, performance.now()); setPts(FM.lm.detectForVideo(src, FM.t), W, H, sw, sh, true, true); } catch (e) {} }
  const g = fit(W, H, sw, sh);
  x.save(); if (T.live) { x.translate(W, 0); x.scale(-1, 1); }
  x.drawImage(src, g.ox, g.oy, g.dw, g.dh); x.restore();
  const P = FM.pts;
  if (P && T.mode === 'Base' && (!FM.skin || performance.now() - FM.sugT > 1500)) { FM.skin = sampleSkin(x, P); FM.sugT = performance.now(); showSug(); }
  if (T.before) return;
  const c = PM[T.pid].opts[T.i].hex, a = T.inten;
  x.save();
  if (P) {
    const fw = dist(P[234], P[454]);
    if (T.mode === 'Labios') {
      const m = softMask(W, H, m => { m.beginPath(); poly(m, P, LIP_O); poly(m, P, LIP_I); m.fill('evenodd'); }, 2);
      const l = layer(W, H, c, m);
      x.globalAlpha = Math.min(1, a * 1.1); x.globalCompositeOperation = 'color'; x.drawImage(l, 0, 0);
      x.globalAlpha = a * .55; x.globalCompositeOperation = 'soft-light'; x.drawImage(l, 0, 0);
      x.globalAlpha = a * .35; x.globalCompositeOperation = 'source-over'; x.drawImage(l, 0, 0);
    } else if (T.mode === 'Mejillas') {
      const m = softMask(W, H, m => {
        [[50, 205, 117], [280, 425, 346]].forEach(([u, v, w]) => {
          const cx = (P[u].x * 2 + P[v].x + P[w].x) / 4, cy = (P[u].y * 2 + P[v].y + P[w].y) / 4, r = fw * .16;
          const gr = m.createRadialGradient(cx, cy, 0, cx, cy, r); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.55, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
          m.fillStyle = gr; m.beginPath(); m.ellipse(cx, cy, r * 1.15, r * .85, 0, 0, 7); m.fill();
        });
      }, 3);
      const l = layer(W, H, c, m);
      x.globalAlpha = a * .55; x.globalCompositeOperation = 'multiply'; x.drawImage(l, 0, 0);
      x.globalAlpha = a * .6; x.globalCompositeOperation = 'soft-light'; x.drawImage(l, 0, 0);
      x.globalAlpha = a * .22; x.globalCompositeOperation = 'source-over'; x.drawImage(l, 0, 0);
    } else {
      const m = softMask(W, H, m => { m.beginPath(); poly(m, P, OVAL); [EYE_L, EYE_R, BROW_L, BROW_R, LIP_O].forEach(ids => poly(m, P, ids)); m.fill('evenodd'); }, 6);
      const l = layer(W, H, c, m);
      x.globalAlpha = a * .5; x.globalCompositeOperation = 'color'; x.drawImage(l, 0, 0);
      x.globalAlpha = a * .3; x.globalCompositeOperation = 'source-over'; x.drawImage(l, 0, 0);
      x.globalAlpha = a * .35; x.globalCompositeOperation = 'soft-light'; x.drawImage(l, 0, 0);
    }
  } else if (!FM.ready && !FM.loading) {
    /* respaldo si el reconocimiento no carga: el color va donde tocas */
    if (T.mode === 'Labios' && T.lips) {
      const w = 150 * T.size, h = w * .42, cx = T.lips.x, cy = T.lips.y;
      x.beginPath(); x.moveTo(cx - w / 2, cy); x.bezierCurveTo(cx - w * .3, cy - h * .55, cx - w * .12, cy - h * .6, cx, cy - h * .32); x.bezierCurveTo(cx + w * .12, cy - h * .6, cx + w * .3, cy - h * .55, cx + w / 2, cy); x.bezierCurveTo(cx + w * .3, cy + h * .8, cx - w * .3, cy + h * .8, cx - w / 2, cy); x.closePath();
      x.globalCompositeOperation = 'color'; x.globalAlpha = a; x.fillStyle = c; x.fill();
    } else if (T.mode === 'Mejillas') {
      T.cheeks.forEach(pt => { const gr = x.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, 70); gr.addColorStop(0, c); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.globalCompositeOperation = 'multiply'; x.globalAlpha = a * .6; x.fillStyle = gr; x.beginPath(); x.arc(pt.x, pt.y, 70, 0, 7); x.fill(); });
    } else if (T.mode === 'Base') { x.globalCompositeOperation = 'soft-light'; x.globalAlpha = a * .5; x.fillStyle = c; x.fillRect(0, 0, W, H); }
  }
  x.restore();
}
/* foto: la reduce a 1200 px para que no se congele en celulares; si el formato no se puede leer (HEIC), avisa */
function photoToCanvas(src, w, h) { const k = Math.min(1, 1200 / Math.max(w, h)); const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); return c; }
function photoReady(c) { stopLive(); T.photo = c; T.loading = false; T.lips = null; T.cheeks = []; T.before = false; FM.pts = null; softRender(true); toast('Foto lista'); faceInit().then(ok => ok && detectPhoto()); }
function photoFail() { T.loading = false; softRender(true); toast('No pude abrir esa foto. Si es de iPhone (HEIC), toma una captura de pantalla de la foto y súbela, o usa “Tomar foto”.'); }
async function loadPhoto(f) {
  if (!f) return; T.loading = true; softRender(true);
  try { if (window.createImageBitmap) { const b = await createImageBitmap(f); photoReady(photoToCanvas(b, b.width, b.height)); return; } } catch (e) {}
  const r = new FileReader();
  r.onerror = photoFail;
  r.onload = () => { const img = new Image(); img.onload = () => { try { photoReady(photoToCanvas(img, img.naturalWidth, img.naturalHeight)); } catch (e) { photoFail(); } }; img.onerror = photoFail; img.src = r.result; };
  r.readAsDataURL(f);
}
let liveLoop = 0;
const inFrame = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();
async function startLive() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { nativeCam(); return; }
  try {
    stopLive(); T.photo = null; T.lips = null; T.cheeks = [];
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 1280 } }, audio: false });
    const v = document.createElement('video'); v.id = 'tvid'; v.playsInline = true; v.muted = true; v.srcObject = s; v.setAttribute('playsinline', ''); v.setAttribute('muted', ''); v.autoplay = true; v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none'; document.body.appendChild(v); await v.play();
    T.live = s; FM.pts = null; softRender(); faceInit();
    const loop = () => { if (!T.live) return; drawTry(); liveLoop = requestAnimationFrame(loop); }; loop();
  } catch (e) {
    toast(inFrame ? 'Aquí dentro de Claude el navegador bloquea la cámara en vivo. Usa “Tomar foto”; en la versión publicada (GitHub Pages) la cámara en vivo funciona.' : 'No pude abrir la cámara. Si abriste el enlace desde WhatsApp, Instagram o TikTok, ábrelo en Safari o Chrome y toca “Permitir”. También puedes usar “Tomar foto”.');
  }
}
function nativeCam() { const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*'; f.setAttribute('capture', 'user'); f.onchange = () => f.files[0] && loadPhoto(f.files[0]); f.click(); toast('Tómate una foto y luego toca tus labios o mejillas'); }
function stopLive() { if (T.live) { T.live.getTracks().forEach(t => t.stop()); T.live = null; cancelAnimationFrame(liveLoop); const v = $('#tvid'); if (v) v.remove(); } }

const NEWS = () => {
  const l = [];
  if (alerts.restock) alerts.items.forEach(id => PM[id] && l.push({ p: PM[id], t: stockOf(PM[id]) > 0 ? '¡Volvió a stock!' : 'Te avisaremos apenas llegue', b: PM[id].name }));
  alerts.brands.forEach(bid => { const p = PRODS.find(x => x.brand === bid && x.opts[0].hex) || PRODS.find(x => x.brand === bid); l.push({ p, t: 'Novedades de ' + BR[bid].name, b: p.name + ' llegó en el último pedido' }); });
  if (alerts.promos) l.push({ p: PM['rare-soft-pinch-mini'], t: 'Reserva con 50%', b: 'Aparta tu rubor favorito hoy y paga el resto al recibir' });
  return l;
};
function aHome() {
  const banners = [['dior-rouge', 0, 'Rouge Dior', 'El rojo icónico'], ['rare-soft-pinch-mini', 0, 'Soft Pinch', 'Una gota basta'], ['s1004-ampoule-kit', 0, 'Centella', 'Calma tu piel'], ['rhode-pocket-blush', 1, 'rhode', 'Rubor natural']];
  const hr = new Date().getHours(), sal = hr < 12 ? 'Buenos días' : hr < 19 ? 'Buenas tardes' : 'Buenas noches';
  return `<div class="ahello"><div><span class="xs mut">${sal}${profile.name ? ', ' + esc(profile.name.split(' ')[0]) : ''}</span><h2>¿Qué te pruebas hoy?</h2></div></div>
${cartNudge()}<a class="asearch" href="#app-tienda">${IC.shop}<span>Busca labiales, Centella, Dior…</span></a>
<div class="stories">${BRANDS.map(b => { const fp = LIVE().find(q => q.brand === b.id); return `<a href="#app-marca-${b.id}"><span class="ring"><div style="background:${b.color}">${fp ? visual(fp) : esc(b.name[0])}</div></span>${esc(b.name.split(' ')[0])}</a>`; }).join('')}</div>
<div class="scroll asnap" style="gap:10px">${banners.map(([id, i, t, s]) => `<a class="abanner" href="#app-p-${id}">${scene(PM[id], i, { nocap: true })}<span class="hlabel" style="top:auto;bottom:14px;font-size:15px">${esc(t)} · ${esc(s)}</span></a>`).join('')}</div>
<div class="atiles"><a class="atile t1" href="#app-probar" data-act="navcam"><span>📷</span><b>Probador virtual</b><small>Tu foto o la cámara</small></a><a class="atile t2" href="#" data-act="teaser" data-v="quiz"><span>✨</span><b>Elegir con Bella</b><small>3 preguntas</small></a></div>
<div class="acats">${Object.entries(CATPIC).map(([c, id]) => `<a href="#app-tienda" data-act="gocat" data-v="${c}"><span>${ph(id)}</span>${c}</a>`).join('')}</div>
<div class="ash"><h3>Lo más pedido</h3><a href="#app-tienda">Ver todo</a></div>${rail(POP.slice(0, 8).map(id => PM[id]).filter(visible))}
<div class="ash"><h3>Nuevo en rhode</h3><a href="#app-marca-rhode">Ver marca</a></div>${rail(LIVE().filter(p => p.brand === 'rhode'))}
<div class="ash"><h3>Skincare con Centella</h3><a href="#app-marca-skin1004">Ver marca</a></div>${rail(LIVE().filter(p => p.brand === 'skin1004').slice(0, 8))}
<div class="ash"><h3>Perfumes Dior</h3><a href="#app-marca-dior">Ver marca</a></div>${rail(LIVE().filter(p => p.cat === 'Fragancias'))}`;
}
/* ficha de producto propia de la app */
function aProduct(id) {
  const p = PM[id]; if (!p || !visible(p)) return '<div class="empty"><b>Producto no disponible</b><a class="btn" href="#app-tienda">Ir a la tienda</a></div>';
  const b = BR[p.brand], i = Math.min(st.sel[id] || 0, p.opts.length - 1), pr = priceOf(p, i), s = stockOf(p), o = p.opts[i];
  const related = LIVE().filter(x => x.id !== p.id && (x.brand === p.brand || x.cat === p.cat)).slice(0, 8);
  const waTxt = `Hola Beauty Store, quiero comprar: ${p.name} (${b.name}) · ${p.optType}: ${o.n} · ${fmt(pr)}. ¿Está disponible?`;
  const tryable = ['Labios', 'Mejillas', 'Rostro'].includes(p.cat) && o.hex;
  return `<div class="apd">
<div class="apimg" style="--bg:${o.hex ? lt(o.hex, .86) : '#fff'}">${visual(p, i)}
<button class="fav ${favs.includes(p.id) ? 'on' : ''}" data-act="fav" data-id="${p.id}" aria-label="Favorito">${IC.heart}</button>
${o.hex ? `<span class="shchip"><i style="background:${o.hex}"></i>${esc(o.n)}</span>` : ''}${stockBadge(p).replace('class="badge', 'class="badge apst')}</div>
<div class="apinfo">
<a class="apbr" href="#app-marca-${b.id}">${esc(b.name)} <span>›</span></a><h1>${esc(p.name)}</h1>
<div class="apprice"><b>${fmt(pr)}</b><span>o reserva con ${fmt(Math.ceil(pr / 2))}</span></div>
${p.optType === 'Tono' ? `<div class="apsec"><div class="apsh"><b>Tono</b><span>${esc(o.n)} · ${p.opts.length} tonos</span></div>
<div class="apsw">${p.opts.map((x, j) => `<button class="${j === i ? 'on' : ''}" data-act="opt" data-id="${p.id}" data-i="${j}" aria-label="${esc(x.n)}"><i style="background:${x.hex}"></i><small>${esc(x.n)}</small></button>`).join('')}</div></div>`
 : p.opts.length > 1 || p.opts[0].n !== 'Set' ? `<div class="apsec"><div class="apsh"><b>Presentación</b></div><div class="apsz">${p.opts.map((x, j) => `<button class="${j === i ? 'on' : ''}" data-act="opt" data-id="${p.id}" data-i="${j}"><b>${esc(x.n)}</b><small>${fmt(priceOf(p, j))}</small></button>`).join('')}</div></div>` : ''}
${tryable ? `<a class="aptry" href="#app-probar" data-act="tryp" data-id="${p.id}" data-i="${i}"><span class="ti">📷</span><span><b>Pruébate este tono</b><small>Con tu foto o la cámara</small></span><span class="ar">→</span></a>` : ''}
<div class="apkeys">${p.keys.map(k => `<span>${esc(k)}</span>`).join('')}</div>
<details class="acc" open><summary>Descripción</summary><p class="sm mut">${esc(p.desc)}</p></details>
<details class="acc"><summary>Modo de uso</summary><p class="sm mut">${esc(CAT_USE[p.cat] || '')}</p></details>
<details class="acc"><summary>Ficha técnica</summary><p class="sm mut">Marca: ${esc(b.name)} · Categoría: ${p.cat}${p.size ? ' · Contenido: ' + esc(p.size) : ''} · Origen: ${ORIGIN[p.brand]} · Código: ${p.id.toUpperCase()}</p></details>
<details class="acc"><summary>Envío y pago</summary><p class="sm mut">Pagas con QR el 100% o el 50% como reserva. Te escribimos por WhatsApp para coordinar la entrega o el envío a tu ciudad, en toda Bolivia.</p></details>
<a class="btn wa block" style="margin-top:14px" href="${waLink(waTxt)}" target="_blank" rel="noopener">${IC.wa}Preguntar por WhatsApp</a>
${related.length ? `<div class="ash"><h3>También te puede gustar</h3></div>${rail(related)}` : ''}
</div>
<div class="apbar"><div><small>${esc(o.n)}</small><b>${fmt(pr)}</b></div>${s > 0 ? `<button class="btn ghost" data-act="reserve" data-id="${p.id}" data-i="${i}">Reservar</button><button class="btn" data-act="add" data-id="${p.id}" data-i="${i}">Añadir</button>` : `<button class="btn" data-act="reserve" data-id="${p.id}" data-i="${i}">Reservar con 50%</button>`}</div>
</div>`;
}
function aShop() {
  const f = st.f;
  return `<h1 style="margin:0 0 10px">Tienda</h1><input data-in="q" placeholder="Buscar productos" value="${esc(f.q)}" aria-label="Buscar">
<div class="chips" style="margin-top:12px"><button class="chip ${f.cat ? '' : 'on'}" data-act="f" data-k="cat" data-v="">Todo</button>${CATS.map(c => `<button class="chip ${f.cat === c ? 'on' : ''}" data-act="f" data-k="cat" data-v="${c}">${c}</button>`).join('')}</div>
<div class="chips"><button class="chip ${f.brand ? '' : 'on'}" data-act="f" data-k="brand" data-v="">Todas</button>${BRANDS.map(b => `<button class="chip ${f.brand === b.id ? 'on' : ''}" data-act="f" data-k="brand" data-v="${b.id}">${esc(b.name)}</button>`).join('')}</div>
<p class="mut sm" id="ccount"></p><div id="cgrid"></div>`;
}
function aProfile() {
  return `<div style="display:flex;gap:14px;align-items:center;margin:6px 0 18px"><div style="width:62px;height:62px;border-radius:50%;background:var(--gbg);color:#fff;display:grid;place-items:center;font-family:var(--serif);font-size:28px">${esc((profile.name || 'B')[0].toUpperCase())}</div><div><b style="font-size:19px">${esc(profile.name || 'Mi perfil')}</b><div class="sm mut">${esc(profile.phone || 'Tus datos se guardan al hacer tu primer pedido')}</div></div></div>
<div class="ash"><h3>Mis pedidos y reservas</h3></div>
${myOrders.length ? myOrders.map(o => `<div class="order"><div class="oh"><b>${esc(o.code)}</b><span class="badge ${o.status === 'Entregado' ? 'ok' : 'low'}">${esc(o.status)}</span></div><div class="sm mut">${esc(o.date)} · ${o.pct === 50 ? 'Reserva 50%' : 'Pago 100%'}</div><div class="sm" style="margin:6px 0">${o.items.map(x => `${x.qty}× ${esc(x.name)} (${esc(x.opt)})`).join('<br>')}</div><div style="display:flex;justify-content:space-between;align-items:center"><b>${fmt(o.total)}</b>${o.rest ? `<span class="sm">Saldo: ${fmt(o.rest)}</span>` : ''}</div><a class="btn wa block" style="margin-top:8px;min-height:40px" href="${waLink(orderText(o))}" target="_blank" rel="noopener">${IC.wa}Consultar mi pedido</a></div>`).join('') : '<div class="order"><p class="sm mut" style="margin:0">Aún no tienes pedidos. Cuando compres o reserves, aparecerán aquí.</p></div>'}
<div class="ash"><h3>Mis favoritos</h3><a href="#app-favs">Ver todos</a></div>${favs.length ? rail(favs.map(id => PM[id]).filter(Boolean)) : '<p class="sm mut">Toca el corazón de un producto para guardarlo.</p>'}
<div class="ash"><h3>Más</h3></div>
<a class="tg" href="#app-alertas" style="text-decoration:none"><span>Alertas y notificaciones</span><span>›</span></a>
<button class="tg" data-act="chat" style="width:100%;background:none;border:0;border-bottom:1px solid var(--line);font-weight:inherit"><span>Ayuda · hablar con Bella</span><span>›</span></button>
<a class="tg" data-wa="general" href="#" target="_blank" rel="noopener" style="text-decoration:none"><span>WhatsApp de la tienda</span><span>›</span></a>
<a class="tg" href="#inicio" style="text-decoration:none"><span>Ver la página web</span><span>›</span></a>`;
}
function aAlerts() {
  return `<h1 style="margin:0">Alertas</h1><p class="sm mut">Elige qué notificaciones quieres recibir en tu celular.</p>
<div class="tg"><span><b>Reposición de stock</b><br><span class="sm mut">Cuando vuelve un producto que pediste</span></span><label class="sw2"><input type="checkbox" data-in="al" data-k="restock" ${alerts.restock ? 'checked' : ''} aria-label="Reposición"><span></span></label></div>
<div class="tg"><span><b>Promociones</b><br><span class="sm mut">Ofertas y reservas especiales</span></span><label class="sw2"><input type="checkbox" data-in="al" data-k="promos" ${alerts.promos ? 'checked' : ''} aria-label="Promociones"><span></span></label></div>
<div class="ash"><h3>Novedades por marca</h3></div>
${BRANDS.map(b => `<div class="tg"><span>${esc(b.name)}</span><label class="sw2"><input type="checkbox" data-in="alb" data-k="${b.id}" ${alerts.brands.includes(b.id) ? 'checked' : ''} aria-label="${esc(b.name)}"><span></span></label></div>`).join('')}
<button class="btn block" data-act="testpush" style="margin:16px 0">Probar una notificación</button>
<div class="ash"><h3>Recientes</h3></div>${NEWS().map(n => `<a class="noti" href="#app-p-${n.p.id}" style="text-decoration:none"><span class="pa" style="${tint(n.p)}">${visual(n.p)}</span><span><b class="sm">${esc(n.t)}</b><br><span class="sm mut">${esc(n.b)}</span></span></a>`).join('')}`;
}
const aFavs = () => { const l = favs.map(id => PM[id]).filter(Boolean); return `<h1 style="margin:0 0 12px">Favoritos</h1>${l.length ? grid(l) : '<p class="mut">Toca el corazón de un producto para guardarlo aquí.</p><a class="btn" href="#app-tienda">Explorar</a>'}`; };
function push(title, body) {
  const el = $('#push'); if (!el) return;
  el.innerHTML = `<span class="pa">B</span><span><b>${esc(title)}</b><span>${esc(body)}</span></span>`;
  el.classList.add('show'); clearTimeout(push.t); push.t = setTimeout(() => el.classList.remove('show'), 4200);
}
function appShell() {
  if ($('#screen')) return;
  setTimeout(() => SS.set('bs_splash', '1'), 100);
  $('#appRoot').innerHTML = `<div class="appstage"><div class="side"><span class="badge" style="background:rgba(255,255,255,.15);color:#fff">Vista previa de la app</span><h1 style="margin-top:14px">Beauty Store en tu celular</h1>
<p style="opacity:.85;max-width:30em">Así se ve la app completa. Abre este mismo enlace en tu celular y se verá a pantalla completa.</p>
<ul><li>Probador virtual con cámara o foto</li><li>Alertas de stock, novedades y promociones</li><li>Historial de pedidos y reservas</li><li>Favoritos, carrito y pago con QR</li><li>Asistente Bella</li></ul>
<div class="cta"><a class="btn light" href="#inicio">← Volver a la web</a></div><p class="sm" style="opacity:.7">Próximamente en Google Play y App Store.</p></div>
<div class="phone"><div class="screen" id="screen"><div class="push" id="push"></div>${SS.get('bs_splash') ? '' : '<div class="splash"><b>Beauty <i>Store</i></b></div>'}
<div class="ahead" id="ahead"></div><div class="abody" id="abody"></div>
<nav class="anav" id="anav"><a href="#app" data-t="app">${IC.home}Inicio</a><a href="#app-tienda" data-t="app-tienda">${IC.shop}Tienda</a><a href="#app-probar" data-t="app-probar" class="mid" data-act="navcam">${IC.cam}Probar</a><a href="#app-favs" data-t="app-favs">${IC.heart}Favoritos</a><a href="#app-perfil" data-t="app-perfil">${IC.user}Perfil</a></nav></div></div></div>`;
}
const TABS = ['app', 'app-tienda', 'app-probar', 'app-favs', 'app-perfil'];

/* ============ router ============ */
const cur = () => decodeURIComponent(location.hash.slice(1)) || 'inicio';
function webView(h) {
  if (h === 'inicio') return vHome();
  if (h === 'marcas') return vBrands();
  if (h.startsWith('marca-')) return vBrand(h.slice(6));
  if (h === 'catalogo') return vCatalog();
  if (h.startsWith('p-')) return vProduct(h.slice(2));
  if (h === 'carrito') return vCart();
  if (h === 'checkout') return vCheckout();
  if (h.startsWith('pedido-')) return vOk(h.slice(7));
  if (h === 'favoritos') return vFavs();
  if (h === 'mispedidos') return vMyOrders();
  if (h === 'faq') return vFaq();
  if (h === 'sobre') return vAbout();
  if (h === 'contacto') return vContact();
  if (h === 'admin') return vAdmin();
  return vHome();
}
let prevApp = '';
function render(keep = false) {
  const h = cur();
  if (!keep) { st.qty = 1; st.tab = 'desc'; st.pv = 'foto'; }
  inApp = h === 'app' || h.startsWith('app-');
  if (inApp) document.body.classList.remove('admmode');
  const fab = $('#fab'), chat = $('#chat'), tst = $('#toast');
  if (inApp) {
    $('#web').style.display = 'none'; $('#appRoot').style.display = 'block'; appShell();
    const scr = $('#screen'); [fab, chat, tst].forEach(e => { if (e.parentNode !== scr) scr.appendChild(e); });
    const sub = h === 'app' ? 'inicio' : h.slice(4);
    const body = $('#abody'), y = body.scrollTop;
    const isTab = TABS.includes(h);
    $('#ahead').innerHTML = `${isTab ? '<span class="logo">Beauty <i>Store</i></span>' : '<button class="back" data-act="back" aria-label="Atrás">‹</button><span style="font-weight:800">Beauty Store</span>'}
<span style="margin-left:auto;display:flex;gap:8px"><a class="ic" href="#app-alertas" aria-label="Alertas">${IC.bell}</a><a class="ic" href="#app-carrito" aria-label="Carrito">${IC.bag}<b data-cartn></b></a></span>`;
    body.innerHTML = h === 'app' ? aHome() : h === 'app-tienda' ? aShop() : h === 'app-probar' ? aTry() : h === 'app-favs' ? aFavs() : h === 'app-perfil' ? aProfile() : h === 'app-alertas' ? aAlerts() : sub.startsWith('p-') ? aProduct(sub.slice(2)) : webView(sub);
    document.querySelectorAll('#anav a').forEach(a => a.classList.toggle('on', a.dataset.t === h));
    body.scrollTop = keep ? y : 0;
    if (!keep) { const ti = TABS.indexOf(h), pi = TABS.indexOf(prevApp); body.classList.remove('pgin', 'fwd', 'bwd'); void body.offsetWidth; body.classList.add('pgin'); if (prevApp && h !== prevApp) body.classList.add(ti >= 0 && pi >= 0 ? (ti > pi ? 'fwd' : 'bwd') : ti >= 0 ? 'bwd' : 'fwd'); prevApp = h; }
    if (!body.dataset.sc) { body.dataset.sc = 1; body.addEventListener('scroll', () => { const hd = $('#ahead'); if (hd) hd.classList.toggle('sc', body.scrollTop > 8); }, { passive: true }); }
    if (h === 'app-tienda') fillCatalog();
    if (h !== 'app-probar') stopLive(); else { drawTry(); tryHint(); showSug(); }
    if (!SS.get('bs_push')) { SS.set('bs_push', '1'); setTimeout(() => push('Beauty Store', 'Bienvenida. Activa tus alertas y entérate cuando llega rhode o Centella.'), 2200); }
  } else {
    stopLive();
    [fab, chat, tst].forEach(e => { if (e.parentNode !== document.body) document.body.appendChild(e); });
    $('#web').style.display = ''; $('#appRoot').style.display = 'none';
    if (h === 'admin' && SS.get('bs_admin') === '1' && !akey()) { try { sessionStorage.removeItem('bs_admin'); } catch (x) {} }
    document.body.classList.toggle('admmode', h === 'admin');
    const y = window.scrollY;
    $('#main').innerHTML = webView(h);
    document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + h.split('-')[0] || (h.startsWith('marca-') && a.getAttribute('href') === '#marcas') || (h.startsWith('p-') && a.getAttribute('href') === '#catalogo')));
    $('#nav').classList.remove('open');
    if (h === 'catalogo') fillCatalog();
    if (h === 'admin' && SS.get('bs_admin') === '1') subOrders();
    window.scrollTo(0, keep ? y : 0);
    if (!keep) { const m = $('#main'); m.classList.remove('pgin'); void m.offsetWidth; m.classList.add('pgin'); }
  }
  if (CFG.banner) $('.promo').textContent = CFG.banner;
  after();
}
function softRender(force = false) {
  const a = document.activeElement;
  if (!force && a && ['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName)) return;
  if (!force && ['checkout', 'app-checkout'].includes(cur())) return;
  if (cur() === 'admin' && st.atab !== 'pedidos' && !force) return;
  render(true);
}
let io;
function after() {
  badges();
  document.querySelectorAll('[data-wa=general]').forEach(a => { a.href = waLink('Hola Beauty Store, quiero hacer una consulta.'); a.target = '_blank'; a.rel = 'noopener'; });
  document.querySelectorAll('[data-wanum]').forEach(e => e.textContent = '+' + CFG.wa.replace(/^(\d{3})(\d{8})$/, '$1 $2'));
  if (!io) io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .12 }) : null;
  document.querySelectorAll('.reveal:not(.in)').forEach(e => io ? io.observe(e) : e.classList.add('in'));
  motion();
  const lf = $('#loginF');
  if (lf) lf.addEventListener('submit', async e => {
    e.preventDefault(); const v = $('#apass').value;
    const target = CFG.passHash;
    if (await sha(v) === target) { SS.set('bs_admin', '1'); SS.set('bs_akey', await sha('bs-admin:' + v)); adminOrders = null; render(); syncStore(true); } else $('#aerr').textContent = 'Contraseña incorrecta.';
  });
}
/* ---------- movimiento: cabecera, progreso, fotos, capítulos, vuelo al carrito ---------- */
let motionOn = false, chapIO = null;
function motion() {
  if (!motionOn) {
    motionOn = true;
    const onS = () => { const t = $('.top'), y = window.scrollY, hgt = document.documentElement.scrollHeight - innerHeight; if (t) t.classList.toggle('scrolled', y > 10); const p = $('#progress'); if (p) p.style.setProperty('--p', hgt > 0 ? Math.min(1, y / hgt) : 0); };
    addEventListener('scroll', onS, { passive: true }); onS();
  }
  document.querySelectorAll('img:not([data-fx])').forEach(im => { im.dataset.fx = 1; if (!im.complete) { im.classList.add('ld'); im.addEventListener('load', () => im.classList.remove('ld'), { once: true }); im.addEventListener('error', () => im.classList.remove('ld'), { once: true }); } });
  const steps = document.querySelectorAll('.chapsteps li');
  if (steps.length) {
    const act = s => { steps.forEach(l => l.classList.toggle('on', l.dataset.s === s)); document.querySelectorAll('.pst').forEach(p => p.classList.toggle('on', p.dataset.s === s)); };
    steps.forEach(l => l.onclick = () => act(l.dataset.s));
    if (chapIO) chapIO.disconnect();
    if ('IntersectionObserver' in window) { chapIO = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) act(e.target.dataset.s); }), { rootMargin: '-45% 0px -45% 0px' }); steps.forEach(l => chapIO.observe(l)); }
  }
  recolorPass();
  { const mm = cur().match(/^(?:app-)?p-(.+)$/), pp = mm && PM[mm[1]]; const warm = () => pp && pp.opts.forEach((o, k) => { if (canRC(pp, k)) recolorURL(pp, k); }); if (pp) (window.requestIdleCallback || setTimeout)(warm); if (cur() === 'inicio') (window.requestIdleCallback || setTimeout)(() => PM['dior-rouge'].opts.forEach((o, k) => canRC(PM['dior-rouge'], k) && recolorURL(PM['dior-rouge'], k))); }
  document.querySelectorAll('.resband:not(.in)').forEach(e => io ? io.observe(e) : e.classList.add('in'));
}
function fly(el) {
  try {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const card = el.closest('.pc,.pcc,.pd,.xmain,.tryon') || el, im = card.querySelector('img'), tgt = [...document.querySelectorAll('[data-cartn]')].map(b => b.closest('.ic')).find(x => x && x.offsetParent);
    if (!tgt) return; const a = (im || el).getBoundingClientRect(), b = tgt.getBoundingClientRect();
    const f = document.createElement('div'); f.className = 'flyer'; f.innerHTML = im ? `<img src="${im.src}" alt="">` : '';
    f.style.left = (a.left + a.width / 2 - 28) + 'px'; f.style.top = (a.top + a.height / 2 - 28) + 'px'; document.body.appendChild(f);
    const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
    f.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${dx * .5}px,${dy - 80}px) scale(.8)`, opacity: 1, offset: .55 }, { transform: `translate(${dx}px,${dy}px) scale(.2)`, opacity: .3 }], { duration: 750, easing: 'cubic-bezier(.5,0,.3,1)' }).onfinish = () => { f.remove(); tgt.classList.remove('bump'); void tgt.offsetWidth; tgt.classList.add('bump'); };
  } catch (e) {}
}
function badges() {
  const n = cart.reduce((s, c) => s + c.q, 0);
  document.querySelectorAll('[data-cartn]').forEach(e => e.textContent = n || '');
  document.querySelectorAll('[data-favn]').forEach(e => e.textContent = favs.length || '');
}
function waLink(t) { return `https://wa.me/${String(CFG.wa).replace(/\D/g, '')}?text=${encodeURIComponent(t)}`; }
function toast(msg, href, label) {
  const t = $('#toast'); t.innerHTML = esc(msg) + (href ? ` <a href="${href}">${esc(label)}</a>` : '');
  t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 3800);
}

/* ============ eventos ============ */
document.addEventListener('click', async e => {
  const pl = e.target.closest('.m .pl a[data-pid]'); if (pl) { st.sel[pl.dataset.pid] = +pl.dataset.i || 0; }
  const el = e.target.closest('[data-act]'); if (!el) return;
  const a = el.dataset.act, id = el.dataset.id, i = +el.dataset.i || 0;
  switch (a) {
    case 'hshade': st.hshade = i; { const hp = PM['dior-rouge'], box = $('#hstage'); if (box) { const o = hp.opts[i], m = box.querySelector('.xmain'); box.closest('.xhero').style.setProperty('--sc', o.hex); m.style.setProperty('--bg', lt(o.hex, .82)); const im = m.querySelector('img'); im.classList.remove('swap'); void im.offsetWidth; im.classList.add('swap'); if (canRC(hp, i)) { const cc = RC.get(rcKey(hp, i)); if (cc) { delete im.dataset.rc; im.src = cc; } else { im.dataset.rc = rcKey(hp, i); recolorPass(m); } } else { delete im.dataset.rc; im.src = imgFor(hp, 0); } m.querySelector('.xchip i').style.background = o.hex; m.querySelector('.xchip span').textContent = o.n; m.querySelector('.pr').textContent = fmt(priceOf(hp, i)); box.querySelectorAll('.xshades button').forEach((b, j) => b.classList.toggle('on', j === i)); } } break;
    case 'htab': { st.htab = el.dataset.v; el.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === el)); const t = st.htab, best = POP.map(id => PM[id]).filter(p => p && visible(p) && (!t || p.brand === t)); const l = best.length >= 4 ? best : [...best, ...LIVE().filter(p => (!t || p.brand === t) && !best.includes(p))]; const h = $('#hbest'); if (h) { h.innerHTML = rail(l.slice(0, 10)); h.classList.remove('swap'); void h.offsetWidth; h.classList.add('swap'); } } break;
    case 'gocat': e.preventDefault(); st.f = { q: '', brand: '', cat: el.dataset.v, sort: 'pop' }; location.hash = inApp ? '#app-tienda' : '#catalogo'; break;
    case 'ctab': ctab(el.dataset.v); break;
    case 'qz': QZ[el.dataset.k] = el.dataset.v; QZ.step++; renderQuiz(); break;
    case 'qzback': QZ.step = Math.max(0, QZ.step - 1); renderQuiz(); break;
    case 'qzreset': Object.assign(QZ, { step: 0, cat: '', budget: '', pref: '' }); renderQuiz(); break;
    case 'pedshow': pedShow(el.dataset.v); break;
    case 'chatclear': try { sessionStorage.removeItem('bs_chat'); } catch (er) {} $('#msgs').innerHTML = ''; botSay('Empecemos de nuevo. ¿En qué te ayudo?'); setChips(); ctab('chat'); break;
    case 'chatgo': if (window.innerWidth < 700 || inApp) $('#chat').classList.remove('open'); break;
    case 'teaser': e.preventDefault(); $('#cteaser').classList.remove('show'); if (el.dataset.v !== 'x') { $('#chat').classList.add('open'); ctab(el.dataset.v || 'chat'); } break;
    case 'opt': st.sel[id] = i; softRender(true); break;
    case 'qty': st.qty = Math.max(1, st.qty + (+el.dataset.d)); softRender(true); break;
    case 'add': e.preventDefault(); fly(el); addCart(id, i, el.dataset.q ? st.qty : 1); break;
    case 'reserve': addCart(id, i, st.qty, true); ck.pct = 50; ck.step = 1; location.hash = L('checkout'); break;
    case 'buynow': addCart(id, i, st.qty); ck.pct = 100; ck.step = 1; location.hash = L('checkout'); break;
    case 'fav': e.preventDefault(); favs = favs.includes(id) ? favs.filter(x => x !== id) : [...favs, id]; LS.set('bs_favs', favs); el.classList.toggle('on'); badges(); toast(favs.includes(id) ? 'Guardado en favoritos' : 'Quitado de favoritos'); break;
    case 'alertme': if (!alerts.items.includes(id)) alerts.items.push(id); LS.set('bs_alerts', alerts); toast('Te avisaremos en la app cuando llegue.', '#app-alertas', 'Ver alertas'); break;
    case 'pv': st.pv = el.dataset.v; softRender(true); break;
    case 'tab': st.tab = el.dataset.v; softRender(true); break;
    case 'play': { const w = el.closest('.stagewrap'); w.classList.toggle('paused'); w.querySelectorAll('svg *').forEach(n => n.style.animationPlayState = w.classList.contains('paused') ? 'paused' : ''); el.textContent = w.classList.contains('paused') ? '▶' : '❚❚'; } break;
    case 'bcat': st.bcat = el.dataset.v; softRender(true); break;
    case 'freset': st.f = { q: '', brand: '', cat: '', sort: 'pop' }; if (cur() === 'catalogo' || cur() === 'app-tienda') softRender(true); else location.hash = L('catalogo'); break;
    case 'f': if (el.disabled) break; st.f[el.dataset.k] = el.dataset.v; fillCatalog(); break;
    case 'cq': { const c = cart[+el.dataset.k]; c.q = Math.max(1, c.q + (+el.dataset.d)); saveCart(); softRender(true); } break;
    case 'crm': cart.splice(+el.dataset.k, 1); saveCart(); softRender(true); break;
    case 'ck': {
      const d = +el.dataset.d;
      if (d > 0 && ck.step === 1) {
        if (ck.name.trim().length < 3 || ck.phone.replace(/\D/g, '').length < 7) { toast('Escribe tu nombre y un celular válido.'); return; }
        if (!ck.dept) { toast('Elige tu departamento.'); return; }
        if (!ck.ship) { toast('Elige cómo quieres recibir tu pedido.'); return; }
        if (ck.ship === 'delivery' && ck.addr.trim().length < 4) { toast('Escribe tu dirección o zona para el delivery.'); return; }
        if (ck.ship === 'delivery' && ck.when === 'hoy' && !todayOk()) ck.when = '';
        if (ck.ship === 'delivery' && !ck.when) { toast('Elige si lo quieres hoy o mañana.'); return; }
        if (ck.ship === 'paqueteria' && isLP(ck.dept) && !ck.paq) { toast('Elige la paquetería.'); return; }
        if (ck.ship === 'paqueteria' && isLP(ck.dept) && !ck.pday) { toast('Elige el día: jueves o viernes.'); return; }
      }
      ck.step = Math.min(3, Math.max(1, ck.step + d)); softRender(true); break;
    }
    case 'pct': ck.pct = +el.value; softRender(true); break;
    case 'ship': ck.ship = el.value; ck.addr = ''; softRender(true); break;
    case 'when': ck.when = el.value; softRender(true); break;
    case 'paq': ck.paq = el.value; softRender(true); break;
    case 'pday': ck.pday = el.value; softRender(true); break;
    case 'geo': {
      if (!navigator.geolocation) { toast('Tu celular no permite compartir la ubicación. Escribe tu dirección.'); break; }
      el.disabled = true; el.textContent = 'Buscando tu ubicación…';
      navigator.geolocation.getCurrentPosition(p => { ck.loc = { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) }; softRender(true); toast('Ubicación guardada'); },
        () => { el.disabled = false; el.textContent = '📍 Compartir mi ubicación'; toast('No se pudo obtener tu ubicación. Revisa que el permiso de ubicación esté activado o escribe tu dirección.'); },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
      break;
    }
    case 'geox': ck.loc = null; softRender(true); break;
    case 'pmeth': ck.meth = el.dataset.v; softRender(true); break;
    case 'cup': { const c = cupOf(ck.cupin); if (c) { ck.cup = c.c; toast('🎟️ Cupón aplicado: −' + c.p + '%'); } else toast('Ese cupón no existe o ya no está activo'); softRender(true); break; }
    case 'cupx': ck.cup = ''; ck.cupin = ''; softRender(true); break;
    case 'copyacct': try { await navigator.clipboard.writeText(String(CFG.bankAcct).replace(/\s/g, '')); toast('Número de cuenta copiado'); } catch (x) { toast(CFG.bankAcct); } break;
    case 'confirm': confirmOrder(); break;
    case 'chat': e.preventDefault(); $('#cteaser').classList.remove('show'); $('#chat').classList.toggle('open'); ctab($('#ctabs button.on')?.dataset.v || 'chat'); if ($('#chat').classList.contains('open')) setTimeout(() => $('#chatIn').focus({ preventScroll: true }), 50); break;
    case 'ask': ask(el.dataset.q); break;
    case 'back': history.length > 1 ? history.back() : (location.hash = '#app'); break;
    case 'navcam': if (!T.live) startLive(); break;
    case 'tryp': { const p = PM[id]; T.mode = p.cat === 'Labios' ? 'Labios' : p.cat === 'Mejillas' ? 'Mejillas' : 'Base'; T.pid = id; T.i = i; } break;
    case 'tmode': T.mode = el.dataset.v; T.pid = ''; softRender(true); break;
    case 'tprod': T.pid = id; T.i = 0; softRender(true); break;
    case 'topt': T.i = i; softRender(true); break;
    case 'before': T.before = !T.before; softRender(true); break;
    case 'tmodel': stopLive(); T.photo = null; T.lips = null; T.cheeks = []; softRender(true); break;
    case 'tlive': startLive(); break;
    case 'testpush': { const n = NEWS(); const x = n[Math.floor(Math.random() * n.length)] || { t: 'Beauty Store', b: 'Tienes novedades' }; push(x.t, x.b); } break;
    case 'atab': st.atab = el.dataset.v; render(true); if (st.atab === 'pedidos' && Date.now() - (srv.tried || 0) > 8000) loadOrders(); break;
    case 'logout': try { sessionStorage.removeItem('bs_admin'); sessionStorage.removeItem('bs_akey'); } catch (x) {} render(); break;
    case 'ofil': st.of = el.dataset.v; $('#apane').innerHTML = aOrders(); break;
    case 'areload': el.disabled = true; el.textContent = 'Actualizando…'; await loadOrders(); break;
    case 'proofrm': ck.proofs = (ck.proofs || []).filter((_, k) => k !== i); softRender(true); break;
    case 'zoom': $('#modalBody').innerHTML = `<img src="${esc(el.dataset.src)}" alt="Comprobante" style="width:100%;border-radius:12px"><button class="btn block" style="margin-top:12px" data-act="close">Cerrar</button>`; $('#modal').classList.add('open'); break;
    case 'close': $('#modal').classList.remove('open'); break;
    case 'pimgrm': { await saveOvr(id, { img: null, imgs: {} }); $('#apane').innerHTML = aProducts(); toast('Foto original restaurada'); } break;
    case 'savecfg': {
      const p = { rate: +$('#s_rate').value || 12, markup: 1 + (+$('#s_markup').value || 0) / 100, round: +$('#s_round').value || 1, wa: $('#s_wa').value.replace(/\D/g, '') || CFG.wa, banner: $('#s_banner').value.trim(),
        deliv: Math.max(0, +$('#s_deliv').value || 0), dcut: Math.min(24, Math.max(0, +$('#s_dcut').value || 16)),
        paqs: [0, 1, 2].map(i => ({ n: $('#s_pn' + i).value.trim(), z: $('#s_pz' + i).value, l: $('#s_pl' + i).value.trim() })).filter(x => x.n), bank: $('#s_bank').value.trim(), bankHolder: $('#s_bankHolder').value.trim(), bankType: $('#s_bankType').value, bankAcct: $('#s_bankAcct').value.trim(), bankCI: $('#s_bankCI').value.trim(), cupones: $('#s_cup').value.trim() };
      await saveCfg(p); render(true); break;
    }
    case 'testgs': { if (!CFG.gsheet) { toast('Primero falta la URL de Google Sheets'); break; } el.disabled = true; el.textContent = 'Enviando…'; const now = new Date(); await sendSheet({ code: 'BS-PRUEBA-' + Math.random().toString(36).slice(2, 6).toUpperCase(), ts: now.getTime(), date: now.toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' }), name: 'Prueba', phone: '70000000', items: [{ id: 'rare-soft-pinch-mini', qty: 1, name: 'Producto de prueba', opt: 'Tono' }], total: 100, pct: 50, toPay: 50, rest: 50, src: 'Prueba', proofs: [] }); el.disabled = false; el.textContent = 'Enviar pedido de prueba'; toast('Enviado. Toca Ver pedidos › Actualizar en 1 minuto'); setTimeout(loadOrders, 6000); break; }
    case 'savegs': { const u = $('#s_gs').value.trim(); if (u && !/^https:\/\/script\.google\.com\//.test(u)) { toast('La URL debe empezar con https://script.google.com/'); return; } await saveCfg({ gsheet: u }); break; }
    case 'copygs': try { await navigator.clipboard.writeText(GS_CODE(akey())); toast('Código copiado'); } catch (x) { toast('Selecciona el código y cópialo manualmente.'); } break;
  }
});
$('#menuBtn').addEventListener('click', () => $('#nav').classList.toggle('open'));
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') $('#modal').classList.remove('open'); });
document.addEventListener('input', e => {
  const el = e.target;
  if (el.dataset.ck) { ck[el.dataset.ck] = el.value; if (el.dataset.ck === 'dept') { ck.ship = ''; ck.addr = ''; ck.loc = null; ck.paq = ''; ck.when = ''; ck.pday = ''; softRender(true); } return; }
  const k = el.dataset.in;
  if (k === 'q') { st.f.q = el.value; fillCatalog(); }
  else if (k === 'tinten') { T.inten = +el.value; if (T.photo || T.live) drawTry(); else { const b = $('#tbox svg'); if (b) { const p = PM[T.pid], c = p.opts[T.i].hex; b.outerHTML = faceSVG(T.mode === 'Labios' && !T.before ? c : null, T.mode === 'Mejillas' && !T.before ? c : null, T.mode === 'Base' && !T.before ? c : null, T.inten); } } }
  else if (k === 'tsize') { T.size = +el.value; drawTry(); }
  else if (k === 'aq') { st.aq = el.value; clearTimeout(st.aqt); st.aqt = setTimeout(() => { const pn = $('#apane'); if (pn) { const pos = el.selectionStart; pn.innerHTML = aProducts(); const n = pn.querySelector('[data-in=aq]'); n.focus(); n.setSelectionRange(pos, pos); } }, 250); }
});
document.addEventListener('change', async e => {
  const el = e.target, k = el.dataset.in; if (!k) return;
  if (k === 'sort') { st.f.sort = el.value; fillCatalog(); }
  else if (k === 'abrand') { st.abrand = el.value; $('#apane').innerHTML = aProducts(); }
  else if (k === 'proof' && el.files[0]) { const f = el.files[0]; el.value = ''; addProof(f); }
  else if (k === 'ovr') {
    const id = el.dataset.id, f = el.dataset.k;
    const v = f === 'hidden' ? !el.checked : el.value === '' ? '' : +el.value;
    await saveOvr(id, { [f]: v }); const pn = $('#apane'); if (pn) { const y = window.scrollY; pn.innerHTML = aProducts(); window.scrollTo(0, y); } toast('Guardado');
  }
  else if (k === 'pimg' && el.files[0]) { const id = el.dataset.id; toast('Subiendo foto…'); const u = await uploadImg(el.files[0], id); if (u) { OVR = { ...OVR, [id]: { ...(OVR[id] || {}), img: u } }; $('#apane').innerHTML = aProducts(); toast('Foto guardada. Tus clientas la ven en 1 minuto'); setTimeout(() => syncStore(), 8000); } else toast('No se pudo subir la foto. Revisa tu internet.'); }
  else if (k === 'pvid' && el.files[0]) {
    if (assets) { try { toast('Subiendo video…'); const a = await assets.upload(el.files[0]); await saveOvr(el.dataset.id, { video: a.url || ('/_blob/' + a.id) }); toast('Video guardado'); } catch (x) { toast('No se pudo subir el video.'); } }
    else { const u = URL.createObjectURL(el.files[0]); OVR[el.dataset.id] = { ...(OVR[el.dataset.id] || {}), video: u }; toast('Vista previa del video solo en esta sesión. Se guardará cuando la web tenga almacenamiento.'); }
    $('#apane').innerHTML = aProducts();
  }
  else if (k === 'qrimg' && el.files[0]) { toast('Subiendo QR…'); const u = await uploadImg(el.files[0], '_qr', 900); if (u) { CFG = { ...CFG, qr: u }; render(true); toast('QR guardado'); setTimeout(() => syncStore(), 8000); } else toast('No se pudo subir el QR.'); }
  else if (k === 'opaid') {
    const code = el.dataset.code, total = +el.dataset.total || 0, paid = Math.max(0, Math.round(+el.value || 0));
    const rest = Math.max(0, total - paid), fix = o => o.code === code ? { ...o, toPay: paid, rest } : o;
    allOrdersLocal = allOrdersLocal.map(fix); LS.set('bs_orders_all', allOrdersLocal);
    if (adminOrders) adminOrders = adminOrders.map(fix);
    const sb = document.querySelector(`[data-saldo="${CSS.escape(code)}"]`); if (sb) sb.textContent = fmt(rest);
    const ok = await sendSheet({ a: 'pago', k: akey(), code, paid });
    toast(ok ? `Guardado: pagó ${fmt(paid)} · saldo ${fmt(rest)}` : 'No se pudo guardar. Revisa tu internet.');
  }
  else if (k === 'ostatus') {
    const code = el.dataset.code, s = el.value;
    allOrdersLocal = allOrdersLocal.map(o => o.code === code ? { ...o, status: s } : o); LS.set('bs_orders_all', allOrdersLocal);
    if (adminOrders) adminOrders = adminOrders.map(o => o.code === code ? { ...o, status: s } : o);
    const ok = await sendSheet({ a: 'estado', k: akey(), code, status: s });
    toast(ok ? 'Estado actualizado: ' + s : 'No se pudo guardar el estado. Revisa tu internet.');
  }
  else if (k === 'tphoto' && el.files[0]) {
    const f = el.files[0]; el.value = ''; loadPhoto(f);
  }
  else if (k === 'al') { alerts[el.dataset.k] = el.checked; LS.set('bs_alerts', alerts); }
  else if (k === 'alb') { const b = el.dataset.k; alerts.brands = el.checked ? [...new Set([...alerts.brands, b])] : alerts.brands.filter(x => x !== b); LS.set('bs_alerts', alerts); if (el.checked) push('Siguiendo a ' + BR[b].name, 'Te avisaremos cuando lleguen novedades.'); }
});
document.addEventListener('pointerdown', e => {
  const cv = e.target.closest('#tcv'); if (!cv || FM.ready) return;
  const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * cv.width, y = (e.clientY - r.top) / r.height * cv.height;
  if (T.mode === 'Labios') T.lips = { x, y };
  else if (T.mode === 'Mejillas') T.cheeks = T.cheeks.length >= 2 ? [{ x, y }] : [...T.cheeks, { x, y }];
  const h = $('#tbox .hint'); if (h) h.textContent = T.mode === 'Labios' ? 'Toca otra vez para mover el color' : T.mode === 'Mejillas' ? (T.cheeks.length < 2 ? 'Toca tu otra mejilla' : 'Listo. Toca para volver a marcar') : '';
  drawTry();
});
window.addEventListener('hashchange', () => render());
window.addEventListener('keydown', e => { if (e.key === 'Escape') { $('#chat').classList.remove('open'); $('#modal').classList.remove('open'); } });

/* ============ inicio ============ */
$('#yr').textContent = new Date().getFullYear();
initChat();
render();
syncStore(); syncStatuses(); setTimeout(flushPending, 3000);
setInterval(() => { if (cur() === 'admin' && SS.get('bs_admin') === '1' && (st.atab || 'pedidos') === 'pedidos' && !document.hidden && !(document.activeElement && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName))) loadOrders(); }, 20000);
(async () => {
  try {
    if (!window.claude || !window.claude.use) return;
    assets = await window.claude.use('assets').catch(() => null);
    db = await window.claude.use('db').catch(() => null);
    if (!db) return;
    db.doc('config/store').onSnapshot(s => { if (s.exists) { CFG = { ...DEF, ...s.data() }; LS.set('bs_cfg', CFG); softRender(); } }, () => {});
    db.collection('prod').onSnapshot(s => { const o = {}; s.docs.forEach(d => { const v = d.data(); o[v.id || d.id] = v; }); OVR = o; LS.set('bs_ovr', OVR); softRender(); }, () => {});
    if (cur() === 'admin' && SS.get('bs_admin') === '1') subOrders();
    if (cur() === 'admin') softRender(true);
  } catch (e) {}
})();
}
