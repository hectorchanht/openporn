'use strict';
/* OpenPorn MVP v0 — static SPA. Governing design: dawn-apple-design + dawn-astryx tokens (incumbent), modern-web-guidance, Impeccable audit. */
const PLAYER_MODE = 'proxy'; // 'proxy' (default: same-origin /hls/ worker proxy) | 'direct' (surrit.com straight from the browser)
const LS_AGE = 'op_age_ok';
const LS_MY = 'op_my_segments';

const ACTS = ['口交','騎乘位','後入','正常位','側入','中出','顏射','口爆','手交','足交','乳交','指交','舔陰','肛交','群交','自慰','玩具','SM/調教'];
const ATTR_CHANNELS = ['巨乳','制服'];
const SETTINGS = ['家居/睡房','浴室','辦公室','學校','醫院','旅館','戶外','車內','電車','溫泉'];

const $ = s => document.querySelector(s);
const fmt = s => { if (s == null || isNaN(s)) return '--:--'; s = Math.max(0, Math.floor(s)); const h = Math.floor(s/3600), m = Math.floor(s%3600/60), x = s%60; const mm = h ? String(m).padStart(2,'0') : m, ss = String(x).padStart(2,'0'); return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

let catalog = { videos: [], segments: [] };
let mySegs = loadMy();
const videoByCode = {};
let hlsCh = null, hlsV = null;

/* ---------- age gate + boss key ---------- */
if (localStorage.getItem(LS_AGE) !== '1') $('#ageGate').hidden = false;
$('#ageYes').addEventListener('click', () => { localStorage.setItem(LS_AGE, '1'); $('#ageGate').hidden = true; });
function boss(on) { $('#bossScreen').classList.toggle('on', on); document.querySelectorAll('video').forEach(v => { if (on) v.pause(); }); }
$('#bossBtn').addEventListener('click', () => boss(true));
$('#bossBack').addEventListener('click', () => boss(false));
document.addEventListener('keydown', e => { if (e.key === 'Escape') boss(false); });

/* ---------- data ---------- */
function loadMy() { try { return JSON.parse(localStorage.getItem(LS_MY) || '[]'); } catch { return []; } }
function saveMy() { localStorage.setItem(LS_MY, JSON.stringify(mySegs)); }
function allSegments() { return [...catalog.segments, ...mySegs]; }
function streamUrl(v) {
  if (!v || !v.surrit_uuid) return null;
  return PLAYER_MODE === 'proxy' ? `/hls/${v.surrit_uuid}/playlist.m3u8` : `https://surrit.com/${v.surrit_uuid}/playlist.m3u8`;
}
/* Fallback for a proxy URL: the same playlist straight from surrit.com. */
function fallbackUrl(url) {
  return (url && url.startsWith('/hls/')) ? 'https://surrit.com/' + url.slice('/hls/'.length) : null;
}
function segVideo(seg) { return videoByCode[seg.video_code]; }
/* Playback route A (2026-11-29): the source blocks ALL external playback, so watching happens
   on missav itself, driven by the OpenPorn Companion userscript. These links carry the intent:
   #op-seek={start}[&end={end}] for one segment, #op-channel={tag} for a rotate queue. */
function missavTitleUrl(v, hash) {
  if (!v) return 'https://missav.ai/';
  return 'https://missav.ai/en/' + v.code.toLowerCase() + (hash ? '#' + hash : '');
}
const INSTALL_BTN = '<a class="btn" href="/openporn.user.js" style="text-decoration:none">安裝 OpenPorn Script</a>';
function segPlayable(seg) { const v = segVideo(seg); return !!(v && streamUrl(v)); }
function channelSegs(name) {
  return allSegments().filter(s => (s.acts || []).includes(name) || (s.attributes || []).includes(name));
}

/* ---------- HLS attach ---------- */
function attachHls(video, url, hlsRef, onErr) {
  if (hlsRef.inst) { hlsRef.inst.destroy(); hlsRef.inst = null; }
  if (window.Hls && Hls.isSupported()) {
    const h = new Hls({ enableWorker: true });
    h.loadSource(url); h.attachMedia(video);
    h.on(Hls.Events.ERROR, (ev, data) => { if (data && data.fatal && onErr) onErr('站內播放俾來源封鎖咗（proxy 同直連都試過，來源一律拒絕）— 裝 OpenPorn Script，再撳上面「喺 MissAV 睇」先睇到。'); });
    hlsRef.inst = h;
  } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
    video.src = url;
  } else if (onErr) onErr('呢個瀏覽器唔支援 HLS 播放。');
}
const chHlsRef = { inst: null }, vHlsRef = { inst: null };

