/* OpenPorn HLS proxy — Pages advanced-mode worker.
   Routes:
     /hls/{uuid}/{rest}  ->  https://surrit.com/{uuid}/{rest}  (server-side fetch, browser UA + missav referer)
     everything else     ->  static assets (env.ASSETS)
   Playlists (.m3u8) are rewritten so every variant/segment/key URL resolves
   back through /hls/... on this origin. Media is streamed through unchanged.
   Upstream status codes pass through untouched (a 403 stays a 403). */
const UPSTREAM = 'https://surrit.com';
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

function corsHeaders(extra) {
  return Object.assign({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Range, Content-Type',
    'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
  }, extra || {});
}

function rewritePlaylist(text, upstreamUrl) {
  const base = new URL(upstreamUrl);
  const map = (u) => {
    let abs;
    try { abs = new URL(u, base); } catch { return u; }
    if (abs.hostname !== 'surrit.com') return u;
    return '/hls' + abs.pathname + abs.search;
  };
  return text.split('\n').map((line) => {
    const t = line.trim();
    if (!t) return line;
    if (t.startsWith('#')) {
      if (t.includes('URI="')) return line.replace(/URI="([^"]+)"/g, (m, u) => 'URI="' + map(u) + '"');
      return line;
    }
    return map(t);
  }).join('\n');
}

async function handleHls(request, url) {
  const rest = url.pathname.slice('/hls/'.length); // "{uuid}/{rest}"
  if (!rest || !rest.includes('/')) {
    return new Response('not found', { status: 404, headers: corsHeaders({ 'Content-Type': 'text/plain' }) });
  }
  const upstreamUrl = UPSTREAM + '/' + rest + url.search;

  const fwd = {
    'User-Agent': BROWSER_UA,
    'Referer': 'https://missav.ai/',
    'Origin': 'https://missav.ai',
    'Accept': '*/*',
  };
  const range = request.headers.get('Range');
  if (range) fwd['Range'] = range;

  let resp;
  try {
    resp = await fetch(upstreamUrl, { method: request.method === 'HEAD' ? 'HEAD' : 'GET', headers: fwd, redirect: 'follow' });
  } catch (e) {
    return new Response('upstream fetch failed: ' + (e && e.message), { status: 502, headers: corsHeaders({ 'Content-Type': 'text/plain' }) });
  }

  const upstreamCT = resp.headers.get('Content-Type') || '';
  const isPlaylist = rest.split('?')[0].endsWith('.m3u8') || upstreamCT.includes('mpegurl');

  if (!resp.ok && resp.status !== 206) {
    // Pass the upstream status through untouched, but keep CORS so the player can read it.
    const h = corsHeaders({ 'Content-Type': upstreamCT || 'text/plain' });
    return new Response(resp.body, { status: resp.status, headers: h });
  }

  if (isPlaylist) {
    const text = await resp.text();
    const rewritten = rewritePlaylist(text, upstreamUrl);
    return new Response(rewritten, {
      status: resp.status,
      headers: corsHeaders({ 'Content-Type': 'application/vnd.apple.mpegurl', 'Cache-Control': 'no-store' }),
    });
  }

  const h = corsHeaders({});
  if (upstreamCT) h['Content-Type'] = upstreamCT;
  for (const k of ['Content-Length', 'Content-Range', 'Accept-Ranges', 'ETag', 'Last-Modified']) {
    const v = resp.headers.get(k);
    if (v) h[k] = v;
  }
  return new Response(resp.body, { status: resp.status, headers: h });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/openporn.user.js') {
      // Force a file download: served inline as application/javascript, browsers
      // just render the source as a page and userscript managers never engage.
      // As an attachment download, Tampermonkey/Violentmonkey intercept the
      // .user.js file and offer to install it.
      const asset = await env.ASSETS.fetch(request);
      if (!asset.ok) return asset;
      const h = new Headers(asset.headers);
      h.set('Content-Type', 'text/javascript; charset=utf-8');
      h.set('Content-Disposition', 'attachment; filename="openporn.user.js"');
      h.set('Cache-Control', 'no-store');
      return new Response(asset.body, { status: asset.status, headers: h });
    }
    if (url.pathname.startsWith('/hls/')) {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders({}) });
      return handleHls(request, url);
    }
    return env.ASSETS.fetch(request);
  },
};
