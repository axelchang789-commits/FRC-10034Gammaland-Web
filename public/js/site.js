/* ==========================================================================
   site.js：全站共用（導覽列、淺深色切換、捲動入場、數字計數、漣漪、複製帳號、
   以及把 data.js 的內容畫到頁面上：公告、贊助商牆、機器人規格、相簿與燈箱）
   不用任何框架。所有資料文字都用 textContent 寫入，不用 innerHTML，避免被塞進奇怪的內容。
   ========================================================================== */
(function () {
  'use strict';

  var doc = document, root = doc.documentElement;
  var mq = function (q) { try { return !!(window.matchMedia && window.matchMedia(q).matches); } catch (e) { return false; } };
  var reduce = mq('(prefers-reduced-motion: reduce)');
  var DATA = (window.getGammalandData && window.getGammalandData()) || window.GammalandDefaultData || {};
  var page = doc.body.getAttribute('data-page');

  // 小工具：建立元素
  function el(tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function icon(name) {
    var ns = 'http://www.w3.org/2000/svg';
    var s = doc.createElementNS(ns, 'svg');
    s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false');
    var u = doc.createElementNS(ns, 'use'); u.setAttribute('href', '#i-' + name);
    s.appendChild(u); return s;
  }
  function $(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }

  /* ---------- 低階裝置：關掉模糊（加 .lite，glass.css 會改用實色） ---------- */
  if ((navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2)) {
    root.classList.add('lite');
  }

  /* ---------- 淺色／深色切換 ---------- */
  var themeBtn = $('#theme-toggle');
  function syncThemeBtn() {
    if (themeBtn) themeBtn.setAttribute('aria-pressed', root.getAttribute('data-theme') === 'dark' ? 'true' : 'false');
  }
  syncThemeBtn();
  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try { localStorage.setItem('gl-theme', next); } catch (e) { /* 無痕模式存不了也沒關係 */ }
      syncThemeBtn();
    });
  }
  // 沒有手動選過的話，跟著系統設定變化
  if (window.matchMedia) {
    var dm = window.matchMedia('(prefers-color-scheme: dark)');
    var onDm = function (e) {
      var saved = null; try { saved = localStorage.getItem('gl-theme'); } catch (x) { /* ignore */ }
      if (saved !== 'light' && saved !== 'dark') { root.setAttribute('data-theme', e.matches ? 'dark' : 'light'); syncThemeBtn(); }
    };
    if (dm.addEventListener) dm.addEventListener('change', onDm);
  }

  /* ---------- 導覽列：捲動縮小、手機選單開關 ---------- */
  var header = $('#site-header'), toggle = $('#nav-toggle'), panel = $('#nav-panel');
  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(function () {
      if (header) header.classList.toggle('is-scrolled', window.scrollY > 24);
      ticking = false;
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  function setMenu(open) {
    if (!header || !toggle) return;
    header.classList.toggle('is-open', open);
    doc.body.classList.toggle('menu-open', open);
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.setAttribute('aria-label', open ? '關閉選單' : '開啟選單');
    // 選單打開時，背後的主要內容不能被 Tab 到
    $$('main, .site-footer').forEach(function (n) { if ('inert' in n) n.inert = open; });
  }
  if (toggle) {
    toggle.addEventListener('click', function () {
      var open = toggle.getAttribute('aria-expanded') !== 'true';
      setMenu(open);
      if (open && panel) { var first = $('a', panel); if (first) window.setTimeout(function () { first.focus({ preventScroll: true }); }, 60); }
    });
    doc.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') { setMenu(false); toggle.focus(); }
    });
    if (panel) panel.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a')) setMenu(false); });
    window.addEventListener('resize', function () { if (window.innerWidth >= 960) setMenu(false); });
  }

  /* ---------- 捲動入場（只動 transform／opacity，樣式在 glass.css） ---------- */
  var reveals = $$('.reveal');
  if (reduce || !('IntersectionObserver' in window)) {
    reveals.forEach(function (n) { n.classList.add('in'); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.05 });
    reveals.forEach(function (n) { io.observe(n); });
  }

  /* ---------- 數字計數動畫 ---------- */
  var counters = $$('[data-count]');
  function runCount(n) {
    var end = parseInt(n.getAttribute('data-count'), 10), suf = n.getAttribute('data-suffix') || '';
    if (isNaN(end)) return;
    var dur = 1100, t0 = null;
    function step(t) {
      if (t0 === null) t0 = t;
      var p = Math.min((t - t0) / dur, 1), e = 1 - Math.pow(1 - p, 3);
      n.textContent = Math.round(end * e) + (p === 1 ? suf : '');
      if (p < 1) window.requestAnimationFrame(step);
    }
    n.textContent = '0';
    window.requestAnimationFrame(step);
  }
  if (!reduce && 'IntersectionObserver' in window) {
    var cio = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { runCount(en.target); cio.unobserve(en.target); } });
    }, { threshold: 0.6 });
    counters.forEach(function (n) { cio.observe(n); });
  } // 減少動態：保留 HTML 裡寫好的最終數字

  /* ---------- 按鈕水面漣漪 ---------- */
  doc.addEventListener('pointerdown', function (e) {
    if (reduce) return;
    var b = e.target.closest ? e.target.closest('.btn') : null;
    if (!b || b.disabled) return;
    var r = b.getBoundingClientRect(), s = el('span', 'rp');
    s.style.left = (e.clientX - r.left) + 'px'; s.style.top = (e.clientY - r.top) + 'px';
    s.setAttribute('aria-hidden', 'true');
    b.appendChild(s);
    s.addEventListener('animationend', function () { if (s.parentNode) s.parentNode.removeChild(s); });
  });

  /* ---------- 社群連結（來自 data.js） ---------- */
  var social = (DATA.teamInfo && DATA.teamInfo.socialLinks) || {};
  $$('[data-social]').forEach(function (a) {
    var k = a.getAttribute('data-social'), v = social[k];
    if (!v || v === '#') return;
    if (k === 'email') { a.setAttribute('href', 'mailto:' + v); if (a.hasAttribute('data-text')) a.textContent = v; }
    else a.setAttribute('href', v);
  });

  /* ---------- 公告（首頁） ---------- */
  var newsBox = $('#news-list');
  if (newsBox) {
    var list = (DATA.news || []).slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); }).slice(0, 3);
    newsBox.textContent = '';
    if (!list.length) newsBox.appendChild(el('p', 'panel pad', '目前沒有公告，之後會在這裡更新。'));
    list.forEach(function (n, i) {
      var d = el('details', 'acc news-card reveal in'), s = el('summary');
      s.appendChild(el('span', 'chip date', n.date));
      s.appendChild(el('strong', 'news-title', n.title));
      if (n.summary) s.appendChild(el('span', 'news-sum', n.summary));
      d.appendChild(s);
      if (n.content) { var b = el('div', 'acc-body'); b.appendChild(el('p', null, n.content)); d.appendChild(b); }
      newsBox.appendChild(d);
    });
  }

  /* ---------- 贊助商牆（沒有贊助商時顯示邀請卡） ---------- */
  var wall = $('#sponsor-wall');
  if (wall) {
    var sp = DATA.sponsors || [];
    wall.textContent = '';
    if (sp.length) {
      var g = el('div', 'grid logo-wall');
      sp.forEach(function (s) {
        var box = s.url ? el('a') : el('div', 'sp');
        if (s.url) { box.href = s.url; box.target = '_blank'; box.rel = 'noopener noreferrer'; box.setAttribute('aria-label', s.name + '（另開新分頁）'); }
        if (s.logo) { var im = el('img'); im.src = s.logo; im.alt = s.name; im.loading = 'lazy'; box.appendChild(im); }
        else box.appendChild(el('strong', null, s.name));
        g.appendChild(box);
      });
      wall.appendChild(g);
    } else {
      var card = el('div', 'glass invite');
      var txt = el('div');
      txt.appendChild(el('h3', null, '歡迎成為我們的夥伴'));
      txt.appendChild(el('p', null, '你的 Logo 可以出現在這裡，和 Gammaland 一起把機器人推上賽場。'));
      var a = el('a', 'btn btn-primary btn-lg'); a.textContent = '成為贊助夥伴';
      a.href = page === 'sponsors' ? '#inquiry' : 'sponsors.html';
      a.appendChild(icon('arrow'));
      card.appendChild(txt); card.appendChild(a); wall.appendChild(card);
    }
  }

  /* ---------- 機器人規格 ---------- */
  var specBody = $('#spec-body');
  var robot = DATA.robotSpecs || {};
  if (specBody) {
    specBody.textContent = '';
    (robot.details || []).forEach(function (r) {
      var tr = el('tr'), th = el('th', null, r.label); th.scope = 'row';
      tr.appendChild(th); tr.appendChild(el('td', null, r.value)); specBody.appendChild(tr);
    });
    var rd = $('#robot-desc'); if (rd && robot.description) rd.textContent = robot.description;
  }
  var tease = $('#teaser-specs');
  if (tease) {
    (robot.details || []).slice(0, 4).forEach(function (r) {
      var row = el('div'); row.appendChild(el('dt', 'hint', r.label.split(' (')[0]));
      var dd = el('dd', null, r.value); dd.style.margin = '0'; dd.style.fontWeight = '700';
      row.appendChild(dd); tease.appendChild(row);
    });
  }

  /* ---------- 贊助等級按鈕：點了就把下方表單的「意向等級」選好 ---------- */
  $$('[data-tier]').forEach(function (a) {
    a.addEventListener('click', function () {
      var sel = $('#s-tier'); if (sel) sel.value = a.getAttribute('data-tier');
    });
  });
  // 聯絡頁：?category=join 預選類別
  var qs = new URLSearchParams(window.location.search), cat = qs.get('category'), cs = $('#c-cat');
  if (cs && cat && $('option[value="' + cat.replace(/[^a-z]/g, '') + '"]', cs)) cs.value = cat.replace(/[^a-z]/g, '');

  /* ---------- 複製捐款帳號 ---------- */
  var copyBtn = $('#copy-btn');
  if (copyBtn) {
    var ok = $('#copy-ok'), timer = 0;
    var say = function (t) { ok.textContent = t; window.clearTimeout(timer); timer = window.setTimeout(function () { ok.textContent = ''; }, 2000); };
    copyBtn.addEventListener('click', function () {
      var src = doc.getElementById(copyBtn.getAttribute('data-target')), txt = src ? src.textContent.trim() : '';
      if (!txt || txt.indexOf('待確認') !== -1) { say('帳號還沒有提供，暫時不能複製'); return; }
      var done = function () { say('已複製 ✓'); };
      var fallback = function () {
        var t = el('textarea'); t.value = txt; t.style.position = 'fixed'; t.style.opacity = '0'; doc.body.appendChild(t); t.select();
        try { doc.execCommand('copy'); done(); } catch (e) { say('複製失敗，請手動選取帳號'); }
        doc.body.removeChild(t);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, fallback); else fallback();
    });
  }

  /* ---------- 相簿：篩選＋瀑布流＋燈箱 ---------- */
  var grid = $('#gal-grid');
  if (grid) {
    var CAT = { competition: '比賽', outreach: '推廣活動', build: '製作過程', team: '團隊生活' };
    var real = (DATA.gallery || []).filter(function (p) { return p && p.url; });
    // 照片不夠時用佔位卡補到 6 張（會明確標示待提供）
    var phCats = ['outreach', 'competition', 'team', 'build', 'outreach', 'competition'];
    var holders = [];
    for (var i = 0; real.length + holders.length < 6; i++) holders.push({ ph: true, category: phCats[i % phCats.length], h: [220, 280, 190, 250, 210, 270][i % 6] });
    var all = real.concat(holders);
    var filt = 'all', current = [], lastOpener = null, idx = 0;
    var status = $('#gal-status');

    var lb = $('#lightbox'), lbImg = $('#lb-img'), lbT = $('#lb-title'), lbD = $('#lb-desc'), lbC = $('#lb-count');
    function show(i) {
      if (!current.length) return;
      idx = (i + current.length) % current.length;
      var p = current[idx];
      lbImg.src = p.url; lbImg.alt = p.title + (p.description ? '：' + p.description : '');
      lbT.textContent = p.title || ''; lbD.textContent = p.description || '';
      lbC.textContent = (idx + 1) + ' / ' + current.length;
      var multi = current.length > 1;
      $('#lb-prev').hidden = !multi; $('#lb-next').hidden = !multi;
    }
    function openLb(i, opener) {
      if (!lb || typeof lb.showModal !== 'function') return;
      lastOpener = opener; show(i); lb.showModal(); root.classList.add('lb-open'); $('#lb-close').focus();
    }
    if (lb) {
      $('#lb-close').addEventListener('click', function () { lb.close(); });
      $('#lb-prev').addEventListener('click', function () { show(idx - 1); });
      $('#lb-next').addEventListener('click', function () { show(idx + 1); });
      lb.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowLeft') { show(idx - 1); } else if (e.key === 'ArrowRight') { show(idx + 1); }
      });
      lb.addEventListener('click', function (e) { if (e.target === lb) lb.close(); });
      lb.addEventListener('close', function () { root.classList.remove('lb-open'); if (lastOpener && lastOpener.focus) lastOpener.focus(); });
    }

    function render() {
      grid.textContent = '';
      current = [];
      var shown = all.filter(function (p) { return filt === 'all' || p.category === filt; });
      shown.forEach(function (p) {
        if (p.ph) {
          var c = el('div', 'photo-ph photo-card'); c.style.setProperty('--h', p.h + 'px');
          c.appendChild(icon('image'));
          c.appendChild(el('span', null, '【待隊伍提供】活動照片'));
          c.appendChild(el('span', 'tag', CAT[p.category] || ''));
          grid.appendChild(c);
        } else {
          var k = current.length; current.push(p);
          var b = el('button', 'photo'); b.type = 'button';
          b.setAttribute('aria-label', '放大檢視：' + p.title);
          var im = el('img'); im.src = p.url; im.alt = p.title + (p.description ? '：' + p.description : ''); im.loading = 'lazy'; im.decoding = 'async';
          b.appendChild(im); b.appendChild(el('span', 'cap', p.title));
          b.addEventListener('click', (function (n, btn) { return function () { openLb(n, btn); }; })(k, b));
          grid.appendChild(b);
        }
      });
      if (!shown.length) grid.appendChild(el('p', 'panel pad', '這個分類目前還沒有照片。'));
      if (status) status.textContent = '顯示 ' + (CAT[filt] || '全部') + '，共 ' + shown.length + ' 張（含待補佔位卡）';
    }
    $$('#gal-filters [data-filter]').forEach(function (b) {
      b.addEventListener('click', function () {
        filt = b.getAttribute('data-filter');
        $$('#gal-filters [data-filter]').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        render();
      });
    });
    render();
  }
})();
