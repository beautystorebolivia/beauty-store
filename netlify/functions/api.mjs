// Beauty Store · servidor de pedidos (Netlify Functions + Netlify Blobs).
// Guarda pedidos, comprobantes, estados, precios, fotos y ajustes. No necesita Google.
import { getStore } from '@netlify/blobs';
import { createHash } from 'node:crypto';

// sha256 de la clave del panel (la clave sale de la contraseña; aquí solo está su huella)
const KEY_HASH = 'e45e8e436a420d939c6e40e419ac57049bbd34c6f9a11d10de0f283467cbecf7';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const st = n => getStore({ name: n, consistency: 'strong' });
const okKey = k => !!k && createHash('sha256').update(String(k)).digest('hex') === KEY_HASH;
const clean = s => String(s || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80);

async function saveImg(store, key, dataUrl) {
  const m = String(dataUrl || '').match(/^data:(image\/[a-z+.-]+);base64,(.+)$/i);
  if (!m || m[2].length > 8e6) return false;
  await st(store).set(key, Buffer.from(m[2], 'base64'), { metadata: { type: m[1] } });
  return true;
}
async function allOrders() {
  const s = st('orders'), { blobs } = await s.list();
  const l = await Promise.all(blobs.map(b => s.get(b.key, { type: 'json' }).catch(() => null)));
  return l.filter(Boolean).sort((a, b) => (b.ts || 0) - (a.ts || 0));
}

export default async (req) => {
  if (req.method === 'OPTIONS') return new Response('', { headers: CORS });
  const u = new URL(req.url), p = Object.fromEntries(u.searchParams);
  const self = u.origin + u.pathname;
  try {
    if (req.method === 'GET') {
      if (p.img || p.proof) {
        if (p.proof && !okKey(p.k)) return json({ ok: false, error: 'clave' }, 403);
        const r = await st(p.img ? 'img' : 'proofs').getWithMetadata(clean(p.img || p.proof), { type: 'arrayBuffer' });
        if (!r) return new Response('', { status: 404, headers: CORS });
        return new Response(r.data, { headers: { ...CORS, 'Content-Type': (r.metadata && r.metadata.type) || 'image/jpeg', 'Cache-Control': p.img ? 'public, max-age=300' : 'private, max-age=3600' } });
      }
      if (p.a === 'pedidos') {
        if (!okKey(p.k)) return json({ ok: false, error: 'clave' });
        const l = await allOrders();
        l.forEach(o => { o.proofs = (o.proofKeys || []).map(k => `${self}?proof=${k}&k=${p.k}`); });
        return json({ ok: true, pedidos: l });
      }
      if (p.a === 'estado') {
        const codes = String(p.codes || '').split(',').map(clean).filter(Boolean).slice(0, 40), estados = {}, pagos = {}, s = st('orders');
        await Promise.all(codes.map(async c => { const o = await s.get(c, { type: 'json' }).catch(() => null); if (o) { estados[c] = o.status || 'Por verificar'; pagos[c] = [o.toPay, o.rest]; } }));
        return json({ ok: true, estados, pagos });
      }
      if (p.a === 'tienda') {
        const s = st('store'), [ovr, cfg] = await Promise.all([s.get('ovr', { type: 'json' }), s.get('cfg', { type: 'json' })]);
        return json({ ok: true, ovr: ovr || {}, cfg: cfg || {} });
      }
      return json({ ok: true, msg: 'Beauty Store conectado' });
    }
    if (req.method !== 'POST') return json({ ok: false }, 405);
    const d = JSON.parse(await req.text() || '{}');
    if (!d.a) { // pedido nuevo (público)
      const code = clean(d.code); if (!code) return json({ ok: false, error: 'sin código' }, 400);
      const s = st('orders'), old = await s.get(code, { type: 'json' }).catch(() => null);
      if (old) return json({ ok: true, ya: true });
      const proofKeys = [];
      for (const [i, im] of (Array.isArray(d.proofs) ? d.proofs.slice(0, 4) : []).entries()) { const k = `${code}-${i + 1}`; if (await saveImg('proofs', k, im)) proofKeys.push(k); }
      const o = { ...d, code, proofKeys, status: 'Por verificar', at: Date.now() };
      delete o.proofs; delete o.proofData; delete o.proof; delete o.a; delete o.k;
      await s.setJSON(code, o);
      return json({ ok: true });
    }
    if (!okKey(d.k)) return json({ ok: false, error: 'clave' }, 403);
    if (d.a === 'estado' || d.a === 'pago') {
      const s = st('orders'), code = clean(d.code), o = await s.get(code, { type: 'json' });
      if (!o) return json({ ok: false, error: 'no existe' }, 404);
      if (d.a === 'estado') o.status = String(d.status || '').slice(0, 30);
      else { const paid = Math.max(0, Math.round(+d.paid || 0)); o.toPay = paid; o.rest = Math.max(0, (+o.total || 0) - paid); }
      await s.setJSON(code, o); return json({ ok: true });
    }
    if (d.a === 'ovr') {
      const s = st('store'), all = (await s.get('ovr', { type: 'json' })) || {}, id = clean(d.id), v = d.v || {}, old = all[id] || {};
      if (!('img' in v) && old.img) v.img = old.img; if (v.img === null) delete v.img;
      all[id] = v; await s.setJSON('ovr', all); return json({ ok: true });
    }
    if (d.a === 'cfg') {
      const s = st('store'), old = (await s.get('cfg', { type: 'json' })) || {}, v = d.v || {};
      if (!('qr' in v) && old.qr) v.qr = old.qr; if (v.qr === null) delete v.qr;
      await s.setJSON('cfg', v); return json({ ok: true });
    }
    if (d.a === 'img') {
      const id = clean(d.id || 'foto'), key = `${id}-${Date.now()}`;
      if (!(await saveImg('img', key, d.data))) return json({ ok: false, error: 'imagen' }, 400);
      const url = `${self}?img=${key}`, s = st('store');
      if (id === '_qr') { const c = (await s.get('cfg', { type: 'json' })) || {}; c.qr = url; await s.setJSON('cfg', c); }
      else { const all = (await s.get('ovr', { type: 'json' })) || {}; all[id] = { ...(all[id] || {}), img: url }; await s.setJSON('ovr', all); }
      return json({ ok: true, url });
    }
    return json({ ok: false, error: 'acción' }, 400);
  } catch (e) { return json({ ok: false, error: String(e && e.message || e) }, 500); }
};
export const config = { path: '/api' };
