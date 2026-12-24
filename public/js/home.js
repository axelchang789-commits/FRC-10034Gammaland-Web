/* home.js：首頁的贊助夥伴牆與最新公告（資料來自 content.js：後台 API，退回 data.js）。文字一律用 textContent，不用 innerHTML。 */
(function () {
  'use strict';
  var doc = document;
  var GL = window.GLContent;
  function getData() { return (GL && GL.data) || (window.getGammalandData && window.getGammalandData()) || window.GammalandDefaultData || {}; }
  function el(tag, cls, text) { var n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }

  /* ---------- 贊助夥伴 ---------- */
  function sponsorCard(s) {
    var link = !!s.url;
    var box = el(link ? 'a' : 'div', 'glass hs-card');
    if (link) { box.href = s.url; box.target = '_blank'; box.rel = 'noopener noreferrer'; box.setAttribute('aria-label', s.name + '（另開新分頁）'); }
    var plate = el('span', 'hs-plate');
    if (s.logo) { var im = el('img'); im.src = s.logo; im.alt = s.name; im.loading = 'lazy'; im.decoding = 'async'; plate.appendChild(im); }
    else plate.textContent = s.name;
    box.appendChild(plate);
    box.appendChild(el('span', 'hs-name', s.name));
    return box;
  }

  var top = doc.getElementById('hs-top');
  var more = doc.getElementById('hs-more'), grid = doc.getElementById('hs-more-grid');
  var btn = doc.getElementById('hs-toggle'), note = doc.getElementById('hs-note');
  var spSig = null, btnBound = false;
  function renderSponsors() {
    if (!top) return;
    var all = (getData().sponsors || []).filter(function (s) { return s && s.name; });
    var sig = JSON.stringify(all);
    if (sig === spSig) return;              // 內容沒變就不重畫，避免閃爍
    spSig = sig;
    top.textContent = '';
    if (grid) grid.textContent = '';
    if (!all.length) {
      for (var i = 0; i < 5; i++) {
        var ph = el('div', 'hs-card hs-ph'); ph.appendChild(el('span', 'hs-plate', '【待隊伍提供】贊助商 Logo'));
        top.appendChild(ph);
      }
      if (note) note.hidden = false;
      if (btn) btn.hidden = true;
      return;
    }
    if (note) note.hidden = true;
    all.slice(0, 5).forEach(function (s) { top.appendChild(sponsorCard(s)); });
    var rest = all.slice(5);
    if (rest.length && grid && btn) {
      rest.forEach(function (s) { grid.appendChild(sponsorCard(s)); });
      btn.hidden = false;
      if (!btnBound) {
        btnBound = true;
        btn.addEventListener('click', function () {
          var open = btn.getAttribute('aria-expanded') !== 'true';
          btn.setAttribute('aria-expanded', open ? 'true' : 'false');
          btn.textContent = open ? '收合贊助夥伴' : '展開更多贊助夥伴';
          more.classList.toggle('open', open);
          if (open) more.removeAttribute('inert'); else more.setAttribute('inert', '');
        });
      }
    } else if (btn) btn.hidden = true;
  }

  /* ---------- 最新公告 ---------- */
  var box = doc.getElementById('hn-list'), nSig = null;
  function renderNews() {
    if (!box) return;
    var news = (getData().news || []).slice(0, 3);   // 順序由 API（置頂優先、日期新到舊）決定
    var sig = JSON.stringify(news);
    if (sig === nSig) return;
    nSig = sig;
    box.textContent = '';
    if (!news.length) box.appendChild(el('p', 'glass pad', '目前還沒有公告，有新消息時會第一時間貼在這裡。'));
    news.forEach(function (n) {
      var d = el('details', 'acc news-card reveal in'), s = el('summary');
      s.appendChild(el('span', 'chip date', n.date));
      s.appendChild(el('strong', 'news-title', n.title));
      if (n.summary) s.appendChild(el('span', 'news-sum', n.summary));
      if (n.content) s.appendChild(el('span', 'news-more', '閱讀全文'));
      d.appendChild(s);
      if (n.content) {
        var b = el('div', 'acc-body');
        String(n.content).split(/\n+/).forEach(function (t) { if (t.trim()) b.appendChild(el('p', null, t)); });
        d.appendChild(b);
      }
      box.appendChild(d);
    });
  }

  function renderAll() { renderSponsors(); renderNews(); }
  if (GL && GL.ready) { GL.ready.then(renderAll); doc.addEventListener('gl:content', renderAll); } else renderAll();
})();
