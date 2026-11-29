// ==UserScript==
// @name         OpenPorn Companion
// @namespace    https://openporn.dawnstudio.app
// @version      0.1.1
// @description  OpenPorn 場景 tag 層：喺 MissAV 頁面入面加 segment timeline、標段工具同 Tag Channel rotate，直接駕駛 MissAV 自己個 player。
// @author       Dawn Studio
// @match        https://missav.ai/*
// @match        https://missav.ws/*
// @match        https://missav.live/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @connect      openporn.dawnstudio.app
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  var CATALOG_URL = 'https://openporn.dawnstudio.app/catalog.json';
  var SS_CHANNEL = 'op_channel';

  /* ---------- helpers ---------- */
  function fmt(s) {
    if (s == null || isNaN(s)) return '--:--';
    s = Math.max(0, Math.floor(s));
    var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    var mm = h ? String(m).padStart(2, '0') : String(m);
    var ss = String(x).padStart(2, '0');
    return h ? h + ':' + mm + ':' + ss : mm + ':' + ss;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function parseCode() {
    var parts = location.pathname.split('/').filter(Boolean);
    for (var i = parts.length - 1; i >= 0; i--) {
      if (/^[a-zA-Z]{2,}-\d+$/.test(parts[i])) return parts[i].toUpperCase();
    }
    return null;
  }
  function titleUrlFor(code) {
    // Keep the current page's path shape (lang prefix, any /dmN/ prefix), swap in the target code.
    var parts = location.pathname.split('/');
    for (var i = parts.length - 1; i >= 0; i--) {
      if (/^[a-zA-Z]{2,}-\d+$/.test(parts[i])) { parts[i] = code.toLowerCase(); return parts.join('/'); }
    }
    return '/en/' + code.toLowerCase();
  }
  function fetchCatalog() {
    return new Promise(function (resolve, reject) {
      GM_xmlhttpRequest({
        method: 'GET',
        url: CATALOG_URL,
        onload: function (res) {
          try { resolve(JSON.parse(res.responseText)); }
          catch (e) { reject(e); }
        },
        onerror: function () { reject(new Error('catalog fetch failed')); },
        ontimeout: function () { reject(new Error('catalog fetch timeout')); },
        timeout: 20000
      });
    });
  }
  function mySegsKey(code) { return 'op_segments_' + code; }
  function loadMine(code) {
    try { var v = GM_getValue(mySegsKey(code), []); return typeof v === 'string' ? JSON.parse(v) : (v || []); }
    catch (e) { return []; }
  }
  function saveMine(code, segs) { GM_setValue(mySegsKey(code), segs); }
  function loadChannel() {
    try { return JSON.parse(sessionStorage.getItem(SS_CHANNEL) || 'null'); }
    catch (e) { return null; }
  }
  function saveChannel(q) {
    if (q) sessionStorage.setItem(SS_CHANNEL, JSON.stringify(q));
    else sessionStorage.removeItem(SS_CHANNEL);
  }

  var code = parseCode();
  if (!code) return; // not a title page — stay silent

  /* ---------- styles ---------- */
  var css = [
    '#op-panel{position:fixed;left:10px;right:10px;bottom:10px;z-index:2147483000;background:#14141c;color:#f2f0ea;border:1px solid #34343e;border-radius:14px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans TC",sans-serif;font-size:14px;line-height:1.5;box-shadow:0 8px 30px rgba(0,0,0,.55);max-width:560px;margin:0 auto;box-sizing:border-box}',
    '#op-panel *{box-sizing:border-box}',
    '#op-panel .op-head{display:flex;align-items:center;gap:8px;padding:10px 12px;cursor:pointer;min-width:0}',
    '#op-panel .op-logo{font-weight:800;letter-spacing:.04em;white-space:nowrap}',
    '#op-panel .op-logo em{font-style:normal;color:#ff4d6d}',
    '#op-panel .op-code{color:#b9b5aa;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}',
    '#op-panel .op-toggle{margin-left:auto;background:#1a1a22;color:#f2f0ea;border:1px solid #34343e;border-radius:999px;padding:2px 10px;font-size:13px;cursor:pointer;flex:none}',
    '#op-panel .op-body{padding:0 12px 12px;max-height:52vh;overflow-y:auto}',
    '#op-panel .op-sec{font-size:12px;color:#b9b5aa;margin:10px 0 6px;letter-spacing:.06em}',
    '#op-panel .op-seg{display:flex;align-items:center;gap:8px;width:100%;text-align:left;background:#1a1a22;color:#f2f0ea;border:1px solid #34343e;border-radius:10px;padding:7px 10px;margin:0 0 6px;font-size:14px;cursor:pointer;min-width:0}',
    '#op-panel .op-seg:hover{border-color:#ff4d6d}',
    '#op-panel .op-seg.active{border-color:#ff4d6d;background:#26202a}',
    '#op-panel .op-seg .tag{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}',
    '#op-panel .op-seg .tm{color:#b9b5aa;font-size:12px;font-variant-numeric:tabular-nums;white-space:nowrap;margin-left:auto}',
    '#op-panel .op-seg .demo{color:#ff4d6d;font-size:11px;border:1px solid #ff4d6d;border-radius:999px;padding:0 6px;white-space:nowrap}',
    '#op-panel .op-seg .mine{color:#ffb3c1;font-size:11px;border:1px solid #ffb3c1;border-radius:999px;padding:0 6px;white-space:nowrap}',
    '#op-panel .op-del{background:none;border:0;color:#ff4d6d;font-size:15px;cursor:pointer;padding:0 2px;flex:none}',
    '#op-panel .op-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:6px 0}',
    '#op-panel button.op-btn{background:#1a1a22;color:#f2f0ea;border:1px solid #34343e;border-radius:999px;padding:6px 12px;font-size:13px;cursor:pointer;max-width:100%}',
    '#op-panel button.op-btn:hover{border-color:#ff4d6d}',
    '#op-panel button.op-btn.primary{background:#ff4d6d;border-color:#ff4d6d;color:#16060a;font-weight:700}',
    '#op-panel input.op-tag{flex:1;min-width:110px;background:#0b0b10;color:#f2f0ea;border:1px solid #34343e;border-radius:10px;padding:7px 10px;font-size:14px}',
    '#op-panel .op-time{font-variant-numeric:tabular-nums;color:#ffb3c1;font-weight:700;min-width:44px}',
    '#op-panel .op-msg{color:#b9b5aa;font-size:12px;min-height:16px}',
    '#op-panel .op-status{padding:6px 12px 0;color:#ffb3c1;font-size:12px;font-variant-numeric:tabular-nums;min-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '#op-panel .op-chan{border:1px solid #ff4d6d;border-radius:10px;padding:8px 10px;margin:8px 0;background:#1d1420}',
    '#op-fab{position:fixed;right:12px;bottom:12px;z-index:2147483000;width:46px;height:46px;border-radius:50%;background:#ff4d6d;color:#16060a;font-weight:800;border:0;font-size:15px;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.5)}',
    '@media (max-width:480px){#op-panel{left:6px;right:6px;bottom:6px}#op-panel .op-body{max-height:46vh}}'
  ].join('\n');
  var style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  /* ---------- state ---------- */
  var catalog = null;
  var catSegs = [];   // catalog segments for this video
  var activeSeg = null; // {start,end} currently end-cut watched (single-segment mode)
  var channel = loadChannel(); // {tag, items:[{code,start,end}], idx}
  var channelDone = false;
  var intentSeek = null; // {start, end|null}

  /* hash intents: #op-seek=300[&end=600] / #op-channel={tag} */
  (function parseHash() {
    var h = location.hash || '';
    var mSeek = h.match(/op-seek=(\d+)/);
    var mEnd = h.match(/end=(\d+)/);
    var mCh = h.match(/op-channel=([^&]+)/);
    if (mSeek) intentSeek = { start: +mSeek[1], end: mEnd ? +mEnd[1] : null };
    if (mCh) {
      var tag = decodeURIComponent(mCh[1]);
      channel = { tag: tag, items: null, idx: 0, pendingBuild: true };
    }
  })();

  /* ---------- panel DOM ---------- */
  var panel = document.createElement('div');
  panel.id = 'op-panel';
  panel.innerHTML =
    '<div class="op-head" id="op-head">' +
      '<span class="op-logo">Open<em>Porn</em></span>' +
      '<span class="op-code">' + esc(code) + '</span>' +
      '<button class="op-toggle" id="op-collapse" type="button">收起</button>' +
    '</div>' +
    '<div class="op-status" id="op-status">搵緊主 player…</div>' +
    '<div class="op-body" id="op-body">' +
      '<div id="op-chanbox"></div>' +
      '<div class="op-sec">場景片段（撳一段即跳去嗰秒）</div>' +
      '<div id="op-segs"><div class="op-msg">載入緊 OpenPorn 目錄…</div></div>' +
      '<div class="op-sec">標段工具（存喺呢部裝置）</div>' +
      '<div class="op-row">' +
        '<button class="op-btn" id="op-setstart" type="button">設開始</button><span class="op-time" id="op-startval">--:--</span>' +
        '<button class="op-btn" id="op-setend" type="button">設結束</button><span class="op-time" id="op-endval">--:--</span>' +
      '</div>' +
      '<div class="op-row">' +
        '<input class="op-tag" id="op-taginput" type="text" placeholder="動作 tag（例：口交）">' +
        '<button class="op-btn primary" id="op-save" type="button">儲存段</button>' +
      '</div>' +
      '<div class="op-msg" id="op-tagmsg"></div>' +
      '<div id="op-mine"></div>' +
    '</div>';
  document.body.appendChild(panel);

  var fab = document.createElement('button');
  fab.id = 'op-fab';
  fab.type = 'button';
  fab.textContent = 'OP';
  fab.title = 'OpenPorn';
  fab.style.display = 'none';
  document.body.appendChild(fab);

  function setCollapsed(collapsed) {
    panel.style.display = collapsed ? 'none' : '';
    fab.style.display = collapsed ? '' : 'none';
  }
  document.getElementById('op-collapse').addEventListener('click', function (e) { e.stopPropagation(); setCollapsed(true); });
  document.getElementById('op-head').addEventListener('click', function () { /* head tap target kept for future expand */ });
  fab.addEventListener('click', function () { setCollapsed(false); });

  /* ---------- main-video finder ----------
     MissAV pages carry several <video> elements (ads, previews, the real
     player). Never trust the first one and never cache the pick: score every
     element on every interaction and drive the winner. */
  function allVideos() {
    return Array.prototype.slice.call(document.querySelectorAll('video'));
  }
  function scoreVideo(v) {
    var score = 0;
    var r = { width: 0, height: 0 };
    try { r = v.getBoundingClientRect(); } catch (e) {}
    var cs = null;
    try { cs = getComputedStyle(v); } catch (e) {}
    var visible = r.width >= 200 && r.height >= 100 && (!cs || (cs.display !== 'none' && cs.visibility !== 'hidden'));
    if (visible) score += 50;
    if (r.width > 0 && r.width < 200) score -= 30; // ad-sized
    var d = v.duration;
    if (isFinite(d) && d > 0) {
      if (d > 600) score += 100; // a feature runs ~2h; ads run seconds
      else score += Math.min(20, d / 10);
    }
    try { if (v.closest('[class*="plyr"], [class*="player"], [id*="player"]')) score += 40; } catch (e) {}
    return score;
  }
  function findMainVideo() {
    var vids = allVideos();
    var best = null, bestScore = -Infinity;
    for (var i = 0; i < vids.length; i++) {
      var s = scoreVideo(vids[i]);
      if (s > bestScore) { bestScore = s; best = vids[i]; }
    }
    return best;
  }
  function resolveVideo() {
    var v = findMainVideo();
    if (v && !v._opTuBound) {
      v._opTuBound = true;
      v.addEventListener('timeupdate', onTimeUpdate);
    }
    return v;
  }

  /* ---------- panel status line (visible feedback for remote debugging) ---------- */
  var statusEl = document.getElementById('op-status');
  var statusHoldUntil = 0;
  function setStatus(text, holdMs) {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusHoldUntil = Date.now() + (holdMs || 0);
  }
  function notFoundStatus() {
    return '搵唔到主 player video（頁面有 ' + allVideos().length + ' 個 video）';
  }
  function liveStatus() {
    var v = findMainVideo();
    if (!v) return notFoundStatus();
    var n = allVideos().length;
    return 'player: 全長 ' + fmt(v.duration) + ' · 而家 ' + fmt(v.currentTime) + (n > 1 ? '（頁面有 ' + n + ' 個 video）' : '');
  }
  setInterval(function () {
    if (Date.now() < statusHoldUntil) return;
    if (panel.style.display === 'none') return; // collapsed to the FAB
    setStatus(liveStatus());
  }, 1000);

  /* ---------- playback control ---------- */
  function attemptPlay(v) {
    function playing() { setStatus('播放緊 · 而家 ' + fmt(v.currentTime) + ' / ' + fmt(v.duration), 2000); }
    function blocked() { setStatus('俾 player 擋咗自動播，㩒一下畫面', 5000); }
    var p = null;
    try { p = v.play(); } catch (e) {}
    if (p && p.then) {
      p.then(playing).catch(function () {
        // Some players need a gesture on the element itself — try one click, then play again.
        try { v.click(); } catch (e) {}
        var p2 = null;
        try { p2 = v.play(); } catch (e) {}
        if (p2 && p2.then) p2.then(playing).catch(blocked);
        else blocked();
      });
    }
  }
  function seekPlay(start, end) {
    var v = resolveVideo();
    if (!v) { setStatus(notFoundStatus(), 4000); return; }
    activeSeg = (end != null && end > start) ? { start: start, end: end } : null;
    setStatus('跳去 ' + fmt(start) + '…', 3000);
    var seeked = false;
    var onSeeked = function () {
      seeked = true;
      setStatus('而家 ' + fmt(v.currentTime) + ' / ' + fmt(v.duration), 2500);
    };
    v.addEventListener('seeked', onSeeked, { once: true });
    setTimeout(function () {
      v.removeEventListener('seeked', onSeeked);
      if (!seeked) setStatus('而家 ' + fmt(v.currentTime) + ' / ' + fmt(v.duration), 2500);
    }, 3000);
    var go = function () {
      try { v.currentTime = start; } catch (e) {}
      attemptPlay(v);
    };
    if (v.readyState >= 1) go();
    else v.addEventListener('loadedmetadata', go, { once: true });
  }

  function channelCurrent() {
    if (!channel || !channel.items || !channel.items.length) return null;
    return channel.items[channel.idx] || null;
  }

  function renderChannel() {
    var box = document.getElementById('op-chanbox');
    if (channelDone) {
      box.innerHTML = '<div class="op-chan"><b>Channel 完咗</b> — ' + esc(channel ? channel.tag : '') + ' 播完晒。</div>';
      return;
    }
    if (!channel) { box.innerHTML = ''; return; }
    if (channel.pendingBuild || !channel.items) {
      box.innerHTML = '<div class="op-chan">Channel: ' + esc(channel.tag) + ' — 緊建緊播放清單…</div>';
      return;
    }
    var cur = channelCurrent();
    box.innerHTML =
      '<div class="op-chan"><b>Channel: ' + esc(channel.tag) + '</b> — 第 ' + (channel.idx + 1) + '/' + channel.items.length + ' 段' +
      (cur ? '（' + esc(cur.code) + ' ' + fmt(cur.start) + '–' + fmt(cur.end) + '）' : '') +
      '<div class="op-row"><button class="op-btn primary" id="op-next" type="button">下一段</button>' +
      '<button class="op-btn" id="op-stop" type="button">停</button></div></div>';
    document.getElementById('op-next').addEventListener('click', function () { advanceChannel(); });
    document.getElementById('op-stop').addEventListener('click', function () {
      channel = null; saveChannel(null); activeSeg = null;
      var v = resolveVideo(); if (v) v.pause();
      renderChannel();
    });
  }

  function startChannelItem() {
    var cur = channelCurrent();
    if (!cur) { channelDone = true; channel = null; saveChannel(null); renderChannel(); return; }
    renderChannel();
    if (cur.code !== code) {
      saveChannel(channel);
      location.href = titleUrlFor(cur.code);
      return;
    }
    seekPlay(cur.start, cur.end);
  }

  function advanceChannel() {
    if (!channel || !channel.items) return;
    channel.idx += 1;
    if (channel.idx >= channel.items.length) {
      channelDone = true; channel = null; saveChannel(null);
      var v = resolveVideo(); if (v) v.pause();
      renderChannel();
      return;
    }
    saveChannel(channel);
    startChannelItem();
  }

  function onTimeUpdate() {
    var v = resolveVideo(); // re-resolve every tick — the page may swap the element under us
    if (!v) return;
    if (channel && channel.items) {
      var cur = channelCurrent();
      if (cur && cur.code === code && v.currentTime >= cur.end) { advanceChannel(); return; }
      return; // channel mode: single-segment cut does not apply
    }
    if (activeSeg && v.currentTime >= activeSeg.end) {
      v.pause();
      activeSeg = null;
      renderSegs();
    }
  }

  /* ---------- segment lists ---------- */
  function segLabel(s) {
    var tags = (s.acts && s.acts.length) ? s.acts.join('、') : (s.tag || '片段');
    return tags;
  }
  function renderSegs() {
    var box = document.getElementById('op-segs');
    if (!catSegs.length) {
      box.innerHTML = '<div class="op-msg">OpenPorn 目錄暫時未有呢套片嘅段 — 用下面工具標第一段。</div>';
    } else {
      box.innerHTML = '';
      catSegs.forEach(function (s) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'op-seg' + (activeSeg && activeSeg.start === s.start_sec ? ' active' : '');
        b.innerHTML = '<span class="tag">' + esc(segLabel(s)) + '</span>' +
          (s.source === 'demo' ? '<span class="demo">DEMO 未驗證</span>' : '') +
          '<span class="tm">' + fmt(s.start_sec) + '–' + fmt(s.end_sec) + '</span>';
        b.addEventListener('click', function () {
          channel = null; saveChannel(null); channelDone = false; renderChannel();
          seekPlay(s.start_sec, s.end_sec);
          renderSegs();
        });
        box.appendChild(b);
      });
    }
    renderMine();
  }
  function renderMine() {
    var box = document.getElementById('op-mine');
    var mine = loadMine(code);
    if (!mine.length) { box.innerHTML = ''; return; }
    box.innerHTML = '<div class="op-sec">我標嘅段</div>';
    mine.forEach(function (s, i) {
      var row = document.createElement('div');
      row.className = 'op-seg';
      row.innerHTML = '<span class="tag">' + esc(s.tag || '片段') + '</span><span class="mine">我標的</span>' +
        '<span class="tm">' + fmt(s.start) + '–' + fmt(s.end) + '</span>';
      var play = document.createElement('button');
      play.type = 'button'; play.className = 'op-btn'; play.textContent = '播';
      play.addEventListener('click', function () {
        channel = null; saveChannel(null); channelDone = false; renderChannel();
        seekPlay(s.start, s.end);
      });
      var del = document.createElement('button');
      del.type = 'button'; del.className = 'op-del'; del.textContent = '✕'; del.title = '刪除';
      del.addEventListener('click', function () {
        var m = loadMine(code); m.splice(i, 1); saveMine(code, m); renderMine();
      });
      row.appendChild(play); row.appendChild(del);
      box.appendChild(row);
    });
  }

  /* ---------- tagging tool ---------- */
  var tagStart = null, tagEnd = null;
  document.getElementById('op-setstart').addEventListener('click', function () {
    var v = resolveVideo();
    if (!v) { setStatus(notFoundStatus(), 4000); return; }
    tagStart = Math.floor(v.currentTime);
    document.getElementById('op-startval').textContent = fmt(tagStart);
    setStatus('開始設喺 ' + fmt(tagStart), 2500);
  });
  document.getElementById('op-setend').addEventListener('click', function () {
    var v = resolveVideo();
    if (!v) { setStatus(notFoundStatus(), 4000); return; }
    tagEnd = Math.floor(v.currentTime);
    document.getElementById('op-endval').textContent = fmt(tagEnd);
    setStatus('結束設喺 ' + fmt(tagEnd), 2500);
  });
  document.getElementById('op-save').addEventListener('click', function () {
    var msg = document.getElementById('op-tagmsg');
    var tag = document.getElementById('op-taginput').value.trim();
    if (tagStart == null || tagEnd == null || tagEnd <= tagStart) { msg.textContent = '先設好開始同結束（結束要大過開始）。'; return; }
    if (!tag) { msg.textContent = '入返個動作 tag 先。'; return; }
    var mine = loadMine(code);
    mine.push({ start: tagStart, end: tagEnd, tag: tag, source: 'human' });
    saveMine(code, mine);
    msg.textContent = '已儲存 — ' + tag + ' ' + fmt(tagStart) + '–' + fmt(tagEnd);
    renderMine();
  });

  /* ---------- boot: wait for a main video, then apply any hash intent ---------- */
  (function bootWait() {
    var tries = 0;
    var iv = setInterval(function () {
      var v = resolveVideo();
      if (v) {
        clearInterval(iv);
        renderChannel();
        if (intentSeek) {
          seekPlay(intentSeek.start, intentSeek.end);
          intentSeek = null;
        }
      } else if (++tries > 60) {
        clearInterval(iv); // ~30s: give up waiting; clicks still resolve on demand
      }
    }, 500);
  })();

  fetchCatalog().then(function (data) {
    catalog = data;
    var vids = (data && data.videos) || [];
    var known = vids.some(function (x) { return String(x.code).toUpperCase() === code; });
    catSegs = ((data && data.segments) || []).filter(function (s) {
      return String(s.video_code).toUpperCase() === code;
    });
    if (!known && !catSegs.length) {
      document.getElementById('op-segs').innerHTML =
        '<div class="op-msg">OpenPorn 目錄未有呢套片（' + esc(code) + '）— 你仍然可以用下面工具標段，存喺呢部裝置。</div>';
    }
    renderSegs();

    /* channel queue build (from #op-channel= intent) */
    if (channel && channel.pendingBuild) {
      var tag = channel.tag;
      var items = ((data && data.segments) || []).filter(function (s) {
        return (s.acts || []).indexOf(tag) >= 0 || (s.attributes || []).indexOf(tag) >= 0;
      }).map(function (s) {
        return { code: String(s.video_code).toUpperCase(), start: s.start_sec, end: s.end_sec };
      });
      if (!items.length) {
        channel = null; saveChannel(null);
        document.getElementById('op-chanbox').innerHTML =
          '<div class="op-chan">Channel: ' + esc(tag) + ' — 目錄暫時冇呢個 tag 嘅段。</div>';
        return;
      }
      channel = { tag: tag, items: items, idx: 0 };
      saveChannel(channel);
      startChannelItem();
    } else if (channel && channel.items) {
      /* resumed queue after navigation */
      var cur = channelCurrent();
      if (cur && cur.code === code) startChannelItem();
      else renderChannel();
    }
  }).catch(function () {
    document.getElementById('op-segs').innerHTML =
      '<div class="op-msg">攞唔到 OpenPorn 目錄（網絡問題）— 標段工具照用得，段會存喺呢部裝置。</div>';
    renderMine();
  });

  renderChannel();
})();
