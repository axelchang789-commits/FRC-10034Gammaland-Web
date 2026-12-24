/* photos.js：關於我們頁的「活動照片」（輪播＋照片牆＋燈箱 #lightbox2）
   資料來源：content.js（後台 API 的照片，退回 data.js 的 gallery）；內容更新事件 gl:content 會重畫。只在頁面有 #photos 時動作。 */
(function () {
  'use strict';
  var sec = document.getElementById('photos');
  if (!sec) return;
  var GL = window.GLContent;
  function getData() { return (GL && GL.data) || window.GammalandDefaultData || {}; }
  var CAT = { competition: '比賽', outreach: '推廣活動', build: '製作過程', team: '團隊生活' };
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var NS = 'http://www.w3.org/2000/svg';
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  function icon(id) {
    var s = document.createElementNS(NS, 'svg'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false');
    var u = document.createElementNS(NS, 'use'); u.setAttribute('href', '#i-' + id); s.appendChild(u); return s;
  }
  function altOf(p) { return p.title + (p.description ? '：' + p.description : ''); }

  /* ---------- 資料：真照片 + 占位補到 6 張 ---------- */
  var phCats = ['outreach', 'competition', 'team', 'build', 'outreach', 'competition'];
  var heights = [220, 300, 190, 260, 240, 200];
  var all = [], sig = null;
  function loadAll() {
    var real = (getData().gallery || []).filter(function (p) { return p && p.url; });
    all = real.slice();
    for (var i = 0; all.length < 6; i++) all.push({ ph: true, category: phCats[i % 6], h: heights[i % 6] });
    return JSON.stringify(real);
  }

  /* ---------- 燈箱 ---------- */
  var lb = $('#lightbox2'), lbImg = $('#lb2-img'), lbT = $('#lb2-title'), lbD = $('#lb2-desc'), lbC = $('#lb2-count');
  var lbList = [], lbIdx = 0, lastOpener = null, closing = false;
  function lbShow(i) {
    if (!lbList.length) return;
    lbIdx = (i + lbList.length) % lbList.length;
    var p = lbList[lbIdx];
    lbImg.src = p.url; lbImg.alt = altOf(p);
    lbT.textContent = p.title || ''; lbD.textContent = p.description || '';
    lbC.textContent = (lbIdx + 1) + ' / ' + lbList.length;
    var multi = lbList.length > 1; $('#lb2-prev').hidden = !multi; $('#lb2-next').hidden = !multi;
  }
  function lbOpen(list, i, opener) {
    if (!lb || typeof lb.showModal !== 'function') return;
    lbList = list; lastOpener = opener; lbShow(i); lb.showModal(); $('#lb2-close').focus();
  }
  function lbClose() {
    if (closing || !lb.open) return;
    if (reduce) { lb.close(); return; }
    closing = true; lb.classList.add('closing');
    setTimeout(function () { lb.classList.remove('closing'); closing = false; lb.close(); }, 160);
  }
  if (lb) {
    lb.addEventListener('cancel', function (e) { e.preventDefault(); lbClose(); });
    $('#lb2-close').addEventListener('click', lbClose);
    $('#lb2-prev').addEventListener('click', function () { lbShow(lbIdx - 1); });
    $('#lb2-next').addEventListener('click', function () { lbShow(lbIdx + 1); });
    lb.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') lbShow(lbIdx - 1); else if (e.key === 'ArrowRight') lbShow(lbIdx + 1);
    });
    lb.addEventListener('click', function (e) { if (e.target === lb) lbClose(); });
    lb.addEventListener('close', function () { if (lastOpener && lastOpener.focus) lastOpener.focus(); });
  }

  /* ---------- 輪播 ---------- */
  var car = $('#photo-carousel'), carBuild = null;
  if (car) {
    var track = $('.pc-track', car), dots = $('.pc-dots', car), toggle = $('.pc-toggle', car), live = $('.pc-live', car);
    var slides = [], cur = 0, timer = null, userPaused = reduce, hover = false;
    var buildSlides = function () {
    var realList = all.filter(function (p) { return !p.ph; });
    track.textContent = ''; dots.textContent = ''; slides = [];
    all.forEach(function (p, n) {
      var s = el('div', 'pc-slide'); s.setAttribute('role', 'group'); s.setAttribute('aria-roledescription', '投影片'); s.setAttribute('aria-label', (n + 1) + ' / ' + all.length);
      if (p.ph) {
        s.classList.add('photo-ph');
        s.appendChild(icon('image')); s.appendChild(el('span', null, '【待隊伍提供】活動照片')); s.appendChild(el('span', 'tag', CAT[p.category] || ''));
      } else {
        var b = el('button', 'pc-open'); b.type = 'button'; b.setAttribute('aria-label', '放大檢視：' + p.title);
        var im = el('img'); im.src = p.url; im.alt = altOf(p); im.decoding = 'async'; if (n > 0) im.loading = 'lazy';
        b.appendChild(im); b.appendChild(el('span', 'cap', p.title));
        b.addEventListener('click', function () { lbOpen(realList, realList.indexOf(p), b); });
        s.appendChild(b);
      }
      track.appendChild(s); slides.push(s);
      var d = el('button', 'pc-dot'); d.type = 'button'; d.setAttribute('aria-label', '第 ' + (n + 1) + ' 張');
      d.addEventListener('click', function () { go(n, true); });
      dots.appendChild(d);
    });
    };
    function go(n, byUser) {
      cur = (n + slides.length) % slides.length;
      track.style.transform = 'translateX(' + (-100 * cur) + '%)';
      slides.forEach(function (s, k) { if (k === cur) s.removeAttribute('inert'); else s.setAttribute('inert', ''); s.setAttribute('aria-hidden', k === cur ? 'false' : 'true'); });
      $$('.pc-dot', dots).forEach(function (d, k) { if (k === cur) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); });
      if (byUser) restart();
    }
    function stop() { if (timer) { clearInterval(timer); timer = null; } }
    function restart() { stop(); if (!userPaused && !hover && slides.length > 1) timer = setInterval(function () { go(cur + 1); }, 5000); live.setAttribute('aria-live', timer ? 'off' : 'polite'); }
    function setToggle() {
      toggle.setAttribute('aria-label', userPaused ? '開始自動輪播' : '暫停自動輪播');
      toggle.setAttribute('aria-pressed', userPaused ? 'true' : 'false');
      toggle.classList.toggle('paused', userPaused);
    }
    $('.pc-prev', car).addEventListener('click', function () { go(cur - 1, true); });
    $('.pc-next', car).addEventListener('click', function () { go(cur + 1, true); });
    toggle.addEventListener('click', function () { userPaused = !userPaused; setToggle(); restart(); });
    car.addEventListener('mouseenter', function () { hover = true; stop(); });
    car.addEventListener('mouseleave', function () { hover = false; restart(); });
    car.addEventListener('focusin', stop);
    car.addEventListener('focusout', function () { restart(); });
    car.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { go(cur - 1, true); } else if (e.key === 'ArrowRight') { go(cur + 1, true); }
    });
    // 滑動
    var sx = null, sy = 0;
    car.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; stop(); }, { passive: true });
    car.addEventListener('touchend', function (e) {
      if (sx == null) return; var dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) go(cur + (dx < 0 ? 1 : -1), true); else restart();
    }, { passive: true });
    document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else restart(); });
    var rebuildCar = function () { buildSlides(); go(Math.min(cur, slides.length - 1)); restart(); };
    carBuild = rebuildCar;
    setToggle();   // 投影片由 refresh() 在資料就緒後建立
  }

  /* ---------- 照片牆 + 篩選 ---------- */
  var wallRender = null;
  var wall = $('#photo-wall'), status = $('#photo-status');
  if (wall) {
    var filt = 'all';

    var render = function () {
      wall.textContent = '';
      var shown = all.filter(function (p) { return filt === 'all' || p.category === filt; });
      var list = shown.filter(function (p) { return !p.ph; });
      shown.forEach(function (p, n) {
        var cls = 'pw-item' + (n % 5 === 0 ? ' tall' : n % 5 === 3 ? ' wide' : '');
        if (p.ph) {
          var c = el('div', 'photo-ph ' + cls); c.appendChild(icon('image'));
          c.appendChild(el('span', null, '【待隊伍提供】活動照片')); c.appendChild(el('span', 'tag', CAT[p.category] || ''));
          wall.appendChild(c);
        } else {
          var b = el('button', 'photo ' + cls); b.type = 'button'; b.setAttribute('aria-label', '放大檢視：' + p.title);
          var im = el('img'); im.src = p.url; im.alt = altOf(p); im.loading = 'lazy'; im.decoding = 'async';
          b.appendChild(im); b.appendChild(el('span', 'cap', p.title));
          b.addEventListener('click', function () { lbOpen(list, list.indexOf(p), b); });
          wall.appendChild(b);
        }
      });
      if (!shown.length) wall.appendChild(el('p', 'panel pad', '這個分類目前還沒有照片。'));
      if (status) status.textContent = '顯示「' + (CAT[filt] || '全部') + '」，共 ' + shown.length + ' 張（含待補占位）';
    };
    wallRender = render;
    $$('#photo-filters [data-filter]').forEach(function (b) {
      b.addEventListener('click', function () {
        filt = b.getAttribute('data-filter');
        $$('#photo-filters [data-filter]').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        render();
      });
    });
    // 照片牆由 refresh() 在資料就緒後畫
  }

  /* ---------- 資料就緒與更新 ---------- */
  function refresh() {
    var n = loadAll();
    if (n === sig) return;                 // 照片沒變就不重畫，避免閃爍
    sig = n;
    if (carBuild) carBuild();
    if (wallRender) wallRender();
  }
  // 第一次：content.js 就緒後畫（沒有 content.js 就直接用 data.js）
  if (GL && GL.ready) {
    GL.ready.then(function () { refresh(); });
    document.addEventListener('gl:content', refresh);
  } else refresh();
})();
