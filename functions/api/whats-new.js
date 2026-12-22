// Cloudflare Pages Function: /api/whats-new
// Zero-token instant publishing powered by Cloudflare KV (env.WHATS_NEW_KV)
// Falls back to ./whats-new.json from GitHub repo on first load before any KV write.

const KAPH_REPO = 'meralmohamed121022-cyber/kaph';
const KAPH_BRANCH = 'main';
const DATA_KEY = 'whats_new_items_v1';

function corsHeaders(contentType = 'application/json; charset=utf-8') {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': contentType,
    'Cache-Control': 'no-store'
  };
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: corsHeaders() });
}

function base64ToBytes(b64) {
  const clean = b64.replace(/^data:[^;]+;base64,/, '').replace(/\s/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function guessMime(name) {
  const lower = String(name || '').toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return 'image/jpeg';
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const imgName = url.searchParams.get('img');

  // 1. Serve uploaded image directly from Cloudflare KV
  if (imgName) {
    if (!env?.WHATS_NEW_KV) {
      return new Response('KV not bound', { status: 503, headers: corsHeaders('text/plain') });
    }
    const safeName = imgName.replace(/[^a-zA-Z0-9._-]/g, '');
    const data = await env.WHATS_NEW_KV.get(`img:${safeName}`, { type: 'arrayBuffer' });
    if (!data) {
      return new Response('Not found', { status: 404, headers: corsHeaders('text/plain') });
    }
    return new Response(data, {
      status: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Content-Type': guessMime(safeName),
        'Cache-Control': 'public, max-age=86400'
      }
    });
  }

  // 2. Return items from KV immediately (zero token, instant!)
  try {
    if (env?.WHATS_NEW_KV) {
      const raw = await env.WHATS_NEW_KV.get(DATA_KEY);
      if (raw) {
        const items = JSON.parse(raw);
        return jsonResponse({ ok: true, configured: true, source: 'kv', items: Array.isArray(items) ? items : [] });
      }
    }

    // 3. First-time seed fallback from GitHub raw whats-new.json
    const ghUrl = `https://raw.githubusercontent.com/${KAPH_REPO}/${KAPH_BRANCH}/whats-new.json?t=${Date.now()}`;
    const res = await fetch(ghUrl);
    if (res.ok) {
      const items = await res.json();
      return jsonResponse({ ok: true, configured: Boolean(env?.WHATS_NEW_KV), source: 'github-raw', items: Array.isArray(items) ? items : [] });
    }

    return jsonResponse({ ok: true, configured: Boolean(env?.WHATS_NEW_KV), items: [] });
  } catch (e) {
    return jsonResponse({ ok: false, configured: Boolean(env?.WHATS_NEW_KV), error: String(e.message || e) }, 500);
  }
}

export async function onRequestPut({ request, env }) {
  if (!env?.WHATS_NEW_KV) {
    return jsonResponse({ ok: false, configured: false, error: 'WHATS_NEW_KV binding missing' }, 503);
  }

  try {
    const payload = await request.json();
    const items = Array.isArray(payload.items) ? payload.items : null;
    if (!items) {
      return jsonResponse({ ok: false, error: 'items must be an array' }, 400);
    }
    await env.WHATS_NEW_KV.put(DATA_KEY, JSON.stringify(items, null, 2));
    return jsonResponse({ ok: true, count: items.length, source: 'kv' });
  } catch (e) {
    return jsonResponse({ ok: false, error: String(e.message || e) }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!env?.WHATS_NEW_KV) {
    return jsonResponse({ ok: false, configured: false, error: 'WHATS_NEW_KV binding missing' }, 503);
  }

  try {
    const payload = await request.json();
    const rawName = String(payload.filename || `img-${Date.now()}.jpg`).replace(/[^a-zA-Z0-9._-]/g, '');
    const base64 = String(payload.base64 || '').trim();
    if (!base64) {
      return jsonResponse({ ok: false, error: 'Missing image data' }, 400);
    }

    const bytes = base64ToBytes(base64);
    await env.WHATS_NEW_KV.put(`img:${rawName}`, bytes.buffer);

    const origin = new URL(request.url).origin;
    const url = `${origin}/api/whats-new?img=${encodeURIComponent(rawName)}`;
    return jsonResponse({ ok: true, url, path: `kv:img:${rawName}` });
  } catch (e) {
    return jsonResponse({ ok: false, error: String(e.message || e) }, 500);
  }
}
