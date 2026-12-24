/* 企鵝場景：頁尾的兩隻企鵝（載入動畫在 loader.js）。依賴 loader.js 的 window.GLPeng */
(function () {
  if (!window.GLPeng) return;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* 頁尾：滑進畫面才開始走；走到定位後「停下」並揮手 */
  var foot = document.querySelector('.site-footer .wrap');
  if (foot) {
    var feet = document.createElement('div');
    feet.className = 'pg-feet' + (reduce ? ' settled' : ' walking'); feet.setAttribute('aria-hidden', 'true');
    feet.innerHTML = '<div class="fw f1">' + GLPeng('#5885a2') + '</div><div class="fw f2">' + GLPeng('#a2d2ec') + '</div>';
    foot.insertBefore(feet, foot.firstChild);
    if (!reduce && 'IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (en) {
        if (!en[0].isIntersecting) return;
        io.disconnect(); feet.classList.add('in');
        window.setTimeout(function () { feet.classList.remove('walking'); feet.classList.add('settled'); }, 3400 + 500);
      }, { threshold: 0.4 });
      io.observe(feet);
    }
  }
})();
