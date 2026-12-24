/* 淺色／深色切換：水波擴散（簡化自 Plannize 的 ripple.js）
   Plannize 用 WebGL 即時算水面波動；這裡簡化成：View Transitions 圓形展開（新主題從按鈕位置向外蔓延，邊緣平順）＋跟著邊緣擴散的光暈／影子。
   不支援 View Transitions 的瀏覽器：只有光暈＋直接換色。減少動態／低階裝置：直接換色。 */
(function () {
  'use strict';
  var root = document.documentElement;
  var busy = false;
  var calm = function () { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; };

  /* 光暈／影子擴散：跟著新主題的邊緣一起往外推的柔邊光環（往深色＝淡藍光暈，往淺色＝柔和的影子），
     另外有一圈比較慢、比較淡的餘暈留在後面。都是一個放大的 radial-gradient，不重新繪製頁面。 */
  function halo(x, y, toDark) {
    var h = document.createElement('div');
    h.className = 'rp-halo ' + (toDark ? 'to-dark' : 'to-light'); h.setAttribute('aria-hidden', 'true');
    var pos = ' style="left:' + x + 'px;top:' + y + 'px"';
    h.innerHTML = '<i class="a"' + pos + '></i><i class="b"' + pos + '></i>';
    document.body.appendChild(h);
    return h;
  }

  /* 圓形遮罩（邊緣平順，沒有波浪） */
  function circle(x, y, R) { return 'circle(' + R.toFixed(1) + 'px at ' + x.toFixed(1) + 'px ' + y.toFixed(1) + 'px)'; }

  window.GLTheme = function (btn, apply) {
    if (busy) return;
    if (calm() || document.hidden || root.classList.contains('lite')) { apply(); return; }
    var b = btn.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
    var maxR = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    busy = true;
    var toDark = root.getAttribute('data-theme') !== 'dark';
    var hl = halo(x, y, toDark);
    var ha = hl.querySelector('.a'), hb = hl.querySelector('.b');
    if (!document.startViewTransition) { apply(); setTimeout(function () { hl.remove(); busy = false; }, 900); return; }
    root.classList.add('rp-vt');
    var vt = document.startViewTransition(apply);
    vt.ready.then(function () {
      var t0 = performance.now(), D = 1100, el = root;
      // 用 JS 每格更新 clip-path，才有「波浪邊緣」；每格都是同一個新畫面的遮罩，不重新繪製頁面
      var st = document.createElement('style'); document.head.appendChild(st);
      (function tick(now) {
        var t = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - t, 3);
        var R = e * maxR * 1.08, e2 = 1 - Math.pow(1 - Math.max(0, t - .12), 3);
        st.textContent = '::view-transition-new(root){clip-path:' + circle(x, y, R) + '}';
        ha.style.transform = 'translate(-50%,-50%) scale(' + (R / 100 + .01) + ')'; ha.style.opacity = String(Math.max(0, 1 - t * t));
        hb.style.transform = 'translate(-50%,-50%) scale(' + (e2 * maxR * .86 / 100 + .01) + ')'; hb.style.opacity = String(Math.max(0, .75 * (1 - t)));
        if (t < 1) requestAnimationFrame(tick); else { st.remove(); hl.remove(); }
      })(t0);
    }).catch(function () {});
    vt.finished.then(function () { root.classList.remove('rp-vt'); hl.remove(); busy = false; }, function () { root.classList.remove('rp-vt'); hl.remove(); busy = false; });
  };
})();
