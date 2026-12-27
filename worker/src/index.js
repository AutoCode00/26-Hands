// POST /upload      checks a drawing against the shared schema, stores it, returns { cid }
// GET  /ipfs/<cid>  gives the JSON back
// The CID is computed from the content, so the site can check every drawing against the chain.
import { parseDrawing, hasEnoughInk, cidOf, CID_PATTERN, LIMITS } from '../../src/shared/drawing.js';

const json = (body, status, headers) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

function corsFor(req, env) {
  const origin = req.headers.get('origin');
  const allowed = (env.ALLOWED_ORIGINS || '*').split(',').map((s) => s.trim());
  const ok = allowed.includes('*') || !origin || allowed.includes(origin);
  return {
    ok,
    headers: {
      'access-control-allow-origin': allowed.includes('*') ? '*' : ok && origin ? origin : allowed[0],
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-headers': 'content-type',
      vary: 'origin',
    },
  };
}

async function pin(text, cid, env) {
  const form = new FormData();
  form.append('file', new File([text], `${cid}.json`, { type: 'application/json' }));
  form.append('pinataOptions', JSON.stringify({ cidVersion: 1 }));
  const r = await fetch('https://api.pinata.cloud/pinning/pinFileToIPFS', {
    method: 'POST', headers: { authorization: `Bearer ${env.PINATA_JWT}` }, body: form,
  });
  if (!r.ok) throw new Error(`pinata ${r.status}`);
  const got = (await r.json()).IpfsHash;
  if (got !== cid) throw new Error(`cid mismatch: ${got}`);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const cors = corsFor(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors.headers });

    if (req.method === 'GET' && url.pathname.startsWith('/ipfs/')) {
      const cid = url.pathname.slice(6);
      const text = CID_PATTERN.test(cid) ? await env.DRAWINGS.get(cid) : null;
      if (!text) return json({ error: 'no such drawing' }, 404, cors.headers);
      return new Response(text, { headers: { ...cors.headers, 'content-type': 'application/json', 'x-content-type-options': 'nosniff', 'cache-control': 'public, max-age=31536000, immutable' } });
    }

    if (req.method === 'POST' && url.pathname === '/upload') {
      if (!cors.ok) return json({ error: 'origin not allowed' }, 403, cors.headers);
      if (env.LIMITER) {
        const { success } = await env.LIMITER.limit({ key: req.headers.get('cf-connecting-ip') ?? 'none' });
        if (!success) return json({ error: 'slow down a little, then try again' }, 429, cors.headers);
      }
      if (Number(req.headers.get('content-length') ?? 0) > LIMITS.bytes) return json({ error: 'drawing is too large' }, 413, cors.headers);
      const body = await req.text();
      if (body.length > LIMITS.bytes) return json({ error: 'drawing is too large' }, 413, cors.headers);

      let drawing;
      try { drawing = parseDrawing(JSON.parse(body)); }
      catch (e) { return json({ error: e instanceof SyntaxError ? 'not JSON' : e.message }, 400, cors.headers); }
      if (!hasEnoughInk(drawing)) return json({ error: 'Give it a bit more ink' }, 422, cors.headers);

      const text = JSON.stringify(drawing);
      const cid = await cidOf(new TextEncoder().encode(text));
      try {
        await env.DRAWINGS.put(cid, text);
        if (env.PINATA_JWT) await pin(text, cid, env);
      } catch (e) {
        console.error(e);
        return json({ error: 'could not store the drawing, try again' }, 502, cors.headers);
      }
      return json({ cid }, 200, cors.headers);
    }
    return json({ error: 'not found' }, 404, cors.headers);
  },
};
