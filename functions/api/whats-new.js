// Cloudflare Pages Function: /api/whats-new
// Reads/writes whats-new.json and uploads images to meralmohamed121022-cyber/kaph
// Required secret in Cloudflare Pages -> Settings -> Variables and Secrets:
//   GITHUB_TOKEN (GitHub Personal Access Token with repo scope)

const KAPH_REPO = 'meralmohamed121022-cyber/kaph';
const KAPH_BRANCH = 'main';
const DATA_PATH = 'whats-new.json';

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  };
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: corsHeaders() });
}

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToUtf8(b64) {
  const binary = atob(b64.replace(/\s/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function ghHeaders(token) {
  return {
    'Authorization': `token ${token}`,
    'Accept': 'application/vnd.github+json',
    'User-Agent': 'kaph-new-cloudflare',
    'Content-Type': 'application/json'
  };
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function onRequestGet({ env }) {
  const token = (env && env.GITHUB_TOKEN) ? String(env.GITHUB_TOKEN).trim() : '';
  if (!token) {
    return jsonResponse({ ok: false, configured: false, error: 'GITHUB_TOKEN secret is not set in Cloudflare' }, 200);
  }

  try {
    const url = `https://api.github.com/repos/${KAPH_REPO}/contents/${DATA_PATH}?ref=${KAPH_BRANCH}&t=${Date.now()}`;
    const res = await fetch(url, { headers: ghHeaders(token) });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      return jsonResponse({ ok: false, configured: true, error: err.message || `GitHub ${res.status}` }, res.status);
    }
    const meta = await res.json();
    const items = JSON.parse(base64ToUtf8(meta.content));
    return jsonResponse({ ok: true, configured: true, items: Array.isArray(items) ? items : [] });
  } catch (e) {
    return jsonResponse({ ok: false, configured: true, error: String(e.message || e) }, 500);
  }
}

export async function onRequestPut({ request, env }) {
  const token = (env && env.GITHUB_TOKEN) ? String(env.GITHUB_TOKEN).trim() : '';
  if (!token) {
    return jsonResponse({ ok: false, configured: false, error: 'GITHUB_TOKEN secret is not set in Cloudflare' }, 503);
  }

  try {
    const payload = await request.json();
    const items = Array.isArray(payload.items) ? payload.items : null;
    if (!items) {
      return jsonResponse({ ok: false, error: 'items must be an array' }, 400);
    }
    const message = String(payload.message || 'Update whats-new.json from kaph-new dashboard').slice(0, 120);

    const apiUrl = `https://api.github.com/repos/${KAPH_REPO}/contents/${DATA_PATH}`;
    let sha = null;
    const getRes = await fetch(`${apiUrl}?ref=${KAPH_BRANCH}&t=${Date.now()}`, { headers: ghHeaders(token) });
    if (getRes.ok) {
      const meta = await getRes.json();
      sha = meta.sha;
    }

    const body = {
      message,
      content: utf8ToBase64(JSON.stringify(items, null, 2)),
      branch: KAPH_BRANCH
    };
    if (sha) body.sha = sha;

    const putRes = await fetch(apiUrl, {
      method: 'PUT',
      headers: ghHeaders(token),
      body: JSON.stringify(body)
    });

    if (!putRes.ok) {
      const err = await putRes.json().catch(() => ({}));
      return jsonResponse({ ok: false, error: err.message || `GitHub ${putRes.status}` }, putRes.status);
    }

    return jsonResponse({ ok: true, count: items.length });
  } catch (e) {
    return jsonResponse({ ok: false, error: String(e.message || e) }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  const token = (env && env.GITHUB_TOKEN) ? String(env.GITHUB_TOKEN).trim() : '';
  if (!token) {
    return jsonResponse({ ok: false, configured: false, error: 'GITHUB_TOKEN secret is not set in Cloudflare' }, 503);
  }

  try {
    const payload = await request.json();
    const rawName = String(payload.filename || `img-${Date.now()}.jpg`).replace(/[^a-zA-Z0-9._-]/g, '');
    const base64 = String(payload.base64 || '').trim();
    if (!base64) {
      return jsonResponse({ ok: false, error: 'Missing image data' }, 400);
    }

    const filePath = `uploads/whats-new/${rawName}`;
    const apiUrl = `https://api.github.com/repos/${KAPH_REPO}/contents/${filePath}`;

    const putRes = await fetch(apiUrl, {
      method: 'PUT',
      headers: ghHeaders(token),
      body: JSON.stringify({
        message: `Upload ${rawName} from kaph-new`,
        content: base64,
        branch: KAPH_BRANCH
      })
    });

    if (!putRes.ok) {
      const err = await putRes.json().catch(() => ({}));
      return jsonResponse({ ok: false, error: err.message || `GitHub ${putRes.status}` }, putRes.status);
    }

    const url = `https://raw.githubusercontent.com/${KAPH_REPO}/${KAPH_BRANCH}/${filePath}`;
    return jsonResponse({ ok: true, url, path: filePath });
  } catch (e) {
    return jsonResponse({ ok: false, error: String(e.message || e) }, 500);
  }
}
