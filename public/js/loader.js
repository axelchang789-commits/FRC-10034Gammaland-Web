/* 換頁載入動畫（放在 <head>，不用等頁面載完就能運作）
   做法：
   1. 按下站內連結 → 馬上放行換頁，不延遲；若 0.4 秒後還沒換成（網速慢）才加上 html.gl-leaving 顯示動畫。
   2. 換頁後的新頁面一開始就加上 html.gl-arriving 蓋住畫面，載入完成後淡出。
   3. 滑鼠移上去／手指按下時先預先載入下一頁，換頁更快。 */
(function () {
  var root = document.documentElement, KEY = 'gl-nav';

  /* 企鵝（向右走）：color = 身體顏色。全部是向量圖，透明背景、任何尺寸都清楚。
     class：pg-sway 身體左右搖、pg-fa／pg-fb 兩隻腳輪流、pg-fl 翅膀擺動（wave 版本會揮手） */
  window.GLPeng = function (body, extra) {
    return '<svg class="pg ' + (extra || '') + '" viewBox="0 0 60 72" aria-hidden="true" focusable="false">' +
      '<g class="pg-sway"><ellipse class="pg-fb" cx="38" cy="66" rx="8" ry="3.4" fill="#ff9b00"/><ellipse class="pg-fa" cx="22" cy="66" rx="8" ry="3.4" fill="#ff9b00"/>' +
      '<ellipse cx="30" cy="36" rx="19" ry="27" fill="' + body + '"/><ellipse cx="33" cy="43" rx="11.5" ry="18" fill="#f4fafd"/>' +
      '<g class="pg-fl"><ellipse cx="13" cy="40" rx="4.5" ry="12" fill="' + body + '" transform="rotate(14 13 30)"/></g>' +
      '<ellipse cx="38" cy="22" rx="3.2" ry="3.6" fill="#fff"/><circle cx="39" cy="22.4" r="1.7" fill="#0c1d28"/>' +
      '<path d="M45 26 L57 30 L45 33 Z" fill="#ff9b00"/></g></svg>';
  };

  function build() {
    if (document.getElementById('gl-loader')) return;
    var d = document.createElement('div');
    d.id = 'gl-loader'; d.setAttribute('aria-hidden', 'true');
    d.innerHTML = '<div class="gl-bar"></div><div class="gl-scene"><div class="gl-ground"></div>' +
      '<div class="gl-walker w1">' + window.GLPeng('#5885a2') + '</div>' +
      '<div class="gl-walker w2">' + window.GLPeng('#a2d2ec') + '</div></div><div class="gl-text">載入中…</div>';
    root.appendChild(d);
  }
  build();

  /* 到達新頁面：若是從站內連結來的，一開始就蓋住畫面 */
  var came = false;
  try { came = sessionStorage.getItem(KEY) === '1'; sessionStorage.removeItem(KEY); } catch (e) {}
  if (came) {
    root.classList.add('gl-arriving');
    var fin = function () {
      root.classList.add('gl-done');
      window.setTimeout(function () { root.classList.remove('gl-arriving', 'gl-done'); }, 220);
    };
    if (document.readyState === 'complete') fin();
    else window.addEventListener('load', fin, { once: true });
    window.setTimeout(fin, 3000); /* 保險：最多蓋 3 秒 */
  }

  /* 從上一頁按「返回」回來（瀏覽器快取）時，把動畫收掉 */
  window.addEventListener('pageshow', function (e) {
    if (e.persisted) root.classList.remove('gl-leaving', 'gl-arriving', 'gl-done');
  });

  var slowTimer = 0, SLOW_MS = 400;
  function internal(a, e) {
    if (!a || !a.href || e.defaultPrevented) return false;
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
    if (a.target && a.target !== '_self') return false;
    if (a.hasAttribute('download')) return false;
    var u;
    try { u = new URL(a.href, location.href); } catch (x) { return false; }
    if (u.origin !== location.origin) return false;
    if (u.pathname === location.pathname && u.search === location.search) return false; /* 同頁錨點 */
    if (/^\/(api|admin)\//.test(u.pathname)) return false;
    return true;
  }

  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a');
    if (!internal(a, e)) return;
    /* 網速夠快（0.4 秒內就換頁）完全不顯示動畫；超過 0.4 秒還沒換成才出現 */
    window.clearTimeout(slowTimer);
    slowTimer = window.setTimeout(function () {
      root.classList.add('gl-leaving');
      try { sessionStorage.setItem(KEY, '1'); } catch (x) {}
      window.setTimeout(function () { root.classList.remove('gl-leaving'); }, 8000); /* 換頁失敗時收掉 */
    }, SLOW_MS);
  }, true);

  /* 預先載入 */
  var done = {};
  function prefetch(e) {
    var a = e.target.closest && e.target.closest('a');
    if (!internal(a, { button: 0 }) || done[a.href]) return;
    done[a.href] = 1;
    var l = document.createElement('link'); l.rel = 'prefetch'; l.href = a.href; document.head.appendChild(l);
  }
  document.addEventListener('pointerover', prefetch, { passive: true });
  document.addEventListener('touchstart', prefetch, { passive: true });
})();
