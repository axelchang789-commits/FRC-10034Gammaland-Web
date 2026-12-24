/* 移植自運動處方站 v2 的 public/js/dock.js（彈簧魚眼、水珠、漣漪、相黏）。改動：header.top → .nav-pill.top。 */
// Dock／魚眼導覽列（學生端導覽與老師端全部分頁共用）。樣式在 public/css/dock.css。
// 規則（數值也寫在 dock.css 開頭）：
//  1) 「中心項目」= 滑鼠游標／手指目前所在的位置 > 鍵盤聚焦的項目 > 目前頁籤。依與中心的距離分四級（data-t）：0 中心、1 ±1、2 ±2、3 其餘。
//     視覺高度 40／34／26／20px；2、3 級是只有色塊的小方塊（名稱在 aria-label 與 title）；中心與 ±1 顯示文字（放不下完整名稱時顯示前兩個字）。
//     每個項目的儲存格（點擊區）寬度 ≥ 44px、高度 44px；多出來的寬度只分給中心（最多 +80px）與 ±1（中心的 55%）。
//     儲存格寬度不再壓縮到螢幕寬：項目多時總寬超過導覽列，導覽列自己橫向捲動（沒有「更多」按鈕）。
//     中心項目放大時整排左右位移（第一個項目的 margin-left），讓『中心項目的中心』留在它靜止時的位置（游標底下）：看到的就是點到的。
//  2) 尺寸改變時版面只『離散』換一次（寬度由這支程式算好寫進 --dk-cw），動畫用『臨界阻尼』彈簧驅動 transform: translateX() scale()（FLIP）：
//     自然頻率 ω=22 rad/s、阻尼比 ζ=1（K=484、阻尼 44）→ 過衝 0%、約 0.27 秒收斂到 2%（約 0.35 秒到 0.5px 以內），起步由靜止出發，尾端平順減速；像水，不是果凍。
//     每一幀只寫 transform（與文字的 opacity），不寫 width／height／left。文字只做 translateX（不縮放，不會糊）。沒有擠壓拉伸（尺寸變化就是單純平滑縮放）。
//     沒有跟隨延遲（LAG=0）：所有項目同一時間、同一條曲線出發，整排一起順順滑過去，相鄰色塊不會互相穿過。
//     落點明確：位置與大小每一步都夾在『起點到終點』之間，一旦要越過終點就停在終點（速度歸零），所以任何情況下項目中心與大小都不會越過終點。
//     中途改目標（連點、游標移動）：從『當前畫面位置』接續；若當時的速度會讓它衝過新終點或往反方向衝（retarget），就把那個速度收掉，所以不會彈、不會來回晃。
//     畫面位置接續：換頁時浮島寬度／位置可能瞬間改變（各頁欄寬不同）、導覽列捲動位置也可能改變——這兩種瞬間位移都用同樣的量平移彈簧起點（navShift／scrollInstant），
//     畫面上的色塊從原本看到的位置，用同一條曲線滑到新位置；不再是『先跳一下、再滑回來』，也不再有瀏覽器平滑捲動疊在彈簧上的兩條曲線。
//  3) 水面張力融合（goo）：動作期間才啟用——在導覽列內放一層只有『白色』純色塊的背板（.dk-goo，沒有文字、沒有彩色），整層套 SVG 濾鏡（feGaussianBlur＋較柔的 feColorMatrix alpha 閾值），
//     相鄰色塊之間就長出黏合橋、分開時拉細斷開（淡入 .35 秒、淡出 .45 秒）；文字與水珠外觀（.dk-v）在濾鏡層上方，不被模糊。彈簧停下來就關掉。
//     只在 Chromium、核心數 ≥4、記憶體 ≥4GB、沒有 reduced-motion／reduced-transparency／contrast:more／forced-colors 時啟用；否則（Safari、Firefox、低階手機）
//     退回不融合的版本。動作中若連續掉幀（>34ms）就自動永久關閉。
//  4) 互動：滑鼠拖曳（超過 6px）＝捲動導覽列（含慣性）；手指用原生觸控捲動（touch-action: pan-x pan-y）；魚眼中心隨游標／手指『目前位置』即時變動
//     （捲動時內容在游標下滑過，也持續更新）；放開回到目前頁籤為中心。位移 <6px 才是點擊。滾輪／觸控板橫向捲動是原生的。
//     載入與換頁時目前頁籤自動捲到中央；Tab 聚焦到捲出視野的項目會自動捲入；兩側有『還有更多』的漸層淡出（只在該側真的還有內容時，data-edge）。
//     鍵盤：Tab 順序不變（每個項目都可聚焦）、聚焦的項目放大、左右方向鍵／Home／End 在項目間移動。
//  5) 漣漪：按下導覽項目、頭像鈕、縮小長條時，在按下處放一圈由內往外擴散並淡出的細環（.dk-rp，樣式在 dock.css，只動 transform／opacity，0.75 秒），取代以前的壓扁彈回。
//  6) prefers-reduced-motion: reduce → 沒有彈簧、沒有跟隨延遲、沒有融合、沒有漣漪：尺寸直接切換、捲動不平滑。
(function (g) {
  'use strict';
  const doc = g.document, nav = doc.getElementById('nav');
  if (!nav) return;
  const PSR = (g.PSR = g.PSR || {});

  const BASE = 44, GAP = 2, TIER_H = [40, 34, 26, 20];
  const W0 = 22, ZETA = 1;             // 臨界阻尼彈簧：自然頻率 ω（rad/s）、阻尼比 ζ（≥1 就不會過衝；1＝最快、最順的無過衝）
  const K = W0 * W0, DAMP = 2 * ZETA * W0;   // 剛性 484、阻尼 44
  const LAG = 0, LAG_MAX = 0;          // 沒有跟隨延遲：所有項目同時、同一條曲線出發，整排像一塊水一起滑過去（以前每格晚 55ms，相鄰色塊會互相穿過、重疊最多 70px）
  const DRAG_PX = 6, WANT_MAX = 124;   // 拖曳／點擊門檻；中心項目儲存格寬度上限
  const EDGE_PX = 26;                  // 兩側「還有更多」漸層寬度（dock.css 同值）
  const mq = (q) => { try { return !!(g.matchMedia && g.matchMedia(q).matches); } catch (e) { return false; } };
  const calm = () => mq('(prefers-reduced-motion: reduce)');

  let items = [], memo = new Map(), keyStr = '';
  let over = -1, focusIdx = -1, drag = null, suppress = false, ref = null;
  let raf = 0, last = 0, building = false;
  let hoverX = null, touchX = null, touchX0 = 0, touchOn = false, inertiaRaf = 0;
  let lastCur = null, pendingCenter = true, firstCenter = true;
  let gooEl = null, gooSvg = null, gooOn = false, gooDead = false, slow = 0;
  let lastScroll = 0, progScroll = false;   // 上一次看到的捲位；剛剛是程式（置中）捲的、還沒收到 scroll 事件
  let navX = null, winW = 0;           // 上一次版面時導覽列在頁面上的 x 位置（offset 加總，不受 transform 影響）與視窗寬度

  // ---------- 文字寬度（canvas 量，不靠畫面） ----------
  const cv = (() => { try { return doc.createElement('canvas').getContext('2d'); } catch (e) { return null; } })();
  const tw = new Map();
  function textW(txt, px) {
    const fam = g.getComputedStyle(nav).fontFamily || 'sans-serif';
    const k = txt + '|' + px + '|' + fam;
    if (!tw.has(k)) { let w; if (cv) { cv.font = '700 ' + px + 'px ' + fam; w = cv.measureText(txt).width; } else w = Array.from(txt).length * px; tw.set(k, Math.ceil(w)); }
    return tw.get(k);
  }
  const shortOf = (s) => { const a = Array.from(s); return a.length > 3 ? a.slice(0, 2).join('') : s; };

  // ---------- 凝膠融合（goo）是否可用：Chromium、不是低階機、沒有減少動態／透明度／高對比／強制色彩 ----------
  function gooAllowed() {
    if (gooDead || calm() || mq('(prefers-reduced-transparency: reduce)') || mq('(prefers-contrast: more)') || mq('(forced-colors: active)')) return false;
    try {
      const n = g.navigator;
      const chromium = !!(n.userAgentData && n.userAgentData.brands && n.userAgentData.brands.some((b) => /Chromium/i.test(b.brand)));
      return chromium && !!(g.CSS && g.CSS.supports && g.CSS.supports('filter', 'url(#dk-goo)')) && (n.hardwareConcurrency || 2) >= 4 && (n.deviceMemory === undefined || n.deviceMemory >= 4);
    } catch (e) { return false; }
  }
  const NS = 'http://www.w3.org/2000/svg';
  function ensureGoo() {
    if (!gooAllowed()) { if (gooEl) { gooEl.remove(); gooEl = null; items.forEach((it) => { it.g = null; }); } return false; }
    if (!gooSvg || !gooSvg.isConnected) {
      gooSvg = doc.createElementNS(NS, 'svg');
      gooSvg.setAttribute('class', 'lg-defs'); gooSvg.setAttribute('width', '0'); gooSvg.setAttribute('height', '0'); gooSvg.setAttribute('aria-hidden', 'true'); gooSvg.setAttribute('focusable', 'false');
      // 模糊 σ=3.2、alpha×12−6.9（閾值 .575，由 .55／斜率 20 放柔：邊緣漸變範圍約 8%，橋與細絲出現、斷開都更平滑）：靜止時相隔 ≥4px 的色塊不會黏；只有靠近時才長橋
      gooSvg.innerHTML = '<filter id="dk-goo" x="-4%" y="-30%" width="108%" height="160%" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceGraphic" stdDeviation="3.2" result="b"/><feColorMatrix in="b" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 12 -6.9"/></filter>';
      doc.body.appendChild(gooSvg);
    }
    if (!gooEl || gooEl.parentNode !== nav) {
      gooEl = doc.createElement('div'); gooEl.className = 'dk-goo'; gooEl.setAttribute('aria-hidden', 'true');
      nav.insertBefore(gooEl, nav.firstChild);
      items.forEach((it) => { it.g = null; });
    }
    items.forEach((it) => { if (!it.g || it.g.parentNode !== gooEl) { it.g = doc.createElement('span'); it.g.className = 'dk-g'; gooEl.appendChild(it.g); } });
    return true;
  }
  function setGoo(on) {
    if (on === gooOn) return;
    if (on && !(gooEl && gooAllowed())) return;
    gooOn = on;
    if (!gooEl) return;
    if (on) gooEl.setAttribute('data-on', '1'); else { gooEl.removeAttribute('data-on'); items.forEach((it) => { if (it.g) it.g.style.transform = ''; }); }
  }

  // ---------- 收集與補結構 ----------
  function build(c, f) {
    c.classList.add('dk-i');
    let l = f.querySelector('.nav-l');
    if (!l) {   // 學生端：純文字 → 包成 .nav-l
      const txt = f.textContent.trim();
      Array.from(f.childNodes).forEach((n) => { if (n.nodeType === 3) f.removeChild(n); });
      l = doc.createElement('span'); l.className = 'nav-l'; l.textContent = txt; f.insertBefore(l, f.firstChild);
    }
    const label = l.textContent.trim();
    const v = doc.createElement('span'); v.className = 'dk-v'; v.setAttribute('aria-hidden', 'true'); f.insertBefore(v, f.firstChild);
    const gl = doc.createElement('span'); gl.className = 'dk-gl'; v.appendChild(gl);   // 水珠的下緣反光、內亮線、內陰影（靜態）
    const h = doc.createElement('span'); h.className = 'dk-h'; v.appendChild(h);   // 水珠的鏡面高光條（隨速度位移 ≤3px）
    const ink = doc.createElement('span'); ink.className = 'dk-ink'; ink.appendChild(doc.createElement('i')); v.appendChild(ink);   // 邊緣滴墨（只露出邊緣細環，樣式在 dock.css）
    const s = doc.createElement('span'); s.className = 'dk-s'; s.setAttribute('aria-hidden', 'true'); s.textContent = shortOf(label); l.after(s);
    if (!f.hasAttribute('aria-label')) f.setAttribute('aria-label', label);   // 小方塊沒有文字：名稱靠 aria-label 與 title
    f.setAttribute('title', label); f.setAttribute('draggable', 'false');
    return { c, f, v, h, g: null, l, s, label, key: f.getAttribute('href') || f.getAttribute('data-tab') || label, st: null, tg: null, act: null, hold: 0, lc: null, tier: 3, cw: BASE };
  }
  function collect() {
    const prev = new Map(items.map((i) => [i.c, i]));
    items = Array.from(nav.children).filter((e) => e.nodeType === 1 && e.tagName === 'A').map((c) => prev.get(c) || build(c, c));
    const ks = items.map((i) => i.key).join('|');
    if (ks !== keyStr) { memo.clear(); keyStr = ks; pendingCenter = true; }
  }
  const isCur = (it) => it.f.getAttribute('aria-current') === 'page' || it.f.classList.contains('is-cur');

  // ---------- 尺寸規則（純函式：只看寬度與中心，好測試）。不壓縮：每格 ≥ BASE，總寬可超過 W（導覽列橫向捲動） ----------
  function plan(W, n, c, nat) {
    const avail = W - (n - 1) * GAP;
    const cw = new Array(n).fill(BASE);
    if (c < 0) { if (avail >= n * BASE) cw.fill(Math.min(72, Math.floor(avail / n))); return cw; }   // 沒有目前頁籤（首頁）：放得下就大家一樣
    const want0 = Math.min(WANT_MAX, Math.max(nat[c].w15 + 18, Math.round(56 + W / 12)));
    const e0 = want0 - BASE, e1 = 0.55 * e0;
    cw[c] = BASE + Math.floor(e0);
    if (c > 0) cw[c - 1] = BASE + Math.floor(e1);
    if (c < n - 1) cw[c + 1] = BASE + Math.floor(e1);
    return cw;
  }
  function labelMode(t, cw, nat) {
    if (t === 0) return cw - 14 >= nat.w15 ? 'f15' : cw - 10 >= nat.w13 ? 'f13' : 's13';
    if (t === 1) return cw - 8 >= nat.w12 ? 'f12' : 's12';
    return 'none';
  }

  // ---------- 版面（離散）：寫 data-t、--dk-cw、--dk-vw、--dk-vh，然後把彈簧目標更新 ----------
  function relayout() {
    if (building) return;
    const n = items.length;
    nav.classList.toggle('dk', n > 0);
    if (!n) { ref = null; return; }
    const gooReady = ensureGoo();
    const now = g.performance.now(), s0 = nav.scrollLeft;
    // 導覽列被重建（學生端每次換頁）時內容瞬間變短，瀏覽器已經把捲位夾回去：把被夾掉的量補到彈簧上，畫面上的色塊才不會跳（捲位被夾到最右端＝只有夾制才會讓捲位變小而停在最右端）
    if (lastScroll > s0 + 0.5 && s0 >= nav.scrollWidth - nav.clientWidth - 0.5) shiftAll(s0 - lastScroll);
    const cur = items.findIndex(isCur);
    const cs = g.getComputedStyle(nav);
    const padL = parseFloat(cs.paddingLeft) || 0, padR = parseFloat(cs.paddingRight) || 0;
    const W = nav.clientWidth - padL - padR;
    // 本站改動：靜止時如果每個項目都放得下完整文字，就大家一樣寬（不把遠處的頁籤縮成沒有字的小方塊）；游標／鍵盤移上去才出現魚眼
    const restC = (cur >= 0 && W >= n * 72 + (n - 1) * GAP) ? -1 : cur;
    const c = over >= 0 ? over : focusIdx >= 0 ? focusIdx : restC;
    const nat = items.map((it) => ({ w15: textW(it.label, 15), w13: textW(it.label, 13), w12: textW(it.label, 12) }));
    // 靜止（以目前頁籤為中心）的排法 = 參考位置：游標移到哪一格（看到的靜止畫面），哪一格就變中心；
    // 中心項目放大時，整排左右位移讓「中心項目的中心」留在它的參考位置（游標底下）。排得下就夾在導覽列範圍內；排不下（可捲動）就只限制不要位移到捲動起點之外。
    const rowW = (cw) => cw.reduce((a, b) => a + b, 0) + (n - 1) * GAP;
    const cwRest = plan(W, n, restC, nat), Lrest = Math.max(0, (W - rowW(cwRest)) / 2);
    const lefts = (cw, L) => { let x = L; return cw.map((w) => { const l = x; x += w + GAP; return [l, l + w]; }); };
    const restCells = lefts(cwRest, Lrest);
    let cw = cwRest, L = Lrest;
    if (c !== restC && c >= 0) {
      cw = plan(W, n, c, nat);
      const pre = cw.slice(0, c).reduce((a, b) => a + b, 0) + c * GAP + cw[c] / 2;
      const want = (restCells[c][0] + restCells[c][1]) / 2 - pre;
      const hi = rowW(cw) <= W ? W - rowW(cw) : Infinity;
      L = Math.max(-nav.scrollLeft, Math.min(hi, want));
    }
    ref = { pad: padL, cells: restCells };
    building = true;
    items.forEach((it, i) => {
      const t = c < 0 ? 1 : Math.min(Math.abs(i - c), 3);
      it.tier = t; it.cw = cw[i];
      const vw = t <= 1 ? Math.max(20, cw[i] - 2) : t === 2 ? 26 : 20, vh = TIER_H[t];
      it.vw = vw; it.vh = vh;
      it.c.setAttribute('data-t', String(t));
      it.c.setAttribute('data-ls', labelMode(t, cw[i], nat[i]));
      it.c.style.marginLeft = i === 0 ? L + 'px' : '';
      it.c.style.setProperty('--dk-cw', cw[i] + 'px');
      it.c.style.setProperty('--dk-vw', vw + 'px');
      it.c.style.setProperty('--dk-vh', vh + 'px');
      if (isCur(it)) { if (!it.v.hasAttribute('data-cur')) it.v.setAttribute('data-cur', '1'); } else if (it.v.hasAttribute('data-cur')) it.v.removeAttribute('data-cur');
    });
    building = false;
    // 量版面（用 offset：不受浮島縮放中的 transform 與捲動位置影響）
    // 內容變短時瀏覽器會把 scrollLeft 夾回去（例如魚眼放開、項目縮回）：畫面上的位置 = 內容座標 − scrollLeft，所以把彈簧的起點跟著平移同樣的量，畫面才不會跳一下
    const ds = nav.scrollLeft - s0;
    if (ds) shiftAll(ds);
    const spring = !calm();
    // 換頁時浮島的寬度／左邊界可能瞬間改變（各頁欄寬不同）：導覽列在頁面上的位置瞬間跳了 dx，彈簧起點反向平移 dx，畫面上的色塊就從原本看到的位置出發、滑到新位置（沒有先跳再滑回）。
    // 視窗本身縮放（innerWidth 改變）時不接續：跟著版面走。
    const nx = pageX(nav), ww = g.innerWidth;
    if (spring && navX !== null && ww === winW && nx !== navX) shiftAll(navX - nx);
    navX = nx; winW = ww;
    items.forEach((it, i) => {
      it.lc = { cx: it.c.offsetLeft + it.c.offsetWidth / 2, w: it.vw, h: it.vh };
      const old = it.tg;
      it.tg = { cx: it.lc.cx, w: it.vw, h: it.vh };
      if (!it.st) { const m = memo.get(it.key); it.st = m || { cx: it.tg.cx, w: it.tg.w, h: it.tg.h, vx: 0, vw: 0, vh: 0 }; }
      memo.set(it.key, it.st);
      if (!it.act) it.act = it.tg;
      const changed = !old || Math.abs(old.cx - it.tg.cx) > 0.08 || Math.abs(old.w - it.tg.w) > 0.08 || Math.abs(old.h - it.tg.h) > 0.08;
      if (changed && spring) { it.hold = LAG ? now + Math.min(Math.abs(i - Math.max(c, 0)), LAG_MAX) * LAG : 0; retarget(it.st, it.tg); }   // LAG=0：同時出發；改目標時先把會衝過頭／往回衝的速度收掉
      if (it.g) {   // 融合背板的色塊：位置＝凝膠外觀的靜止位置；每幀只動 transform（見 render）
        it.g.style.left = (it.c.offsetLeft + (it.cw - it.vw) / 2) + 'px'; it.g.style.top = (it.c.offsetTop + (44 - it.vh) / 2) + 'px';
        it.g.style.width = it.vw + 'px'; it.g.style.height = it.vh + 'px';
      }
    });
    if (gooReady && gooEl) { const lastI = items[n - 1]; gooEl.style.width = (lastI.c.offsetLeft + lastI.c.offsetWidth + padR) + 'px'; }
    if (!spring) items.forEach((it) => { it.st.cx = it.tg.cx; it.st.w = it.tg.w; it.st.h = it.tg.h; it.st.vx = it.st.vw = it.st.vh = 0; it.hold = 0; });
    centerIfNeeded(cur);
    lastScroll = nav.scrollLeft;
    edges();
    render();
    if (spring && !settled()) start();
    if (typeof g.__lgSchedule === 'function') g.__lgSchedule();   // 真折射配額依階級重新分配（小方塊不吃配額）
  }

  // ---------- 橫向捲動：目前頁籤置中、聚焦項目捲入、兩側「還有更多」 ----------
  function centerIfNeeded(cur) {
    const k = cur >= 0 ? items[cur].key : '';
    if (k !== lastCur) { lastCur = k; pendingCenter = true; }
    if (!pendingCenter || cur < 0 || !ref || nav.clientWidth < 40) return;
    pendingCenter = false;
    const cell = ref.cells[cur], x = ref.pad + (cell[0] + cell[1]) / 2 - nav.clientWidth / 2;
    const smooth = !firstCenter && !calm();
    firstCenter = false;
    if (smooth) { scrollInstant(x); return; }
    try { nav.scrollTo({ left: Math.max(0, x), behavior: 'auto' }); } catch (e) { nav.scrollLeft = Math.max(0, x); }
  }
  // 導覽列捲位『瞬間』改到 to，同時把每個項目彈簧的起點平移同樣的量：畫面上的色塊位置不變，之後只有彈簧這一條曲線把它滑到新位置。
  // （以前用瀏覽器的 smooth 捲動，再疊上彈簧：兩條不同的曲線相加，色塊會多走一點再回來＝晃。）
  function scrollInstant(to) {
    const s0 = nav.scrollLeft;
    try { nav.scrollTo({ left: Math.max(0, to), behavior: 'instant' }); } catch (e) { nav.scrollLeft = Math.max(0, to); }
    const d = nav.scrollLeft - s0;
    if (d) progScroll = true;   // 這次捲動是程式做的：游標沒動，魚眼中心不要因為內容在游標下滑過而跳到別的項目
    if (d && !calm()) shiftAll(d);
  }
  // 把所有彈簧的位置平移 d（含學生端導覽列被重建、元素還沒接上彈簧狀態時暫存在 memo 的那份；彈簧狀態物件每個只平移一次）
  function shiftAll(d) { memo.forEach((st) => { st.cx += d; }); items.forEach((it) => { if (it.st && !memo.has(it.key)) it.st.cx += d; }); }
  // 頁面上的 x（offsetLeft 加總：不受 transform／縮放動畫影響）
  function pageX(el) { let x = 0; for (let e = el; e; e = e.offsetParent) x += e.offsetLeft; return x; }
  function reveal(it) {
    const l = it.c.offsetLeft, r = l + it.c.offsetWidth, s = nav.scrollLeft, vw = nav.clientWidth;
    let to = s;
    if (l - EDGE_PX < s) to = l - EDGE_PX; else if (r + EDGE_PX > s + vw) to = r + EDGE_PX - vw;
    if (to !== s) { if (calm()) { try { nav.scrollTo({ left: Math.max(0, to), behavior: 'auto' }); } catch (e) { nav.scrollLeft = Math.max(0, to); } } else { scrollInstant(to); render(); if (!settled()) start(); } }
  }
  function edges() {
    const max = nav.scrollWidth - nav.clientWidth, s = nav.scrollLeft;
    const v = (s > 2 ? 'l' : '') + (s < max - 2 ? 'r' : '');
    if ((nav.getAttribute('data-edge') || '') !== v) { if (v) nav.setAttribute('data-edge', v); else nav.removeAttribute('data-edge'); }
  }

  // ---------- 臨界阻尼彈簧（水）----------
  const EPS = 0.15;   // 離終點 < 0.15px 且速度 < 2px/s 就當作到了（肉眼看不出來）
  function settled(now) {
    const t = now === undefined ? g.performance.now() : now;
    return items.every((it) => t >= it.hold && Math.abs(it.st.cx - it.tg.cx) < EPS && Math.abs(it.st.w - it.tg.w) < EPS && Math.abs(it.st.h - it.tg.h) < EPS &&
      Math.abs(it.st.vx) < 2 && Math.abs(it.st.vw) < 2 && Math.abs(it.st.vh) < 2);
  }
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  // 中途改目標：位置不動（接續畫面上的位置）；速度若是『離開新終點』就歸零（不往回衝再折返），若快到會衝過新終點就限制在 ω×距離（臨界阻尼剛好不過衝的最大速度）。
  function retarget(st, tg) {
    [['cx', 'vx'], ['w', 'vw'], ['h', 'vh']].forEach(([p, v]) => {
      const e = st[p] - tg[p];
      if (e * st[v] > 0) st[v] = 0;
      else if (st[v] * e < 0 && Math.abs(st[v]) > W0 * Math.abs(e)) st[v] = -W0 * e;
    });
  }
  function render() {
    items.forEach((it) => {
      const st = it.st, rest = Math.abs(st.cx - it.tg.cx) < EPS && Math.abs(st.w - it.tg.w) < EPS && Math.abs(st.h - it.tg.h) < EPS && Math.abs(st.vx) < 2 && Math.abs(st.vw) < 2 && Math.abs(st.vh) < 2;
      if (rest) { st.cx = it.tg.cx; st.w = it.tg.w; st.h = it.tg.h; st.vx = st.vw = st.vh = 0; }
      const tx = st.cx - it.lc.cx;
      if (rest) { it.v.style.transform = ''; it.l.style.transform = ''; it.s.style.transform = ''; it.h.style.transform = ''; it.l.style.opacity = ''; it.s.style.opacity = ''; if (it.g && gooOn) it.g.style.transform = ''; return; }
      const sx = st.w / it.lc.w, sy = st.h / it.lc.h;
      // 水：單純平滑縮放（沒有擠壓拉伸）
      it.v.style.transform = 'translateX(' + tx.toFixed(2) + 'px) scale(' + sx.toFixed(4) + ',' + sy.toFixed(4) + ')';
      const t = 'translateX(' + tx.toFixed(2) + 'px)';   // 文字只平移，不縮放（不糊）
      it.l.style.transform = t; it.s.style.transform = t;
      // 水珠還沒長到足夠大（<72%）時文字先淡掉：避免文字單獨浮在背景上；只動 opacity
      const fo = clamp((sx - 0.72) / 0.28, 0, 1).toFixed(2);
      it.l.style.opacity = fo; it.s.style.opacity = fo;
      it.h.style.transform = 'translateX(' + clamp(-st.vx * 0.006, -3, 3).toFixed(2) + 'px)';   // 鏡面高光條：位移落後於運動（反方向），≤3px
      if (it.g && gooOn) {   // 融合背板：同樣的位移；只依速度極輕微加寬（≤3%）當作橋的來源，高度反向縮一點保持面積
        const gk = Math.min(0.03, (Math.abs(st.vx) + Math.abs(st.vw)) * 0.00008);
        it.g.style.transform = 'translateX(' + tx.toFixed(2) + 'px) scale(' + (sx * (1 + gk)).toFixed(4) + ',' + (sy / (1 + gk)).toFixed(4) + ')';
      }
    });
  }
  function tick(ts) {
    raf = 0;
    // 第一幀：rAF 的時間戳是『這一幀的開始時間』，可能比 start() 當下的 performance.now() 還早（負的 dt 會讓彈簧倒著積分、往反方向走再被夾到終點＝抖一下／跳一下，掉幀時更大）。
    // 所以第一幀用 16ms；之後 dt 夾在 1ms–33ms。
    const raw = last ? ts - last : 16;
    const dt = Math.min(0.033, Math.max(0.001, raw / 1000)); last = ts;
    if (gooOn) { if (raw > 34) slow++; else if (slow > 0) slow--; if (slow >= 6) { gooDead = true; setGoo(false); } }   // 低階機：連續掉幀就永久關掉融合
    const sub = 3, h = dt / sub;
    items.forEach((it) => { if (it.act !== it.tg && ts >= it.hold) it.act = it.tg; });
    for (let s = 0; s < sub; s++) {
      items.forEach((it) => {
        if (ts < it.hold) return;
        const st = it.st, tg = it.act;
        [['cx', 'vx'], ['w', 'vw'], ['h', 'vh']].forEach(([p, v]) => {
          const before = st[p] - tg[p];
          const a = K * (tg[p] - st[p]) - DAMP * st[v]; st[v] += a * h; st[p] += st[v] * h;
          if (before * (st[p] - tg[p]) < 0) { st[p] = tg[p]; st[v] = 0; }   // 不越過終點：要穿過終點就停在終點
        });
      });
    }
    render();
    if (!settled(ts)) raf = g.requestAnimationFrame(tick); else setGoo(false);
  }
  function start() {
    if (calm()) return;
    if (!gooOn && gooEl) setGoo(true);   // 動作開始才開融合；settled 時關
    if (!raf) { last = 0; raf = g.requestAnimationFrame(tick); }
  }

  // ---------- 漣漪：按下處一圈由內往外擴散並淡出的細環（水面漣漪；只動 transform／opacity，動畫在 dock.css） ----------
  function ripple(host, e) {
    if (calm()) return;
    const r = host.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const px = clamp(e.clientX - r.left, 0, r.width), py = clamp(e.clientY - r.top, 0, r.height);
    let rp = host.querySelector(':scope > .dk-rp');
    if (!rp) { rp = doc.createElement('span'); rp.className = 'dk-rp'; rp.setAttribute('aria-hidden', 'true'); host.appendChild(rp); }
    while (rp.childNodes.length >= 3) rp.removeChild(rp.firstChild);
    const ring = doc.createElement('i');
    const far = Math.hypot(Math.max(px, r.width - px), Math.max(py, r.height - py));
    ring.style.left = (px / r.width * 100).toFixed(1) + '%'; ring.style.top = (py / r.height * 100).toFixed(1) + '%';
    ring.style.setProperty('--rp-s', (far * 2.1 / 20).toFixed(2));
    ring.addEventListener('animationend', () => { if (ring.parentNode) ring.parentNode.removeChild(ring); });
    rp.appendChild(ring);
  }
  doc.addEventListener('pointerdown', (e) => {
    if ((e.button || 0) > 0 || !e.target || !e.target.closest) return;
    const a = e.target.closest('#nav > a.dk-i');
    const host = a ? a.querySelector(':scope > .dk-v') : e.target.closest('.who-btn, .top-expand');
    if (host) ripple(host, e);
  }, { passive: true, capture: true });

  // ---------- 換頁時浮島欄寬不「先縮再放」 ----------
  // 浮島的欄寬（--col）由 main 的內容決定（寬頁面 1200px、其餘 760px，見 dock.css）。換頁時 app.js 先清空 main、資料回來才長出內容：載入中沒有任何寬頁面的標記，
  // 欄寬先掉回 760、內容出現又回到 1200，導覽列的目標位置先往窄的地方走、再折返（來回晃）。這裡在載入中（main 裡有「載入中…」）把欄寬釘住，載入提示消失就放開：
  // 釘的值＝這一頁上次載入完的欄寬（記住了就一步到位）；沒去過的頁面＝上一頁的欄寬（寬頁面換寬頁面完全不動；欄寬不同的頁面第一次去，載入完才換）。最久 1.5 秒一定放開。
  // 只有桌面版（≥1024px）有 --col；沒有就什麼都不做。減少動態時不釘。
  const hdr = nav.closest('.nav-pill.top'), mainEl = doc.querySelector('main');
  let lastCol = '', colPinned = false, colTimer = 0, colRaf = 0;
  const learned = new Map();
  const loadingNow = () => !!(mainEl && mainEl.querySelector('.status[role=status]'));
  const colOf = () => (g.getComputedStyle(hdr).getPropertyValue('--col') || '').trim();
  const routeKey = () => g.location.hash.replace(/\?.*$/, '');
  function unpinCol() {
    if (colTimer) { g.clearTimeout(colTimer); colTimer = 0; }
    if (!colPinned) return;
    colPinned = false; hdr.style.removeProperty('--col');
  }
  function watchCol() {
    if (!hdr || !mainEl) return;
    const remember = () => { colRaf = 0; if (colPinned || loadingNow()) return; const c = colOf(); if (c) { lastCol = c; learned.set(routeKey(), c); } };
    const check = () => {
      if (loadingNow()) {
        if (calm()) return;
        const want = learned.get(routeKey()) || (colPinned ? '' : lastCol);
        if (want) { colPinned = true; hdr.style.setProperty('--col', want); }
        if (colPinned && !colTimer) colTimer = g.setTimeout(unpinCol, 1500);
        return;
      }
      if (colPinned) unpinCol();
      if (!colRaf) colRaf = g.requestAnimationFrame(remember);
    };
    new g.MutationObserver(check).observe(mainEl, { childList: true, subtree: true });
    remember();
  }
  watchCol();

  // ---------- 同步（導覽列被 app.js 重建、aria-current 改變時） ----------
  function sync() {
    if (building) return;
    collect();
    if (!doc.activeElement || !nav.contains(doc.activeElement)) focusIdx = -1;
    relayout();
  }
  const mo = new g.MutationObserver(() => { mo.disconnect(); try { sync(); } finally { mo.takeRecords(); observe(); } });
  function observe() { mo.observe(nav, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-current', 'class'] }); }

  // ---------- 指標：滑鼠移動／拖曳捲動、手指捲動 ----------
  function slotAt(x) {
    const nr = nav.getBoundingClientRect(), n = items.length;
    const xr = x - nr.left - nav.clientLeft - (ref ? ref.pad : 0) + nav.scrollLeft;   // 內容座標（含捲動位置）
    if (!ref) return Math.max(0, Math.min(n - 1, Math.floor(xr / Math.max(1, nav.scrollWidth / n))));
    const cs = ref.cells;
    if (over >= 0 && over < n) { const m = 0.25 * (cs[over][1] - cs[over][0]); if (xr >= cs[over][0] - m && xr < cs[over][1] + m) return over; }   // 遲滯：離開原本那一格 25% 才換，避免邊界抖動
    if (xr < cs[0][0]) return 0;
    for (let i = 0; i < n; i++) if (xr < cs[i][1] + GAP / 2) return i;
    return n - 1;
  }
  function setOver(i) { if (i === over) return; over = i; relayout(); }
  function stopInertia() { if (inertiaRaf) { g.cancelAnimationFrame(inertiaRaf); inertiaRaf = 0; } }
  function inertia(v) {   // 滑鼠拖曳放開後的慣性（px/ms）；指數衰減
    if (calm() || Math.abs(v) < 0.15) return;
    let lt = g.performance.now();
    const step = (t) => {
      const dt = Math.min(34, t - lt); lt = t;
      const before = nav.scrollLeft; nav.scrollLeft = before + v * dt; v *= Math.pow(0.93, dt / 16);
      inertiaRaf = Math.abs(v) > 0.03 && nav.scrollLeft !== before ? g.requestAnimationFrame(step) : 0;
    };
    inertiaRaf = g.requestAnimationFrame(step);
  }
  nav.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || (e.button || 0) > 0 || !items.length) return;   // 觸控／手寫筆：原生捲動（touch-action）
    stopInertia();
    drag = { id: e.pointerId, x0: e.clientX, s0: nav.scrollLeft, on: false, lx: e.clientX, lt: e.timeStamp, v: 0 };
  });
  nav.addEventListener('pointermove', (e) => {
    if (!items.length || e.pointerType !== 'mouse') return;
    hoverX = e.clientX;
    if (drag && e.pointerId === drag.id) {
      if (!drag.on && Math.abs(e.clientX - drag.x0) > DRAG_PX) { drag.on = true; nav.classList.add('dk-drag'); try { nav.setPointerCapture(e.pointerId); } catch (x) { /* 沒有也行 */ } }
      if (drag.on) {
        nav.scrollLeft = drag.s0 - (e.clientX - drag.x0);
        const dt = e.timeStamp - drag.lt; if (dt > 0) { drag.v = 0.7 * drag.v + 0.3 * (-(e.clientX - drag.lx) / dt); drag.lx = e.clientX; drag.lt = e.timeStamp; }
        setOver(slotAt(e.clientX));   // 魚眼跟著游標現在的位置即時變，不是放開才算
      }
      return;
    }
    if (e.buttons === 0) setOver(slotAt(e.clientX));
  });
  function end(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null; nav.classList.remove('dk-drag');
    if (d.on) { suppress = true; g.setTimeout(() => { suppress = false; }, 60); setOver(-1); if (e.timeStamp - d.lt < 80) inertia(d.v); }
  }
  nav.addEventListener('pointerup', end); nav.addEventListener('pointercancel', end);
  nav.addEventListener('lostpointercapture', (e) => { if (e.target === nav) end(e); });   // 隱含捕獲在子項目上（改由 nav 捕獲時會先掉一次），只理會 nav 自己的
  nav.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { hoverX = null; if (!(drag && drag.on)) setOver(-1); } });
  nav.addEventListener('dragstart', (e) => { e.preventDefault(); });   // 連結的原生拖放會讓 pointer 事件被取消（pointercancel）：不要
  nav.addEventListener('click', (e) => { if (suppress) { e.preventDefault(); e.stopPropagation(); } }, true);
  // 手指：原生捲動（pointer 事件會被取消），改用 touch 事件取得手指位置；超過 6px（確定是捲動）才開始魚眼，輕點照常是點擊
  nav.addEventListener('touchstart', (e) => { const t = e.touches[0]; if (!t) return; touchX0 = touchX = t.clientX; touchOn = false; stopInertia(); }, { passive: true });
  nav.addEventListener('touchmove', (e) => {
    const t = e.touches[0]; if (!t || !items.length) return;
    touchX = t.clientX;
    if (!touchOn && Math.abs(touchX - touchX0) > DRAG_PX) { touchOn = true; nav.classList.add('dk-drag'); }
    if (touchOn) setOver(slotAt(touchX));
  }, { passive: true });
  const touchEnd = () => { if (!touchOn) return; touchOn = false; touchX = null; nav.classList.remove('dk-drag'); setOver(-1); };
  nav.addEventListener('touchend', touchEnd, { passive: true }); nav.addEventListener('touchcancel', touchEnd, { passive: true });
  // 捲動（滾輪、觸控板、慣性、拖曳）時內容在游標／手指下滑過：魚眼中心跟著更新；兩側提示也更新
  nav.addEventListener('scroll', () => {
    lastScroll = nav.scrollLeft;
    edges();
    if (progScroll) { progScroll = false; return; }
    if (touchOn && touchX !== null) setOver(slotAt(touchX));
    else if (hoverX !== null && items.length) setOver(slotAt(hoverX));
  }, { passive: true });

  // ---------- 鍵盤 ----------
  const idxOf = (t) => items.findIndex((it) => it.c.contains(t));
  nav.addEventListener('focusin', (e) => {
    const i = idxOf(e.target); if (i < 0) return;
    let fv = true; try { fv = e.target.matches(':focus-visible'); } catch (x) { fv = true; }
    if (fv && i !== focusIdx) { focusIdx = i; relayout(); }
    if (fv) reveal(items[i]);   // Tab／方向鍵聚焦到捲出視野的項目：自動捲入
  });
  nav.addEventListener('focusout', (e) => { if (!e.relatedTarget || !nav.contains(e.relatedTarget)) { if (focusIdx >= 0) { focusIdx = -1; relayout(); } } });
  nav.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
    const fs = items.map((it) => it.f), i = fs.indexOf(e.target);
    if (i < 0) return;
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? fs.length - 1 : Math.max(0, Math.min(fs.length - 1, i + (e.key === 'ArrowRight' ? 1 : -1)));
    e.preventDefault();
    if (j !== i) fs[j].focus();
  });

  // ---------- 尺寸改變、字型載入、偏好改變 ----------
  if (g.ResizeObserver) new g.ResizeObserver(() => { if (items.length) relayout(); }).observe(nav);
  g.addEventListener('resize', () => { if (items.length) relayout(); });
  if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(() => { tw.clear(); pendingCenter = true; firstCenter = true; if (items.length) relayout(); });
  try { g.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => { if (items.length) relayout(); }); } catch (e) { /* 舊瀏覽器 */ }

  observe();
  sync();

  // 給驗證／截圖用：目前每個項目的階級、儲存格寬度、文字模式
  PSR.dock = {
    sync, plan,
    state: () => ({ over, focusIdx, goo: gooOn, gooAllowed: gooAllowed(), scroll: nav.scrollLeft, max: nav.scrollWidth - nav.clientWidth, edge: nav.getAttribute('data-edge') || '',
      items: items.map((it) => ({ label: it.label, t: it.tier, cw: it.cw, vw: it.vw, vh: it.vh, ls: it.c.getAttribute('data-ls'), cur: isCur(it), moving: Math.abs(it.st.w - it.tg.w) > 0.08 || Math.abs(it.st.cx - it.tg.cx) > 0.08 })) }),
    // 測試用：把中心設成第 i 個（等於游標／拖曳到那裡）；-1 = 放開
    hover: (i) => setOver(i)
  };
})(window);