function playFrom(video, url, startSec, statusEl, hlsRef) {
  statusEl.classList.remove('err'); statusEl.textContent = '載入串流…';
  if (url.startsWith('/hls/')) delete video.dataset.fbTried; // fresh primary source: fallback budget reset
  const same = video.dataset.src === url;
  const begin = () => {
    const go = () => { try { video.currentTime = startSec; } catch {} video.play().catch(() => {}); statusEl.textContent = '播放中 — ' + fmt(startSec) + ' 起'; };
    if (video.readyState >= 1) go(); else video.addEventListener('loadedmetadata', go, { once: true });
  };
  const showErr = msg => { statusEl.classList.add('err'); statusEl.textContent = msg; };
  if (!same) {
    video.dataset.src = url;
    attachHls(video, url, hlsRef, msg => {
      /* Proxy failed fatally: retry once with the direct surrit URL, then give up with the error. */
      const fb = fallbackUrl(url);
      if (fb && !video.dataset.fbTried) {
        video.dataset.fbTried = '1';
        statusEl.textContent = 'Proxy 載入失敗，試緊直連來源…';
        video.dataset.src = fb;
        attachHls(video, fb, hlsRef, showErr);
        begin();
      } else showErr(msg);
    });
  }
  begin();
}

/* ---------- views / routing ---------- */
function show(name) {
  ['home','channel','video'].forEach(n => { $('#view-' + n).hidden = n !== name; });
  if (name !== 'channel') $('#chVideo').pause();
  if (name !== 'video') $('#vVideo').pause();
  window.scrollTo({ top: 0 });
}
function route() {
  const h = location.hash || '#/home';
  const parts = h.replace(/^#\//, '').split('/');
  if (parts[0] === 'channel' && parts[1]) openChannel(decodeURIComponent(parts[1]));
  else if (parts[0] === 'video' && parts[1]) openVideo(decodeURIComponent(parts[1]));
  else show('home');
}
window.addEventListener('hashchange', route);

/* ---------- home ---------- */
function renderChannels() {
  const names = [...new Set([...ACTS.slice(0, 8), ...ATTR_CHANNELS, ...ACTS.slice(8)])];
  $('#channelGrid').innerHTML = names.map(n => {
    const c = channelSegs(n).length;
    return `<button class="channel" type="button" data-ch="${esc(n)}"><span class="act">${esc(n)}</span><span class="cnt"><b>${c}</b> 段片段</span></button>`;
  }).join('');
  document.querySelectorAll('[data-ch]').forEach(b => b.addEventListener('click', () => { location.hash = '#/channel/' + encodeURIComponent(b.dataset.ch); }));
}
function posterHtml(v) {
  if (v.surrit_uuid) return `<img src="/hls/${v.surrit_uuid}/seek/_0.jpg" alt="" loading="lazy" onerror="this.remove()"><span class="codebadge">${esc(v.code)}</span>`;
  return `<span class="ph">${esc(v.code)}</span>`;
}
function renderVideos(filter = '') {
  const q = filter.trim().toLowerCase();
  const list = catalog.videos.filter(v => !q || v.code.toLowerCase().includes(q) || (v.actress || '').toLowerCase().includes(q) || (v.title_en || '').toLowerCase().includes(q) || (v.title_ja || '').includes(filter.trim()));
  $('#catalogMeta').textContent = q ? `搵到 ${list.length} 套` : `共 ${catalog.videos.length} 套 · ${allSegments().length} 段場景 tag`;
  $('#videoCards').innerHTML = list.length ? list.map(v => {
    const live = v.stream_status === 'live' && !!streamUrl(v);
    const nseg = allSegments().filter(s => s.video_code === v.code).length;
    return `<article class="vcard"><div class="poster">${posterHtml(v)}</div><div class="vbody">
      <h3 class="clamp">${esc(v.title_en || v.code)}</h3>
      <div class="meta nowrap1">${esc(v.actress || '')} · ${esc(v.maker || '')}${v.release_date ? ' · ' + esc(v.release_date) : ''} · ${nseg} 段</div>
      ${v.genres && v.genres.length ? `<div class="genres">${v.genres.slice(0, 5).map(g => `<span class="tagchip">${esc(g)}</span>`).join('')}</div>` : ''}
      <div class="vfoot">${live ? `<span class="badge live">可播放</span><button class="btn primary small" data-watch="${esc(v.code)}" type="button">睇片</button>` : `<span class="badge pending">串流待接入</span><button class="btn small" data-watch="${esc(v.code)}" type="button">詳情</button>`}</div>
    </div></article>`;
  }).join('') : '<p class="muted">冇結果 — 試下番號（例：ABP-002）或女優名。</p>';
  document.querySelectorAll('[data-watch]').forEach(b => b.addEventListener('click', () => { location.hash = '#/video/' + encodeURIComponent(b.dataset.watch); }));
}
$('#searchInput').addEventListener('input', e => renderVideos(e.target.value));
$('#searchInput').addEventListener('change', () => { if (window.DA) DA.track('core_action', { action_id: 'search_submit' }); });

/* ---------- channel view ---------- */
const ch = { name: '', queue: [], idx: 0, loop: false, shuffle: false };
function shuffled(a) { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; }
function renderChannelActions() {
  const box = $('#chActions');
  const fv = ch.queue.length ? segVideo(ch.queue[0]) : null;
  box.innerHTML = (fv
    ? `<a class="btn primary" href="${missavTitleUrl(fv, 'op-channel=' + encodeURIComponent(ch.name))}" target="_blank" rel="noopener" style="text-decoration:none">喺 MissAV 開始 rotate</a>`
    : '') + INSTALL_BTN;
}
function openChannel(name) {
  ch.name = name;
  if (window.DA) DA.track('core_action', { action_id: 'tag_click' });
  const segs = channelSegs(name).filter(segPlayable);
  ch.queue = ch.shuffle ? shuffled(segs) : segs;
  ch.idx = 0;
  $('#chTitle').textContent = name + ' Channel';
  show('channel');
  renderChannelActions();
  if (!ch.queue.length) {
    $('#chStatus').textContent = '呢個 channel 暫時冇片段（示範目錄得 ABP-002 一套有串流）。';
    $('#chInfo').innerHTML = ''; $('#chQueue').innerHTML = ''; return;
  }
  playChannelSeg(0);
}
function playChannelSeg(i) {
  if (!ch.queue.length) return;
  ch.idx = (i + ch.queue.length) % ch.queue.length;
  const seg = ch.queue[ch.idx], v = segVideo(seg);
  if (window.DA) DA.track('core_action', { action_id: 'channel_rotate' });
  renderChannelInfo(seg);
  playFrom($('#chVideo'), streamUrl(v), seg.start_sec, $('#chStatus'), chHlsRef);
}
function renderChannelInfo(seg) {
  const v = segVideo(seg);
  $('#chInfo').innerHTML = `<div class="row"><b>${esc(seg.video_code)}</b><span>${esc(v ? v.actress || '' : '')}</span>${(seg.acts || []).map(a => `<span class="tagchip">${esc(a)}</span>`).join('')}${seg.setting ? `<span class="tagchip">${esc(seg.setting)}</span>` : ''}${seg.source === 'demo' ? '<span class="badge demo">DEMO 未驗證</span>' : ''}${seg.source === 'human' ? '<span class="badge mine">我標的</span>' : ''}<span class="segtime">${fmt(seg.start_sec)} – ${fmt(seg.end_sec)} · 第 ${ch.idx + 1} / ${ch.queue.length} 段</span></div><div class="segprog"><i id="chProg"></i></div>`;
  $('#chQueue').innerHTML = ch.queue.map((s, i) => `<button class="segchip ${i === ch.idx ? 'active' : ''}" data-qi="${i}" type="button"><span>${esc(s.video_code)}</span><span class="t">${fmt(s.start_sec)}</span>${s.source === 'demo' ? '<span class="badge demo">DEMO</span>' : ''}</button>`).join('');
  document.querySelectorAll('[data-qi]').forEach(b => b.addEventListener('click', () => playChannelSeg(+b.dataset.qi)));
}
$('#chNext').addEventListener('click', () => playChannelSeg(ch.idx + 1));
$('#chPrev').addEventListener('click', () => playChannelSeg(ch.idx - 1));
$('#chBack').addEventListener('click', () => { location.hash = '#/home'; });
$('#chLoop').addEventListener('click', e => { ch.loop = !ch.loop; e.currentTarget.setAttribute('aria-pressed', ch.loop); });
$('#chShuffle').addEventListener('click', e => { ch.shuffle = !ch.shuffle; e.currentTarget.setAttribute('aria-pressed', ch.shuffle); if (ch.name) openChannel(ch.name); });
$('#chVideo').addEventListener('timeupdate', () => {
  const seg = ch.queue[ch.idx]; if (!seg) return;
  const vid = $('#chVideo');
  const p = $('#chProg'); if (p) p.style.width = Math.min(100, Math.max(0, (vid.currentTime - seg.start_sec) / (seg.end_sec - seg.start_sec) * 100)) + '%';
  if (vid.currentTime >= seg.end_sec) {
    if (ch.loop) { vid.currentTime = seg.start_sec; vid.play().catch(() => {}); }
    else playChannelSeg(ch.idx + 1);
  }
});

/* ---------- video view ---------- */
const vv = { code: '', seg: null, full: false };
function openVideo(code) {
  const v = videoByCode[code]; if (!v) { location.hash = '#/home'; return; }
  vv.code = code; vv.seg = null; vv.full = false;
  if (window.DA) DA.track('core_action', { action_id: 'video_open' });
  $('#vMode').setAttribute('aria-pressed', 'false'); $('#vMode').textContent = '全片模式：關（段播）';
  $('#vTitle').textContent = v.code + ' — ' + (v.title_en || '');
  $('#vMeta').textContent = [v.actress, v.maker, v.label, v.release_date, v.duration_sec ? fmt(v.duration_sec) : ''].filter(Boolean).join(' · ');
  show('video');
  const vSegs0 = videoSegs();
  const firstStart = vSegs0.length ? Math.min(...vSegs0.map(s => s.start_sec)) : null;
  $('#vActions').innerHTML = `<a class="btn primary" href="${missavTitleUrl(v, firstStart != null ? 'op-seek=' + firstStart : '')}" target="_blank" rel="noopener" style="text-decoration:none">喺 MissAV 睇呢套（配 OpenPorn script）</a>` + INSTALL_BTN;
  const vid = $('#vVideo');
  vid.dataset.src = ''; vid.removeAttribute('src');
  if (streamUrl(v)) playFrom(vid, streamUrl(v), 0, $('#vStatus'), vHlsRef);
  else $('#vStatus').textContent = '呢套片喺 OpenPorn 未有串流記錄 — 撳上面「喺 MissAV 睇呢套」去來源頁睇（配 script 有埋場景 tag）。';
  vid.addEventListener('loadedmetadata', renderTimeline, { once: false });
  renderTimeline(); renderMyList(); resetTagTool();
}
function videoSegs() { return allSegments().filter(s => s.video_code === vv.code); }
function renderTimeline() {
  const vid = $('#vVideo');
  const dur = (videoByCode[vv.code] && videoByCode[vv.code].duration_sec) || vid.duration || 0;
  const tl = $('#vTimeline'), chips = $('#vSegChips');
  const segs = videoSegs();
  if (!segs.length) { tl.innerHTML = '<div class="tl-empty">未有場景 tag — 用下面標段工具標第一段。</div>'; chips.innerHTML = ''; return; }
  if (!dur) { tl.innerHTML = '<div class="tl-empty">等緊片長資料先畫到 timeline；下面 chips 照撳得。</div>'; }
  else tl.innerHTML = segs.map((s, i) => `<button class="segblock ${s.source === 'human' ? 'mine' : ''} ${vv.seg === s ? 'active' : ''}" data-si="${i}" type="button" title="${esc((s.acts || []).join('、'))} ${fmt(s.start_sec)}" style="left:${(s.start_sec / dur * 100).toFixed(2)}%;width:${Math.max(0.6, (s.end_sec - s.start_sec) / dur * 100).toFixed(2)}%"></button>`).join('');
  chips.innerHTML = segs.map((s, i) => `<button class="segchip ${vv.seg === s ? 'active' : ''}" data-si="${i}" type="button"><span>${esc((s.acts || []).join('、') || '片段')}</span><span class="t">${fmt(s.start_sec)}–${fmt(s.end_sec)}</span>${s.source === 'demo' ? '<span class="badge demo">DEMO 未驗證</span>' : ''}${s.source === 'human' ? '<span class="badge mine">我標的</span>' : ''}</button><a class="btn small" href="${missavTitleUrl(videoByCode[vv.code], 'op-seek=' + s.start_sec + '&end=' + s.end_sec)}" target="_blank" rel="noopener" style="text-decoration:none">MissAV 睇呢段</a>`).join('');
  document.querySelectorAll('[data-si]').forEach(b => b.addEventListener('click', () => playVideoSeg(segs[+b.dataset.si])));
}
function playVideoSeg(seg) {
  const v = videoByCode[vv.code]; if (!streamUrl(v)) return;
  vv.seg = seg; renderTimeline();
  if (window.DA) DA.track('core_action', { action_id: 'segment_jump' });
  playFrom($('#vVideo'), streamUrl(v), seg.start_sec, $('#vStatus'), vHlsRef);
}
$('#vVideo').addEventListener('timeupdate', () => {
  if (vv.full || !vv.seg) return;
  const vid = $('#vVideo');
  if (vid.currentTime >= vv.seg.end_sec) { vid.pause(); $('#vStatus').textContent = '片段完（' + fmt(vv.seg.start_sec) + '–' + fmt(vv.seg.end_sec) + '）— 撳另一段或開全片模式繼續。'; vv.seg = null; renderTimeline(); }
});
$('#vMode').addEventListener('click', e => {
  vv.full = !vv.full;
  e.currentTarget.setAttribute('aria-pressed', vv.full);
  e.currentTarget.textContent = vv.full ? '全片模式：開' : '全片模式：關（段播）';
  if (vv.full) vv.seg = null;
});
$('#vBack').addEventListener('click', () => { location.hash = '#/home'; });

/* ---------- tagging tool ---------- */
let tagStartSec = null, tagEndSec = null;
const tagActsSel = new Set();
function resetTagTool() {
  tagStartSec = null; tagEndSec = null; tagActsSel.clear();
  $('#tagStartVal').textContent = '--:--'; $('#tagEndVal').textContent = '--:--'; $('#tagMsg').textContent = '';
  $('#tagActs').innerHTML = ACTS.map(a => `<button class="btn small" type="button" data-act="${esc(a)}" aria-pressed="false">${esc(a)}</button>`).join('');
  document.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => {
    const a = b.dataset.act;
    if (tagActsSel.has(a)) { tagActsSel.delete(a); b.setAttribute('aria-pressed', 'false'); }
    else { tagActsSel.add(a); b.setAttribute('aria-pressed', 'true'); }
  }));
  $('#tagSetting').innerHTML = '<option value="">（未選）</option>' + SETTINGS.map(s => `<option>${esc(s)}</option>`).join('');
}
$('#tagStart').addEventListener('click', () => { tagStartSec = Math.floor($('#vVideo').currentTime); $('#tagStartVal').textContent = fmt(tagStartSec); });
$('#tagEnd').addEventListener('click', () => { tagEndSec = Math.floor($('#vVideo').currentTime); $('#tagEndVal').textContent = fmt(tagEndSec); });
$('#tagSave').addEventListener('click', () => {
  const msg = $('#tagMsg');
  if (tagStartSec == null || tagEndSec == null || tagEndSec <= tagStartSec) { msg.textContent = '先設好開始同結束（結束要大過開始）。'; return; }
  if (!tagActsSel.size) { msg.textContent = '至少揀一個動作。'; return; }
  const seg = { id: 'my-' + Date.now(), video_code: vv.code, start_sec: tagStartSec, end_sec: tagEndSec, acts: [...tagActsSel], attributes: [], setting: $('#tagSetting').value || null, source: 'human' };
  mySegs.push(seg); saveMy();
  msg.textContent = '已 save — 已合併入 channel 同 timeline。';
  renderTimeline(); renderMyList(); renderChannels();
});
$('#tagExport').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(mySegs, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'openporn-my-segments.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});
function renderMyList() {
  const mine = mySegs.filter(s => s.video_code === vv.code);
  $('#mySegList').innerHTML = mine.length ? mine.map(s => `<li><span class="grow clamp">${esc((s.acts || []).join('、'))}${s.setting ? ' · ' + esc(s.setting) : ''} <span class="segtime">${fmt(s.start_sec)}–${fmt(s.end_sec)}</span></span><button class="btn small" data-del="${esc(s.id)}" type="button">刪除</button></li>`).join('') : '<li class="muted" style="border:0">你仲未喺呢套片標過段。</li>';
  document.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => {
    mySegs = mySegs.filter(s => s.id !== b.dataset.del); saveMy(); renderMyList(); renderTimeline(); renderChannels();
  }));
}

/* ---------- boot ---------- */
fetch('/catalog.json').then(r => r.json()).then(data => {
  catalog = data;
  catalog.videos.forEach(v => { videoByCode[v.code] = v; });
  renderChannels(); renderVideos(); route();
}).catch(() => {
  $('#catalogMeta').textContent = '目錄載入失敗 — 請重新整理。';
});

/* Dawn Analytics: userscript install intent */
document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[href="/openporn.user.js"]'); if (a) { if (window.DA) DA.track('core_action', { action_id: 'script_install_click' }); } });
