/* ==========================================================================
   forms.js：三張表單（捐款回報、贊助洽詢、聯絡）的前端驗證與送出
   流程：驗證 → 有錯就在欄位旁顯示中文訊息並跳到第一個錯誤 → 沒錯就 POST JSON 到同源 /api/...
   後端回傳 {ok:true} 或 {ok:false, error:"中文訊息", fields:{欄位:"錯誤"}}
   ========================================================================== */
(function () {
  'use strict';
  var doc = document;
  var EMAIL = 'gammaland10034@gmail.com';
  var NET_MSG = '網路好像不太穩，這次沒有送出。請檢查網路後再試一次，或直接寄信到 ' + EMAIL + '。';

  /* ---------- 小工具 ---------- */
  function val(form, name) { var f = form.elements[name]; return f ? String(f.value).trim() : ''; }
  function checked(form, name) { var f = form.elements[name]; return !!(f && f.checked); }
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  // 在欄位旁顯示（或清除）錯誤
  function setErr(form, name, msg) {
    var f = form.elements[name]; if (!f) return;
    var e = doc.getElementById(f.id + '-err');
    if (msg) { f.setAttribute('aria-invalid', 'true'); if (e) { e.textContent = msg; e.hidden = false; } }
    else { f.removeAttribute('aria-invalid'); if (e) { e.textContent = ''; e.hidden = true; } }
  }
  function clearAll(form) { Array.prototype.forEach.call(form.elements, function (f) { if (f.name) setErr(form, f.name, ''); }); }

  /* ---------- 各表單的驗證規則：回傳 {欄位: 訊息} ---------- */
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }

  var RULES = {
    'donation-form': function (f) {
      var er = {};
      if (!checked(f, 'anonymous') && !val(f, 'name')) er.name = '請填寫姓名，或勾選「匿名捐款」。';
      var a = val(f, 'amount');
      if (!a) er.amount = '請輸入捐款金額。';
      else if (!/^\d+$/.test(a) || parseInt(a, 10) < 1) er.amount = '金額請填 1 以上的整數（單位：新台幣）。';
      var d = val(f, 'transferDate');
      if (!d) er.transferDate = '請選擇轉帳日期。';
      else if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(Date.parse(d))) er.transferDate = '日期格式不正確。';
      else if (d > today()) er.transferDate = '轉帳日期不能晚於今天。';
      if (!/^\d{5}$/.test(val(f, 'last5'))) er.last5 = '請填 5 位數字（轉出帳號的最後 5 碼）。';
      var m = val(f, 'email');
      if (!m) er.email = '請填寫 Email。'; else if (!EMAIL_RE.test(m)) er.email = 'Email 格式不正確，例如 name@example.com。';
      if (checked(f, 'needReceipt') && !val(f, 'receiptTitle')) er.receiptTitle = '需要收據的話，請填寫收據抬頭。';
      if (!checked(f, 'consent')) er.consent = '請先勾選同意個人資料的使用說明。';
      return er;
    },
    'sponsor-form': function (f) {
      var er = {};
      if (!val(f, 'company')) er.company = '請填寫公司或單位名稱。';
      var t = val(f, 'taxId');
      if (t && !/^\d{8}$/.test(t)) er.taxId = '統一編號是 8 碼數字；不確定的話可以先留空。';
      if (!val(f, 'contactName')) er.contactName = '請填寫聯絡人姓名。';
      var m = val(f, 'email');
      if (!m) er.email = '請填寫 Email。'; else if (!EMAIL_RE.test(m)) er.email = 'Email 格式不正確，例如 name@example.com。';
      var p = val(f, 'phone');
      if (!p) er.phone = '請填寫電話。';
      else if (!/^[0-9+\-()#\s]+$/.test(p) || p.replace(/\D/g, '').length < 8) er.phone = '電話格式不正確，請填 8 碼以上的數字，例如 0912-345-678。';
      if (!val(f, 'tier')) er.tier = '請選擇贊助意向（還沒決定可選「還沒決定／其他」）。';
      var msg = val(f, 'message');
      if (!msg) er.message = '請簡單留言，說明想合作的方式或問題。'; else if (msg.length < 5) er.message = '留言再多寫一點點（至少 5 個字）。';
      if (!checked(f, 'consent')) er.consent = '請先勾選同意個人資料的使用說明。';
      return er;
    },
    'contact-form': function (f) {
      var er = {};
      if (!val(f, 'name')) er.name = '請填寫姓名。';
      var m = val(f, 'email');
      if (!m) er.email = '請填寫 Email。'; else if (!EMAIL_RE.test(m)) er.email = 'Email 格式不正確，例如 name@example.com。';
      if (!val(f, 'category')) er.category = '請選擇類別。';
      var msg = val(f, 'message');
      if (!msg) er.message = '請寫下你想說的話。'; else if (msg.length < 10) er.message = '訊息再多寫一點（至少 10 個字），我們比較好回覆。';
      if (!checked(f, 'consent')) er.consent = '請先勾選同意個人資料的使用說明。';
      return er;
    }
  };

  /* ---------- 組成要送出的 JSON（欄位名稱照後端合約） ---------- */
  var PAYLOAD = {
    'donation-form': function (f) {
      var anon = checked(f, 'anonymous'), need = checked(f, 'needReceipt');
      return {
        name: val(f, 'name') || (anon ? '匿名' : ''), anonymous: anon,
        amount: parseInt(val(f, 'amount'), 10), transferDate: val(f, 'transferDate'), last5: val(f, 'last5'),
        email: val(f, 'email'), needReceipt: need, receiptTitle: need ? val(f, 'receiptTitle') : '',
        publicThanks: checked(f, 'publicThanks'), consent: checked(f, 'consent'), website: val(f, 'website')
      };
    },
    'sponsor-form': function (f) {
      return {
        company: val(f, 'company'), taxId: val(f, 'taxId'), contactName: val(f, 'contactName'), email: val(f, 'email'),
        phone: val(f, 'phone'), tier: val(f, 'tier'), message: val(f, 'message'), consent: checked(f, 'consent'), website: val(f, 'website')
      };
    },
    'contact-form': function (f) {
      return { name: val(f, 'name'), email: val(f, 'email'), category: val(f, 'category'), message: val(f, 'message'), consent: checked(f, 'consent'), website: val(f, 'website') };
    }
  };

  var OK_MSG = {
    'sponsor-form': '洽詢已收到，謝謝你！我們預計在 3 個工作日內由專人與你聯繫。',
    'contact-form': '訊息已送出，謝謝你！我們看到後會盡快回覆。'
  };

  /* ---------- 綁定 ---------- */
  Object.keys(RULES).forEach(function (id) {
    var form = doc.getElementById(id);
    if (form) bind(form, id);
  });

  function bind(form, id) {
    var status = form.querySelector('.form-status');
    var btn = form.querySelector('button[type="submit"]');
    var label = btn.querySelector('.btn-label');
    var busy = false;

    function showStatus(kind, text) {
      status.className = 'form-status full ' + (kind === 'ok' ? 'is-ok' : 'is-err');
      status.textContent = text; status.hidden = false;
    }
    function lock(on) {
      busy = on; btn.disabled = on;
      form.setAttribute('aria-busy', on ? 'true' : 'false');
      label.textContent = on ? '送出中…' : label.getAttribute('data-idle');
    }
    function focusFirst(names) {
      for (var i = 0; i < form.elements.length; i++) {
        var f = form.elements[i];
        if (f.name && names.indexOf(f.name) !== -1) { f.focus(); return; }
      }
    }

    // 使用者修改欄位時，馬上清掉那一欄的錯誤
    form.addEventListener('input', function (e) { if (e.target.name) setErr(form, e.target.name, ''); });
    form.addEventListener('change', function (e) { if (e.target.name) setErr(form, e.target.name, ''); });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (busy) return;
      clearAll(form); status.hidden = true;
      var er = RULES[id](form), keys = Object.keys(er);
      if (keys.length) {
        keys.forEach(function (k) { setErr(form, k, er[k]); });
        showStatus('err', '有 ' + keys.length + ' 個欄位需要修正，請看標示的地方。');
        focusFirst(keys);
        return;
      }
      lock(true);
      var ctrl = ('AbortController' in window) ? new AbortController() : null;
      var to = window.setTimeout(function () { if (ctrl) ctrl.abort(); }, 15000);
      fetch(form.getAttribute('data-endpoint'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(PAYLOAD[id](form)), signal: ctrl ? ctrl.signal : undefined
      }).then(function (res) {
        return res.json().then(function (d) { return d; }, function () { return { ok: false, error: '伺服器暫時沒有正確回應，請稍後再試，或寄信到 ' + EMAIL + '。' }; });
      }).then(function (d) {
        window.clearTimeout(to); lock(false);
        if (d && d.ok) { onSuccess(); return; }
        var fk = [];
        if (d && d.fields) Object.keys(d.fields).forEach(function (k) { if (form.elements[k]) { setErr(form, k, d.fields[k]); fk.push(k); } });
        showStatus('err', (d && d.error) || '送出失敗，請稍後再試。');
        if (fk.length) focusFirst(fk);
      }).catch(function () {
        window.clearTimeout(to); lock(false);
        showStatus('err', NET_MSG);
      });
    });

    function onSuccess() {
      if (id === 'donation-form') {
        // 捐款回報成功：同頁換成感謝狀態
        var s2 = doc.getElementById('donate-step2'), th = doc.getElementById('donate-thanks');
        form.reset();
        if (s2) s2.hidden = true;
        if (th) {
          th.hidden = false; th.classList.add('pop-in');
          var h = doc.getElementById('thanks-title'); if (h) h.focus({ preventScroll: true });
          th.scrollIntoView({ block: 'center' });
        }
        return;
      }
      form.reset(); clearAll(form);
      showStatus('ok', OK_MSG[id]);
    }
  }

  /* ---------- 捐款表單專用：常用金額、匿名、收據抬頭 ---------- */
  var df = doc.getElementById('donation-form');
  if (df) {
    var dd = df.elements.transferDate; if (dd) dd.setAttribute('max', today());
    Array.prototype.forEach.call(df.querySelectorAll('[data-amount]'), function (b) {
      b.addEventListener('click', function () { df.elements.amount.value = b.getAttribute('data-amount'); setErr(df, 'amount', ''); });
    });
    var wrap = doc.getElementById('receipt-title-wrap');
    var sync = function () {
      var on = df.elements.needReceipt.checked;
      if (wrap) wrap.hidden = !on;
      if (!on) setErr(df, 'receiptTitle', '');
    };
    df.elements.needReceipt.addEventListener('change', sync); sync();
  }
})();
