(() => {
  'use strict';

  const LS_ACCOUNTS = 'ledger.accounts.v1';
  const LS_TX = 'ledger.transactions.v1';
  const LS_CATS = 'ledger.categories.v1';
  const LS_PIN = 'ledger.pinhash.v1';
  const LS_TOKEN = 'ledger.auth.token.v1';
  const LS_USER = 'ledger.auth.user.v1';
  const LS_LAST_SYNC = 'ledger.sync.lastTime.v1';
  const LS_DEL_ACCS = 'ledger.deleted.accounts.v1';
  const LS_DEL_TX = 'ledger.deleted.transactions.v1';
  const LS_DEBTS = 'ledger.debts.v1';
  const LS_RECURRING = 'ledger.recurring.v1';
  const LS_BUDGETS = 'ledger.budgets.v1';
  const LS_DEL_DEBTS = 'ledger.deleted.debts.v1';
  const LS_CHECKS = 'ledger.checks.v1';
  const LS_DEL_CHECKS = 'ledger.deleted.checks.v1';
  const LS_THEME = 'ledger.theme.v1';
  const LS_CURRENCY = 'ledger.currency.v1';
  const LS_BIO_CRED = 'ledger.biometrics.credId.v1';
  const LS_PRIVACY = 'ledger.privacy.balance.v1';
  const LS_SERVER_URL = 'ledger.server.url.v1';
  const LS_NATIVE_SMS_QUEUE = 'ledger.native.sms.queue.v1';
  const LS_NATIVE_SMS_PROCESSED = 'ledger.native.sms.processed.v1';

  const DEFAULT_INCOME_CATS = ['حقوق', 'سود', 'هدیه', 'فروش', 'سایر درآمد'];
  const DEFAULT_EXPENSE_CATS = ['خرید', 'قبض', 'حمل و نقل', 'درمان', 'تفریح', 'اجاره', 'سایر هزینه'];
  const JALALI_MONTHS = ['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'];

  // ---------- generic helpers ----------
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const pad = (n, len) => String(n).padStart(len, '0');

  function load(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }
  function save(key, value) { localStorage.setItem(key, JSON.stringify(value)); }

  let accounts = load(LS_ACCOUNTS, []);
  let transactions = load(LS_TX, []);
  let categories = load(LS_CATS, { income: DEFAULT_INCOME_CATS, expense: DEFAULT_EXPENSE_CATS });
  let deletedAccounts = load(LS_DEL_ACCS, []);
  let deletedTransactions = load(LS_DEL_TX, []);
  let debts = load(LS_DEBTS, []);
  let recurring = load(LS_RECURRING, []);
  let budgets = load(LS_BUDGETS, []);
  let deletedDebts = load(LS_DEL_DEBTS, []);
  let checks = load(LS_CHECKS, []);
  let deletedChecks = load(LS_DEL_CHECKS, []);
  let currentCurrency = localStorage.getItem(LS_CURRENCY) || 'IRR';

  function persist() {
    save(LS_ACCOUNTS, accounts);
    save(LS_TX, transactions);
    save(LS_CATS, categories);
    save(LS_DEL_ACCS, deletedAccounts);
    save(LS_DEL_TX, deletedTransactions);
    save(LS_DEBTS, debts);
    save(LS_RECURRING, recurring);
    save(LS_BUDGETS, budgets);
    save(LS_DEL_DEBTS, deletedDebts);
    save(LS_CHECKS, checks);
    save(LS_DEL_CHECKS, deletedChecks);
    if (typeof triggerBackgroundSync === 'function') {
      triggerBackgroundSync();
    }
  }

  // ---------- digit / number formatting ----------
  function toPersianDigits(s) { return String(s).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]); }
  function toEnglishDigits(str) {
    return String(str ?? '')
      .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
      .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  }

  function cleanPersianForSearch(str) {
    if (!str) return '';
    return toEnglishDigits(String(str))
      .toLowerCase()
      .replace(/[\u064A\u0649]/g, 'ی') // Arabic Yeh / Alef Maksura -> Persian Yeh
      .replace(/[\u0643]/g, 'ک')       // Arabic Kaf -> Persian Kaf
      .replace(/[\u0622\u0623\u0625]/g, 'ا') // Alef with madd/hamza -> Alef
      .replace(/[\u0629]/g, 'ه')       // Teh Marbuta -> Heh
      .replace(/[\u064B-\u065F\u0670]/g, '') // Arabic diacritics / tanwin / harakat
      .replace(/[\u200B-\u200D\uFEFF]/g, '') // Zero-width spaces & joiners
      .replace(/[\u200C]/g, ' ')      // Half-space (ZWNJ) -> space
      .replace(/[-_.,/\\()]/g, ' ')   // Punctuation to space
      .replace(/\s+/g, ' ')
      .trim();
  }

  function matchPersianSearch(target, query) {
    const cleanTarget = cleanPersianForSearch(target);
    const cleanQ = cleanPersianForSearch(query);
    if (!cleanQ) return true;
    const tokens = cleanQ.split(' ').filter(Boolean);
    return tokens.every(token => cleanTarget.includes(token));
  }

  const CURRENCY_LABELS = {
    IRR: 'ریال',
    IRT: 'تومان',
    USD: 'دلار ($)',
    EUR: 'یورو (€)',
    AED: 'درهم',
    GOLD: 'میلی‌گرم طلا ۱۸',
    SILVER: 'گرم نقره',
    COPPER: 'گرم مس',
    USDT: 'تتر (USDT)',
    BTC: 'بیت‌کوین (BTC)',
    ETH: 'اتریوم (ETH)',
    TON: 'تون‌کوین (TON)',
    TRX: 'ترون (TRX)'
  };

  function getCurrencyLabel() {
    return CURRENCY_LABELS[currentCurrency] || 'ریال';
  }

  function getAccountCurrencyLabel(currCode) {
    return CURRENCY_LABELS[currCode] || currCode || 'ریال';
  }

  function formatMoney(amountInIrr) {
    let val = Number(amountInIrr || 0);
    if (currentCurrency === 'IRT') {
      val = Math.round(val / 10);
    }
    return toPersianDigits(Math.round(val).toLocaleString('en-US'));
  }

  function toman(n) { return formatMoney(n); }

  function attachAmountFormatting(input) {
    input.addEventListener('input', () => {
      const cursorFromEnd = input.value.length - input.selectionStart;
      let raw = toEnglishDigits(input.value).replace(/[^\d]/g, '');
      raw = raw.replace(/^0+(?=\d)/, '');
      const formatted = raw ? Number(raw).toLocaleString('en-US') : '';
      input.value = formatted;
      const pos = Math.max(0, input.value.length - cursorFromEnd);
      input.setSelectionRange(pos, pos);
    });
  }
  function getAmountValue(input) {
    return Number(toEnglishDigits(input.value).replace(/[^\d]/g, '')) || 0;
  }
  function setAmountValue(input, n) {
    input.value = n ? Number(n).toLocaleString('en-US') : '';
  }

  // ---------- Jalali calendar utilities ----------
  // Accurate Gregorian -> Jalali conversion (well-known compact algorithm)
  function g2j(gy, gm, gd) {
    const g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
    const gy2 = (gm > 2) ? (gy + 1) : gy;
    let days = 355666 + (365 * gy) + Math.floor((gy2 + 3) / 4) - Math.floor((gy2 + 99) / 100) + Math.floor((gy2 + 399) / 400) + gd + g_d_m[gm - 1];
    let jy = -1595 + (33 * Math.floor(days / 12053));
    days %= 12053;
    jy += 4 * Math.floor(days / 1461);
    days %= 1461;
    if (days > 365) {
      jy += Math.floor((days - 1) / 365);
      days = (days - 1) % 365;
    }
    let jm, jd;
    if (days < 186) {
      jm = 1 + Math.floor(days / 31);
      jd = 1 + (days % 31);
    } else {
      jm = 7 + Math.floor((days - 186) / 30);
      jd = 1 + ((days - 186) % 30);
    }
    return [jy, jm, jd];
  }

  function isJalaliLeap(jy) {
    const r = ((jy % 33) + 33) % 33;
    return [1, 5, 9, 13, 17, 22, 26, 30].includes(r);
  }
  function jalaliMonthLength(jy, jm) {
    if (jm <= 6) return 31;
    if (jm <= 11) return 30;
    return isJalaliLeap(jy) ? 30 : 29;
  }
  function getTodayJalali() {
    const now = new Date();
    return g2j(now.getFullYear(), now.getMonth() + 1, now.getDate());
  }
  function formatJalaliStr(jy, jm, jd) { return `${pad(jy, 4)}-${pad(jm, 2)}-${pad(jd, 2)}`; }
  function parseJalaliStr(s) {
    const [jy, jm, jd] = String(s).split('-').map(Number);
    return { jy, jm, jd };
  }
  function todayJalaliStr() { const [jy, jm, jd] = getTodayJalali(); return formatJalaliStr(jy, jm, jd); }
  function thisMonthKey() { const [jy, jm] = getTodayJalali(); return `${pad(jy, 4)}-${pad(jm, 2)}`; }
  function monthKey(dateStr) { return dateStr.slice(0, 7); }
  function persianDate(dateStr) {
    if (!dateStr) return '';
    const { jy, jm, jd } = parseJalaliStr(dateStr);
    if (!jy || !jm || !jd) return dateStr;
    return `${toPersianDigits(jd)} ${JALALI_MONTHS[jm - 1]} ${toPersianDigits(jy)}`;
  }

  // ---------- Jalali date <select> builders ----------
  function buildYearOptions(sel, centerJy, before = 6, after = 2) {
    sel.innerHTML = '';
    for (let y = centerJy - before; y <= centerJy + after; y++) {
      const o = document.createElement('option');
      o.value = y; o.textContent = toPersianDigits(y);
      sel.appendChild(o);
    }
  }
  function buildMonthOptions(sel, includeAll) {
    sel.innerHTML = '';
    if (includeAll) {
      const o = document.createElement('option');
      o.value = 'all'; o.textContent = 'همهٔ ماه‌ها';
      sel.appendChild(o);
    }
    JALALI_MONTHS.forEach((name, i) => {
      const o = document.createElement('option');
      o.value = i + 1; o.textContent = name;
      sel.appendChild(o);
    });
  }
  function buildDayOptions(sel, jy, jm, selectedDay) {
    sel.innerHTML = '';
    const len = jalaliMonthLength(jy, jm) || 31;
    for (let d = 1; d <= len; d++) {
      const o = document.createElement('option');
      o.value = d; o.textContent = toPersianDigits(d);
      sel.appendChild(o);
    }
    sel.value = Math.min(selectedDay || 1, len);
  }
  function setDateSelectValues(ySel, mSel, dSel, jy, jm, jd) {
    buildYearOptions(ySel, jy);
    ySel.value = jy;
    buildMonthOptions(mSel, false);
    mSel.value = jm;
    buildDayOptions(dSel, jy, jm, jd);
  }
  function attachDateGroupEvents(ySel, mSel, dSel) {
    const rebuild = () => buildDayOptions(dSel, Number(ySel.value), Number(mSel.value), Number(dSel.value) || 1);
    ySel.addEventListener('change', rebuild);
    mSel.addEventListener('change', rebuild);
  }
  function buildMonthYearFilterSelects(monthSel, yearSel, includeAllMonth) {
    buildMonthOptions(monthSel, includeAllMonth);
    const [jy, jm] = getTodayJalali();
    buildYearOptions(yearSel, jy, 6, 1);
    monthSel.value = includeAllMonth ? 'all' : jm;
    yearSel.value = jy;
  }

  // ---------- account balances ----------
  function accountBalance(accId) {
    const acc = accounts.find(a => a.id === accId);
    if (!acc) return 0;
    let bal = Number(acc.initialBalance) || 0;
    for (const t of transactions) {
      if (t.type === 'income' && t.accountId === accId) {
        bal += Number(t.amount);
      } else if (t.type === 'expense' && t.accountId === accId) {
        bal -= Number(t.amount);
      } else if (t.type === 'transfer') {
        if (t.accountId === accId) {
          bal -= (Number(t.amount) + (Number(t.fee) || 0));
        }
        if (t.toAccountId === accId) {
          bal += Number(t.amount);
        }
      }
    }
    return bal;
  }

  // Calculate equivalent value of an account in IRR
  function accountIrrValue(accId) {
    const acc = accounts.find(a => a.id === accId);
    if (!acc) return 0;
    const bal = accountBalance(accId);
    const curr = acc.currency || 'IRR';
    if (curr === 'IRR') return bal;
    const rate = Number(acc.irrRate) || 1;
    return bal * rate;
  }

  function totalBalance() {
    return accounts.reduce((sum, a) => sum + accountIrrValue(a.id), 0);
  }

  // Balance available for a NEW expense or transfer on this account, undoing the effect of the
  // transaction currently being edited (if any) so editing doesn't double-count against itself.
  function availableBalance(accId, excludeTxId) {
    let bal = accountBalance(accId);
    if (excludeTxId) {
      const orig = transactions.find(t => t.id === excludeTxId);
      if (orig) {
        if (orig.type === 'income' && orig.accountId === accId) bal -= Number(orig.amount);
        else if (orig.type === 'expense' && orig.accountId === accId) bal += Number(orig.amount);
        else if (orig.type === 'transfer') {
          if (orig.accountId === accId) bal += (Number(orig.amount) + (Number(orig.fee) || 0));
          if (orig.toAccountId === accId) bal -= Number(orig.amount);
        }
      }
    }
    return bal;
  }

  // ---------- toast ----------
  let toastTimer = null;
  function toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
  }

  function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // ================= PIN LOCK =================
  async function sha256Hex(str) {
    if (window.crypto && crypto.subtle) {
      try {
        const enc = new TextEncoder().encode(str);
        const buf = await crypto.subtle.digest('SHA-256', enc);
        return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
      } catch (e) { /* fall through */ }
    }
    let h = 0;
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
    return 'fb' + h.toString(16);
  }

  let pinMode = null; // 'setup1' | 'setup2' | 'unlock'
  let pendingFirstPin = null;

  const lockScreen = document.getElementById('lockScreen');
  const lockTitle = document.getElementById('lockTitle');
  const lockSub = document.getElementById('lockSub');
  const pinInput1 = document.getElementById('pinInput1');
  const pinInput2 = document.getElementById('pinInput2');
  const lockError = document.getElementById('lockError');
  const btnPinSubmit = document.getElementById('btnPinSubmit');

  function initLock() {
    const stored = localStorage.getItem(LS_PIN);
    lockScreen.classList.remove('hidden');
    pinInput1.classList.remove('hidden');
    pinInput2.classList.add('hidden');
    pinInput1.value = ''; pinInput2.value = '';
    lockError.classList.add('hidden');
    if (!stored) {
      pinMode = 'setup1';
      lockTitle.textContent = 'یک پین برای برنامه انتخاب کن';
      lockSub.textContent = '۴ تا ۶ رقم — برای محافظت از اطلاعاتت';
      btnPinSubmit.textContent = 'ادامه';
    } else {
      pinMode = 'unlock';
      lockTitle.textContent = 'ورود به دفترداری';
      lockSub.textContent = 'پین خود را وارد کن یا از حسگر استفاده کن';
      btnPinSubmit.textContent = 'ورود';
      checkBiometricAvailability();
      // Auto prompt biometrics if enabled
      const hasNativeBio = Boolean(window.DaftardariNative?.isBiometricAvailable?.());
      if (localStorage.getItem(LS_BIO_CRED) && (window.DaftardariNative?.isNativeApp?.() ? hasNativeBio : window.PublicKeyCredential)) {
        setTimeout(() => {
          authenticateBiometrics(true).catch(() => {});
        }, 350);
      }
    }
    setTimeout(() => pinInput1.focus(), 60);
  }

  // Biometrics (Native Android BiometricPrompt + WebAuthn fallback)
  const btnBiometricLogin = document.getElementById('btnBiometricLogin');

  function getNativeBiometricUnavailableMsg() {
    const status = window.DaftardariNative?.getBiometricStatus?.() || 'unavailable';
    if (status === 'none_enrolled') return 'ابتدا اثر انگشت یا چهره را در تنظیمات گوشی خود ثبت کنید.';
    if (status === 'no_hardware') return 'این گوشی حسگر اثر انگشت یا تشخیص چهره ندارد.';
    if (status === 'hw_unavailable') return 'حسگر بیومتریک موقتاً در دسترس نیست.';
    return 'حسگر اثر انگشت یا چهره روی این گوشی فعال نیست.';
  }

  async function checkBiometricAvailability() {
    const credId = localStorage.getItem(LS_BIO_CRED);
    const isNative = Boolean(window.DaftardariNative?.isNativeApp?.());
    const hasNativeBio = Boolean(window.DaftardariNative?.isBiometricAvailable?.());
    const canUseBio = isNative ? hasNativeBio : Boolean(window.PublicKeyCredential);
    if (canUseBio && credId && btnBiometricLogin) {
      btnBiometricLogin.classList.remove('hidden');
    }
    const setupBtn = document.getElementById('btnSetupBiometrics');
    if (setupBtn && credId && canUseBio) {
      setupBtn.textContent = '✓ ورود با اثر انگشت / چهره فعال است (تنظیم مجدد)';
    }
  }

  async function registerBiometrics() {
    if (window.DaftardariNative?.isNativeApp?.()) {
      if (!window.DaftardariNative.isBiometricAvailable?.()) {
        toast(getNativeBiometricUnavailableMsg());
        return;
      }
      window.onNativeBiometricResult = (ok, errMsg, errorCode) => {
        if (ok) {
          localStorage.setItem(LS_BIO_CRED, 'native-biometric-enabled');
          btnBiometricLogin?.classList.remove('hidden');
          const setupBtn = document.getElementById('btnSetupBiometrics');
          if (setupBtn) setupBtn.textContent = '✓ ورود با اثر انگشت / چهره فعال است (تنظیم مجدد)';
          toast('ورود با اثر انگشت با موفقیت فعال شد ✓');
        } else if (errorCode === 10 || errorCode === 13 || String(errMsg || '').includes('پین')) {
          toast('فعال‌سازی اثر انگشت لغو شد');
        } else {
          toast(errMsg ? `خطای اثر انگشت: ${errMsg}` : 'فعال‌سازی اثر انگشت ناموفق بود');
        }
      };
      window.DaftardariNative.authenticateBiometric(
        'فعال‌سازی اثر انگشت',
        'برای فعال‌سازی ورود سریع، اثر انگشت خود را تأیید کنید'
      );
      return;
    }

    if (!window.PublicKeyCredential) {
      toast('دستگاه یا مرورگر شما از ورود بیومتریک پشتیبانی نمی‌کند.');
      return;
    }
    try {
      const challenge = new Uint8Array(32);
      window.crypto.getRandomValues(challenge);
      const userId = new Uint8Array(16);
      window.crypto.getRandomValues(userId);

      const credential = await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: { name: 'دفترداری — Daftardari' },
          user: {
            id: userId,
            name: 'user@daftardari.local',
            displayName: 'کاربر دفترداری'
          },
          pubKeyCredParams: [{ alg: -7, type: 'public-key' }, { alg: -257, type: 'public-key' }],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required'
          },
          timeout: 60000
        }
      });

      if (credential) {
        const rawId = btoa(String.fromCharCode(...new Uint8Array(credential.rawId)));
        localStorage.setItem(LS_BIO_CRED, rawId);
        toast('ورود بیومتریک (اثر انگشت / چهره) با موفقیت فعال شد');
      }
    } catch (err) {
      console.warn('Biometric registration error:', err);
      toast('فعال‌سازی بیومتریک لغو شد یا با خطا مواجه گردید');
    }
  }

  async function authenticateBiometrics(isAutoPrompt = false) {
    const credIdBase64 = localStorage.getItem(LS_BIO_CRED);
    if (!credIdBase64) return;

    if (window.DaftardariNative?.isNativeApp?.()) {
      if (!window.DaftardariNative.isBiometricAvailable?.()) {
        if (!isAutoPrompt) toast(getNativeBiometricUnavailableMsg());
        return;
      }
      window.onNativeBiometricResult = (ok, errMsg, errorCode) => {
        if (ok) {
          lockScreen.classList.add('hidden');
          toast('ورود با اثر انگشت با موفقیت انجام شد');
        } else if (errorCode === 10 || errorCode === 13 || String(errMsg || '').includes('پین')) {
          // User canceled or tapped "استفاده از پین" — stay quiet so they can type PIN
        } else if (!isAutoPrompt || (errorCode !== 5)) {
          toast('تأیید اثر انگشت ناموفق بود. لطفاً با پین وارد شوید.');
        }
      };
      window.DaftardariNative.authenticateBiometric(
        'ورود به دفترداری',
        'اثر انگشت خود را برای باز کردن برنامه تأیید کنید'
      );
      return;
    }

    if (!navigator.credentials) return;

    try {
      const challenge = new Uint8Array(32);
      window.crypto.getRandomValues(challenge);
      const rawId = Uint8Array.from(atob(credIdBase64), c => c.charCodeAt(0));

      const assertion = await navigator.credentials.get({
        publicKey: {
          challenge,
          allowCredentials: [{
            id: rawId,
            type: 'public-key'
          }],
          userVerification: 'required',
          timeout: 60000
        }
      });

      if (assertion) {
        lockScreen.classList.add('hidden');
        toast('ورود با حسگر بیومتریک با موفقیت انجام شد');
      }
    } catch (err) {
      console.warn('Biometric auth failed:', err);
      toast('تأیید بیومتریک ناموفق بود. لطفاً با پین وارد شوید.');
    }
  }

  btnBiometricLogin?.addEventListener('click', () => authenticateBiometrics(false));
  document.getElementById('btnSetupBiometrics')?.addEventListener('click', registerBiometrics);

  async function handlePinSubmit() {
    lockError.classList.add('hidden');
    if (pinMode === 'setup1') {
      const p1 = toEnglishDigits(pinInput1.value.trim());
      if (p1.length < 4) { lockError.textContent = 'پین باید حداقل ۴ رقم باشد'; lockError.classList.remove('hidden'); return; }
      pendingFirstPin = p1;
      pinMode = 'setup2';
      lockTitle.textContent = 'پین را دوباره وارد کن';
      pinInput1.classList.add('hidden');
      pinInput2.classList.remove('hidden');
      pinInput2.value = '';
      pinInput2.focus();
      btnPinSubmit.textContent = 'تأیید و ذخیره';
      return;
    }
    if (pinMode === 'setup2') {
      const p2 = toEnglishDigits(pinInput2.value.trim());
      if (p2 !== pendingFirstPin) {
        lockError.textContent = 'دو پین یکسان نیستند، دوباره تلاش کن';
        lockError.classList.remove('hidden');
        pendingFirstPin = null;
        pinMode = 'setup1';
        pinInput1.classList.remove('hidden');
        pinInput1.value = '';
        pinInput2.classList.add('hidden');
        lockTitle.textContent = 'یک پین برای برنامه انتخاب کن';
        btnPinSubmit.textContent = 'ادامه';
        pinInput1.focus();
        return;
      }
      localStorage.setItem(LS_PIN, await sha256Hex(p2));
      lockScreen.classList.add('hidden');
      return;
    }
    if (pinMode === 'unlock') {
      const p1 = toEnglishDigits(pinInput1.value.trim());
      const hash = await sha256Hex(p1);
      if (hash === localStorage.getItem(LS_PIN)) {
        lockScreen.classList.add('hidden');
      } else {
        lockError.textContent = 'پین اشتباه است';
        lockError.classList.remove('hidden');
        pinInput1.value = '';
        pinInput1.focus();
      }
    }
  }
  btnPinSubmit.addEventListener('click', handlePinSubmit);
  [pinInput1, pinInput2].forEach(inp => inp.addEventListener('keydown', e => { if (e.key === 'Enter') handlePinSubmit(); }));

  // change PIN panel
  const changePinPanel = document.getElementById('changePinPanel');
  document.getElementById('btnOpenChangePin').addEventListener('click', () => {
    changePinPanel.classList.toggle('hidden');
  });
  document.getElementById('btnSaveNewPin').addEventListener('click', async () => {
    const cur = toEnglishDigits(document.getElementById('cpCurrent').value.trim());
    const n1 = toEnglishDigits(document.getElementById('cpNew1').value.trim());
    const n2 = toEnglishDigits(document.getElementById('cpNew2').value.trim());
    const err = document.getElementById('cpError');
    err.classList.add('hidden');
    const curHash = await sha256Hex(cur);
    if (curHash !== localStorage.getItem(LS_PIN)) { err.textContent = 'پین فعلی اشتباه است'; err.classList.remove('hidden'); return; }
    if (n1.length < 4 || n1 !== n2) { err.textContent = 'پین جدید باید حداقل ۴ رقم و با تکرار یکسان باشد'; err.classList.remove('hidden'); return; }
    localStorage.setItem(LS_PIN, await sha256Hex(n1));
    changePinPanel.classList.add('hidden');
    document.getElementById('cpCurrent').value = '';
    document.getElementById('cpNew1').value = '';
    document.getElementById('cpNew2').value = '';
    toast('پین جدید ذخیره شد');
  });

  // ================= NAVIGATION & BACK BUTTON HANDLING =================
  const views = ['dashboard', 'accounts', 'transactions', 'debts', 'reports', 'sms'];
  let currentActiveView = 'dashboard';
  let isNavigatingHistory = false;

  function navTo(name, pushHistory = true) {
    if (!views.includes(name)) name = 'dashboard';
    currentActiveView = name;
    views.forEach(v => {
      const el = document.getElementById('view-' + v);
      if (el) el.classList.toggle('hidden', v !== name);
    });
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.nav === name));
    if (name === 'dashboard') renderDashboard();
    if (name === 'accounts') renderAccounts();
    if (name === 'transactions') renderTransactionsView();
    if (name === 'debts') renderDebtsView();
    if (name === 'reports') renderReports();

    if (pushHistory && !isNavigatingHistory) {
      history.pushState({ type: 'view', view: name }, '');
    }
  }
  document.querySelectorAll('[data-nav]').forEach(el => el.addEventListener('click', () => navTo(el.dataset.nav)));

  // Setup initial state for back button handling
  try {
    history.replaceState({ type: 'view', view: 'dashboard' }, '');
  } catch (e) {}

  window.addEventListener('popstate', async (e) => {
    // 1. If any modal is open, close the topmost modal
    const openModals = Array.from(document.querySelectorAll('.modal-overlay:not(.hidden)'));
    if (openModals.length > 0) {
      // Don't close modalConfirm blindly if it's the exit confirmation itself
      const topModal = openModals[openModals.length - 1];
      if (topModal === modalConfirm) {
        closeModal(modalConfirm);
        history.pushState({ type: 'view', view: currentActiveView }, '');
        return;
      }
      closeModal(topModal);
      // Stay on current view in history
      history.pushState({ type: 'view', view: currentActiveView }, '');
      return;
    }

    // 2. If not on dashboard, navigate back to dashboard
    if (currentActiveView !== 'dashboard') {
      isNavigatingHistory = true;
      navTo('dashboard', false);
      isNavigatingHistory = false;
      history.pushState({ type: 'view', view: 'dashboard' }, '');
      return;
    }

    // 3. If on dashboard and user presses back: ask confirmation before exit
    // Re-push state so user doesn't leave immediately
    history.pushState({ type: 'view', view: 'dashboard' }, '');
    const shouldExit = await showConfirm('آیا می‌خواهید از برنامه خارج شوید؟', {
      okText: 'خروج از برنامه',
      cancelText: 'ادامه کار',
      danger: true
    });
    if (shouldExit) {
      // Allow browser to exit or go back in history
      window.history.go(-2);
    }
  });

  // Privacy State: default hidden (hidden by default)
  let isBalanceHidden = localStorage.getItem(LS_PRIVACY) !== 'visible';

  function renderDashboard() {
    const curLabel = getCurrencyLabel();
    const balanceEl = document.getElementById('totalBalance');
    const eyeBtn = document.getElementById('btnToggleBalancePrivacy');

    if (isBalanceHidden) {
      balanceEl.textContent = '••••••••';
      balanceEl.classList.add('blurred');
      if (eyeBtn) eyeBtn.textContent = '👁️';
    } else {
      balanceEl.textContent = toman(totalBalance());
      balanceEl.classList.remove('blurred');
      if (eyeBtn) eyeBtn.textContent = '🙈';
    }

    document.getElementById('totalBalanceSub').textContent = curLabel;
    document.querySelectorAll('.unit-label').forEach(el => el.textContent = curLabel);

    const mk = thisMonthKey();
    let inc = 0, exp = 0;
    for (const t of transactions) {
      if (monthKey(t.date) !== mk) continue;
      if (t.type === 'income') inc += Number(t.amount);
      else if (t.type === 'expense') exp += Number(t.amount);
      // Transfers are excluded from income/expense metrics
    }
    document.getElementById('monthIncome').textContent = toman(inc);
    document.getElementById('monthExpense').textContent = toman(exp);

    // Smart Insights & Month-End Expense Forecasting
    renderSmartInsights(inc, exp);

    // Overdue / upcoming debts & cheques check for dashboard alerts
    renderDashboardAlerts();

    const strip = document.getElementById('dashAccounts');
    strip.innerHTML = '';
    if (!accounts.length) {
      strip.innerHTML = `
        <div class="empty-state" style="min-width:100%;display:flex;flex-direction:column;align-items:center;gap:8px;padding:16px;">
          <span>هنوز حسابی ثبت نشده است.</span>
          <button type="button" class="btn-primary btn-sm" id="btnDashAddAccount">+ ثبت اولین حساب</button>
        </div>
      `;
      document.getElementById('btnDashAddAccount')?.addEventListener('click', () => openAccountModal(null));
    } else {
      const sortedAccounts = getSortedAccounts(accounts);
      sortedAccounts.forEach(a => strip.appendChild(accountCardEl(a)));
    }

    const list = document.getElementById('dashTransactions');
    const recent = [...transactions].sort((a, b) => b.date.localeCompare(a.date) || (b.time || '').localeCompare(a.time || '') || (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 5);
    list.innerHTML = '';
    if (!recent.length) list.innerHTML = '<p class="empty-state">هنوز تراکنشی ثبت نشده.</p>';
    else recent.forEach(t => list.appendChild(txRowEl(t)));
  }

  document.getElementById('btnToggleBalancePrivacy')?.addEventListener('click', () => {
    isBalanceHidden = !isBalanceHidden;
    localStorage.setItem(LS_PRIVACY, isBalanceHidden ? 'hidden' : 'visible');
    renderDashboard();
  });

  function renderSmartInsights(inc, exp) {
    const el = document.getElementById('dashSmartInsights');
    if (!el) return;
    const [jy, jm, jd] = getTodayJalali();
    const monthLen = jalaliMonthLength(jy, jm) || 30;
    const elapsedDays = Math.max(1, jd);
    const remainingDays = Math.max(0, monthLen - jd);
    const curLabel = getCurrencyLabel();

    if (exp === 0 && inc === 0) {
      el.classList.add('hidden');
      return;
    }

    el.classList.remove('hidden');
    const dailyVelocity = Math.round(exp / elapsedDays);
    const projectedMonthExp = Math.round(dailyVelocity * monthLen);

    let statusClass = 'neutral';
    let adviceText = '';
    let icon = '📊';

    if (inc > 0) {
      if (projectedMonthExp > inc) {
        statusClass = 'danger';
        icon = '⚠️';
        const diff = projectedMonthExp - inc;
        adviceText = `با این روند خرج‌کرد، پیش‌بینی می‌شود مخارج پایان ماه حدود <strong>${toman(diff)} ${curLabel}</strong> بیش از درآمد شما باشد. پیشنهاد می‌شود هزینه‌های اختیاری را کنترل کنید.`;
      } else if (projectedMonthExp <= inc * 0.7) {
        statusClass = 'success';
        icon = '🌟';
        const savings = inc - projectedMonthExp;
        adviceText = `روند مخارج شما بسیار عالی است! پیش‌بینی می‌شود تا پایان ماه بتوانید حدود <strong>${toman(savings)} ${curLabel}</strong> پس‌انداز داشته باشید.`;
      } else {
        statusClass = 'good';
        icon = '✅';
        adviceText = `مخارج شما متناسب با درآمد ماهانه کنترل شده است و در وضعیت باثبات مالی قرار دارید.`;
      }
    } else {
      adviceText = `بر اساس ${toPersianDigits(elapsedDays)} روز سپری شده، میانگین هزینه روزانه <strong>${toman(dailyVelocity)} ${curLabel}</strong> و تخمین هزینه کل ماه <strong>${toman(projectedMonthExp)} ${curLabel}</strong> است.`;
    }

    el.innerHTML = `
      <div class="smart-insights-header">
        <div class="smart-insights-title">
          <span>${icon} هوش مالی و پیش‌بینی پایان ماه</span>
        </div>
        <span class="smart-insights-days">${toPersianDigits(remainingDays)} روز تا پایان ${JALALI_MONTHS[jm - 1]}</span>
      </div>
      <div class="smart-insights-metrics">
        <div class="si-metric">
          <span class="si-label">میانگین خرج روزانه</span>
          <strong class="si-val">${toman(dailyVelocity)} <small>${curLabel}</small></strong>
        </div>
        <div class="si-metric">
          <span class="si-label">پیش‌بینی هزینه پایان ماه</span>
          <strong class="si-val ${projectedMonthExp > inc && inc > 0 ? 'danger' : ''}">${toman(projectedMonthExp)} <small>${curLabel}</small></strong>
        </div>
      </div>
      <div class="smart-insights-advice ${statusClass}">
        ${adviceText}
      </div>
    `;
  }

  function renderDashboardAlerts() {
    const debtAlertEl = document.getElementById('dashDebtAlert');
    const checkAlertEl = document.getElementById('dashCheckAlert');
    const today = todayJalaliStr();

    // 1. Debts alert
    if (debtAlertEl) {
      const unsettledDebts = debts.filter(d => !d.isSettled);
      const dueSoonDebts = unsettledDebts.filter(d => d.dueDate && d.dueDate <= today);
      if (dueSoonDebts.length > 0) {
        debtAlertEl.classList.remove('hidden');
        debtAlertEl.innerHTML = `⚠️ توجه: شما <strong>${toPersianDigits(dueSoonDebts.length)}</strong> مورد سررسید بدهی یا طلب معوقه دارید. جهت مشاهده کلیک کنید ←`;
        debtAlertEl.style.cursor = 'pointer';
        debtAlertEl.onclick = () => { navTo('debts'); switchDebtsViewTab('debts'); };
      } else {
        debtAlertEl.classList.add('hidden');
      }
    }

    // 2. Cheques alert
    if (checkAlertEl) {
      const pendingChecks = checks.filter(c => c.status === 'pending');
      const dueOrOverdueChecks = pendingChecks.filter(c => c.dueDate && c.dueDate <= today);
      if (dueOrOverdueChecks.length > 0) {
        checkAlertEl.classList.remove('hidden');
        checkAlertEl.innerHTML = `📑 یادآور چک: شما <strong>${toPersianDigits(dueOrOverdueChecks.length)}</strong> فقره چک با سررسید امروز یا معوقه دارید. جهت مدیریت کلیک کنید ←`;
        checkAlertEl.style.cursor = 'pointer';
        checkAlertEl.onclick = () => { navTo('debts'); switchDebtsViewTab('checks'); };
      } else {
        checkAlertEl.classList.add('hidden');
      }
    }
  }

  function getSortedAccounts(list = accounts) {
    return [...list].sort((a, b) => {
      const pinA = a.isPinned ? 1 : 0;
      const pinB = b.isPinned ? 1 : 0;
      if (pinA !== pinB) return pinB - pinA;

      if (a.isPinned && b.isPinned) {
        const orderA = typeof a.sortOrder === 'number' ? a.sortOrder : 0;
        const orderB = typeof b.sortOrder === 'number' ? b.sortOrder : 0;
        if (orderA !== orderB) return orderA - orderB;
        return (b.createdAt || 0) - (a.createdAt || 0);
      }

      const orderA = typeof a.sortOrder === 'number' ? a.sortOrder : 0;
      const orderB = typeof b.sortOrder === 'number' ? b.sortOrder : 0;
      if (orderA !== orderB && typeof a.sortOrder === 'number' && typeof b.sortOrder === 'number') {
        return orderA - orderB;
      }
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }

  function getSortedPinnedAccounts() {
    return accounts
      .filter(a => a.isPinned && !a.isDeleted)
      .sort((a, b) => {
        const orderA = typeof a.sortOrder === 'number' ? a.sortOrder : 0;
        const orderB = typeof b.sortOrder === 'number' ? b.sortOrder : 0;
        if (orderA !== orderB) return orderA - orderB;
        return (b.createdAt || 0) - (a.createdAt || 0);
      });
  }

  function movePinnedAccount(id, dir) {
    const pinned = getSortedPinnedAccounts();
    const idx = pinned.findIndex(x => x.id === id);
    if (idx === -1) return;

    const targetIdx = dir === 'prev' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= pinned.length) return;

    const [moved] = pinned.splice(idx, 1);
    pinned.splice(targetIdx, 0, moved);

    const now = Date.now();
    pinned.forEach((acc, i) => {
      acc.sortOrder = i;
      acc.updatedAt = now;
    });

    persist();
    renderAccounts();
    renderDashboard();
    syncTxAccountPickers();
    toast('ترتیب حساب‌های پین‌شده جابجا شد 🔄');
  }

  function movePinnedAccountToIndex(sourceId, targetId) {
    if (sourceId === targetId) return;
    const pinned = getSortedPinnedAccounts();
    const srcIdx = pinned.findIndex(x => x.id === sourceId);
    const tgtIdx = pinned.findIndex(x => x.id === targetId);
    if (srcIdx === -1 || tgtIdx === -1) return;

    const [moved] = pinned.splice(srcIdx, 1);
    pinned.splice(tgtIdx, 0, moved);

    const now = Date.now();
    pinned.forEach((acc, i) => {
      acc.sortOrder = i;
      acc.updatedAt = now;
    });

    persist();
    renderAccounts();
    renderDashboard();
    syncTxAccountPickers();
    toast('ترتیب حساب‌های پین‌شده جابجا شد 🔄');
  }

  function accountCardEl(a) {
    const bal = accountBalance(a.id);
    const curr = a.currency || 'IRR';
    const currLabel = getAccountCurrencyLabel(curr);
    const isPinned = !!a.isPinned;
    const pinnedList = isPinned ? getSortedPinnedAccounts() : [];
    const pinIndex = isPinned ? pinnedList.findIndex(x => x.id === a.id) : -1;

    const div = document.createElement('div');
    div.className = `account-card ${isPinned ? 'pinned' : ''}`;
    div.dataset.accId = a.id;
    if (isPinned) {
      div.draggable = true;
    }

    let equivHtml = '';
    if (curr !== 'IRR' && a.irrRate && a.irrRate > 1) {
      const irrVal = bal * a.irrRate;
      equivHtml = `<span class="account-equiv">معادل: ${toman(irrVal)} ${getCurrencyLabel()}</span>`;
    }

    const reorderBtnsHtml = isPinned && pinnedList.length > 1 ? `
      <div class="acc-reorder-group" title="جابجایی ترتیب حساب‌های پین‌شده">
        <button type="button" class="acc-move-btn acc-move-prev" data-move-id="${escapeHtml(a.id)}" data-dir="prev" ${pinIndex <= 0 ? 'disabled' : ''} title="انتقال به قبل (جلوتر)"></button>
        <button type="button" class="acc-move-btn acc-move-next" data-move-id="${escapeHtml(a.id)}" data-dir="next" ${pinIndex >= pinnedList.length - 1 ? 'disabled' : ''} title="انتقال به بعد (عقب‌تر)"></button>
      </div>
    ` : '';

    div.innerHTML = `
      <div class="account-card-header">
        <span class="account-bank">${escapeHtml(a.bankName || 'بدون نام بانک')}</span>
        <div class="acc-header-actions">
          ${reorderBtnsHtml}
          <button type="button" class="acc-pin-btn ${isPinned ? 'active' : ''}" data-pin-id="${escapeHtml(a.id)}" title="${isPinned ? 'برداشتن پین' : 'پین کردن در بالا'}">
            ${isPinned ? '📌 سنجاق‌شده' : '📍 پین'}
          </button>
        </div>
      </div>
      <div class="account-card-main">
        <h4 class="account-label">${escapeHtml(a.label)}</h4>
        ${a.accountNumber ? `<span class="account-number">${escapeHtml(a.accountNumber)}</span>` : ''}
      </div>
      <div class="account-card-balance-row">
        <span class="account-balance ${bal < 0 ? 'neg' : ''}">${toPersianDigits(Math.round(bal).toLocaleString('en-US'))} <small>${currLabel}</small></span>
        ${equivHtml}
      </div>
      <div class="acc-card-actions">
        <button type="button" class="acc-hist-btn" data-hist-id="${escapeHtml(a.id)}">📋 گردش و تاریخچه</button>
        <span style="font-size:11px;color:var(--ink-muted);">⚙️ تنظیمات</span>
      </div>
    `;

    // Drag and Drop listeners for pinned accounts
    if (isPinned) {
      div.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/plain', a.id);
        div.classList.add('dragging');
      });
      div.addEventListener('dragend', () => {
        div.classList.remove('dragging');
        document.querySelectorAll('.account-card.drag-over').forEach(el => el.classList.remove('drag-over'));
      });
      div.addEventListener('dragover', (e) => {
        e.preventDefault();
        div.classList.add('drag-over');
      });
      div.addEventListener('dragleave', () => {
        div.classList.remove('drag-over');
      });
      div.addEventListener('drop', (e) => {
        e.preventDefault();
        div.classList.remove('drag-over');
        const sourceId = e.dataTransfer.getData('text/plain');
        if (sourceId && sourceId !== a.id) {
          movePinnedAccountToIndex(sourceId, a.id);
        }
      });
    }

    div.addEventListener('click', (e) => {
      const moveBtn = e.target.closest('[data-move-id]');
      if (moveBtn) {
        e.stopPropagation();
        const dir = moveBtn.dataset.dir;
        movePinnedAccount(a.id, dir);
        return;
      }
      const pinBtn = e.target.closest('[data-pin-id]');
      if (pinBtn) {
        e.stopPropagation();
        a.isPinned = !a.isPinned;
        const now = Date.now();
        a.updatedAt = now;
        if (a.isPinned) {
          const pinned = getSortedPinnedAccounts();
          const maxOrder = pinned.reduce((max, x) => Math.max(max, typeof x.sortOrder === 'number' ? x.sortOrder : -1), -1);
          a.sortOrder = maxOrder + 1;
        } else {
          delete a.sortOrder;
        }
        getSortedPinnedAccounts().forEach((acc, i) => {
          acc.sortOrder = i;
        });
        persist();
        renderAccounts();
        renderDashboard();
        syncTxAccountPickers();
        toast(a.isPinned ? 'حساب در بالای فهرست پین شد 📌' : 'پین حساب برداشته شد');
        return;
      }
      const histBtn = e.target.closest('[data-hist-id]');
      if (histBtn) {
        e.stopPropagation();
        openAccountHistoryModal(a.id);
        return;
      }
      openAccountModal(a.id);
    });
    return div;
  }

  function txRowEl(t) {
    const acc = accounts.find(a => a.id === t.accountId);
    const toAcc = t.toAccountId ? accounts.find(a => a.id === t.toAccountId) : null;
    const row = document.createElement('div');
    row.className = 'tx-row';

    let icon = '↑';
    let sign = '−';
    let subText = '';
    const timeFormatted = t.time ? ` (${toPersianDigits(t.time)})` : '';
    const dateFormatted = `${persianDate(t.date)}${timeFormatted}`;

    if (t.type === 'income') {
      icon = '↓';
      sign = '+';
      subText = `${acc ? escapeHtml(acc.label) : 'بدون حساب'} · ${dateFormatted}${t.note ? ' · ' + escapeHtml(t.note) : ''}`;
    } else if (t.type === 'transfer') {
      icon = '⇄';
      sign = '';
      const srcName = acc ? escapeHtml(acc.label) : 'حساب مبدأ';
      const dstName = toAcc ? escapeHtml(toAcc.label) : 'حساب مقصد';
      const feeText = (t.fee && Number(t.fee) > 0) ? ` · کارمزد: ${toman(t.fee)}` : '';
      subText = `${srcName} ← ${dstName}${feeText} · ${dateFormatted}${t.note ? ' · ' + escapeHtml(t.note) : ''}`;
    } else {
      icon = '↑';
      sign = '−';
      subText = `${acc ? escapeHtml(acc.label) : 'بدون حساب'} · ${dateFormatted}${t.note ? ' · ' + escapeHtml(t.note) : ''}`;
    }

    row.innerHTML = `
      <div class="tx-icon ${t.type}">${icon}</div>
      <div class="tx-meta">
        <p class="tx-category">${escapeHtml(t.category)}</p>
        <p class="tx-sub">${subText}</p>
      </div>
      <div class="tx-amount ${t.type}">${sign}${toman(t.amount)}</div>
    `;
    row.addEventListener('click', () => openTxModal(t.id));
    return row;
  }

  // ================= ACCOUNTS =================
  let accountSearchQuery = '';

  function renderAccounts() {
    const grid = document.getElementById('accountsList');
    const empty = document.getElementById('accountsEmpty');
    grid.innerHTML = '';

    const q = accountSearchQuery.trim();
    const filtered = accounts.filter(a => {
      if (!q) return true;
      const haystack = `${a.label || ''} ${a.bankName || ''} ${a.accountNumber || ''} ${getAccountCurrencyLabel(a.currency || 'IRR')} ${a.currency || ''} ${a.note || ''}`;
      return matchPersianSearch(haystack, q);
    });

    const sorted = getSortedAccounts(filtered);

    empty.classList.toggle('hidden', sorted.length > 0);
    sorted.forEach(a => grid.appendChild(accountCardEl(a)));
    refreshAccountSelects();
  }

  const accountSearchInput = document.getElementById('accountSearchInput');
  accountSearchInput?.addEventListener('input', (e) => {
    accountSearchQuery = e.target.value || '';
    renderAccounts();
  });

  function refreshAccountSelects() {
    const filterSel = document.getElementById('filterAccount');
    const txSel = document.getElementById('txAccount');
    const txToSel = document.getElementById('txToAccount');
    const smsSel = document.getElementById('smsAccount');
    const currentFilter = filterSel.value;
    const currentTxSrc = txSel.value;
    const currentTxDst = txToSel ? txToSel.value : '';
    const currentDebtAcc = document.getElementById('debtAccount')?.value || '';
    const currentDebtPayAcc = document.getElementById('debtPayAccount')?.value || '';
    const currentCheckAcc = document.getElementById('checkAccount')?.value || '';
    const currentSmsAcc = smsSel?.value || '';

    const sortedAccs = getSortedAccounts(accounts);

    filterSel.innerHTML = '<option value="all">همهٔ حساب‌ها</option>' +
      sortedAccs.map(a => `<option value="${escapeHtml(a.id)}">${a.isPinned ? '📌 ' : ''}${escapeHtml(a.label)} (${getAccountCurrencyLabel(a.currency || 'IRR')})</option>`).join('');
    filterSel.value = [...filterSel.options].some(o => o.value === currentFilter) ? currentFilter : 'all';

    const opts = '<option value="">— بدون حساب (شخصی) —</option>' +
      sortedAccs.map(a => `<option value="${escapeHtml(a.id)}">${a.isPinned ? '📌 ' : ''}${escapeHtml(a.label)} (${getAccountCurrencyLabel(a.currency || 'IRR')})</option>`).join('');
    txSel.innerHTML = opts;
    if (smsSel) {
      smsSel.innerHTML = opts;
      if ([...smsSel.options].some(o => o.value === currentSmsAcc)) smsSel.value = currentSmsAcc;
    }
    const debtSel = document.getElementById('debtAccount');
    if (debtSel) {
      debtSel.innerHTML = opts;
      if ([...debtSel.options].some(o => o.value === currentDebtAcc)) debtSel.value = currentDebtAcc;
    }
    const debtPaySel = document.getElementById('debtPayAccount');
    if (debtPaySel) {
      debtPaySel.innerHTML = opts;
      if ([...debtPaySel.options].some(o => o.value === currentDebtPayAcc)) debtPaySel.value = currentDebtPayAcc;
    }
    const checkSel = document.getElementById('checkAccount');
    if (checkSel) {
      checkSel.innerHTML = opts;
      if ([...checkSel.options].some(o => o.value === currentCheckAcc)) checkSel.value = currentCheckAcc;
    }

    if (txSel && [...txSel.options].some(o => o.value === currentTxSrc)) txSel.value = currentTxSrc;

    if (txToSel) {
      const destOpts = '<option value="">— انتخاب حساب مقصد —</option>' +
        sortedAccs.map(a => `<option value="${escapeHtml(a.id)}">${a.isPinned ? '📌 ' : ''}${escapeHtml(a.label)} (${getAccountCurrencyLabel(a.currency || 'IRR')})</option>`).join('');
      txToSel.innerHTML = destOpts;
      if ([...txToSel.options].some(o => o.value === currentTxDst)) txToSel.value = currentTxDst;
    }

    const reportAccSel = document.getElementById('reportAccountSel');
    if (reportAccSel) {
      const curReport = reportAccSel.value;
      reportAccSel.innerHTML = '<option value="all">همهٔ حساب‌ها</option>' +
        sortedAccs.map(a => `<option value="${escapeHtml(a.id)}">${a.isPinned ? '📌 ' : ''}${escapeHtml(a.label)} (${getAccountCurrencyLabel(a.currency || 'IRR')})</option>`).join('');
      if ([...reportAccSel.options].some(o => o.value === curReport)) reportAccSel.value = curReport;
    }

    syncTxAccountPickers();
  }

  const accountForm = document.getElementById('accountForm');
  const modalAccount = document.getElementById('modalAccount');
  const accInitialInput = document.getElementById('accInitial');
  const accCurrencySel = document.getElementById('accCurrency');
  const accIrrRateInput = document.getElementById('accIrrRate');
  const accRateWrap = document.getElementById('accRateWrap');
  const accUnitLabel = document.getElementById('accUnitLabel');
  const accRateHistoryWrap = document.getElementById('accRateHistoryWrap');
  const accRateHistoryList = document.getElementById('accRateHistoryList');

  const accCurrentWrap = document.getElementById('accCurrentWrap');
  const accCurrentBalanceInput = document.getElementById('accCurrentBalanceInput');
  const accCurrentUnitLabel = document.getElementById('accCurrentUnitLabel');
  const btnOpenAccountHistory = document.getElementById('btnOpenAccountHistory');

  attachAmountFormatting(accInitialInput);
  attachAmountFormatting(accIrrRateInput);
  attachAmountFormatting(accCurrentBalanceInput);

  function updateAccountCurrencyUI() {
    const curr = accCurrencySel.value;
    const isIrr = curr === 'IRR';
    accRateWrap.classList.toggle('hidden', isIrr);
    const currLabel = getAccountCurrencyLabel(curr);
    if (accUnitLabel) accUnitLabel.textContent = currLabel;
    if (accCurrentUnitLabel) accCurrentUnitLabel.textContent = currLabel;
  }

  accCurrencySel?.addEventListener('change', updateAccountCurrencyUI);

  function openAccountModal(id) {
    const isEdit = !!id;
    document.getElementById('accountModalTitle').textContent = isEdit ? 'ویرایش حساب' : 'حساب جدید';
    document.getElementById('btnDeleteAccount').classList.toggle('hidden', !isEdit);
    btnOpenAccountHistory?.classList.toggle('hidden', !isEdit);

    if (isEdit) {
      const a = accounts.find(x => x.id === id);
      document.getElementById('accId').value = a.id;
      document.getElementById('accLabel').value = a.label;
      document.getElementById('accBank').value = a.bankName || '';
      document.getElementById('accNumber').value = a.accountNumber || '';
      accCurrencySel.value = a.currency || 'IRR';
      setAmountValue(accInitialInput, a.initialBalance);
      setAmountValue(accIrrRateInput, a.irrRate || 1);
      document.getElementById('accNote').value = a.note || '';

      // Set and show current balance for direct editing
      const currentBal = accountBalance(a.id);
      accCurrentWrap.classList.remove('hidden');
      setAmountValue(accCurrentBalanceInput, currentBal);

      // Render rate history if any
      const history = a.rateHistory || [];
      if (history.length > 0) {
        accRateHistoryWrap.classList.remove('hidden');
        accRateHistoryList.innerHTML = history.slice(-5).reverse().map(h => `
          <div class="rate-hist-item">
            <span>${persianDate(h.date)}:</span>
            <strong>${toPersianDigits(Number(h.rate).toLocaleString('en-US'))} ریال</strong>
          </div>
        `).join('');
      } else {
        accRateHistoryWrap.classList.add('hidden');
      }
      document.getElementById('accIsPinned').checked = !!a.isPinned;
    } else {
      accountForm.reset();
      document.getElementById('accId').value = '';
      document.getElementById('accIsPinned').checked = false;
      accCurrencySel.value = 'IRR';
      setAmountValue(accInitialInput, 0);
      setAmountValue(accIrrRateInput, 1);
      accCurrentWrap.classList.add('hidden');
      accRateHistoryWrap.classList.add('hidden');
    }
    const accSmsInput = document.getElementById('accSmsInput');
    if (accSmsInput) accSmsInput.value = '';

    updateAccountCurrencyUI();
    showModal(modalAccount);
  }

  function detectBankFromSms(text, sender = '') {
    const norm = normalizePersianText(text || '');
    const senderLower = String(sender || '').trim().toLowerCase();

    // 1. Iranian card BIN prefixes (8-digit Blu before 6-digit Saman)
    const binList = [
      ['62198619', 'بلو بانک'],
      ['603799', 'بانک ملی'], ['170019', 'بانک ملی'], ['589905', 'بانک ملی'],
      ['610433', 'بانک ملت'], ['991975', 'بانک ملت'],
      ['603769', 'بانک صادرات'],
      ['627353', 'بانک تجارت'], ['585983', 'بانک تجارت'],
      ['589210', 'بانک سپه'], ['627381', 'بانک سپه'], ['639370', 'بانک سپه'], ['636949', 'بانک سپه'], ['639599', 'بانک سپه'], ['505801', 'بانک سپه'],
      ['603770', 'بانک کشاورزی'], ['639217', 'بانک کشاورزی'],
      ['628023', 'بانک مسکن'],
      ['621986', 'بانک سامان'],
      ['502229', 'بانک پاسارگاد'], ['639347', 'بانک پاسارگاد'],
      ['622106', 'بانک پارسیان'], ['639194', 'بانک پارسیان'], ['627884', 'بانک پارسیان'],
      ['504172', 'بانک رسالت'],
      ['606373', 'بانک مهر ایران'],
      ['636214', 'بانک آینده'],
      ['504706', 'بانک شهر'], ['502806', 'بانک شهر'],
      ['639346', 'بانک سینا'],
      ['502938', 'بانک دی'],
      ['627412', 'بانک اقتصاد نوین'],
      ['639607', 'بانک سرمایه'],
      ['505416', 'بانک گردشگری'],
      ['589463', 'بانک رفاه'],
      ['627488', 'بانک کارآفرین'], ['502910', 'بانک کارآفرین'],
      ['505785', 'بانک ایران زمین'],
      ['627760', 'پست بانک'],
      ['502908', 'بانک توسعه تعاون'],
      ['585947', 'بانک خاورمیانه'],
      ['627648', 'بانک توسعه صادرات'], ['207177', 'بانک توسعه صادرات'],
      ['627961', 'بانک صنعت و معدن']
    ];
    for (const [bin, bank] of binList) {
      if (norm.includes(bin)) return bank;
    }

    // 2. Sender IDs / shortcodes
    if (senderLower) {
      const senderRules = [
        [['melli', 'bankmelli', 'bmi', '9820002000', '983000711'], 'بانک ملی'],
        [['mellat', 'bankmellat'], 'بانک ملت'],
        [['saderat', 'bsi', 'sepehr'], 'بانک صادرات'],
        [['tejarat', 'banktejarat'], 'بانک تجارت'],
        [['sepah', 'banksepah', 'omidbank'], 'بانک سپه'],
        [['keshavarzi', 'bki'], 'بانک کشاورزی'],
        [['maskan', 'bankmaskan'], 'بانک مسکن'],
        [['blubank', 'blu'], 'بلو بانک'],
        [['saman', 'samanbank', 'sb24'], 'بانک سامان'],
        [['pasargad', 'bpi', 'wepod'], 'بانک پاسارگاد'],
        [['parsian', 'pec'], 'بانک پارسیان'],
        [['resalat', 'rqbank'], 'بانک رسالت'],
        [['mehriran', 'qmb'], 'بانک مهر ایران'],
        [['ayandeh', 'ba24'], 'بانک آینده'],
        [['shahr', 'shahrbank'], 'بانک شهر'],
        [['sina', 'sinabank'], 'بانک سینا'],
        [['daybank'], 'بانک دی'],
        [['enbank', 'eghtesad'], 'بانک اقتصاد نوین'],
        [['sarmayeh'], 'بانک سرمایه'],
        [['gardeshgari', 'tourism'], 'بانک گردشگری'],
        [['refah', 'refahbank'], 'بانک رفاه'],
        [['karafarin'], 'بانک کارآفرین'],
        [['iranzamin'], 'بانک ایران زمین'],
        [['postbank'], 'پست بانک'],
        [['ttbank', 'taavon'], 'بانک توسعه تعاون']
      ];
      for (const [keys, bank] of senderRules) {
        if (keys.some(k => senderLower.includes(k))) return bank;
      }
    }

    // 3. Persian bank names in text
    const textRules = [
      [/بلو\s*بانک|بلوبانک/, 'بلو بانک'],
      [/بانک\s+ملی|بام\s+ملی/, 'بانک ملی'],
      [/بانک\s+ملت/, 'بانک ملت'],
      [/بانک\s+صادرات|سپهر\s+صادرات/, 'بانک صادرات'],
      [/بانک\s+تجارت/, 'بانک تجارت'],
      [/بانک\s+سپه|امید\s*بانک/, 'بانک سپه'],
      [/بانک\s+کشاورزی/, 'بانک کشاورزی'],
      [/بانک\s+مسکن/, 'بانک مسکن'],
      [/بانک\s+سامان/, 'بانک سامان'],
      [/بانک\s+پاسارگاد|ویپاد/, 'بانک پاسارگاد'],
      [/بانک\s+پارسیان/, 'بانک پارسیان'],
      [/بانک\s+رسالت/, 'بانک رسالت'],
      [/مهر\s*ایران|قرض\s*الحسنه\s*مهر/, 'بانک مهر ایران'],
      [/بانک\s+آینده/, 'بانک آینده'],
      [/بانک\s+شهر|شهرنت/, 'بانک شهر'],
      [/بانک\s+سینا/, 'بانک سینا'],
      [/بانک\s+دی/, 'بانک دی'],
      [/اقتصاد\s*نوین/, 'بانک اقتصاد نوین'],
      [/بانک\s+سرمایه/, 'بانک سرمایه'],
      [/بانک\s+گردشگری/, 'بانک گردشگری'],
      [/بانک\s+رفاه/, 'بانک رفاه'],
      [/بانک\s+کارآفرین/, 'بانک کارآفرین'],
      [/ایران\s*زمین/, 'بانک ایران زمین'],
      [/پست\s*بانک/, 'پست بانک'],
      [/توسعه\s+تعاون/, 'بانک توسعه تعاون'],
      [/بانک\s+خاورمیانه/, 'بانک خاورمیانه'],
      [/توسعه\s+صادرات/, 'بانک توسعه صادرات'],
      [/صنعت\s+و\s+معدن/, 'بانک صنعت و معدن']
    ];
    for (const [re, bank] of textRules) {
      if (re.test(norm)) return bank;
    }

    const matchBank = norm.match(/بانک\s+([^\s،,:\n]{2,15})/);
    if (matchBank && !['مرکزی', 'داری', 'شما', 'خود', 'های'].includes(matchBank[1])) {
      return `بانک ${matchBank[1]}`;
    }
    return '';
  }

  function parseBankSmsForAccount(text) {
    const norm = normalizePersianText(text);
    const result = { bankName: '', accountNumber: '', balance: 0, note: '' };

    // 1. Detect Bank Name (strip leading "بانک " since btnAccParseSms prepends it if needed)
    const detected = detectBankFromSms(norm);
    if (detected) {
      result.bankName = detected.replace(/^بانک\s+/, '');
    }

    // 2. Detect Account or Card Number
    let accMatch = norm.match(/(?:حساب|کارت)[:\s]*([\d\-]{3,25})/);
    if (!accMatch) accMatch = norm.match(/(?:برداشت|واریز|خرید|پرداخت|انتقال)[:\s]*([\d\-]{5,25})/);
    if (accMatch) {
      result.accountNumber = accMatch[1].replace(/\D/g, '');
    }

    // 3. Extract Balance (مانده / موجودی)
    let balMatch = norm.match(/(?:مانده|موجودی|مانده حساب|موجودی حساب)[:\s]*[+-]?\s*([\d,]+)(?:\s*(ریال|تومان))?/i);
    if (balMatch) {
      let bal = parseInt(balMatch[1].replace(/,/g, ''), 10) || 0;
      if (balMatch[2] === 'تومان' || (!balMatch[2] && /تومان/.test(norm))) {
        bal = bal * 10; // convert Toman to Rial
      }
      result.balance = bal;
    } else {
      // Fallback: look for general amount if message is a balance inquiry
      let m = norm.match(/\b\d{1,3}(?:,\d{3})+\b/);
      if (m) {
        let bal = parseInt(m[0].replace(/,/g, ''), 10) || 0;
        if (/تومان/.test(norm)) bal = bal * 10;
        result.balance = bal;
      }
    }

    return result;
  }

  document.getElementById('btnAccParseSms')?.addEventListener('click', () => {
    const text = document.getElementById('accSmsInput')?.value.trim();
    if (!text) {
      toast('متن پیامک بانک را وارد کنید');
      return;
    }
    const info = parseBankSmsForAccount(text);

    if (info.bankName && !document.getElementById('accBank').value) {
      document.getElementById('accBank').value = `بانک ${info.bankName}`;
    }
    if (info.accountNumber) {
      document.getElementById('accNumber').value = info.accountNumber;
    }
    if (!document.getElementById('accLabel').value) {
      const bLabel = info.bankName ? `بانک ${info.bankName}` : 'حساب بانکی';
      const tail = info.accountNumber ? ` (${info.accountNumber.slice(-4)})` : '';
      document.getElementById('accLabel').value = `${bLabel}${tail}`;
    }
    if (info.balance) {
      setAmountValue(accInitialInput, info.balance);
    }
    toast('اطلاعات حساب و موجودی از پیامک استخراج شد ✅');
  });

  document.getElementById('btnAddAccount').addEventListener('click', () => openAccountModal(null));

  btnOpenAccountHistory?.addEventListener('click', () => {
    const id = document.getElementById('accId').value;
    if (id) {
      closeModal(modalAccount);
      openAccountHistoryModal(id);
    }
  });

  accountForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('accId').value;
    const currency = accCurrencySel.value;
    const newRate = currency === 'IRR' ? 1 : (getAmountValue(accIrrRateInput) || 1);

    const now = Date.now();
    const today = todayJalaliStr();

    let rateHistory = [];
    let initialBalance = getAmountValue(accInitialInput);

    if (id) {
      const existing = accounts.find(a => a.id === id);
      rateHistory = existing?.rateHistory ? [...existing.rateHistory] : [];
      if (existing && existing.irrRate && existing.irrRate !== newRate) {
        rateHistory.push({ date: today, rate: newRate, timestamp: now });
      }

      // Check if user directly edited the current balance
      const desiredCurrentBal = getAmountValue(accCurrentBalanceInput);
      const computedCurrentBal = accountBalance(id);
      if (desiredCurrentBal !== computedCurrentBal) {
        // Adjust initialBalance directly without creating dummy transactions:
        // currentBalance = initialBalance + netTxDelta => newInitial = desiredCurrentBal - netTxDelta
        const netTxDelta = computedCurrentBal - (Number(existing.initialBalance) || 0);
        initialBalance = desiredCurrentBal - netTxDelta;
      }
    } else if (currency !== 'IRR') {
      rateHistory.push({ date: today, rate: newRate, timestamp: now });
    }

    const data = {
      label: document.getElementById('accLabel').value.trim(),
      bankName: document.getElementById('accBank').value.trim(),
      accountNumber: toEnglishDigits(document.getElementById('accNumber').value.trim()),
      currency,
      irrRate: newRate,
      rateHistory,
      initialBalance,
      isPinned: !!document.getElementById('accIsPinned').checked,
      note: document.getElementById('accNote').value.trim(),
    };

    if (id) {
      const existing = accounts.find(a => a.id === id);
      if (data.isPinned && !existing.isPinned) {
        const pinned = getSortedPinnedAccounts();
        const maxOrder = pinned.reduce((max, x) => Math.max(max, typeof x.sortOrder === 'number' ? x.sortOrder : -1), -1);
        data.sortOrder = maxOrder + 1;
      } else if (!data.isPinned) {
        data.sortOrder = 0;
      }
      Object.assign(existing, data, { updatedAt: now });
      toast('حساب به‌روزرسانی شد');
    } else {
      if (data.isPinned) {
        const pinned = getSortedPinnedAccounts();
        const maxOrder = pinned.reduce((max, x) => Math.max(max, typeof x.sortOrder === 'number' ? x.sortOrder : -1), -1);
        data.sortOrder = maxOrder + 1;
      } else {
        data.sortOrder = 0;
      }
      accounts.push({ id: uid(), createdAt: now, updatedAt: now, isDeleted: false, ...data });
      toast('حساب اضافه شد');
    }
    getSortedPinnedAccounts().forEach((acc, i) => {
      acc.sortOrder = i;
    });
    persist();
    closeModal(modalAccount);
    renderAccounts();
    renderDashboard();
  });

  document.getElementById('btnDeleteAccount').addEventListener('click', async () => {
    const id = document.getElementById('accId').value;
    if (!id) return;
    const ok = await showConfirm('این حساب حذف شود؟ تراکنش‌های مرتبط، بدون‌حساب می‌شوند.', { danger: true, okText: 'حذف شود' });
    if (!ok) return;
    accounts = accounts.filter(a => a.id !== id);
    deletedAccounts.push({ id, updatedAt: Date.now(), isDeleted: true });
    transactions.forEach(t => { if (t.accountId === id) { t.accountId = null; t.updatedAt = Date.now(); } });
    persist();
    closeModal(modalAccount);
    renderAccounts();
    renderDashboard();
    toast('حساب حذف شد');
  });

  // ================= ACCOUNT TRANSACTION HISTORY MODAL =================
  const modalAccountHistory = document.getElementById('modalAccountHistory');
  const accHistoryTitle = document.getElementById('accHistoryTitle');
  const accHistorySub = document.getElementById('accHistorySub');
  const accHistorySummary = document.getElementById('accHistorySummary');
  const accHistoryList = document.getElementById('accHistoryList');
  const accHistoryEmpty = document.getElementById('accHistoryEmpty');

  function openAccountHistoryModal(accId) {
    const acc = accounts.find(a => a.id === accId);
    if (!acc) return;

    const curr = acc.currency || 'IRR';
    const currLabel = getAccountCurrencyLabel(curr);
    accHistoryTitle.textContent = `گردش حساب: ${acc.label}`;
    accHistorySub.textContent = `${acc.bankName || 'بانک نامشخص'}${acc.accountNumber ? ' · ' + acc.accountNumber : ''}`;

    // Filter all transactions concerning this account
    const accTx = transactions
      .filter(t => t.accountId === accId || t.toAccountId === accId)
      .sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || '') || (a.createdAt || 0) - (b.createdAt || 0));

    // Calculate chronological balance before and after each transaction
    let runningBal = Number(acc.initialBalance) || 0;
    const historyEntries = [];

    accTx.forEach(t => {
      const balBefore = runningBal;
      let change = 0;
      let txClass = t.type;
      let txDesc = t.category;

      if (t.type === 'income') {
        change = Number(t.amount);
        runningBal += change;
      } else if (t.type === 'expense') {
        change = -Number(t.amount);
        runningBal += change;
      } else if (t.type === 'transfer') {
        if (t.accountId === accId) {
          // outgoing transfer
          const fee = Number(t.fee) || 0;
          change = -(Number(t.amount) + fee);
          runningBal += change;
          const dst = accounts.find(x => x.id === t.toAccountId);
          txDesc = `انتقال به: ${dst ? dst.label : 'حساب دیگر'}${fee > 0 ? ` (کارمزد: ${toman(fee)})` : ''}`;
          txClass = 'expense';
        } else if (t.toAccountId === accId) {
          // incoming transfer
          change = Number(t.amount);
          runningBal += change;
          const src = accounts.find(x => x.id === t.accountId);
          txDesc = `انتقال از: ${src ? src.label : 'حساب دیگر'}`;
          txClass = 'income';
        }
      }

      historyEntries.push({
        id: t.id,
        date: t.date,
        time: t.time || '',
        type: txClass,
        desc: txDesc,
        note: t.note || '',
        amount: Math.abs(change),
        balBefore,
        balAfter: runningBal
      });
    });

    const finalBal = accountBalance(acc.id);
    let equivText = '';
    if (curr !== 'IRR' && acc.irrRate && acc.irrRate > 1) {
      equivText = ` | معادل ریالی: ${toman(finalBal * acc.irrRate)} ${getCurrencyLabel()}`;
    }

    accHistorySummary.innerHTML = `
      <div class="acc-hist-sum-row">
        <span>موجودی اولیه:</span>
        <strong>${toPersianDigits(Number(acc.initialBalance || 0).toLocaleString('en-US'))} ${currLabel}</strong>
      </div>
      <div class="acc-hist-sum-row">
        <span>مانده فعلی (نهایی):</span>
        <strong style="color:var(--accent-dark);font-size:15px;">${toPersianDigits(Math.round(finalBal).toLocaleString('en-US'))} ${currLabel}</strong>
      </div>
      <div class="acc-hist-sum-row">
        <span>تعداد تراکنش‌ها:</span>
        <strong>${toPersianDigits(accTx.length)} مورد${equivText}</strong>
      </div>
    `;

    accHistoryList.innerHTML = '';
    if (historyEntries.length === 0) {
      accHistoryEmpty.classList.remove('hidden');
    } else {
      accHistoryEmpty.classList.add('hidden');
      // Show newest first for convenient viewing
      [...historyEntries].reverse().forEach(h => {
        const item = document.createElement('div');
        item.className = `acc-hist-card ${h.type}`;
        item.title = 'جهت ویرایش یا حذف این تراکنش کلیک کنید';
        item.innerHTML = `
          <div class="acc-hist-top">
            <span class="acc-hist-cat">${escapeHtml(h.desc)}</span>
            <span class="acc-hist-date">${persianDate(h.date)}${h.time ? ' <small style="opacity:0.85">(' + toPersianDigits(h.time) + ')</small>' : ''}</span>
          </div>
          <div class="acc-hist-top">
            <span style="font-size:11px;color:var(--ink-muted);">مبلغ:</span>
            <span class="acc-hist-amt ${h.type}">${h.type === 'income' ? '+' : '−'}${toPersianDigits(Math.round(h.amount).toLocaleString('en-US'))} ${currLabel}</span>
          </div>
          <div class="acc-hist-flow">
            <span>قبل: <strong>${toPersianDigits(Math.round(h.balBefore).toLocaleString('en-US'))}</strong></span>
            <span class="acc-flow-arrow">⬅</span>
            <span>بعد: <strong>${toPersianDigits(Math.round(h.balAfter).toLocaleString('en-US'))} ${currLabel}</strong></span>
          </div>
          ${h.note ? `<p class="acc-hist-note">یادداشت: ${escapeHtml(h.note)}</p>` : ''}
          <div style="font-size:10.5px;color:var(--ink-muted);text-align:left;margin-top:2px;opacity:0.85;">✏️ برای ویرایش یا حذف لمس کنید</div>
        `;
        item.addEventListener('click', () => {
          closeModal(modalAccountHistory);
          openTxModal(h.id);
        });
        accHistoryList.appendChild(item);
      });
    }

    showModal(modalAccountHistory);
  }
  const modalTx = document.getElementById('modalTx');
  const txForm = document.getElementById('txForm');
  const txAmountInput = document.getElementById('txAmount');
  const txTransferFeeInput = document.getElementById('txTransferFee');
  attachAmountFormatting(txAmountInput);
  if (txTransferFeeInput) attachAmountFormatting(txTransferFeeInput);
  let currentTxType = 'income';

  const txDateY = document.getElementById('txDateY');
  const txDateM = document.getElementById('txDateM');
  const txDateD = document.getElementById('txDateD');
  attachDateGroupEvents(txDateY, txDateM, txDateD);

  function populateCategorySelectGeneric(selId, type, withCustom) {
    const sel = document.getElementById(selId);
    if (!sel) return;
    if (type === 'transfer') {
      sel.innerHTML = '<option value="انتقال">انتقال بین‌حسابی</option>';
      return;
    }
    const list = type === 'income' ? categories.income : categories.expense;
    sel.innerHTML = list.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('') +
      (withCustom ? '<option value="__custom__">+ دستهٔ جدید…</option>' : '');
  }

  function updateTxTypeUI(type) {
    currentTxType = type;
    document.querySelectorAll('#modalTx .type-btn').forEach(b => b.classList.toggle('active', b.dataset.type === type));
    const isTransfer = type === 'transfer';
    document.getElementById('txAccountDestWrap').classList.toggle('hidden', !isTransfer);
    document.getElementById('txTransferFeeWrap')?.classList.toggle('hidden', !isTransfer);
    document.getElementById('txCategoryWrap').classList.toggle('hidden', isTransfer);
    document.getElementById('customCategoryWrap').classList.add('hidden');
    populateCategorySelectGeneric('txCategory', currentTxType, true);
    txCategoryPicker?.updateBtnText();
    txCategoryPicker?.renderPickerItems();
  }

  document.querySelectorAll('#modalTx .type-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      updateTxTypeUI(btn.dataset.type);
    });
  });

  document.getElementById('txCategory').addEventListener('change', (e) => {
    document.getElementById('customCategoryWrap').classList.toggle('hidden', e.target.value !== '__custom__');
  });

  const txAmountUnitLabel = document.getElementById('txAmountUnitLabel');
  const txAmountCurrencyHint = document.getElementById('txAmountCurrencyHint');
  const txAccountSelect = document.getElementById('txAccount');

  // ---------- Searchable Compact Account Picker ----------
  function setupSearchableAccountPicker(cfg) {
    const { btn, btnText, dropdown, searchInput, list, hiddenSelect, defaultLabel, emptyValue = '' } = cfg;
    if (!btn || !dropdown || !list || !hiddenSelect) return null;

    let filterText = '';

    function renderPickerItems() {
      list.innerHTML = '';
      const q = filterText.trim().toLowerCase();

      // Empty / Default item
      const emptyDiv = document.createElement('div');
      const isSelected = (!hiddenSelect.value && !emptyValue) || (hiddenSelect.value === emptyValue);
      emptyDiv.className = `acc-picker-item ${isSelected ? 'selected' : ''}`;
      emptyDiv.innerHTML = `<span class="acc-picker-item-label">${escapeHtml(defaultLabel)}</span>`;
      emptyDiv.addEventListener('click', (e) => {
        e.stopPropagation();
        hiddenSelect.value = emptyValue;
        hiddenSelect.dispatchEvent(new Event('change', { bubbles: true }));
        updateBtnText();
        close();
      });
      list.appendChild(emptyDiv);

      const sorted = getSortedAccounts(accounts);
      const filtered = sorted.filter(a => {
        if (!q) return true;
        const haystack = `${a.label || ''} ${a.bankName || ''} ${a.accountNumber || ''} ${getAccountCurrencyLabel(a.currency || 'IRR')} ${a.currency || ''}`;
        return matchPersianSearch(haystack, q);
      });

      filtered.forEach(a => {
        const bal = accountBalance(a.id);
        const curr = a.currency || 'IRR';
        const currLabel = getAccountCurrencyLabel(curr);
        const item = document.createElement('div');
        item.className = `acc-picker-item ${hiddenSelect.value === a.id ? 'selected' : ''}`;
        item.innerHTML = `
          <span class="acc-picker-item-label">
            ${a.isPinned ? '<span style="color:#d97706;">📌</span>' : ''}
            <span>${escapeHtml(a.label)}</span>
            <small style="color:var(--ink-muted);font-size:11px;">(${escapeHtml(a.bankName || 'بانک')})</small>
          </span>
          <span class="acc-picker-item-bal">${toPersianDigits(Math.round(bal).toLocaleString('en-US'))} ${currLabel}</span>
        `;
        item.addEventListener('click', (e) => {
          e.stopPropagation();
          hiddenSelect.value = a.id;
          hiddenSelect.dispatchEvent(new Event('change', { bubbles: true }));
          updateBtnText();
          close();
        });
        list.appendChild(item);
      });
    }

    function updateBtnText() {
      const val = hiddenSelect.value;
      if (!val || val === emptyValue) {
        btnText.textContent = defaultLabel;
        return;
      }
      const acc = accounts.find(a => a.id === val);
      if (acc) {
        const bal = accountBalance(acc.id);
        const currLabel = getAccountCurrencyLabel(acc.currency || 'IRR');
        btnText.innerHTML = `${acc.isPinned ? '📌 ' : ''}<strong>${escapeHtml(acc.label)}</strong> <small style="color:var(--ink-muted);">(${escapeHtml(acc.bankName || 'بانک')} · ${toPersianDigits(Math.round(bal).toLocaleString('en-US'))} ${currLabel})</small>`;
      } else {
        btnText.textContent = defaultLabel;
      }
    }

    function open() {
      document.querySelectorAll('.acc-picker-dropdown').forEach(d => {
        if (d !== dropdown) d.classList.add('hidden');
      });
      dropdown.classList.remove('hidden');
      filterText = '';
      if (searchInput) {
        searchInput.value = '';
        setTimeout(() => searchInput.focus(), 60);
      }
      renderPickerItems();
    }

    function close() {
      dropdown.classList.add('hidden');
    }

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (dropdown.classList.contains('hidden')) open();
      else close();
    });

    btn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    });

    searchInput?.addEventListener('input', (e) => {
      filterText = e.target.value || '';
      renderPickerItems();
    });

    searchInput?.addEventListener('click', (e) => e.stopPropagation());

    document.addEventListener?.('click', (e) => {
      if (!btn.contains(e.target) && !dropdown.contains(e.target)) {
        close();
      }
    });

    return { renderPickerItems, updateBtnText, close };
  }

  const txSourcePicker = setupSearchableAccountPicker({
    btn: document.getElementById('txAccountBtn'),
    btnText: document.getElementById('txAccountBtnText'),
    dropdown: document.getElementById('txAccountDropdown'),
    searchInput: document.getElementById('txAccountSearch'),
    list: document.getElementById('txAccountList'),
    hiddenSelect: document.getElementById('txAccount'),
    defaultLabel: '— بدون حساب (شخصی) —'
  });

  const txDestPicker = setupSearchableAccountPicker({
    btn: document.getElementById('txToAccountBtn'),
    btnText: document.getElementById('txToAccountBtnText'),
    dropdown: document.getElementById('txToAccountDropdown'),
    searchInput: document.getElementById('txToAccountSearch'),
    list: document.getElementById('txToAccountList'),
    hiddenSelect: document.getElementById('txToAccount'),
    defaultLabel: '— انتخاب حساب مقصد —'
  });

  const smsAccountPicker = setupSearchableAccountPicker({
    btn: document.getElementById('smsAccountBtn'),
    btnText: document.getElementById('smsAccountBtnText'),
    dropdown: document.getElementById('smsAccountDropdown'),
    searchInput: document.getElementById('smsAccountSearch'),
    list: document.getElementById('smsAccountList'),
    hiddenSelect: document.getElementById('smsAccount'),
    defaultLabel: '— بدون حساب (شخصی) —'
  });

  const debtAccountPicker = setupSearchableAccountPicker({
    btn: document.getElementById('debtAccountBtn'),
    btnText: document.getElementById('debtAccountBtnText'),
    dropdown: document.getElementById('debtAccountDropdown'),
    searchInput: document.getElementById('debtAccountSearch'),
    list: document.getElementById('debtAccountList'),
    hiddenSelect: document.getElementById('debtAccount'),
    defaultLabel: '— بدون حساب (شخصی) —'
  });

  const debtPayAccountPicker = setupSearchableAccountPicker({
    btn: document.getElementById('debtPayAccountBtn'),
    btnText: document.getElementById('debtPayAccountBtnText'),
    dropdown: document.getElementById('debtPayAccountDropdown'),
    searchInput: document.getElementById('debtPayAccountSearch'),
    list: document.getElementById('debtPayAccountList'),
    hiddenSelect: document.getElementById('debtPayAccount'),
    defaultLabel: '— بدون حساب (شخصی) —'
  });

  const txFilterAccountPicker = setupSearchableAccountPicker({
    btn: document.getElementById('txFilterAccountBtn'),
    btnText: document.getElementById('txFilterAccountBtnText'),
    dropdown: document.getElementById('txFilterAccountDropdown'),
    searchInput: document.getElementById('txFilterAccountSearch'),
    list: document.getElementById('txFilterAccountList'),
    hiddenSelect: document.getElementById('filterAccount'),
    defaultLabel: 'همهٔ حساب‌ها',
    emptyValue: 'all'
  });

  const checkAccountPicker = setupSearchableAccountPicker({
    btn: document.getElementById('checkAccountBtn'),
    btnText: document.getElementById('checkAccountBtnText'),
    dropdown: document.getElementById('checkAccountDropdown'),
    searchInput: document.getElementById('checkAccountSearch'),
    list: document.getElementById('checkAccountList'),
    hiddenSelect: document.getElementById('checkAccount'),
    defaultLabel: '— بدون حساب (شخصی) —'
  });

  function syncTxAccountPickers() {
    txSourcePicker?.updateBtnText();
    txSourcePicker?.renderPickerItems();
    txDestPicker?.updateBtnText();
    txDestPicker?.renderPickerItems();
    smsAccountPicker?.updateBtnText();
    smsAccountPicker?.renderPickerItems();
    debtAccountPicker?.updateBtnText();
    debtAccountPicker?.renderPickerItems();
    debtPayAccountPicker?.updateBtnText();
    debtPayAccountPicker?.renderPickerItems();
    txFilterAccountPicker?.updateBtnText();
    txFilterAccountPicker?.renderPickerItems();
    checkAccountPicker?.updateBtnText();
    checkAccountPicker?.renderPickerItems();
  }

  // ---------- Searchable Compact Category Picker ----------
  function setupSearchableCategoryPicker(cfg) {
    const { btn, btnText, dropdown, searchInput, list, hiddenSelect, getType, customWrap } = cfg;
    if (!btn || !dropdown || !list || !hiddenSelect) return null;

    let filterText = '';

    function getBucket() {
      const type = getType ? getType() : 'expense';
      return type === 'income' ? categories.income : categories.expense;
    }

    function renderPickerItems() {
      list.innerHTML = '';
      const q = filterText.trim();
      const bucket = getBucket();
      const filtered = bucket.filter(c => !q || matchPersianSearch(c, q));

      filtered.forEach(c => {
        const item = document.createElement('div');
        item.className = `acc-picker-item ${hiddenSelect.value === c ? 'selected' : ''}`;
        item.innerHTML = `<span class="acc-picker-item-label">${escapeHtml(c)}</span>`;
        item.addEventListener('click', (e) => {
          e.stopPropagation();
          hiddenSelect.value = c;
          hiddenSelect.dispatchEvent(new Event('change', { bubbles: true }));
          updateBtnText();
          close();
        });
        list.appendChild(item);
      });

      if (q && !bucket.some(c => c.trim().toLowerCase() === q.toLowerCase())) {
        const addInline = document.createElement('div');
        addInline.className = 'acc-picker-item cat-add-inline';
        addInline.innerHTML = `<span class="acc-picker-item-label">+ افزودن دستهٔ «${escapeHtml(q)}»</span>`;
        addInline.addEventListener('click', (e) => {
          e.stopPropagation();
          const type = getType ? getType() : 'expense';
          const targetBucket = type === 'income' ? categories.income : categories.expense;
          if (!targetBucket.includes(q)) {
            targetBucket.push(q);
            persist();
          }
          populateCategorySelectGeneric(hiddenSelect.id, type, true);
          hiddenSelect.value = q;
          hiddenSelect.dispatchEvent(new Event('change', { bubbles: true }));
          refreshCategoryFilter();
          updateBtnText();
          close();
          toast(`دستهٔ «${q}» اضافه شد`);
        });
        list.appendChild(addInline);
      }

      const customDiv = document.createElement('div');
      customDiv.className = `acc-picker-item cat-add-inline ${hiddenSelect.value === '__custom__' ? 'selected' : ''}`;
      customDiv.innerHTML = `<span class="acc-picker-item-label">+ دستهٔ جدید…</span>`;
      customDiv.addEventListener('click', (e) => {
        e.stopPropagation();
        hiddenSelect.value = '__custom__';
        hiddenSelect.dispatchEvent(new Event('change', { bubbles: true }));
        updateBtnText();
        close();
        const customInput = customWrap?.querySelector('input');
        if (customInput) setTimeout(() => customInput.focus(), 60);
      });
      list.appendChild(customDiv);
    }

    function updateBtnText() {
      const val = hiddenSelect.value;
      if (val === '__custom__') {
        btnText.textContent = '+ دستهٔ جدید…';
      } else if (val) {
        btnText.innerHTML = `<strong>${escapeHtml(val)}</strong>`;
      } else {
        btnText.textContent = '— انتخاب دسته‌بندی —';
      }
    }

    function open() {
      document.querySelectorAll('.acc-picker-dropdown').forEach(d => {
        if (d !== dropdown) d.classList.add('hidden');
      });
      dropdown.classList.remove('hidden');
      filterText = '';
      if (searchInput) {
        searchInput.value = '';
        setTimeout(() => searchInput.focus(), 60);
      }
      renderPickerItems();
    }

    function close() {
      dropdown.classList.add('hidden');
    }

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (dropdown.classList.contains('hidden')) open();
      else close();
    });

    btn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    });

    searchInput?.addEventListener('input', (e) => {
      filterText = e.target.value || '';
      renderPickerItems();
    });

    searchInput?.addEventListener('click', (e) => e.stopPropagation());

    document.addEventListener('click', (e) => {
      if (!btn.contains(e.target) && !dropdown.contains(e.target)) {
        close();
      }
    });

    return { renderPickerItems, updateBtnText, close };
  }

  const txCategoryPicker = setupSearchableCategoryPicker({
    btn: document.getElementById('txCategoryBtn'),
    btnText: document.getElementById('txCategoryBtnText'),
    dropdown: document.getElementById('txCategoryDropdown'),
    searchInput: document.getElementById('txCategorySearch'),
    list: document.getElementById('txCategoryList'),
    hiddenSelect: document.getElementById('txCategory'),
    getType: () => currentTxType,
    customWrap: document.getElementById('customCategoryWrap')
  });

  const smsCategoryPicker = setupSearchableCategoryPicker({
    btn: document.getElementById('smsCategoryBtn'),
    btnText: document.getElementById('smsCategoryBtnText'),
    dropdown: document.getElementById('smsCategoryDropdown'),
    searchInput: document.getElementById('smsCategorySearch'),
    list: document.getElementById('smsCategoryList'),
    hiddenSelect: document.getElementById('smsCategory'),
    getType: () => currentSmsType,
    customWrap: document.getElementById('smsCustomCategoryWrap')
  });

  const txTransferFeeUnitLabel = document.getElementById('txTransferFeeUnitLabel');

  function updateTxAmountCurrencyUI() {
    const accId = txAccountSelect?.value;
    const acc = accId ? accounts.find(a => a.id === accId) : null;
    const curr = acc ? (acc.currency || 'IRR') : currentCurrency;
    const currLabel = getAccountCurrencyLabel(curr);

    if (txAmountUnitLabel) {
      txAmountUnitLabel.textContent = currLabel;
    }
    if (txTransferFeeUnitLabel) {
      txTransferFeeUnitLabel.textContent = currLabel;
    }

    if (txAmountCurrencyHint) {
      if (acc && curr !== 'IRR' && acc.irrRate && acc.irrRate > 1) {
        const amt = getAmountValue(txAmountInput);
        const fee = currentTxType === 'transfer' && txTransferFeeInput ? getAmountValue(txTransferFeeInput) : 0;
        const totalAmt = amt + fee;
        const equivIrr = totalAmt * acc.irrRate;
        txAmountCurrencyHint.classList.remove('hidden');
        txAmountCurrencyHint.textContent = `معادل تقریبی: ${toman(equivIrr)} ${getCurrencyLabel()} (نرخ هر واحد: ${toPersianDigits(Number(acc.irrRate).toLocaleString('en-US'))} ریال)`;
      } else {
        txAmountCurrencyHint.classList.add('hidden');
      }
    }
  }

  txAccountSelect?.addEventListener('change', () => {
    updateTxAmountCurrencyUI();
    txSourcePicker?.updateBtnText();
  });
  document.getElementById('txToAccount')?.addEventListener('change', () => {
    txDestPicker?.updateBtnText();
  });
  txAmountInput?.addEventListener('input', updateTxAmountCurrencyUI);
  txTransferFeeInput?.addEventListener('input', updateTxAmountCurrencyUI);

  function openTxModal(id, initialData = null) {
    if (!id && (!accounts || accounts.length === 0)) {
      toast('ابتدا باید حداقل یک حساب بانکی ثبت کنید');
      openAccountModal(null);
      return;
    }

    const isEdit = !!id;
    document.getElementById('txModalTitle').textContent = isEdit ? 'ویرایش تراکنش' : (initialData ? 'ثبت از ورودی صوتی' : 'تراکنش جدید');
    document.getElementById('btnDeleteTx').classList.toggle('hidden', !isEdit);
    refreshAccountSelects();

    if (isEdit) {
      const t = transactions.find(x => x.id === id);
      document.getElementById('txId').value = t.id;
      setAmountValue(txAmountInput, t.amount);
      if (txTransferFeeInput) setAmountValue(txTransferFeeInput, t.fee || 0);
      document.getElementById('txAccount').value = t.accountId || '';
      document.getElementById('txToAccount').value = t.toAccountId || '';
      document.getElementById('txNote').value = t.note || '';
      document.getElementById('txTime').value = t.time || '';
      updateTxTypeUI(t.type);

      if (t.type !== 'transfer') {
        const sel = document.getElementById('txCategory');
        if ([...sel.options].some(o => o.value === t.category)) {
          sel.value = t.category;
          document.getElementById('customCategoryWrap').classList.add('hidden');
        } else {
          sel.value = '__custom__';
          document.getElementById('customCategoryWrap').classList.remove('hidden');
          document.getElementById('txCategoryCustom').value = t.category;
        }
        txCategoryPicker?.updateBtnText();
      }

      const { jy, jm, jd } = parseJalaliStr(t.date);
      setDateSelectValues(txDateY, txDateM, txDateD, jy, jm, jd);
    } else {
      txForm.reset();
      document.getElementById('txId').value = '';
      const initialType = initialData?.type || 'expense';
      updateTxTypeUI(initialType);
      setAmountValue(txAmountInput, initialData?.amount || '');
      if (txTransferFeeInput) setAmountValue(txTransferFeeInput, 0);
      const [jy, jm, jd] = getTodayJalali();
      setDateSelectValues(txDateY, txDateM, txDateD, jy, jm, jd);

      const nowD = new Date();
      document.getElementById('txTime').value = `${pad(nowD.getHours(), 2)}:${pad(nowD.getMinutes(), 2)}`;

      if (initialData?.accountId) {
        document.getElementById('txAccount').value = initialData.accountId;
      } else {
        const accFilter = document.getElementById('filterAccount').value;
        if (accFilter !== 'all') document.getElementById('txAccount').value = accFilter;
      }

      if (initialData?.toAccountId) {
        document.getElementById('txToAccount').value = initialData.toAccountId;
      }

      if (initialData?.category && initialType !== 'transfer') {
        const sel = document.getElementById('txCategory');
        if ([...sel.options].some(o => o.value === initialData.category)) {
          sel.value = initialData.category;
        }
        txCategoryPicker?.updateBtnText();
      }

      if (initialData?.note) {
        document.getElementById('txNote').value = initialData.note;
      }
    }
    syncTxAccountPickers();
    updateTxAmountCurrencyUI();
    showModal(modalTx);
  }
  document.getElementById('btnAddTx').addEventListener('click', () => openTxModal(null));

  txForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('txId').value;
    let category = document.getElementById('txCategory').value;
    if (currentTxType === 'transfer') {
      category = 'انتقال بین‌حسابی';
    } else if (category === '__custom__') {
      category = document.getElementById('txCategoryCustom').value.trim();
      if (!category) return;
      const bucket = currentTxType === 'income' ? categories.income : categories.expense;
      if (!bucket.includes(category)) bucket.push(category);
    }
    const amount = getAmountValue(txAmountInput);
    if (!amount || amount <= 0) { toast('مبلغ را درست وارد کن'); return; }

    const fee = currentTxType === 'transfer' && txTransferFeeInput ? getAmountValue(txTransferFeeInput) : 0;

    const srcAcc = document.getElementById('txAccount').value || null;
    const destAcc = document.getElementById('txToAccount').value || null;

    if (currentTxType === 'transfer') {
      if (!srcAcc || !destAcc) {
        toast('برای انتقال بین‌حسابی، هر دو حساب مبدأ و مقصد را انتخاب کنید.');
        return;
      }
      if (srcAcc === destAcc) {
        toast('حساب مبدأ و مقصد نمی‌توانند یکسان باشند.');
        return;
      }
    }

    const data = {
      type: currentTxType,
      amount,
      fee,
      accountId: srcAcc,
      toAccountId: currentTxType === 'transfer' ? destAcc : null,
      category,
      date: formatJalaliStr(txDateY.value, txDateM.value, txDateD.value),
      time: document.getElementById('txTime')?.value.trim() || '',
      note: document.getElementById('txNote').value.trim(),
    };

    if ((data.type === 'expense' || data.type === 'transfer') && data.accountId) {
      const avail = availableBalance(data.accountId, id || null);
      const totalOutflow = data.type === 'transfer' ? (amount + fee) : amount;
      if (totalOutflow > avail) {
        const accLabel = accounts.find(a => a.id === data.accountId)?.label || '';
        const actionName = data.type === 'transfer'
          ? (fee > 0 ? `انتقال و کارمزد (${toman(totalOutflow)} ${getCurrencyLabel()})` : `انتقال (${toman(amount)} ${getCurrencyLabel()})`)
          : `برداشت (${toman(amount)} ${getCurrencyLabel()})`;
        const ok = await showConfirm(
          `این ${actionName} از موجودی حساب «${accLabel}» (${toman(avail)} ${getCurrencyLabel()}) بیشتره.\nموجودی منفی می‌شود. ثبت شود؟`,
          { title: 'هشدار کسری موجودی', danger: true, okText: 'ثبت شود' }
        );
        if (!ok) return;
      }
    }

    const now = Date.now();
    if (id) {
      Object.assign(transactions.find(x => x.id === id), data, { updatedAt: now });
      toast('تراکنش به‌روزرسانی شد');
    } else {
      transactions.push({ id: uid(), createdAt: now, updatedAt: now, isDeleted: false, ...data });
      toast('تراکنش ثبت شد');
    }
    persist();
    closeModal(modalTx);
    renderDashboard();
    renderAccounts();
    renderTransactionsView();
  });

  document.getElementById('btnDeleteTx').addEventListener('click', async () => {
    const id = document.getElementById('txId').value;
    if (!id) return;
    const ok = await showConfirm('این تراکنش حذف شود؟', { danger: true, okText: 'حذف شود' });
    if (!ok) return;
    transactions = transactions.filter(t => t.id !== id);
    deletedTransactions.push({ id, updatedAt: Date.now(), isDeleted: true });
    persist();
    closeModal(modalTx);
    renderDashboard();
    renderAccounts();
    renderTransactionsView();
    toast('تراکنش حذف شد');
  });

  function renderTransactionsView() {
    refreshAccountSelects();
    refreshCategoryFilter();
    renderTxList();
  }

  function refreshCategoryFilter() {
    const sel = document.getElementById('filterCategory');
    const current = sel.value;
    const all = [...new Set([...categories.income, ...categories.expense, ...transactions.map(t => t.category)])];
    sel.innerHTML = '<option value="all">همهٔ دسته‌ها</option>' + all.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    sel.value = all.includes(current) ? current : 'all';
  }

  const filterMonthSel = document.getElementById('filterMonthSel');
  const filterYearSel = document.getElementById('filterYearSel');
  buildMonthYearFilterSelects(filterMonthSel, filterYearSel, true);

  ['filterAccount', 'filterType', 'filterCategory', 'filterMonthSel', 'filterYearSel'].forEach(id => {
    document.getElementById(id).addEventListener('change', renderTxList);
  });

  function renderTxList() {
    const accF = document.getElementById('filterAccount').value;
    const typeF = document.getElementById('filterType').value;
    const catF = document.getElementById('filterCategory').value;
    const monthF = filterMonthSel.value;
    const yearF = filterYearSel.value;

    let list = [...transactions];
    if (accF !== 'all') list = list.filter(t => (t.accountId || '') === accF);
    if (typeF !== 'all') list = list.filter(t => t.type === typeF);
    if (catF !== 'all') list = list.filter(t => t.category === catF);
    if (monthF !== 'all') {
      const key = `${pad(yearF, 4)}-${pad(monthF, 2)}`;
      list = list.filter(t => monthKey(t.date) === key);
    }
    list.sort((a, b) => b.date.localeCompare(a.date) || (b.time || '').localeCompare(a.time || '') || (b.createdAt || 0) - (a.createdAt || 0));

    const container = document.getElementById('txList');
    const empty = document.getElementById('txEmpty');
    container.innerHTML = '';
    empty.classList.toggle('hidden', list.length > 0);
    list.forEach(t => container.appendChild(txRowEl(t)));
  }

  // ================= REPORTS & ANALYTICS =================
  let reportFilterMode = 'month'; // 'month' | 'range'
  let reportCatTab = 'expense';   // 'expense' | 'income'

  const reportMonthSel = document.getElementById('reportMonthSel');
  const reportYearSel = document.getElementById('reportYearSel');
  buildMonthYearFilterSelects(reportMonthSel, reportYearSel, false);
  reportMonthSel?.addEventListener('change', renderReports);
  reportYearSel?.addEventListener('change', renderReports);

  const reportAccountSel = document.getElementById('reportAccountSel');
  reportAccountSel?.addEventListener('change', renderReports);

  const btnReportModeMonth = document.getElementById('btnReportModeMonth');
  const btnReportModeRange = document.getElementById('btnReportModeRange');
  const reportMonthPickerWrap = document.getElementById('reportMonthPickerWrap');
  const reportRangePickerWrap = document.getElementById('reportRangePickerWrap');
  const reportBudgetSection = document.getElementById('reportBudgetSection');

  const reportFromY = document.getElementById('reportFromY');
  const reportFromM = document.getElementById('reportFromM');
  const reportFromD = document.getElementById('reportFromD');
  const reportToY = document.getElementById('reportToY');
  const reportToM = document.getElementById('reportToM');
  const reportToD = document.getElementById('reportToD');

  const [repTodayY, repTodayM, repTodayD] = getTodayJalali();
  if (reportFromY && reportToY) {
    setDateSelectValues(reportFromY, reportFromM, reportFromD, repTodayY, repTodayM, 1);
    setDateSelectValues(reportToY, reportToM, reportToD, repTodayY, repTodayM, repTodayD);
    attachDateGroupEvents(reportFromY, reportFromM, reportFromD);
    attachDateGroupEvents(reportToY, reportToM, reportToD);

    [reportFromY, reportFromM, reportFromD, reportToY, reportToM, reportToD].forEach(el => {
      el?.addEventListener('change', renderReports);
    });
  }

  btnReportModeMonth?.addEventListener('click', () => {
    reportFilterMode = 'month';
    btnReportModeMonth.classList.add('active');
    btnReportModeRange?.classList.remove('active');
    reportMonthPickerWrap?.classList.remove('hidden');
    reportRangePickerWrap?.classList.add('hidden');
    reportBudgetSection?.classList.remove('hidden');
    renderReports();
  });

  btnReportModeRange?.addEventListener('click', () => {
    reportFilterMode = 'range';
    btnReportModeRange.classList.add('active');
    btnReportModeMonth?.classList.remove('active');
    reportMonthPickerWrap?.classList.add('hidden');
    reportRangePickerWrap?.classList.remove('hidden');
    reportBudgetSection?.classList.add('hidden');
    renderReports();
  });

  // Range Presets
  document.querySelectorAll('[data-range-preset]').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('[data-range-preset]').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      const preset = chip.dataset.rangePreset;
      const [todayY, todayM, todayD] = getTodayJalali();

      if (preset === 'today') {
        setDateSelectValues(reportFromY, reportFromM, reportFromD, todayY, todayM, todayD);
        setDateSelectValues(reportToY, reportToM, reportToD, todayY, todayM, todayD);
      } else if (preset === 'week') {
        const past = new Date(Date.now() - 6 * 86400000);
        const [py, pm, pd] = g2j(past.getFullYear(), past.getMonth() + 1, past.getDate());
        setDateSelectValues(reportFromY, reportFromM, reportFromD, py, pm, pd);
        setDateSelectValues(reportToY, reportToM, reportToD, todayY, todayM, todayD);
      } else if (preset === 'month30') {
        const past = new Date(Date.now() - 29 * 86400000);
        const [py, pm, pd] = g2j(past.getFullYear(), past.getMonth() + 1, past.getDate());
        setDateSelectValues(reportFromY, reportFromM, reportFromD, py, pm, pd);
        setDateSelectValues(reportToY, reportToM, reportToD, todayY, todayM, todayD);
      } else if (preset === 'thisMonth') {
        setDateSelectValues(reportFromY, reportFromM, reportFromD, todayY, todayM, 1);
        setDateSelectValues(reportToY, reportToM, reportToD, todayY, todayM, jalaliMonthLength(todayY, todayM));
      } else if (preset === 'year') {
        setDateSelectValues(reportFromY, reportFromM, reportFromD, todayY, 1, 1);
        setDateSelectValues(reportToY, reportToM, reportToD, todayY, 12, jalaliMonthLength(todayY, 12));
      }
      renderReports();
    });
  });

  const btnCatChartExpense = document.getElementById('btnCatChartExpense');
  const btnCatChartIncome = document.getElementById('btnCatChartIncome');

  btnCatChartExpense?.addEventListener('click', () => {
    reportCatTab = 'expense';
    btnCatChartExpense.classList.add('active');
    btnCatChartIncome?.classList.remove('active');
    const titleEl = document.getElementById('reportCategoryBarsTitle');
    if (titleEl) titleEl.textContent = 'هزینه به تفکیک دسته';
    renderReports();
  });

  btnCatChartIncome?.addEventListener('click', () => {
    reportCatTab = 'income';
    btnCatChartIncome.classList.add('active');
    btnCatChartExpense?.classList.remove('active');
    const titleEl = document.getElementById('reportCategoryBarsTitle');
    if (titleEl) titleEl.textContent = 'درآمد به تفکیک دسته';
    renderReports();
  });

  const DONUT_COLORS = [
    '#1F6F5C', '#C96B58', '#3B82F6', '#EAB308', '#8B5CF6',
    '#EC4899', '#14B8A6', '#F97316', '#6366F1', '#84CC16'
  ];

  function renderDonutChart(byCat, totalAmt) {
    const svg = document.getElementById('chartDonutSvg');
    const legend = document.getElementById('chartDonutLegend');
    if (!svg || !legend) return;

    svg.innerHTML = '';
    legend.innerHTML = '';

    const entries = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
    if (!entries.length || totalAmt <= 0) {
      svg.innerHTML = '<circle cx="100" cy="100" r="70" fill="transparent" stroke="var(--rule)" stroke-width="26" />';
      legend.innerHTML = `<span class="empty-state">${reportCatTab === 'expense' ? 'هزینه‌ای' : 'درآمدی'} برای این دوره وجود ندارد</span>`;
      return;
    }

    const radius = 70;
    const circumference = 2 * Math.PI * radius; // ~439.82
    let accumulatedAngle = 0;

    entries.forEach(([cat, amt], idx) => {
      const fraction = amt / totalAmt;
      const strokeDash = fraction * circumference;
      const color = DONUT_COLORS[idx % DONUT_COLORS.length];

      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('cx', '100');
      circle.setAttribute('cy', '100');
      circle.setAttribute('r', String(radius));
      circle.setAttribute('fill', 'transparent');
      circle.setAttribute('stroke', color);
      circle.setAttribute('stroke-width', '26');
      circle.setAttribute('stroke-dasharray', `${strokeDash} ${circumference}`);
      circle.setAttribute('stroke-dashoffset', String(-accumulatedAngle));
      svg.appendChild(circle);

      accumulatedAngle += strokeDash;

      const percentStr = toPersianDigits(Math.round(fraction * 100));
      const legItem = document.createElement('div');
      legItem.className = 'legend-item';
      legItem.innerHTML = `
        <span class="legend-dot" style="background:${color}"></span>
        <span style="flex:1">${escapeHtml(cat)} (${percentStr}٪)</span>
        <strong>${toman(amt)}</strong>
      `;
      legend.appendChild(legItem);
    });
  }

  function renderBudgetProgress(byCat, mk) {
    const container = document.getElementById('budgetProgressList');
    const empty = document.getElementById('budgetEmpty');
    if (!container) return;

    container.innerHTML = '';
    const monthBudgets = budgets.filter(b => b.monthKey === mk);
    empty?.classList.toggle('hidden', monthBudgets.length > 0);

    monthBudgets.forEach(b => {
      const spent = byCat[b.category] || 0;
      const pct = Math.round((spent / (b.amountLimit || 1)) * 100);

      let statusClass = 'normal';
      let statusBadge = '';
      if (pct >= 100) {
        statusClass = 'exceeded';
        statusBadge = '<span class="debt-badge pending" style="background:#fee2e2;color:#dc2626">عبور از سقف</span>';
      } else if (pct >= 80) {
        statusClass = 'warning';
        statusBadge = '<span class="debt-badge pending">هشدار ۸۰٪</span>';
      }

      const item = document.createElement('div');
      item.className = 'budget-item';
      item.innerHTML = `
        <div class="budget-info">
          <span>${escapeHtml(b.category)} ${statusBadge}</span>
          <span>${toman(spent)} از ${toman(b.amountLimit)} ${getCurrencyLabel()} (${toPersianDigits(pct)}٪)</span>
        </div>
        <div class="budget-bar-track">
          <div class="budget-bar-fill ${statusClass}" style="width:${Math.min(100, pct)}%"></div>
        </div>
      `;
      container.appendChild(item);
    });
  }

  function getFilteredTransactionsForReports() {
    const selAcc = reportAccountSel ? reportAccountSel.value : 'all';
    let fromStr = '', toStr = '';

    if (reportFilterMode === 'month') {
      const mk = `${pad(reportYearSel?.value || 1403, 4)}-${pad(reportMonthSel?.value || 1, 2)}`;
      const mLen = jalaliMonthLength(Number(reportYearSel?.value || 1403), Number(reportMonthSel?.value || 1));
      fromStr = `${mk}-01`;
      toStr = `${mk}-${pad(mLen, 2)}`;
    } else {
      fromStr = formatJalaliStr(reportFromY?.value || 1403, reportFromM?.value || 1, reportFromD?.value || 1);
      toStr = formatJalaliStr(reportToY?.value || 1403, reportToM?.value || 1, reportToD?.value || 1);
      if (fromStr > toStr) {
        const tmp = fromStr; fromStr = toStr; toStr = tmp;
      }
    }

    return {
      fromStr,
      toStr,
      list: transactions.filter(t => {
        if (t.date < fromStr || t.date > toStr) return false;
        if (selAcc && selAcc !== 'all') {
          return t.accountId === selAcc || t.toAccountId === selAcc;
        }
        return true;
      })
    };
  }

  function renderReports() {
    const { fromStr, toStr, list } = getFilteredTransactionsForReports();
    const selAcc = reportAccountSel ? reportAccountSel.value : 'all';
    const mk = `${pad(reportYearSel?.value || 1403, 4)}-${pad(reportMonthSel?.value || 1, 2)}`;

    let inc = 0, exp = 0;
    const byCatExpense = {};
    const byCatIncome = {};
    let maxExpenseAmt = 0;
    let maxExpenseCat = '';

    for (const t of list) {
      const amt = Number(t.amount) || 0;
      if (selAcc !== 'all') {
        // Specific account analytics
        if (t.type === 'income' && t.accountId === selAcc) {
          inc += amt;
          byCatIncome[t.category] = (byCatIncome[t.category] || 0) + amt;
        } else if (t.type === 'expense' && t.accountId === selAcc) {
          exp += amt;
          byCatExpense[t.category] = (byCatExpense[t.category] || 0) + amt;
          if (amt > maxExpenseAmt) { maxExpenseAmt = amt; maxExpenseCat = t.category; }
        } else if (t.type === 'transfer') {
          if (t.accountId === selAcc) {
            // Outgoing transfer
            const fee = Number(t.fee) || 0;
            const totalOut = amt + fee;
            exp += totalOut;
            const catName = 'انتقال خروجی';
            byCatExpense[catName] = (byCatExpense[catName] || 0) + totalOut;
            if (totalOut > maxExpenseAmt) { maxExpenseAmt = totalOut; maxExpenseCat = catName; }
          } else if (t.toAccountId === selAcc) {
            // Incoming transfer
            inc += amt;
            const catName = 'انتقال ورودی';
            byCatIncome[catName] = (byCatIncome[catName] || 0) + amt;
          }
        }
      } else {
        // All accounts analytics
        if (t.type === 'income') {
          inc += amt;
          byCatIncome[t.category] = (byCatIncome[t.category] || 0) + amt;
        } else if (t.type === 'expense') {
          exp += amt;
          byCatExpense[t.category] = (byCatExpense[t.category] || 0) + amt;
          if (amt > maxExpenseAmt) { maxExpenseAmt = amt; maxExpenseCat = t.category; }
        } else if (t.type === 'transfer') {
          const fee = Number(t.fee) || 0;
          if (fee > 0) {
            exp += fee;
            const catName = 'کارمزد بانکی';
            byCatExpense[catName] = (byCatExpense[catName] || 0) + fee;
            if (fee > maxExpenseAmt) { maxExpenseAmt = fee; maxExpenseCat = catName; }
          }
        }
      }
    }

    // Totals
    document.getElementById('reportIncomeTotal').textContent = toman(inc);
    document.getElementById('reportExpenseTotal').textContent = toman(exp);
    document.getElementById('reportNetTotal').textContent = toman(inc - exp);

    // Advanced Metrics
    // Calculate approximate days in interval
    let days = 30;
    if (reportFilterMode === 'month') {
      days = jalaliMonthLength(Number(reportYearSel?.value || 1403), Number(reportMonthSel?.value || 1));
    } else {
      const p1 = parseJalaliStr(fromStr);
      const p2 = parseJalaliStr(toStr);
      const d1 = (p1.jy * 365) + (p1.jm * 30) + p1.jd;
      const d2 = (p2.jy * 365) + (p2.jm * 30) + p2.jd;
      days = Math.max(1, Math.abs(d2 - d1) + 1);
    }

    const dailyAvg = Math.round(exp / days);
    const savingsRate = inc > 0 ? Math.round(((inc - exp) / inc) * 100) : 0;

    const dailyAvgEl = document.getElementById('reportMetricDailyAvg');
    if (dailyAvgEl) dailyAvgEl.textContent = `${toman(dailyAvg)} ${getCurrencyLabel()}`;

    const savingsRateEl = document.getElementById('reportMetricSavingsRate');
    if (savingsRateEl) savingsRateEl.textContent = `${toPersianDigits(savingsRate)}٪`;

    const topExpEl = document.getElementById('reportMetricTopExpense');
    if (topExpEl) {
      topExpEl.textContent = maxExpenseAmt > 0 ? `${toman(maxExpenseAmt)} (${escapeHtml(maxExpenseCat)})` : '—';
    }

    const txCountEl = document.getElementById('reportMetricTxCount');
    if (txCountEl) txCountEl.textContent = `${toPersianDigits(list.length)} مورد`;

    // Charts & Bars according to selected Tab (Expense or Income)
    const activeCatMap = reportCatTab === 'expense' ? byCatExpense : byCatIncome;
    const activeTotalAmt = reportCatTab === 'expense' ? exp : inc;

    renderDonutChart(activeCatMap, activeTotalAmt);
    if (reportFilterMode === 'month') {
      renderBudgetProgress(byCatExpense, mk);
    }

    const bars = document.getElementById('reportCategoryBars');
    const empty = document.getElementById('reportEmpty');
    bars.innerHTML = '';
    const entries = Object.entries(activeCatMap).sort((a, b) => b[1] - a[1]);
    empty?.classList.toggle('hidden', entries.length > 0 || list.length > 0);
    const max = entries.length ? entries[0][1] : 1;
    entries.forEach(([cat, amt]) => {
      const row = document.createElement('div');
      row.className = 'cat-bar-row';
      row.innerHTML = `
        <div class="cat-bar-top"><span>${escapeHtml(cat)}</span><strong>${toman(amt)}</strong></div>
        <div class="cat-bar-track"><div class="cat-bar-fill" style="width:${Math.max(4, (amt / max) * 100)}%"></div></div>
      `;
      bars.appendChild(row);
    });
  }

  // ---------- Excel / CSV Export with UTF-8 BOM ----------
  function exportToCsv() {
    const { list } = getFilteredTransactionsForReports();
    const targetList = list.length > 0 ? list : transactions;
    if (!targetList.length) {
      toast('تراکنشی برای خروجی اکسل یافت نشد.');
      return;
    }

    const headers = ['ردیف', 'شناسه', 'نوع تراکنش', 'مبلغ', 'واحد', 'حساب مبدأ', 'حساب مقصد', 'دسته‌بندی', 'تاریخ شمسی', 'ساعت', 'یادداشت'];
    const rows = [headers];

    const sorted = [...targetList].sort((a, b) => b.date.localeCompare(a.date) || (b.time || '').localeCompare(a.time || '') || b.createdAt - a.createdAt);

    sorted.forEach((t, index) => {
      const srcAccObj = accounts.find(a => a.id === t.accountId);
      const destAccObj = accounts.find(a => a.id === t.toAccountId);
      const srcAcc = srcAccObj?.label || '';
      const destAcc = destAccObj?.label || '';
      const unit = srcAccObj ? getAccountCurrencyLabel(srcAccObj.currency || 'IRR') : getCurrencyLabel();
      let typeLabel = 'هزینه';
      if (t.type === 'income') typeLabel = 'درآمد';
      else if (t.type === 'transfer') typeLabel = 'انتقال بین‌حسابی';

      rows.push([
        index + 1,
        t.id,
        typeLabel,
        t.amount,
        unit,
        srcAcc,
        destAcc,
        t.category,
        t.date,
        t.time || '',
        (t.note || '').replace(/"/g, '""')
      ]);
    });

    const csvContent = '\uFEFF' + rows.map(r => r.map(field => `"${String(field).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `daftardari-export-${todayJalaliStr()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast('فایل اکسل (CSV) با موفقیت دانلود شد');
  }

  document.getElementById('btnExportCsv')?.addEventListener('click', exportToCsv);

  // ================= SMS IMPORT =================
  const smsAmountInput = document.getElementById('smsAmount');
  attachAmountFormatting(smsAmountInput);
  const smsDateY = document.getElementById('smsDateY');
  const smsDateM = document.getElementById('smsDateM');
  const smsDateD = document.getElementById('smsDateD');
  attachDateGroupEvents(smsDateY, smsDateM, smsDateD);
  let currentSmsType = 'expense';

  document.querySelectorAll('#view-sms .type-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      currentSmsType = btn.dataset.smstype;
      document.querySelectorAll('#view-sms .type-btn').forEach(b => b.classList.toggle('active', b === btn));
      document.getElementById('smsCustomCategoryWrap')?.classList.add('hidden');
      populateCategorySelectGeneric('smsCategory', currentSmsType, true);
      smsCategoryPicker?.updateBtnText();
      smsCategoryPicker?.renderPickerItems();
    });
  });

  document.getElementById('smsCategory')?.addEventListener('change', (e) => {
    document.getElementById('smsCustomCategoryWrap')?.classList.toggle('hidden', e.target.value !== '__custom__');
  });

  function normalizePersianText(text) {
    return toEnglishDigits(text)
      .replace(/[\u200c\u00a0]/g, ' ')
      .replace(/[،٬]/g, ',')
      .replace(/ي/g, 'ی')   // Arabic Yeh -> Persian Yeh
      .replace(/ك/g, 'ک')   // Arabic Kaf -> Persian Kaf
      .replace(/‌/g, ' ');
  }

  function parseBankSms(text, sender = '') {
    const norm = normalizePersianText(text);
    const bankName = detectBankFromSms(norm, sender);
    const result = { type: null, amount: 0, unitNote: '', accountId: null, bankName, category: null, jy: null, jm: null, jd: null };

    // Remove balance (مانده / موجودی) clauses and figures so running balance is never
    // mistaken for the transaction amount. Also strip dedicated balance lines for multi-line SMS.
    const strippedBalance = norm.replace(/(?:مانده|موجودی|مانده حساب|موجودی حساب)[:\s]*[+-]?\s*[\d,]+(?:\s*(?:ریال|تومان))?/gi, ' ');
    const lines = strippedBalance.split('\n').filter(l => !/(?:مانده|موجودی)/.test(l.trim()));
    const searchText = lines.length ? lines.join('\n') : strippedBalance;

    // --- type + amount: bank SMS almost always attach a +/- sign to the actual
    // transaction amount (either right before or right after the number), while the
    // balance figure never carries a sign. This is far more reliable than keywords.
    // Only comma-grouped numbers count here (real amounts are formatted "1,234,567");
    // this deliberately excludes dash-separated account/card numbers like "800-4442879",
    // which have no commas and would otherwise be mistaken for a signed amount.
    let sign = null, rawAmount = '';
    let m = searchText.match(/([+-])\s*(\d{1,3}(?:,\d{3})+)/);
    if (m) { sign = m[1]; rawAmount = m[2]; }
    if (!sign) {
      m = searchText.match(/(\d{1,3}(?:,\d{3})+)\s*([+-])/);
      if (m) { rawAmount = m[1]; sign = m[2]; }
    }
    if (sign) result.type = sign === '+' ? 'income' : 'expense';

    if (!rawAmount) {
      // fallback for banks that don't use a sign at all
      let amountMatch = searchText.match(/مبلغ[:\s]*([\d,]{4,})/);
      if (!amountMatch) amountMatch = searchText.match(/([\d,]{4,})\s*(ریال|تومان)/);
      if (!amountMatch) amountMatch = searchText.match(/\b\d{1,3}(,\d{3})+\b/);
      rawAmount = amountMatch ? (amountMatch[1] || amountMatch[0]) : '';
    }
    let amount = parseInt(String(rawAmount).replace(/,/g, ''), 10) || 0;

    // The app stores everything in Rial. Bank SMS report amounts in Rial by default
    // (even with no unit word); only convert when تومان is stated explicitly.
    if (amount && /تومان/.test(searchText)) {
      amount = amount * 10;
      result.unitNote = '(از تومان به ریال تبدیل شد — بررسی کن)';
    }
    result.amount = amount;

    // --- type fallback via keywords, if no sign was found
    if (!result.type) {
      const incomeKw = ['واریز', 'سود', 'دریافت وجه', 'بستانکار', 'افزایش موجودی'];
      const expenseKw = ['برداشت', 'خرید', 'پایانه فروش', 'انتقال وجه', 'پرداخت', 'بدهکار', 'کسر از حساب'];
      if (expenseKw.some(k => norm.includes(k))) result.type = 'expense';
      else if (incomeKw.some(k => norm.includes(k))) result.type = 'income';
    }

    // --- account: either "حساب:"/"کارت:" followed by digits, or a leading
    // برداشت:/واریز:/... label followed directly by an account number
    let accDigits = '';
    let accMatch = norm.match(/(?:حساب|کارت)[:\s]*([\d\-]{3,25})/);
    if (!accMatch) accMatch = norm.match(/(?:برداشت|واریز|خرید|پرداخت|انتقال)[:\s]*([\d\-]{5,25})/);
    if (accMatch) accDigits = accMatch[1].replace(/\D/g, '');
    if (accDigits) {
      const tail = accDigits.slice(-4);
      const found = accounts.find(a => (a.accountNumber || '').replace(/\D/g, '').slice(-4) === tail);
      if (found) result.accountId = found.id;
    }
    // Fallback: match by detected bank name if there is a single matching account
    if (!result.accountId && bankName) {
      const shortBank = bankName.replace(/^بانک\s+/, '');
      const bankMatches = accounts.filter(a => {
        const bText = normalizePersianText(`${a.bank || ''} ${a.label || ''}`);
        return bText.includes(shortBank);
      });
      if (bankMatches.length === 1) {
        result.accountId = bankMatches[0].id;
      }
    }

    // --- date: try full YYYY/MM/DD first, then M/D-H:MM, then MMDD - H:MM
    const [todayJy] = getTodayJalali();
    let dateMatch = norm.match(/(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/);
    let parsedTime = '';

    if (dateMatch) {
      result.jy = parseInt(dateMatch[1], 10);
      result.jm = parseInt(dateMatch[2], 10);
      result.jd = parseInt(dateMatch[3], 10);
    } else if ((dateMatch = norm.match(/(\d{1,2})\/(\d{1,2})-(\d{1,2}):(\d{2})/))) {
      result.jy = todayJy;
      result.jm = parseInt(dateMatch[1], 10);
      result.jd = parseInt(dateMatch[2], 10);
      parsedTime = `${pad(parseInt(dateMatch[3], 10), 2)}:${pad(parseInt(dateMatch[4], 10), 2)}`;
    } else if ((dateMatch = norm.match(/(\d{2})(\d{2})\s*-\s*(\d{1,2}):(\d{2})/))) {
      result.jy = todayJy;
      result.jm = parseInt(dateMatch[1], 10);
      result.jd = parseInt(dateMatch[2], 10);
      parsedTime = `${pad(parseInt(dateMatch[3], 10), 2)}:${pad(parseInt(dateMatch[4], 10), 2)}`;
    } else {
      const [jy, jm, jd] = getTodayJalali();
      result.jy = jy; result.jm = jm; result.jd = jd;
    }

    // --- time: try to find HH:MM (e.g. 14:35 or "ساعت 14:35")
    if (!parsedTime) {
      const timeMatch = norm.match(/(?:ساعت|زمان)?[:\s]*([0-1]?\d|2[0-3]):([0-5]\d)/);
      if (timeMatch) {
        parsedTime = `${pad(parseInt(timeMatch[1], 10), 2)}:${pad(parseInt(timeMatch[2], 10), 2)}`;
      }
    }
    result.time = parsedTime;

    // --- category guess
    if (result.type === 'expense') {
      if (/پایانه فروش|خرید/.test(norm)) result.category = 'خرید';
      else if (/قبض/.test(norm)) result.category = 'قبض';
    } else if (result.type === 'income' && /سود/.test(norm)) {
      result.category = 'سود';
    }
    return result;
  }

  document.getElementById('btnPasteParseSms')?.addEventListener('click', async () => {
    try {
      if (!navigator.clipboard || !navigator.clipboard.readText) {
        toast('مرورگر شما اجازهٔ خواندن مستقیم کلیپ‌بورد را نمی‌دهد؛ لطفاً متن را دستی بچسبانید.');
        return;
      }
      const clipText = (await navigator.clipboard.readText() || '').trim();
      if (!clipText) {
        toast('متنی در کلیپ‌بورد (حافظه) پیدا نشد. ابتدا پیامک را کپی کنید.');
        return;
      }
      document.getElementById('smsInput').value = clipText;
      const parsed = parseBankSms(clipText);
      showSmsPreview(parsed);
      toast('پیامک از کلیپ‌بورد خوانده و تجزیه شد ✓');
    } catch (err) {
      toast('دسترسی به کلیپ‌بورد داده نشد؛ لطفاً متن پیامک را در کادر بالا بچسبانید.');
    }
  });

  document.getElementById('btnParseSms').addEventListener('click', () => {
    const text = document.getElementById('smsInput').value.trim();
    if (!text) { toast('متن پیامک را وارد کن'); return; }
    const parsed = parseBankSms(text);
    showSmsPreview(parsed);
  });

  function showSmsPreview(parsed) {
    refreshAccountSelects();
    currentSmsType = parsed.type || 'expense';
    document.querySelectorAll('#view-sms .type-btn').forEach(b => b.classList.toggle('active', b.dataset.smstype === currentSmsType));
    document.getElementById('smsCustomCategoryWrap')?.classList.add('hidden');
    if (document.getElementById('smsCategoryCustom')) document.getElementById('smsCategoryCustom').value = '';
    populateCategorySelectGeneric('smsCategory', currentSmsType, true);
    setAmountValue(smsAmountInput, parsed.amount);
    document.getElementById('smsAccount').value = parsed.accountId || '';
    smsAccountPicker?.updateBtnText();
    if (parsed.category) {
      const sel = document.getElementById('smsCategory');
      if ([...sel.options].some(o => o.value === parsed.category)) sel.value = parsed.category;
    }
    smsCategoryPicker?.updateBtnText();
    smsCategoryPicker?.renderPickerItems();
    setDateSelectValues(smsDateY, smsDateM, smsDateD, parsed.jy, parsed.jm, parsed.jd);

    const smsTimeInput = document.getElementById('smsTime');
    if (smsTimeInput) {
      if (parsed.time) {
        smsTimeInput.value = parsed.time;
      } else {
        const nowD = new Date();
        smsTimeInput.value = `${pad(nowD.getHours(), 2)}:${pad(nowD.getMinutes(), 2)}`;
      }
    }

    document.getElementById('smsNote').value = parsed.unitNote || '';
    const bankTag = parsed.bankName ? ` (${parsed.bankName})` : '';
    document.getElementById('smsParseNote').textContent = parsed.type
      ? `نتیجهٔ تشخیص خودکار${bankTag} — در صورت نیاز اصلاح کن`
      : `نوع تراکنش تشخیص داده نشد${bankTag} — لطفاً بررسی و انتخاب کن`;
    document.getElementById('smsPreview').classList.remove('hidden');
  }

  document.getElementById('btnConfirmSms').addEventListener('click', async () => {
    const amount = getAmountValue(smsAmountInput);
    if (!amount || amount <= 0) { toast('مبلغ را درست وارد کن'); return; }
    let smsCategoryVal = document.getElementById('smsCategory').value;
    if (smsCategoryVal === '__custom__') {
      smsCategoryVal = (document.getElementById('smsCategoryCustom')?.value || '').trim();
      if (!smsCategoryVal) { toast('نام دسته‌بندی جدید را وارد کن'); return; }
      const bucket = currentSmsType === 'income' ? categories.income : categories.expense;
      if (!bucket.includes(smsCategoryVal)) bucket.push(smsCategoryVal);
    }
    const date = formatJalaliStr(smsDateY.value, smsDateM.value, smsDateD.value);
    const time = document.getElementById('smsTime')?.value.trim() || '';
    const now = Date.now();
    const tx = {
      id: uid(), createdAt: now, updatedAt: now, isDeleted: false,
      type: currentSmsType,
      amount,
      accountId: document.getElementById('smsAccount').value || null,
      category: smsCategoryVal,
      date,
      time,
      note: document.getElementById('smsNote').value.trim(),
    };

    if (tx.type === 'expense' && tx.accountId) {
      const avail = availableBalance(tx.accountId, null);
      if (amount > avail) {
        const accLabel = accounts.find(a => a.id === tx.accountId)?.label || '';
        const ok = await showConfirm(
          `این برداشت (${toman(amount)} ریال) از موجودی حساب «${accLabel}» (${toman(avail)} ریال) بیشتره.\nموجودی منفی می‌شود. ثبت شود؟`,
          { title: 'هشدار کسری موجودی', danger: true, okText: 'ثبت شود' }
        );
        if (!ok) return;
      }
    }

    transactions.push(tx);
    persist();
    document.getElementById('smsPreview').classList.add('hidden');
    document.getElementById('smsInput').value = '';
    renderDashboard();
    renderAccounts();
    renderTransactionsView();
    toast('تراکنش از پیامک ثبت شد');
  });

  document.getElementById('btnDiscardSms').addEventListener('click', () => {
    document.getElementById('smsPreview').classList.add('hidden');
  });

  // ================= DEBTS & CONTACTS =================
  let currentDebtFilter = 'all'; // 'all' | 'receivable' | 'payable'
  let currentDebtModalType = 'receivable';

  const modalDebt = document.getElementById('modalDebt');
  const debtForm = document.getElementById('debtForm');
  const debtAmountInput = document.getElementById('debtAmount');
  const debtPaidInput = document.getElementById('debtPaidAmount');
  attachAmountFormatting(debtAmountInput);
  attachAmountFormatting(debtPaidInput);

  const debtDueY = document.getElementById('debtDueY');
  const debtDueM = document.getElementById('debtDueM');
  const debtDueD = document.getElementById('debtDueD');
  attachDateGroupEvents(debtDueY, debtDueM, debtDueD);

  document.querySelectorAll('#modalDebt .type-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      currentDebtModalType = btn.dataset.debttype;
      document.querySelectorAll('#modalDebt .type-btn').forEach(b => b.classList.toggle('active', b === btn));
    });
  });

  ['debtTabAll', 'debtTabReceivable', 'debtTabPayable'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('click', () => {
      currentDebtFilter = el.dataset.debtfilter;
      document.querySelectorAll('.debt-filter-toggle .type-btn').forEach(b => b.classList.toggle('active', b === el));
      renderDebtsView();
    });
  });

  function renderDebtsView() {
    let recSum = 0, paySum = 0;
    debts.forEach(d => {
      const remaining = Math.max(0, (d.amount || 0) - (d.paidAmount || 0));
      if (!d.isSettled) {
        if (d.type === 'receivable') recSum += remaining;
        else paySum += remaining;
      }
    });

    document.getElementById('totalReceivable').textContent = `${toman(recSum)} ${getCurrencyLabel()}`;
    document.getElementById('totalPayable').textContent = `${toman(paySum)} ${getCurrencyLabel()}`;

    let list = [...debts];
    if (currentDebtFilter !== 'all') {
      list = list.filter(d => d.type === currentDebtFilter);
    }
    list.sort((a, b) => (a.isSettled ? 1 : 0) - (b.isSettled ? 1 : 0) || (b.createdAt - a.createdAt));

    const container = document.getElementById('debtList');
    const empty = document.getElementById('debtEmpty');
    container.innerHTML = '';
    empty.classList.toggle('hidden', list.length > 0);

    list.forEach(d => {
      const remaining = Math.max(0, (d.amount || 0) - (d.paidAmount || 0));
      const isRec = d.type === 'receivable';
      const item = document.createElement('div');
      item.className = 'debt-item';

      const typeLabel = isRec ? 'طلب شما' : 'بدهی شما';
      let statusBadge = '';
      if (d.isSettled) {
        statusBadge = '<span class="debt-badge settled">تسویه شده</span>';
      } else if (d.dueDate) {
        statusBadge = `<span class="debt-badge pending">سررسید: ${persianDate(d.dueDate)}</span>`;
      } else {
        statusBadge = '<span class="debt-badge neutral">بدون سررسید</span>';
      }

      const linkedAcc = d.accountId ? accounts.find(a => a.id === d.accountId) : null;
      const accBadge = linkedAcc ? ` · <small style="color:var(--ink-muted);">(${escapeHtml(linkedAcc.label)})</small>` : '';

      const paymentsCount = Array.isArray(d.payments) && d.payments.length ? ` · <span style="color:var(--brand-teal);">${toPersianDigits(d.payments.length)} قسط</span>` : '';

      item.innerHTML = `
        <div class="debt-item-main">
          <div class="debt-item-name">
            <span>${escapeHtml(d.personName)}</span>
            ${statusBadge}
          </div>
          <div class="debt-item-sub">
            ${typeLabel} · کل: ${toman(d.amount)} ${getCurrencyLabel()}${d.paidAmount > 0 ? ` · پرداختی: ${toman(d.paidAmount)}` : ''}${accBadge}${paymentsCount}
            ${d.note ? ` · ${escapeHtml(d.note)}` : ''}
          </div>
        </div>
        <div class="debt-item-amt ${d.type}">
          ${d.isSettled ? '۰' : toman(remaining)} ${getCurrencyLabel()}
        </div>
      `;
      item.addEventListener('click', () => openDebtModal(d.id));
      container.appendChild(item);
    });
  }

  // --- Phased Payments List Rendering in Debt Modal ---
  function renderDebtPaymentsList(debt) {
    const section = document.getElementById('debtPaymentsSection');
    const list = document.getElementById('debtPaymentsList');
    const summaryText = document.getElementById('debtPaySummaryText');
    if (!section || !list) return;

    if (!debt || !debt.id) {
      section.classList.add('hidden');
      return;
    }

    section.classList.remove('hidden');
    const payments = Array.isArray(debt.payments) ? debt.payments : [];
    const totalPaid = payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const rem = Math.max(0, (debt.amount || 0) - totalPaid);

    if (summaryText) {
      summaryText.textContent = `مجموع پرداخت‌های مرحله‌ای: ${toman(totalPaid)} ${getCurrencyLabel()} (مانده: ${toman(rem)} ${getCurrencyLabel()})`;
    }

    list.innerHTML = '';
    if (payments.length === 0) {
      list.innerHTML = '<p class="menu-note" style="margin:4px 0;">هنوز پرداخت مرحله‌ای یا قسطی ثبت نشده است.</p>';
      return;
    }

    payments.forEach((pay, idx) => {
      const payItem = document.createElement('div');
      payItem.className = 'debt-pay-item';
      const acc = pay.accountId ? accounts.find(a => a.id === pay.accountId) : null;
      const accText = acc ? ` · حساب: ${escapeHtml(acc.label)}` : '';
      const noteText = pay.note ? ` · ${escapeHtml(pay.note)}` : '';
      const timeText = pay.time ? ` (${toPersianDigits(pay.time)})` : '';

      payItem.innerHTML = `
        <div class="debt-pay-meta">
          <span class="debt-pay-date">قسط ${toPersianDigits(idx + 1)}: ${persianDate(pay.date)}${timeText}${accText}</span>
          ${noteText ? `<span class="debt-pay-note">${noteText}</span>` : ''}
        </div>
        <div class="debt-pay-amt-wrap">
          <span class="debt-pay-amt">+${toman(pay.amount)} ${getCurrencyLabel()}</span>
          <button type="button" class="debt-pay-del-btn" title="حذف این پرداخت" data-pay-id="${pay.id}">✕</button>
        </div>
      `;

      payItem.querySelector('.debt-pay-del-btn')?.addEventListener('click', async (e) => {
        e.stopPropagation();
        const ok = await showConfirm('این پرداخت مرحله‌ای حذف شود؟ در صورت ثبت تراکنش در حساب، آن تراکنش نیز حذف می‌شود.', { danger: true, okText: 'حذف پرداخت' });
        if (!ok) return;

        // If a linked transaction was recorded, delete it too
        if (pay.txId) {
          transactions = transactions.filter(t => t.id !== pay.txId);
          deletedTransactions.push({ id: pay.txId, updatedAt: Date.now(), isDeleted: true });
        }

        debt.payments = debt.payments.filter(p => p.id !== pay.id);
        const newPaidSum = debt.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
        debt.paidAmount = newPaidSum;
        if (debt.paidAmount < debt.amount && document.getElementById('debtIsSettled').checked) {
          document.getElementById('debtIsSettled').checked = false;
          debt.isSettled = false;
        }
        debt.updatedAt = Date.now();
        persist();

        setAmountValue(debtPaidInput, debt.paidAmount);
        renderDebtPaymentsList(debt);
        renderDebtsView();
        renderDashboard();
        renderAccounts();
        toast('پرداخت مرحله‌ای حذف شد');
      });

      list.appendChild(payItem);
    });
  }

  // Optional Due Date Checkbox logic
  const debtHasDueDate = document.getElementById('debtHasDueDate');
  const debtDueDateWrap = document.getElementById('debtDueDateWrap');
  debtHasDueDate?.addEventListener('change', () => {
    debtDueDateWrap?.classList.toggle('hidden', !debtHasDueDate.checked);
  });

  function openDebtModal(id) {
    const isEdit = !!id;
    document.getElementById('debtModalTitle').textContent = isEdit ? 'ویرایش حساب شخص' : 'ثبت بدهی / طلب جدید';
    document.getElementById('btnDeleteDebt').classList.toggle('hidden', !isEdit);
    refreshAccountSelects();

    if (isEdit) {
      const d = debts.find(x => x.id === id);
      document.getElementById('debtId').value = d.id;
      currentDebtModalType = d.type;
      document.querySelectorAll('#modalDebt .type-btn').forEach(b => b.classList.toggle('active', b.dataset.debttype === d.type));
      document.getElementById('debtPersonName').value = d.personName || '';
      setAmountValue(debtAmountInput, d.amount);
      setAmountValue(debtPaidInput, d.paidAmount || 0);
      document.getElementById('debtNote').value = d.note || '';
      document.getElementById('debtIsSettled').checked = !!d.isSettled;

      document.getElementById('debtAccount').value = d.accountId || '';
      debtAccountPicker?.updateBtnText();

      if (d.dueDate) {
        debtHasDueDate.checked = true;
        debtDueDateWrap.classList.remove('hidden');
        const { jy, jm, jd } = parseJalaliStr(d.dueDate);
        setDateSelectValues(debtDueY, debtDueM, debtDueD, jy, jm, jd);
      } else {
        debtHasDueDate.checked = false;
        debtDueDateWrap.classList.add('hidden');
        const [jy, jm, jd] = getTodayJalali();
        setDateSelectValues(debtDueY, debtDueM, debtDueD, jy, jm, jd);
      }

      renderDebtPaymentsList(d);
    } else {
      debtForm.reset();
      document.getElementById('debtId').value = '';
      currentDebtModalType = 'receivable';
      document.querySelectorAll('#modalDebt .type-btn').forEach(b => b.classList.toggle('active', b.dataset.debttype === 'receivable'));
      setAmountValue(debtAmountInput, 0);
      setAmountValue(debtPaidInput, 0);

      document.getElementById('debtAccount').value = '';
      debtAccountPicker?.updateBtnText();

      debtHasDueDate.checked = false;
      debtDueDateWrap.classList.add('hidden');
      const [jy, jm, jd] = getTodayJalali();
      setDateSelectValues(debtDueY, debtDueM, debtDueD, jy, jm, jd);

      renderDebtPaymentsList(null);
    }
    showModal(modalDebt);
  }

  // --- Add Phased Payment Modal & Handlers ---
  const modalDebtPayment = document.getElementById('modalDebtPayment');
  const debtPaymentForm = document.getElementById('debtPaymentForm');
  const debtPayAmountInput = document.getElementById('debtPayAmount');
  attachAmountFormatting(debtPayAmountInput);

  const debtPayDateY = document.getElementById('debtPayDateY');
  const debtPayDateM = document.getElementById('debtPayDateM');
  const debtPayDateD = document.getElementById('debtPayDateD');
  attachDateGroupEvents(debtPayDateY, debtPayDateM, debtPayDateD);

  document.getElementById('btnAddDebtPayment')?.addEventListener('click', () => {
    const curDebtId = document.getElementById('debtId').value;
    const curDebt = debts.find(d => d.id === curDebtId);
    if (!curDebt) {
      toast('ابتدا اطلاعات اصلی بدهی/طلب را ذخیره کنید');
      return;
    }

    const subText = document.getElementById('debtPaymentPersonSub');
    if (subText) {
      const typeLabel = curDebt.type === 'receivable' ? 'دریافت طلب از' : 'پرداخت بدهی به';
      const rem = Math.max(0, (curDebt.amount || 0) - (curDebt.paidAmount || 0));
      subText.textContent = `${typeLabel} «${curDebt.personName}» (مانده کل: ${toman(rem)} ${getCurrencyLabel()})`;
    }

    debtPaymentForm.reset();
    setAmountValue(debtPayAmountInput, Math.max(0, (curDebt.amount || 0) - (curDebt.paidAmount || 0)));

    const [jy, jm, jd] = getTodayJalali();
    setDateSelectValues(debtPayDateY, debtPayDateM, debtPayDateD, jy, jm, jd);

    const nowD = new Date();
    document.getElementById('debtPayTime').value = `${pad(nowD.getHours(), 2)}:${pad(nowD.getMinutes(), 2)}`;

    // Set default account from the debt's linked account if available
    document.getElementById('debtPayAccount').value = curDebt.accountId || '';
    debtPayAccountPicker?.updateBtnText();

    const syncTxCheckbox = document.getElementById('debtPaySyncTx');
    if (syncTxCheckbox) syncTxCheckbox.checked = true;

    showModal(modalDebtPayment);
  });

  document.getElementById('btnCancelDebtPayment')?.addEventListener('click', () => {
    closeModal(modalDebtPayment);
  });

  debtPaymentForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const curDebtId = document.getElementById('debtId').value;
    const curDebt = debts.find(d => d.id === curDebtId);
    if (!curDebt) return;

    const payAmt = getAmountValue(debtPayAmountInput);
    if (!payAmt || payAmt <= 0) {
      toast('مبلغ پرداخت را مشخص کنید');
      return;
    }

    const payDate = formatJalaliStr(debtPayDateY.value, debtPayDateM.value, debtPayDateD.value);
    const payTime = document.getElementById('debtPayTime').value.trim();
    const payAccountId = document.getElementById('debtPayAccount').value || null;
    const payNote = document.getElementById('debtPayNote').value.trim();
    const shouldSyncTx = document.getElementById('debtPaySyncTx')?.checked && payAccountId;

    let createdTxId = null;
    const now = Date.now();

    // Optionally create transaction in ledger
    if (shouldSyncTx) {
      const isReceivable = curDebt.type === 'receivable';
      const txType = isReceivable ? 'income' : 'expense';
      const txCategory = isReceivable ? 'طلب / بازپرداخت' : 'بدهی / تسویه';
      const txNote = `قسط ${isReceivable ? 'دریافتی از' : 'پرداختی به'} ${curDebt.personName}${payNote ? ' - ' + payNote : ''}`;

      createdTxId = uid();
      transactions.push({
        id: createdTxId,
        type: txType,
        amount: payAmt,
        accountId: payAccountId,
        toAccountId: null,
        category: txCategory,
        date: payDate,
        time: payTime,
        note: txNote,
        createdAt: now,
        updatedAt: now,
        isDeleted: false
      });
    }

    if (!Array.isArray(curDebt.payments)) {
      curDebt.payments = [];
    }

    const newPayment = {
      id: uid(),
      amount: payAmt,
      date: payDate,
      time: payTime,
      accountId: payAccountId,
      txId: createdTxId,
      note: payNote,
      createdAt: now
    };

    curDebt.payments.push(newPayment);

    // Recalculate paidAmount
    const newPaidSum = curDebt.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
    curDebt.paidAmount = newPaidSum;
    if (curDebt.paidAmount >= curDebt.amount) {
      curDebt.isSettled = true;
      document.getElementById('debtIsSettled').checked = true;
    }
    curDebt.updatedAt = now;

    persist();
    closeModal(modalDebtPayment);

    setAmountValue(debtPaidInput, curDebt.paidAmount);
    renderDebtPaymentsList(curDebt);
    renderDebtsView();
    renderDashboard();
    renderAccounts();
    renderTransactionsView();
    renderDashboardAlerts();
    toast('پرداخت مرحله‌ای با موفقیت ثبت شد');
  });

  document.getElementById('btnAddDebt')?.addEventListener('click', () => openDebtModal(null));

  debtForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('debtId').value;
    const amount = getAmountValue(debtAmountInput);
    const paidAmount = getAmountValue(debtPaidInput);
    const personName = document.getElementById('debtPersonName').value.trim();

    if (!personName) { toast('نام طرف‌حساب را وارد کنید'); return; }
    if (!amount || amount <= 0) { toast('مبلغ را مشخص کنید'); return; }

    const isSettled = document.getElementById('debtIsSettled').checked || (paidAmount >= amount);
    const dueDate = debtHasDueDate.checked ? formatJalaliStr(debtDueY.value, debtDueM.value, debtDueD.value) : null;
    const accountId = document.getElementById('debtAccount').value || null;

    const data = {
      type: currentDebtModalType,
      personName,
      amount,
      paidAmount,
      dueDate,
      accountId,
      note: document.getElementById('debtNote').value.trim(),
      isSettled
    };

    const now = Date.now();
    if (id) {
      const existing = debts.find(d => d.id === id);
      Object.assign(existing, data, { updatedAt: now });
      toast('حساب شخص به‌روزرسانی شد');
    } else {
      debts.push({ id: uid(), createdAt: now, updatedAt: now, isDeleted: false, payments: [], ...data });
      toast('مورد جدید با موفقیت ثبت شد');
    }

    persist();
    closeModal(modalDebt);
    renderDebtsView();
    renderDashboardAlerts();
  });

  document.getElementById('btnDeleteDebt').addEventListener('click', async () => {
    const id = document.getElementById('debtId').value;
    if (!id) return;
    const ok = await showConfirm('این مورد حذف شود؟', { danger: true, okText: 'حذف شود' });
    if (!ok) return;
    debts = debts.filter(d => d.id !== id);
    deletedDebts.push({ id, updatedAt: Date.now(), isDeleted: true });
    persist();
    closeModal(modalDebt);
    renderDebtsView();
    renderDashboardAlerts();
    toast('مورد حذف شد');
  });

  // ================= CHEQUES MANAGEMENT (دفترچه چک صیادی) =================
  let currentCheckFilter = 'all'; // 'all' | 'pending' | 'cleared' | 'bounced'
  let currentCheckModalType = 'receivable';

  const modalCheck = document.getElementById('modalCheck');
  const checkForm = document.getElementById('checkForm');
  const checkAmountInput = document.getElementById('checkAmount');
  attachAmountFormatting(checkAmountInput);

  const checkDueY = document.getElementById('checkDueY');
  const checkDueM = document.getElementById('checkDueM');
  const checkDueD = document.getElementById('checkDueD');
  attachDateGroupEvents(checkDueY, checkDueM, checkDueD);

  // Switch between Debts and Cheques in view-debts
  const tabSwitchDebts = document.getElementById('tabSwitchDebts');
  const tabSwitchChecks = document.getElementById('tabSwitchChecks');
  const debtsContainer = document.getElementById('debtsContainer');
  const checksContainer = document.getElementById('checksContainer');
  const btnAddDebt = document.getElementById('btnAddDebt');
  const btnAddCheck = document.getElementById('btnAddCheck');
  const debtsPageTitle = document.getElementById('debtsPageTitle');

  function switchDebtsViewTab(tab) {
    if (tab === 'checks') {
      tabSwitchDebts?.classList.remove('active');
      tabSwitchChecks?.classList.add('active');
      debtsContainer?.classList.add('hidden');
      checksContainer?.classList.remove('hidden');
      btnAddDebt?.classList.add('hidden');
      btnAddCheck?.classList.remove('hidden');
      if (debtsPageTitle) debtsPageTitle.textContent = 'دفترچه چک صیادی';
      renderChecksView();
    } else {
      tabSwitchChecks?.classList.remove('active');
      tabSwitchDebts?.classList.add('active');
      checksContainer?.classList.add('hidden');
      debtsContainer?.classList.remove('hidden');
      btnAddCheck?.classList.add('hidden');
      btnAddDebt?.classList.remove('hidden');
      if (debtsPageTitle) debtsPageTitle.textContent = 'دفتر حساب اشخاص (بدهی و طلب)';
      renderDebtsView();
    }
  }

  tabSwitchDebts?.addEventListener('click', () => switchDebtsViewTab('debts'));
  tabSwitchChecks?.addEventListener('click', () => switchDebtsViewTab('checks'));

  // Cheque filters
  ['checkTabAll', 'checkTabPending', 'checkTabCleared', 'checkTabBounced'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('click', () => {
      currentCheckFilter = el.dataset.checkfilter;
      document.querySelectorAll('#checksContainer .type-btn').forEach(b => b.classList.toggle('active', b === el));
      renderChecksView();
    });
  });

  // Cheque modal type toggle
  document.querySelectorAll('#modalCheck .type-toggle .type-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      currentCheckModalType = btn.dataset.type;
      document.querySelectorAll('#modalCheck .type-toggle .type-btn').forEach(b => b.classList.toggle('active', b === btn));
    });
  });

  function renderChecksView() {
    let recSum = 0, paySum = 0;
    checks.forEach(c => {
      if (c.status === 'pending') {
        const amt = Number(c.amount) || 0;
        if (c.type === 'receivable') recSum += amt;
        else paySum += amt;
      }
    });

    const totRecEl = document.getElementById('totalCheckReceivable');
    const totPayEl = document.getElementById('totalCheckPayable');
    if (totRecEl) totRecEl.textContent = `${toman(recSum)} ${getCurrencyLabel()}`;
    if (totPayEl) totPayEl.textContent = `${toman(paySum)} ${getCurrencyLabel()}`;

    let list = [...checks];
    if (currentCheckFilter !== 'all') {
      list = list.filter(c => c.status === currentCheckFilter);
    }
    // Sort pending first, then by due date ascending
    list.sort((a, b) => {
      if (a.status === 'pending' && b.status !== 'pending') return -1;
      if (a.status !== 'pending' && b.status === 'pending') return 1;
      return (a.dueDate || '').localeCompare(b.dueDate || '') || (b.createdAt || 0) - (a.createdAt || 0);
    });

    const container = document.getElementById('checkList');
    const empty = document.getElementById('checkEmpty');
    if (!container) return;
    container.innerHTML = '';
    empty?.classList.toggle('hidden', list.length > 0);

    const today = todayJalaliStr();

    list.forEach(c => {
      const isRec = c.type === 'receivable';
      const item = document.createElement('div');
      item.className = 'check-item';

      let statusBadge = '';
      if (c.status === 'cleared') {
        statusBadge = '<span class="check-badge cleared">✓ پاس شده</span>';
      } else if (c.status === 'bounced') {
        statusBadge = '<span class="check-badge bounced">✕ برگشتی</span>';
      } else {
        const isOverdue = c.dueDate && c.dueDate < today;
        const isToday = c.dueDate && c.dueDate === today;
        if (isToday) {
          statusBadge = `<span class="check-badge pending" style="background:#fef3c7;color:#b45309;font-weight:800;">⏰ سررسید امروز</span>`;
        } else if (isOverdue) {
          statusBadge = `<span class="check-badge bounced">⚠️ معوق (${persianDate(c.dueDate)})</span>`;
        } else {
          statusBadge = `<span class="check-badge pending">سررسید: ${persianDate(c.dueDate)}</span>`;
        }
      }

      const typeLabel = isRec ? 'چک دریافتی' : 'چک پرداختی (صادره)';
      const bankInfo = c.bankName ? ` · بانک: ${escapeHtml(c.bankName)}` : '';
      const sayadInfo = c.sayadNumber ? ` · صیاد: <span style="direction:ltr;display:inline-block;">${toPersianDigits(c.sayadNumber)}</span>` : '';
      const linkedAcc = c.accountId ? accounts.find(a => a.id === c.accountId) : null;
      const accBadge = linkedAcc ? ` · <small style="color:var(--ink-muted);">(${escapeHtml(linkedAcc.label)})</small>` : '';

      item.innerHTML = `
        <div class="check-item-main">
          <div class="check-item-name">
            <span>${escapeHtml(c.personName)}</span>
            ${statusBadge}
          </div>
          <div class="check-item-sub">
            ${typeLabel}${bankInfo}${sayadInfo}${accBadge}
            ${c.note ? ` · ${escapeHtml(c.note)}` : ''}
          </div>
        </div>
        <div class="check-item-amt ${c.type}">
          ${toman(c.amount)} ${getCurrencyLabel()}
        </div>
      `;
      item.addEventListener('click', () => openCheckModal(c.id));
      container.appendChild(item);
    });
  }

  function openCheckModal(id) {
    const isEdit = !!id;
    document.getElementById('checkModalTitle').textContent = isEdit ? 'ویرایش چک' : 'ثبت چک جدید';
    document.getElementById('btnDeleteCheck')?.classList.toggle('hidden', !isEdit);
    refreshAccountSelects();

    if (isEdit) {
      const c = checks.find(x => x.id === id);
      if (!c) return;
      document.getElementById('checkId').value = c.id;
      currentCheckModalType = c.type || 'receivable';
      document.querySelectorAll('#modalCheck .type-toggle .type-btn').forEach(b => b.classList.toggle('active', b.dataset.type === currentCheckModalType));
      setAmountValue(checkAmountInput, c.amount);
      document.getElementById('checkPerson').value = c.personName || '';
      document.getElementById('checkBank').value = c.bankName || '';
      document.getElementById('checkSayad').value = c.sayadNumber || '';
      document.getElementById('checkStatus').value = c.status || 'pending';
      document.getElementById('checkNote').value = c.note || '';

      document.getElementById('checkAccount').value = c.accountId || '';
      checkAccountPicker?.updateBtnText();

      if (c.dueDate) {
        const { jy, jm, jd } = parseJalaliStr(c.dueDate);
        setDateSelectValues(checkDueY, checkDueM, checkDueD, jy, jm, jd);
      } else {
        const [jy, jm, jd] = getTodayJalali();
        setDateSelectValues(checkDueY, checkDueM, checkDueD, jy, jm, jd);
      }
    } else {
      checkForm.reset();
      document.getElementById('checkId').value = '';
      currentCheckModalType = 'receivable';
      document.querySelectorAll('#modalCheck .type-toggle .type-btn').forEach(b => b.classList.toggle('active', b.dataset.type === 'receivable'));
      setAmountValue(checkAmountInput, 0);

      document.getElementById('checkAccount').value = '';
      checkAccountPicker?.updateBtnText();

      const [jy, jm, jd] = getTodayJalali();
      setDateSelectValues(checkDueY, checkDueM, checkDueD, jy, jm, jd);
      document.getElementById('checkStatus').value = 'pending';
    }

    showModal(modalCheck);
  }

  btnAddCheck?.addEventListener('click', () => openCheckModal(null));

  checkForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('checkId').value;
    const amount = getAmountValue(checkAmountInput);
    const personName = document.getElementById('checkPerson').value.trim();

    if (!personName) { toast('نام طرف حساب چک را وارد کنید'); return; }
    if (!amount || amount <= 0) { toast('مبلغ چک را مشخص کنید'); return; }

    const dueDate = formatJalaliStr(checkDueY.value, checkDueM.value, checkDueD.value);
    const bankName = document.getElementById('checkBank').value.trim() || null;
    const sayadNumber = document.getElementById('checkSayad').value.trim() || null;
    const accountId = document.getElementById('checkAccount').value || null;
    const status = document.getElementById('checkStatus').value || 'pending';
    const note = document.getElementById('checkNote').value.trim() || '';

    const now = Date.now();
    const data = {
      type: currentCheckModalType,
      amount,
      dueDate,
      bankName,
      sayadNumber,
      personName,
      accountId,
      status,
      note,
      updatedAt: now
    };

    if (id) {
      const idx = checks.findIndex(x => x.id === id);
      if (idx !== -1) {
        const prevStatus = checks[idx].status;
        if (status === 'cleared' && prevStatus !== 'cleared') {
          data.clearedAt = now;
        } else if (status !== 'cleared') {
          data.clearedAt = null;
        } else {
          data.clearedAt = checks[idx].clearedAt || now;
        }
        checks[idx] = { ...checks[idx], ...data };
      }
    } else {
      data.id = uid();
      data.createdAt = now;
      if (status === 'cleared') data.clearedAt = now;
      checks.push(data);
    }

    persist();
    closeModal(modalCheck);
    renderChecksView();
    renderDashboardAlerts();
    toast('چک با موفقیت ذخیره شد 📑');
  });

  document.getElementById('btnDeleteCheck')?.addEventListener('click', async () => {
    const id = document.getElementById('checkId').value;
    if (!id) return;
    const ok = await showConfirm('این چک حذف شود؟', { danger: true, okText: 'حذف چک' });
    if (!ok) return;

    checks = checks.filter(x => x.id !== id);
    deletedChecks.push({ id, updatedAt: Date.now(), isDeleted: true });
    persist();
    closeModal(modalCheck);
    renderChecksView();
    renderDashboardAlerts();
    toast('چک حذف شد');
  });

  // ================= PWA INSTALLATION & QUICK ACTION =================
  let deferredPrompt = null;
  const pwaBanner = document.getElementById('pwaInstallBanner');
  const btnBannerInstall = document.getElementById('btnBannerInstall');
  const btnBannerDismiss = document.getElementById('btnBannerDismiss');
  const btnMenuPwaInstall = document.getElementById('btnMenuPwaInstall');
  const modalPwaInstallGuide = document.getElementById('modalPwaInstallGuide');
  const fabQuickTx = document.getElementById('fabQuickTx');

  const isIosDevice = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    const lastDismissed = Number(localStorage.getItem('ledger.pwa.dismissed') || 0);
    if (!isStandalone && Date.now() - lastDismissed > 24 * 3600 * 1000) {
      pwaBanner?.classList.remove('hidden');
    }
  });

  async function triggerPwaInstall() {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const choiceResult = await deferredPrompt.userChoice;
      if (choiceResult.outcome === 'accepted') {
        pwaBanner?.classList.add('hidden');
        toast('اپلیکیشن در حال نصب روی دستگاه است ✨');
      }
      deferredPrompt = null;
    } else if (isIosDevice) {
      showModal(modalPwaInstallGuide);
    } else {
      toast('برای نصب، از منوی مرورگر (سه نقطه) گزینه Install یا Add to Home screen را بزنید');
    }
  }

  btnBannerInstall?.addEventListener('click', triggerPwaInstall);
  btnMenuPwaInstall?.addEventListener('click', () => {
    closeModal(document.getElementById('modalMenu'));
    triggerPwaInstall();
  });

  btnBannerDismiss?.addEventListener('click', () => {
    pwaBanner?.classList.add('hidden');
    localStorage.setItem('ledger.pwa.dismissed', String(Date.now()));
  });

  if (isIosDevice && !isStandalone) {
    const lastDismissed = Number(localStorage.getItem('ledger.pwa.dismissed') || 0);
    if (Date.now() - lastDismissed > 48 * 3600 * 1000) {
      pwaBanner?.classList.remove('hidden');
    }
  }

  // Quick Action FAB
  fabQuickTx?.addEventListener('click', () => {
    openTxModal(null);
  });

  // ================= BUDGET MANAGEMENT =================
  const modalBudget = document.getElementById('modalBudget');
  const budgetForm = document.getElementById('budgetForm');
  const budgetLimitInput = document.getElementById('budgetLimit');
  attachAmountFormatting(budgetLimitInput);

  function openBudgetModal() {
    const sel = document.getElementById('budgetCategory');
    sel.innerHTML = categories.expense.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    setAmountValue(budgetLimitInput, 0);
    showModal(modalBudget);
  }

  document.getElementById('btnManageBudgets')?.addEventListener('click', openBudgetModal);

  budgetForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const cat = document.getElementById('budgetCategory').value;
    const limit = getAmountValue(budgetLimitInput);
    if (!limit || limit <= 0) { toast('مبلغ سقف را وارد کنید'); return; }

    const mk = `${pad(reportYearSel.value, 4)}-${pad(reportMonthSel.value, 2)}`;
    const now = Date.now();

    const existing = budgets.find(b => b.category === cat && b.monthKey === mk);
    if (existing) {
      existing.amountLimit = limit;
      existing.updatedAt = now;
      toast('سقف بودجه به‌روزرسانی شد');
    } else {
      budgets.push({ id: uid(), category: cat, monthKey: mk, amountLimit: limit, createdAt: now, updatedAt: now, isDeleted: false });
      toast('سقف بودجه برای این ماه ذخیره شد');
    }

    persist();
    closeModal(modalBudget);
    renderReports();
  });

  // ================= THEME & CURRENCY HANDLERS =================
  function initTheme() {
    const savedTheme = localStorage.getItem(LS_THEME);
    if (savedTheme === 'dark') {
      document.body.classList.add('theme-dark');
      const btn = document.getElementById('btnThemeToggle');
      if (btn) btn.textContent = '☀️';
    }
  }

  document.getElementById('btnThemeToggle')?.addEventListener('click', () => {
    const isDark = document.body.classList.toggle('theme-dark');
    localStorage.setItem(LS_THEME, isDark ? 'dark' : 'light');
    const btn = document.getElementById('btnThemeToggle');
    if (btn) btn.textContent = isDark ? '☀️' : '🌙';
  });

  const currencySelector = document.getElementById('currencySelector');
  if (currencySelector) {
    currencySelector.value = currentCurrency;
    currencySelector.addEventListener('change', () => {
      currentCurrency = currencySelector.value;
      localStorage.setItem(LS_CURRENCY, currentCurrency);
      renderDashboard();
      renderAccounts();
      renderTransactionsView();
      if (typeof renderDebtsView === 'function') renderDebtsView();
      renderReports();
      toast(`واحد پول به ${getCurrencyLabel()} تغییر یافت`);
    });
  }

  // ================= VOICE INPUT =================
  const PERSIAN_NUM_WORDS = {
    'صفر': 0, 'یک': 1, 'یه': 1, 'یکی': 1, 'دو': 2, 'سه': 3, 'چهار': 4,
    'پنج': 5, 'شش': 6, 'شیش': 6, 'هفت': 7, 'هشت': 8, 'نه': 9, 'ده': 10,
    'یازده': 11, 'دوازده': 12, 'سیزده': 13, 'چهارده': 14, 'پانزده': 15, 'پونزده': 15,
    'شانزده': 16, 'شونزده': 16, 'هفده': 17, 'هجده': 18, 'هیجده': 18, 'نوزده': 19,
    'بیست': 20, 'سی': 30, 'چهل': 40, 'پنجاه': 50, 'شصت': 60, 'هفتاد': 70,
    'هشتاد': 80, 'نود': 90, 'صد': 100, 'یکصد': 100, 'دویست': 200, 'سیصد': 300,
    'چهارصد': 400, 'پانصد': 500, 'پونصد': 500, 'ششصد': 600, 'هفتصد': 700,
    'هشتصد': 800, 'نهصد': 900
  };

  const SCALES = {
    'میلیارد': 1000000000,
    'میلیون': 1000000,
    'ملیون': 1000000,
    'هزار': 1000
  };

  function extractVoiceAmount(text) {
    const norm = normalizePersianText(text);

    // Check for fractional scales like "یک و نیم میلیون" or "دو و نیم میلیون"
    const fracMatch = norm.match(/(یک|دو|سه|چهار|پنج|شش|شیش|هفت|هشت|نه|ده|\d+)\s*(?:و\s*)?نیم\s*(میلیون|ملیون|هزار|میلیارد)/);
    if (fracMatch) {
      let base = PERSIAN_NUM_WORDS[fracMatch[1]] ?? parseFloat(fracMatch[1]);
      if (!isNaN(base)) {
        base = base + 0.5;
        const scale = SCALES[fracMatch[2]] || 1;
        return Math.round(base * scale);
      }
    }

    // Tokenize and find sequences of numbers/scales
    const cleaned = norm.replace(/(^|[\s،,])و([\s،,]|$)/g, ' ');
    const tokens = cleaned.split(/\s+/).filter(Boolean);

    let total = 0;
    let currentGroup = 0;
    let foundAny = false;

    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i].replace(/[,\.]/g, '');
      if (/^\d+(\.\d+)?$/.test(t)) {
        currentGroup += parseFloat(t);
        foundAny = true;
        continue;
      }
      if (PERSIAN_NUM_WORDS[t] !== undefined) {
        currentGroup += PERSIAN_NUM_WORDS[t];
        foundAny = true;
        continue;
      }
      if (SCALES[t] !== undefined) {
        const scale = SCALES[t];
        if (currentGroup === 0) currentGroup = 1;
        total += currentGroup * scale;
        currentGroup = 0;
        foundAny = true;
        continue;
      }
    }
    total += currentGroup;
    return foundAny ? total : 0;
  }

  function parseVoiceExpense(rawSpeech, userAccounts = []) {
    const norm = normalizePersianText(rawSpeech);

    // Unit detection: Toman (default) vs Rial
    const isRial = /(^|[\s،,])ریال([\s،,]|$)/.test(norm);
    const rawAmt = extractVoiceAmount(norm);
    const finalAmount = isRial ? rawAmt : rawAmt * 10;

    // Type detection
    const incomeKeywords = ['واریز', 'حقوق', 'درآمد', 'طلب', 'پاداش', 'سود', 'هدیه', 'دریافت', 'فروش', 'دست‌مزد', 'دستمزد'];
    const expenseKeywords = ['خرید', 'پرداخت', 'برداشت', 'خرج', 'هزینه', 'کرایه', 'اجاره', 'اسنپ', 'تپسی', 'بنزین', 'قبض', 'ناهار', 'شام'];
    let type = 'expense';
    if (incomeKeywords.some(w => norm.includes(w))) {
      type = 'income';
    } else if (expenseKeywords.some(w => norm.includes(w))) {
      type = 'expense';
    }

    // Category inference
    let category = type === 'income' ? 'سایر درآمد' : 'سایر هزینه';
    const categoryMap = [
      { cat: 'خرید', words: ['سوپرمارکت', 'سوپر مارکت', 'میوه', 'سبزی', 'نان', 'نانوایی', 'گوشت', 'مرغ', 'هایپر', 'فروشگاه', 'لباس', 'کفش', 'خرید'] },
      { cat: 'حمل و نقل', words: ['اسنپ', 'تپسی', 'ماکسیم', 'تاکسی', 'مترو', 'اتوبوس', 'بنزین', 'گاز', 'کرایه', 'بلیط', 'بلیت', 'عوارضی', 'پارکینگ'] },
      { cat: 'درمان', words: ['دکتر', 'پزشک', 'دارو', 'داروخانه', 'آزمایشگاه', 'ویزیت', 'دندانپزشکی', 'درمان', 'بیمارستان', 'کلینیک'] },
      { cat: 'قبض', words: ['قبض', 'برق', 'آب', 'گاز', 'تلفن', 'اینترنت', 'همراه اول', 'ایرانسل', 'رایتل', 'شارژ ساختمان', 'شارژ اینترنت', 'بسته اینترنت'] },
      { cat: 'تفریح', words: ['رستوران', 'کافه', 'کافی شاپ', 'فست فود', 'پیتزا', 'سینما', 'تفریح', 'استخر', 'سفر', 'هتل'] },
      { cat: 'اجاره', words: ['اجاره', 'اجاره خانه', 'کرایه خانه', 'رهن'] },
      { cat: 'حقوق', words: ['حقوق', 'دستمزد', 'پاداش', 'عیدی'] },
      { cat: 'سود', words: ['سود', 'سود بانکی', 'سود سهام', 'سود سپرده'] },
      { cat: 'هدیه', words: ['هدیه', 'کادو', 'شاباش', 'عیدی'] }
    ];

    for (const item of categoryMap) {
      if (item.words.some(w => norm.includes(w))) {
        category = item.cat;
        break;
      }
    }

    // Account matching
    let matchedAccountId = null;
    for (const acc of userAccounts) {
      const accLabel = normalizePersianText(acc.label).toLowerCase();
      const bankName = normalizePersianText(acc.bankName || '').toLowerCase();
      if ((accLabel && norm.toLowerCase().includes(accLabel)) || 
          (bankName && bankName.length > 2 && norm.toLowerCase().includes(bankName))) {
        matchedAccountId = acc.id;
        break;
      }
    }

    return {
      rawSpeech,
      type,
      amount: finalAmount,
      category,
      accountId: matchedAccountId,
      note: rawSpeech.trim()
    };
  }

  // Voice recognition UI & speech handling
  const modalVoice = document.getElementById('modalVoice');
  const btnVoiceToggle = document.getElementById('btnVoiceToggle');
  const voicePulse = document.getElementById('voicePulse');
  const voiceStatus = document.getElementById('voiceStatus');
  const voiceLiveText = document.getElementById('voiceLiveText');
  const btnCancelVoice = document.getElementById('btnCancelVoice');
  const btnProcessVoice = document.getElementById('btnProcessVoice');

  let recognition = null;
  let isVoiceRecording = false;
  let capturedVoiceText = '';

  function isSpeechSupported() {
    return 'SpeechRecognition' in window || 'webkitSpeechRecognition' in window;
  }

  function startVoiceRecognition() {
    if (!accounts || accounts.length === 0) {
      toast('ابتدا باید حداقل یک حساب بانکی ثبت کنید');
      openAccountModal(null);
      return;
    }

    if (!isSpeechSupported()) {
      toast('مرورگر شما از ورودی صوتی پشتیبانی نمی‌کند. در آیفون از سافاری یا دکمه میکروفون کیبورد استفاده کنید.');
      return;
    }

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    try {
      if (recognition) {
        try { recognition.abort(); } catch (e) {}
      }
      recognition = new SpeechRec();
      recognition.lang = 'fa-IR';
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      capturedVoiceText = '';
      voiceLiveText.textContent = 'در انتظار صحبت شما...';
      voiceStatus.textContent = 'در حال گوش دادن... بفرمایید';
      voiceStatus.classList.remove('error');
      btnVoiceToggle?.classList.add('recording');
      voicePulse?.classList.add('active');
      isVoiceRecording = true;

      recognition.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            capturedVoiceText += event.results[i][0].transcript;
          } else {
            interim += event.results[i][0].transcript;
          }
        }
        const displayText = (capturedVoiceText + ' ' + interim).trim();
        if (displayText) {
          voiceLiveText.textContent = displayText;
        }
      };

      recognition.onerror = (event) => {
        isVoiceRecording = false;
        btnVoiceToggle?.classList.remove('recording');
        voicePulse?.classList.remove('active');
        voiceStatus?.classList.add('error');
        if (event.error === 'no-speech') {
          voiceStatus.textContent = 'صدایی شنیده نشد. دوباره امتحان کنید.';
        } else if (event.error === 'not-allowed') {
          voiceStatus.textContent = 'دسترسی میکروفون مسدود است (در تنظیمات سافاری آیفون اجازه دهید).';
        } else if (event.error === 'service-not-allowed' || event.error === 'network') {
          voiceStatus.textContent = 'دیکته صوتی در دسترس نیست یا اتصال اینترنت قطع است.';
        } else {
          voiceStatus.textContent = 'خطا در دریافت صدا. در آیفون گزینه Dictation کیبورد را بررسی کنید.';
        }
      };

      recognition.onend = () => {
        isVoiceRecording = false;
        btnVoiceToggle?.classList.remove('recording');
        voicePulse?.classList.remove('active');
        if (capturedVoiceText.trim()) {
          voiceStatus.textContent = 'صدا دریافت شد! در حال پردازش...';
          voiceStatus.classList.remove('error');
          setTimeout(() => {
            processVoiceResult();
          }, 450);
        } else {
          if (!voiceStatus.classList.contains('error')) {
            voiceStatus.textContent = 'برای شروع مجدد، روی میکروفون بزنید';
          }
        }
      };

      recognition.start();
      showModal(modalVoice);
    } catch (e) {
      toast('امکان راه‌اندازی میکروفون فراهم نشد. دسترسی میکروفون را در سافاری بررسی کنید.');
    }
  }

  function stopVoiceRecognition() {
    if (recognition && isVoiceRecording) {
      try { recognition.stop(); } catch(e){}
    }
    isVoiceRecording = false;
    btnVoiceToggle?.classList.remove('recording');
    voicePulse?.classList.remove('active');
  }

  function processVoiceResult() {
    const text = (capturedVoiceText || voiceLiveText.textContent || '').trim();
    if (!text || text === 'در انتظار صحبت شما...') {
      toast('ابتدا جمله‌ای را بیان کنید');
      return;
    }
    stopVoiceRecognition();
    closeModal(modalVoice);
    const parsed = parseVoiceExpense(text, accounts);
    openTxModal(null, parsed);
  }

  btnVoiceToggle?.addEventListener('click', () => {
    if (isVoiceRecording) {
      stopVoiceRecognition();
    } else {
      startVoiceRecognition();
    }
  });

  btnCancelVoice?.addEventListener('click', () => {
    stopVoiceRecognition();
    closeModal(modalVoice);
  });

  btnProcessVoice?.addEventListener('click', () => {
    processVoiceResult();
  });

  document.getElementById('btnVoiceTop')?.addEventListener('click', () => startVoiceRecognition());
  document.getElementById('btnVoiceTx')?.addEventListener('click', () => startVoiceRecognition());
  document.getElementById('btnVoiceInModal')?.addEventListener('click', () => {
    closeModal(modalTx);
    startVoiceRecognition();
  });

  // ================= MODAL HELPERS =================
  function showModal(el) {
    if (!el) return;
    el.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    try {
      history.pushState({ type: 'modal', modalId: el.id }, '');
    } catch (e) {}
  }
  function closeModal(el) {
    if (!el) return;
    el.classList.add('hidden');
    document.body.style.overflow = '';
  }
  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', (e) => { if (e.target === overlay) closeModal(overlay); });
    overlay.querySelectorAll('[data-close]').forEach(btn => btn.addEventListener('click', () => closeModal(overlay)));
  });

  // In-app replacement for the native browser confirm() dialog.
  const modalConfirm = document.getElementById('modalConfirm');
  const confirmTitleEl = document.getElementById('confirmTitle');
  const confirmMessageEl = document.getElementById('confirmMessage');
  const confirmOkBtn = document.getElementById('confirmOkBtn');
  const confirmCancelBtn = document.getElementById('confirmCancelBtn');

  function showConfirm(message, opts = {}) {
    return new Promise((resolve) => {
      confirmTitleEl.textContent = opts.title || '';
      confirmTitleEl.classList.toggle('hidden', !opts.title);
      confirmMessageEl.textContent = message;
      confirmOkBtn.textContent = opts.okText || 'تأیید';
      confirmCancelBtn.textContent = opts.cancelText || 'انصراف';
      confirmOkBtn.className = opts.danger ? 'btn-danger' : 'btn-primary';

      const cleanup = (result) => {
        closeModal(modalConfirm);
        confirmOkBtn.removeEventListener('click', onOk);
        confirmCancelBtn.removeEventListener('click', onCancel);
        modalConfirm.removeEventListener('click', onOverlay);
        resolve(result);
      };
      const onOk = () => cleanup(true);
      const onCancel = () => cleanup(false);
      const onOverlay = (e) => { if (e.target === modalConfirm) cleanup(false); };

      confirmOkBtn.addEventListener('click', onOk);
      confirmCancelBtn.addEventListener('click', onCancel);
      modalConfirm.addEventListener('click', onOverlay);
      showModal(modalConfirm);
    });
  }

  // ================= MENU: backup / restore / wipe (WITH AES-GCM ENCRYPTION) =================
  const modalMenu = document.getElementById('modalMenu');
  document.getElementById('btnMenu').addEventListener('click', () => showModal(modalMenu));

  async function deriveKeyFromPin(pinStr, salt) {
    const enc = new TextEncoder();
    const pinKey = await crypto.subtle.importKey(
      'raw',
      enc.encode(pinStr),
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt,
        iterations: 100000,
        hash: 'SHA-256'
      },
      pinKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function encryptBackupData(plainJsonStr, pinStr) {
    const enc = new TextEncoder();
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKeyFromPin(pinStr, salt);

    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      enc.encode(plainJsonStr)
    );

    return {
      version: 2,
      encrypted: true,
      salt: btoa(String.fromCharCode(...salt)),
      iv: btoa(String.fromCharCode(...iv)),
      data: btoa(String.fromCharCode(...new Uint8Array(ciphertext))),
      exportedAt: new Date().toISOString()
    };
  }

  async function decryptBackupData(encryptedObj, pinStr) {
    const dec = new TextDecoder();
    const salt = Uint8Array.from(atob(encryptedObj.salt), c => c.charCodeAt(0));
    const iv = Uint8Array.from(atob(encryptedObj.iv), c => c.charCodeAt(0));
    const data = Uint8Array.from(atob(encryptedObj.data), c => c.charCodeAt(0));

    const key = await deriveKeyFromPin(pinStr, salt);
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      data
    );

    return JSON.parse(dec.decode(decrypted));
  }

  document.getElementById('btnExport').addEventListener('click', async () => {
    const currentPinHash = localStorage.getItem(LS_PIN);
    if (!currentPinHash) {
      toast('ابتدا یک پین برای برنامه تعریف کنید.');
      return;
    }

    const payload = {
      accounts,
      transactions,
      categories,
      debts,
      recurring,
      budgets,
      checks,
      exportedAt: new Date().toISOString(),
      version: 2
    };

    try {
      const pinStr = prompt('برای رمزنگاری فایل پشتیبان، پین برنامه (یا یک رمز عبور دلخواه) را وارد کنید:');
      if (!pinStr) {
        toast('عملیات تهیه پشتیبان لغو شد.');
        return;
      }

      const encryptedPayload = await encryptBackupData(JSON.stringify(payload), pinStr);
      const blob = new Blob([JSON.stringify(encryptedPayload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `daftardari-encrypted-backup-${todayJalaliStr()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast('فایل پشتیبان رمزنگاری‌شده (AES-GCM) با موفقیت دانلود شد');
    } catch (err) {
      console.error('Encryption error:', err);
      toast('خطا در رمزنگاری فایل پشتیبان');
    }
  });

  document.getElementById('importFile').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const raw = JSON.parse(reader.result);
        let data = raw;

        if (raw.encrypted && raw.salt && raw.iv && raw.data) {
          const pinStr = prompt('این فایل رمزنگاری شده است. لطفاً رمز عبور یا پینی که هنگام ذخیره تعیین کردید را وارد کنید:');
          if (!pinStr) {
            toast('بازیابی لغو شد');
            e.target.value = '';
            return;
          }
          try {
            data = await decryptBackupData(raw, pinStr);
          } catch (decErr) {
            toast('رمز عبور یا پین اشتباه است، رمزگشایی انجام نشد.');
            e.target.value = '';
            return;
          }
        }

        if (!Array.isArray(data.accounts) || !Array.isArray(data.transactions)) {
          throw new Error('ساختار فایل معتبر نیست');
        }

        const ok = await showConfirm('بازیابی، اطلاعات فعلی را با داده‌های فایل جایگزین می‌کند. ادامه می‌دهی؟', { danger: true, okText: 'بازیابی شود' });
        if (!ok) { e.target.value = ''; return; }

        accounts = data.accounts;
        transactions = data.transactions;
        categories = data.categories && data.categories.income ? data.categories : categories;
        if (Array.isArray(data.debts)) debts = data.debts;
        if (Array.isArray(data.recurring)) recurring = data.recurring;
        if (Array.isArray(data.budgets)) budgets = data.budgets;
        if (Array.isArray(data.checks)) checks = data.checks;

        persist();
        closeModal(modalMenu);
        navTo('dashboard');
        toast('اطلاعات با موفقیت از فایل رمزنگاری‌شده بازیابی شد');
      } catch (err) {
        console.error('Import error:', err);
        toast('فایل پشتیبان معتبر نیست یا آسیب دیده است');
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  });

  document.getElementById('btnWipe').addEventListener('click', async () => {
    const ok1 = await showConfirm('همهٔ حساب‌ها و تراکنش‌ها برای همیشه حذف شوند؟ این کار قابل بازگشت نیست.', { danger: true, okText: 'ادامه' });
    if (!ok1) return;
    const ok2 = await showConfirm('مطمئنی؟ پیشنهاد می‌شود قبل از این کار یک فایل پشتیبان بگیری.', { danger: true, okText: 'بله، پاک کن' });
    if (!ok2) return;
    accounts = [];
    transactions = [];
    categories = { income: [...DEFAULT_INCOME_CATS], expense: [...DEFAULT_EXPENSE_CATS] };
    deletedAccounts = [];
    deletedTransactions = [];
    debts = [];
    recurring = [];
    budgets = [];
    checks = [];
    deletedDebts = [];
    deletedChecks = [];
    persist();
    closeModal(modalMenu);
    navTo('dashboard');
    toast('همهٔ اطلاعات پاک شد');
  });

  // ================= CLOUD SYNC & AUTH =================
  const modalSync = document.getElementById('modalSync');
  const btnSyncStatus = document.getElementById('btnSyncStatus');
  const syncDot = document.getElementById('syncDot');
  const syncStatusBadge = document.getElementById('syncStatusBadge');
  const syncLastTime = document.getElementById('syncLastTime');
  const btnManualSync = document.getElementById('btnManualSync');
  const syncUserPanel = document.getElementById('syncUserPanel');
  const syncAuthPanel = document.getElementById('syncAuthPanel');
  const syncUsername = document.getElementById('syncUsername');
  const btnLogoutSync = document.getElementById('btnLogoutSync');
  const tabLogin = document.getElementById('tabLogin');
  const tabRegister = document.getElementById('tabRegister');
  const syncAuthForm = document.getElementById('syncAuthForm');
  const authUsername = document.getElementById('authUsername');
  const authPassword = document.getElementById('authPassword');
  const authError = document.getElementById('authError');
  const btnAuthSubmit = document.getElementById('btnAuthSubmit');

  let authMode = 'login'; // 'login' | 'register'
  let syncDebounceTimer = null;
  let isSyncing = false;

  function isNativeApkEnv() {
    return Boolean(window.DaftardariNative?.isNativeApp?.() || window.location.protocol === 'file:');
  }

  function getApiBaseUrl() {
    if (isNativeApkEnv()) {
      const saved = (localStorage.getItem(LS_SERVER_URL) || '').trim().replace(/\/+$/, '');
      if (!saved) return null;
      return `${saved}/api/index.php?endpoint=`;
    }
    return 'api/index.php?endpoint=';
  }

  const syncServerUrlWrap = document.getElementById('syncServerUrlWrap');
  const syncServerUrlInput = document.getElementById('syncServerUrlInput');
  if (isNativeApkEnv() && syncServerUrlWrap) {
    syncServerUrlWrap.classList.remove('hidden');
    if (syncServerUrlInput) {
      syncServerUrlInput.value = localStorage.getItem(LS_SERVER_URL) || '';
    }
    document.getElementById('btnSaveServerUrl')?.addEventListener('click', () => {
      const val = (syncServerUrlInput?.value || '').trim().replace(/\/+$/, '');
      if (val && !/^https?:\/\//i.test(val)) {
        toast('آدرس سرور باید با https:// یا http:// شروع شود');
        return;
      }
      if (val) {
        localStorage.setItem(LS_SERVER_URL, val);
        toast('آدرس هاست ذخیره شد ✓');
        if (getAuthToken() && navigator.onLine) syncNow();
      } else {
        localStorage.removeItem(LS_SERVER_URL);
        toast('آدرس هاست پاک شد');
      }
    });
  }

  function getAuthToken() {
    return localStorage.getItem(LS_TOKEN);
  }

  function setAuthToken(token, user) {
    if (token) {
      localStorage.setItem(LS_TOKEN, token);
      localStorage.setItem(LS_USER, JSON.stringify(user));
      // Reset last sync time on login so all accounts and transactions are pulled from host
      localStorage.removeItem(LS_LAST_SYNC);
    } else {
      localStorage.removeItem(LS_TOKEN);
      localStorage.removeItem(LS_USER);
      localStorage.removeItem(LS_LAST_SYNC);
    }
    updateSyncUI();
  }

  function getAuthUser() {
    return load(LS_USER, null);
  }

  function getLastSyncTime() {
    return parseInt(localStorage.getItem(LS_LAST_SYNC) || '0', 10);
  }

  function setSyncBadge(state, label = '') {
    if (!syncDot || !syncStatusBadge) return;
    syncDot.className = 'sync-dot ' + state;
    syncStatusBadge.className = 'sync-pill ' + state;
    if (label) {
      syncStatusBadge.textContent = label;
    } else {
      const labels = {
        synced: '🟢 همگام‌شده با هاست',
        syncing: '🟡 در حال تبادل اطلاعات...',
        offline: '⚪ آفلاین (ذخیره محلی)',
        error: '🔴 نیاز به ورود / خطای اتصال'
      };
      syncStatusBadge.textContent = labels[state] || state;
    }
  }

  function updateSyncUI() {
    if (!syncUserPanel || !syncAuthPanel) return;
    const token = getAuthToken();
    const user = getAuthUser();
    const isOnline = navigator.onLine;

    if (token && user) {
      syncUserPanel.classList.remove('hidden');
      syncAuthPanel.classList.add('hidden');
      syncUsername.textContent = user.username;

      const lastSync = getLastSyncTime();
      if (lastSync > 0) {
        const d = new Date(lastSync);
        const [jy, jm, jd] = g2j(d.getFullYear(), d.getMonth() + 1, d.getDate());
        const timeStr = `${pad(d.getHours(), 2)}:${pad(d.getMinutes(), 2)}`;
        syncLastTime.textContent = `آخرین همگام‌سازی: ${persianDate(formatJalaliStr(jy, jm, jd))} ساعت ${toPersianDigits(timeStr)}`;
      } else {
        syncLastTime.textContent = 'آخرین همگام‌سازی: در انتظار اولین همگام‌سازی';
      }

      if (!isOnline) {
        setSyncBadge('offline', '⚪ آفلاین (ذخیره روی حافظه)');
      } else if (!isSyncing) {
        setSyncBadge(lastSync > 0 ? 'synced' : 'syncing');
      }
    } else {
      syncUserPanel.classList.add('hidden');
      syncAuthPanel.classList.remove('hidden');
      syncLastTime.textContent = 'برای همگام‌سازی با سایر دستگاه‌ها، وارد حساب شوید';
      setSyncBadge('offline', '⚪ حساب ابری متصل نیست');
    }
  }

  async function apiRequest(endpoint, method = 'GET', body = null) {
    const token = getAuthToken();
    const headers = {
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    };
    if (token) {
      headers['Authorization'] = 'Bearer ' + token;
    }

    const opts = { method, headers };
    if (body && (method === 'POST' || method === 'PUT')) {
      opts.body = JSON.stringify(body);
    }

    const baseUrl = getApiBaseUrl();
    if (!baseUrl) {
      throw new Error('ابتدا آدرس هاست خود را در بخش همگام‌سازی ابری وارد و ذخیره کنید');
    }

    const res = await fetch(baseUrl + endpoint, opts);
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = data?.message || 'خطا در ارتباط با سرور';
      throw new Error(msg);
    }
    return data;
  }

  async function syncNow(forceFull = false) {
    const token = getAuthToken();
    if (!token) {
      updateSyncUI();
      return;
    }
    if (!navigator.onLine) {
      setSyncBadge('offline', '⚪ آفلاین (عدم دسترسی به اینترنت)');
      return;
    }
    if (isSyncing) return;

    isSyncing = true;
    setSyncBadge('syncing');

    try {
      const clientSyncTime = (forceFull || !accounts.length) ? 0 : getLastSyncTime();
      const payload = {
        clientSyncTime,
        accounts: [...accounts, ...deletedAccounts],
        transactions: [...transactions, ...deletedTransactions],
        categories,
        debts: [...debts, ...deletedDebts],
        recurring,
        budgets,
        checks: [...checks, ...deletedChecks]
      };

      const res = await apiRequest('sync', 'POST', payload);
      const data = res.data;

      if (data) {
        // Merge remote accounts
        if (Array.isArray(data.accounts)) {
          for (const remoteAcc of data.accounts) {
            if (remoteAcc.isDeleted) {
              accounts = accounts.filter(a => a.id !== remoteAcc.id);
            } else {
              const idx = accounts.findIndex(a => a.id === remoteAcc.id);
              if (idx >= 0) {
                if ((remoteAcc.updatedAt || 0) >= (accounts[idx].updatedAt || 0)) {
                  accounts[idx] = { ...accounts[idx], ...remoteAcc };
                }
              } else {
                accounts.push(remoteAcc);
              }
            }
          }
        }

        // Merge remote transactions
        if (Array.isArray(data.transactions)) {
          for (const remoteTx of data.transactions) {
            if (remoteTx.isDeleted) {
              transactions = transactions.filter(t => t.id !== remoteTx.id);
            } else {
              const idx = transactions.findIndex(t => t.id === remoteTx.id);
              if (idx >= 0) {
                if ((remoteTx.updatedAt || 0) >= (transactions[idx].updatedAt || 0)) {
                  transactions[idx] = { ...transactions[idx], ...remoteTx };
                }
              } else {
                transactions.push(remoteTx);
              }
            }
          }
        }

        // Merge categories
        if (data.categories && Array.isArray(data.categories.income) && Array.isArray(data.categories.expense)) {
          categories.income = [...new Set([...categories.income, ...data.categories.income])];
          categories.expense = [...new Set([...categories.expense, ...data.categories.expense])];
        }

        // Merge debts
        if (Array.isArray(data.debts)) {
          for (const remoteDebt of data.debts) {
            if (remoteDebt.isDeleted) {
              debts = debts.filter(d => d.id !== remoteDebt.id);
            } else {
              const idx = debts.findIndex(d => d.id === remoteDebt.id);
              if (idx >= 0) {
                if ((remoteDebt.updatedAt || 0) >= (debts[idx].updatedAt || 0)) {
                  debts[idx] = { ...debts[idx], ...remoteDebt };
                }
              } else {
                debts.push(remoteDebt);
              }
            }
          }
        }

        // Merge recurring
        if (Array.isArray(data.recurring)) {
          for (const remoteRec of data.recurring) {
            if (remoteRec.isDeleted) {
              recurring = recurring.filter(r => r.id !== remoteRec.id);
            } else {
              const idx = recurring.findIndex(r => r.id === remoteRec.id);
              if (idx >= 0) {
                if ((remoteRec.updatedAt || 0) >= (recurring[idx].updatedAt || 0)) {
                  recurring[idx] = { ...recurring[idx], ...remoteRec };
                }
              } else {
                recurring.push(remoteRec);
              }
            }
          }
        }

        // Merge budgets
        if (Array.isArray(data.budgets)) {
          for (const remoteB of data.budgets) {
            if (remoteB.isDeleted) {
              budgets = budgets.filter(b => b.id !== remoteB.id);
            } else {
              const idx = budgets.findIndex(b => b.id === remoteB.id);
              if (idx >= 0) {
                if ((remoteB.updatedAt || 0) >= (budgets[idx].updatedAt || 0)) {
                  budgets[idx] = { ...budgets[idx], ...remoteB };
                }
              } else {
                budgets.push(remoteB);
              }
            }
          }
        }

        // Merge checks
        if (Array.isArray(data.checks)) {
          for (const remoteCheck of data.checks) {
            if (remoteCheck.isDeleted) {
              checks = checks.filter(c => c.id !== remoteCheck.id);
            } else {
              const idx = checks.findIndex(c => c.id === remoteCheck.id);
              if (idx >= 0) {
                if ((remoteCheck.updatedAt || 0) >= (checks[idx].updatedAt || 0)) {
                  checks[idx] = { ...checks[idx], ...remoteCheck };
                }
              } else {
                checks.push(remoteCheck);
              }
            }
          }
        }

        // Successfully synced: clear deleted queues
        deletedAccounts = [];
        deletedTransactions = [];
        deletedDebts = [];
        deletedChecks = [];

        // Save new server sync timestamp
        if (data.serverSyncTime) {
          localStorage.setItem(LS_LAST_SYNC, String(data.serverSyncTime));
        }

        // Persist locally without triggering another sync
        save(LS_ACCOUNTS, accounts);
        save(LS_TX, transactions);
        save(LS_CATS, categories);
        save(LS_DEL_ACCS, deletedAccounts);
        save(LS_DEL_TX, deletedTransactions);
        save(LS_DEBTS, debts);
        save(LS_RECURRING, recurring);
        save(LS_BUDGETS, budgets);
        save(LS_DEL_DEBTS, deletedDebts);
        save(LS_CHECKS, checks);
        save(LS_DEL_CHECKS, deletedChecks);

        // Update active views
        renderDashboard();
        renderAccounts();
        renderTransactionsView();
        renderDebtsView();
        renderChecksView();
        renderReports();

        setSyncBadge('synced');
        toast(forceFull ? 'تمام حساب‌ها و اطلاعات با موفقیت از سرور دریافت شد' : 'همگام‌سازی با هاست انجام شد');
      }
    } catch (err) {
      console.warn('Sync failed:', err.message);
      if (err.message.includes('منقضی') || err.message.includes('وارد شوید')) {
        setAuthToken(null, null);
        setSyncBadge('error', '🔴 نشست منقضی شد؛ دوباره وارد شوید');
      } else {
        setSyncBadge('error', '🔴 خطا در همگام‌سازی: ' + err.message);
      }
    } finally {
      isSyncing = false;
      updateSyncUI();
    }
  }

  function triggerBackgroundSync() {
    clearTimeout(syncDebounceTimer);
    syncDebounceTimer = setTimeout(() => {
      if (getAuthToken() && navigator.onLine) {
        syncNow();
      }
    }, 1500);
  }

  // Event handlers for cloud sync modal
  btnSyncStatus?.addEventListener('click', () => {
    updateSyncUI();
    showModal(modalSync);
  });

  btnManualSync?.addEventListener('click', () => {
    syncNow();
  });

  const btnForceFullSync = document.getElementById('btnForceFullSync');
  btnForceFullSync?.addEventListener('click', async () => {
    toast('در حال بارگیری کامل همه حساب‌ها و داده‌ها از سرور...');
    await syncNow(true);
  });

  async function hardResetAppCache() {
    try {
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        for (const reg of registrations) {
          await reg.unregister();
        }
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        for (const key of keys) {
          await caches.delete(key);
        }
      }
      const cleanUrl = window.location.origin + window.location.pathname + '?nocache=' + Date.now();
      window.location.replace(cleanUrl);
    } catch (e) {
      window.location.reload(true);
    }
  }

  document.getElementById('btnHardResetCache')?.addEventListener('click', hardResetAppCache);
  document.getElementById('btnHardResetCacheMenu')?.addEventListener('click', hardResetAppCache);

  tabLogin?.addEventListener('click', () => {
    authMode = 'login';
    tabLogin.classList.add('active');
    tabRegister.classList.remove('active');
    btnAuthSubmit.textContent = 'ورود';
    authError.classList.add('hidden');
  });

  tabRegister?.addEventListener('click', () => {
    authMode = 'register';
    tabRegister.classList.add('active');
    tabLogin.classList.remove('active');
    btnAuthSubmit.textContent = 'ثبت‌نام';
    authError.classList.add('hidden');
  });

  syncAuthForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    authError.classList.add('hidden');
    const u = authUsername.value.trim();
    const p = authPassword.value;
    if (!u || !p) return;

    btnAuthSubmit.disabled = true;
    btnAuthSubmit.textContent = 'لطفاً صبر کنید...';

    try {
      const endpoint = authMode === 'login' ? 'auth/login' : 'auth/register';
      const res = await apiRequest(endpoint, 'POST', { username: u, password: p });
      setAuthToken(res.data.token, res.data.user);
      authUsername.value = '';
      authPassword.value = '';
      toast(authMode === 'login' ? 'با موفقیت وارد شدید' : 'ثبت‌نام با موفقیت انجام شد');
      updateSyncUI();
      syncNow();
    } catch (err) {
      authError.textContent = err.message || 'خطا در احراز هویت';
      authError.classList.remove('hidden');
    } finally {
      btnAuthSubmit.disabled = false;
      btnAuthSubmit.textContent = authMode === 'login' ? 'ورود' : 'ثبت‌نام';
    }
  });

  btnLogoutSync?.addEventListener('click', async () => {
    const ok = await showConfirm('از حساب ابری خارج می‌شوید؟ داده‌های این دستگاه همچنان ذخیره می‌ماند.', { danger: true, okText: 'خروج' });
    if (!ok) return;
    try {
      await apiRequest('auth/logout', 'POST');
    } catch (e) { /* ignore */ }
    setAuthToken(null, null);
    toast('از حساب ابری خارج شدید');
  });

  // ================= RECURRING DUE CHECK =================
  function processRecurringDueTransactions() {
    const today = todayJalaliStr();
    const { jy, jm, jd } = parseJalaliStr(today);
    let generated = 0;

    recurring.forEach(r => {
      if (r.isDeleted) return;
      if (r.dayOfMonth === jd && r.lastProcessedDate !== today) {
        // Generate transaction
        const now = Date.now();
        transactions.push({
          id: uid(),
          accountId: r.accountId || null,
          toAccountId: r.toAccountId || null,
          type: r.type,
          amount: r.amount,
          category: r.category,
          date: today,
          note: `تراکنش دوره‌ای خودکار: ${r.note || ''}`.trim(),
          createdAt: now,
          updatedAt: now,
          isDeleted: false
        });
        r.lastProcessedDate = today;
        r.updatedAt = now;
        generated++;
      }
    });

    if (generated > 0) {
      persist();
      toast(`${toPersianDigits(generated)} تراکنش دوره‌ای/قسط ماهانه برای امروز ثبت شد`);
    }
  }

  // ================= CATEGORY MANAGEMENT (مدیریت دسته‌بندی‌ها) =================
  const modalCategories = document.getElementById('modalCategories');
  const catTabExpense = document.getElementById('catTabExpense');
  const catTabIncome = document.getElementById('catTabIncome');
  const newCatNameInput = document.getElementById('newCatNameInput');
  const btnAddNewCat = document.getElementById('btnAddNewCat');
  const catManageList = document.getElementById('catManageList');
  const catManageEmpty = document.getElementById('catManageEmpty');
  let currentCatManageType = 'expense';

  function renderCategoryManager() {
    if (!catManageList) return;
    catTabExpense?.classList.toggle('active', currentCatManageType === 'expense');
    catTabIncome?.classList.toggle('active', currentCatManageType === 'income');

    const bucket = currentCatManageType === 'income' ? categories.income : categories.expense;
    catManageList.innerHTML = '';
    catManageEmpty?.classList.toggle('hidden', bucket.length > 0);

    bucket.forEach((catName, idx) => {
      const usageCount = transactions.filter(t => t.type === currentCatManageType && t.category === catName).length;
      const item = document.createElement('div');
      item.className = 'cat-manage-item';
      item.innerHTML = `
        <div class="cat-manage-info">
          <span class="cat-manage-name">${escapeHtml(catName)}</span>
          <span class="cat-manage-count">(${toPersianDigits(usageCount)} تراکنش)</span>
        </div>
        <div class="cat-manage-actions">
          <button type="button" class="cat-manage-btn" data-action="rename" title="تغییر نام">✏️</button>
          <button type="button" class="cat-manage-btn danger" data-action="delete" title="حذف">🗑️</button>
        </div>
      `;

      item.querySelector('[data-action="rename"]')?.addEventListener('click', () => {
        const nextName = prompt(`نام جدید برای دسته‌بندی «${catName}»:`, catName);
        if (!nextName) return;
        const trimmed = nextName.trim();
        if (!trimmed || trimmed === catName) return;
        if (bucket.includes(trimmed)) {
          toast('دسته‌بندی با این نام از قبل وجود دارد');
          return;
        }
        bucket[idx] = trimmed;
        // Update existing transactions, budgets, and recurring items using old name
        const now = Date.now();
        transactions.forEach(t => {
          if (t.type === currentCatManageType && t.category === catName) {
            t.category = trimmed;
            t.updatedAt = now;
          }
        });
        budgets.forEach(b => {
          if (b.category === catName) {
            b.category = trimmed;
            b.updatedAt = now;
          }
        });
        recurring.forEach(r => {
          if (r.type === currentCatManageType && r.category === catName) {
            r.category = trimmed;
            r.updatedAt = now;
          }
        });
        persist();
        renderCategoryManager();
        refreshCategoryFilter();
        renderTransactionsView();
        renderDashboard();
        toast(`دسته‌بندی به «${trimmed}» تغییر نام یافت`);
      });

      item.querySelector('[data-action="delete"]')?.addEventListener('click', async () => {
        const msg = usageCount > 0
          ? `دسته‌بندی «${catName}» در ${toPersianDigits(usageCount)} تراکنش استفاده شده است. از لیست دسته‌بندی‌ها حذف شود؟ (تراکنش‌های قبلی حفظ می‌شوند)`
          : `دسته‌بندی «${catName}» حذف شود؟`;
        const ok = await showConfirm(msg, { danger: true, okText: 'حذف' });
        if (!ok) return;
        bucket.splice(idx, 1);
        persist();
        renderCategoryManager();
        refreshCategoryFilter();
        toast('دسته‌بندی حذف شد');
      });

      catManageList.appendChild(item);
    });
  }

  function addManagedCategory() {
    const val = (newCatNameInput?.value || '').trim();
    if (!val) { toast('نام دسته‌بندی را وارد کنید'); return; }
    const bucket = currentCatManageType === 'income' ? categories.income : categories.expense;
    if (bucket.includes(val)) {
      toast('این دسته‌بندی از قبل وجود دارد');
      return;
    }
    bucket.push(val);
    newCatNameInput.value = '';
    persist();
    renderCategoryManager();
    refreshCategoryFilter();
    toast(`دسته‌بندی «${val}» اضافه شد`);
  }

  document.getElementById('btnOpenCategories')?.addEventListener('click', () => {
    closeModal(modalMenu);
    currentCatManageType = 'expense';
    renderCategoryManager();
    showModal(modalCategories);
  });

  catTabExpense?.addEventListener('click', () => {
    currentCatManageType = 'expense';
    renderCategoryManager();
  });
  catTabIncome?.addEventListener('click', () => {
    currentCatManageType = 'income';
    renderCategoryManager();
  });
  btnAddNewCat?.addEventListener('click', addManagedCategory);
  newCatNameInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addManagedCategory();
    }
  });

  // ================= DIRECT SMS / SHARE TARGET HANDLER =================
  function handleIncomingSharedSms() {
    try {
      const params = new URLSearchParams(window.location.search);
      const incomingSms = params.get('sms_text') || params.get('text') || params.get('sms');
      if (incomingSms && incomingSms.trim()) {
        const cleanUrl = window.location.pathname + window.location.hash;
        window.history.replaceState({}, document.title, cleanUrl);
        navTo('sms', false);
        const smsInputEl = document.getElementById('smsInput');
        if (smsInputEl) smsInputEl.value = incomingSms.trim();
        const parsed = parseBankSms(incomingSms.trim());
        showSmsPreview(parsed);
        toast('پیامک بانکی دریافت و تجزیه شد 📩');
      }
    } catch (e) { /* ignore */ }
  }

  // ================= NATIVE ANDROID AUTO-SMS BRIDGE =================
  let nativeSmsQueue = load(LS_NATIVE_SMS_QUEUE, []);
  let nativeProcessedIds = load(LS_NATIVE_SMS_PROCESSED, []);

  function markSmsProcessed(smsId) {
    if (!smsId) return;
    if (!nativeProcessedIds.includes(smsId)) {
      nativeProcessedIds.push(smsId);
      if (nativeProcessedIds.length > 500) {
        nativeProcessedIds = nativeProcessedIds.slice(-500);
      }
      save(LS_NATIVE_SMS_PROCESSED, nativeProcessedIds);
    }
  }

  function buildTxFromParsedSms(item) {
    const parsed = parseBankSms(item.body || '', item.sender || '');
    if (!parsed.bankName && item.bankName) parsed.bankName = item.bankName;
    const d = new Date(item.timestamp || Date.now());
    const [jy, jm, jd] = g2j(d.getFullYear(), d.getMonth() + 1, d.getDate());
    const date = (parsed.jy && parsed.jm && parsed.jd)
      ? formatJalaliStr(parsed.jy, parsed.jm, parsed.jd)
      : formatJalaliStr(jy, jm, jd);
    const time = parsed.time || `${pad(d.getHours(), 2)}:${pad(d.getMinutes(), 2)}`;
    const type = parsed.type || 'expense';
    const defaultCat = parsed.category || (type === 'income' ? (categories.income[0] || 'سایر درآمد') : (categories.expense[0] || 'خرید'));
    return { parsed, date, time, type, category: defaultCat };
  }

  function isDuplicateAutoTx(txObj) {
    return transactions.some(t =>
      !t.isDeleted &&
      t.date === txObj.date &&
      Number(t.amount) === Number(txObj.amount) &&
      t.type === txObj.type &&
      (t.accountId || null) === (txObj.accountId || null) &&
      (!txObj.time || !t.time || t.time === txObj.time)
    );
  }

  function commitAutoSmsTx(item) {
    const { parsed, date, time, type, category } = buildTxFromParsedSms(item);
    if (!parsed.amount || parsed.amount <= 0) return false;
    const now = Date.now();
    const sourceTag = parsed.bankName || item.sender || '';
    const tx = {
      id: uid(),
      createdAt: now,
      updatedAt: now,
      isDeleted: false,
      type,
      amount: parsed.amount,
      accountId: parsed.accountId || null,
      category,
      date,
      time,
      note: sourceTag ? `ثبت خودکار از پیامک (${sourceTag})` : 'ثبت خودکار از پیامک'
    };
    if (isDuplicateAutoTx(tx)) {
      markSmsProcessed(item.id);
      return 'duplicate';
    }
    transactions.push(tx);
    markSmsProcessed(item.id);
    return true;
  }

  function renderNativeSmsQueue() {
    const card = document.getElementById('nativeSmsQueueCard');
    const list = document.getElementById('nativeSmsQueueList');
    const countEl = document.getElementById('nativeSmsQueueCount');
    if (!card || !list) return;

    if (countEl) countEl.textContent = toPersianDigits(nativeSmsQueue.length);
    card.classList.toggle('hidden', nativeSmsQueue.length === 0);
    list.innerHTML = '';

    nativeSmsQueue.forEach((item) => {
      const { parsed, date, time, type, category } = buildTxFromParsedSms(item);
      const acc = parsed.accountId ? accounts.find(a => a.id === parsed.accountId) : null;
      const bankOrSender = acc ? acc.label : (parsed.bankName || item.sender || 'بانک نامشخص');
      const el = document.createElement('div');
      el.className = 'native-sms-item';
      el.innerHTML = `
        <div class="native-sms-item-top">
          <span class="native-sms-item-meta">${escapeHtml(bankOrSender)} · ${persianDate(date)} (${toPersianDigits(time)})</span>
          <span class="native-sms-item-amt ${type}">${type === 'income' ? '+' : '−'}${toman(parsed.amount)} ${getCurrencyLabel()}</span>
        </div>
        <div class="native-sms-item-body">${escapeHtml(item.body)}</div>
        <div class="native-sms-item-actions">
          <button type="button" class="btn-ghost-sm" data-act="dismiss" title="نادیده گرفتن">✕ رد کردن</button>
          <button type="button" class="btn-secondary btn-sm" data-act="edit">✏️ انتخاب دسته / ویرایش</button>
          <button type="button" class="btn-primary btn-sm" data-act="approve">✓ ثبت (${escapeHtml(category)})</button>
        </div>
      `;

      el.querySelector('[data-act="dismiss"]')?.addEventListener('click', () => {
        markSmsProcessed(item.id);
        nativeSmsQueue = nativeSmsQueue.filter(q => q.id !== item.id);
        save(LS_NATIVE_SMS_QUEUE, nativeSmsQueue);
        renderNativeSmsQueue();
      });

      el.querySelector('[data-act="edit"]')?.addEventListener('click', () => {
        markSmsProcessed(item.id);
        nativeSmsQueue = nativeSmsQueue.filter(q => q.id !== item.id);
        save(LS_NATIVE_SMS_QUEUE, nativeSmsQueue);
        renderNativeSmsQueue();
        document.getElementById('smsInput').value = item.body;
        showSmsPreview({ ...parsed, jy: parseJalaliStr(date).jy, jm: parseJalaliStr(date).jm, jd: parseJalaliStr(date).jd, time });
      });

      el.querySelector('[data-act="approve"]')?.addEventListener('click', () => {
        const res = commitAutoSmsTx(item);
        if (res === true) {
          persist();
          renderDashboard();
          renderAccounts();
          renderTransactionsView();
          toast('تراکنش ثبت شد ✓');
        } else if (res === 'duplicate') {
          toast('این تراکنش قبلاً ثبت شده بود');
        } else {
          toast('مبلغ تشخیص داده نشد؛ از «ویرایش» استفاده کنید');
          return;
        }
        nativeSmsQueue = nativeSmsQueue.filter(q => q.id !== item.id);
        save(LS_NATIVE_SMS_QUEUE, nativeSmsQueue);
        renderNativeSmsQueue();
      });

      list.appendChild(el);
    });
  }

  function processIncomingNativeSmsItems(items, allowInstantAutoSave = true) {
    if (!Array.isArray(items) || items.length === 0) return;
    const mode = window.DaftardariNative?.getAutoSmsMode?.() || 'queue';
    let autoSavedCount = 0;
    let queuedCount = 0;

    items.forEach(item => {
      if (!item || !item.body || nativeProcessedIds.includes(item.id)) return;
      if (nativeSmsQueue.some(q => q.id === item.id)) return;

      if (allowInstantAutoSave && mode === 'instant') {
        const res = commitAutoSmsTx(item);
        if (res === true) {
          autoSavedCount++;
          return;
        } else if (res === 'duplicate') {
          return;
        }
      }

      nativeSmsQueue.unshift(item);
      queuedCount++;
    });

    if (autoSavedCount > 0) {
      persist();
      renderDashboard();
      renderAccounts();
      renderTransactionsView();
      toast(`${toPersianDigits(autoSavedCount)} تراکنش پیامکی به‌صورت خودکار ثبت شد ⚡`);
    }
    if (queuedCount > 0) {
      save(LS_NATIVE_SMS_QUEUE, nativeSmsQueue);
      renderNativeSmsQueue();
    }
  }

  function initNativeSmsBridge() {
    const bridge = window.DaftardariNative;
    if (!bridge || !bridge.isNativeApp || !bridge.isNativeApp()) return;

    const card = document.getElementById('nativeSmsControlCard');
    const permBadge = document.getElementById('nativeSmsPermBadge');
    const permWrap = document.getElementById('nativeSmsPermWrap');
    const settingsWrap = document.getElementById('nativeSmsSettingsWrap');
    const modeSelect = document.getElementById('nativeAutoSmsMode');
    const modeHint = document.getElementById('nativeAutoSmsModeHint');

    card?.classList.remove('hidden');

    function updateModeHint(m) {
      if (!modeHint) return;
      if (m === 'instant') {
        modeHint.textContent = '⚡ پیامک‌های بانکی بلافاصله پس از دریافت، خودکار با دسته‌بندی پیش‌فرض ثبت می‌شوند و نیازی به کلیک نیست.';
      } else if (m === 'queue') {
        modeHint.textContent = '📥 پیامک‌های بانکی خودکار خوانده شده و در صف پایین قرار می‌گیرند تا دسته‌بندی را مشخص و ثبت کنید.';
      } else {
        modeHint.textContent = '✋ خواندن خودکار پس‌زمینه خاموش است؛ فقط در صورت نیاز با دکمه پایین پیامک‌ها را می‌خوانید.';
      }
    }

    function refreshPermUI() {
      const ok = bridge.hasSmsPermission();
      if (permBadge) {
        permBadge.textContent = ok ? '✓ مجوز فعال است' : '⚠️ نیاز به مجوز';
        permBadge.className = 'native-perm-badge ' + (ok ? 'ok' : 'warn');
      }
      permWrap?.classList.toggle('hidden', ok);
      settingsWrap?.classList.toggle('hidden', !ok);
    }

    const currentMode = bridge.getAutoSmsMode() || 'queue';
    if (modeSelect) modeSelect.value = currentMode;
    updateModeHint(currentMode);
    refreshPermUI();

    modeSelect?.addEventListener('change', (e) => {
      const val = e.target.value;
      bridge.setAutoSmsMode(val);
      updateModeHint(val);
      toast('روش ثبت خودکار پیامک ذخیره شد');
    });

    document.getElementById('btnGrantSmsPerm')?.addEventListener('click', () => {
      bridge.requestSmsPermission();
    });

    document.getElementById('btnReadRecentNativeSms')?.addEventListener('click', () => {
      if (!bridge.hasSmsPermission()) {
        bridge.requestSmsPermission();
        return;
      }
      try {
        const raw = bridge.readRecentBankSms(2);
        const items = JSON.parse(raw || '[]');
        const beforeLen = nativeSmsQueue.length;
        processIncomingNativeSmsItems(items, false); // Put 2-day history in queue for clean review/1-click approve all
        const added = nativeSmsQueue.length - beforeLen;
        if (added > 0) {
          toast(`${toPersianDigits(added)} پیامک بانکی جدید از ۲ روز اخیر پیدا شد 📩`);
        } else {
          toast('پیامک بانکی جدیدی در ۲ روز اخیر یافت نشد');
        }
      } catch (e) {
        toast('خطا در خواندن پیامک‌های گوشی');
      }
    });

    document.getElementById('btnApproveAllNativeSms')?.addEventListener('click', () => {
      let saved = 0;
      const remaining = [];
      nativeSmsQueue.forEach(item => {
        const res = commitAutoSmsTx(item);
        if (res === true) saved++;
        else if (res === false) remaining.push(item);
      });
      nativeSmsQueue = remaining;
      save(LS_NATIVE_SMS_QUEUE, nativeSmsQueue);
      if (saved > 0) {
        persist();
        renderDashboard();
        renderAccounts();
        renderTransactionsView();
        toast(`${toPersianDigits(saved)} تراکنش یکجا ثبت شد ✓`);
      } else {
        toast('موردی برای ثبت خودکار یافت نشد');
      }
      renderNativeSmsQueue();
    });

    document.getElementById('btnClearNativeSmsQueue')?.addEventListener('click', () => {
      nativeSmsQueue.forEach(item => markSmsProcessed(item.id));
      nativeSmsQueue = [];
      save(LS_NATIVE_SMS_QUEUE, nativeSmsQueue);
      renderNativeSmsQueue();
      toast('صف پیامک‌ها پاک شد');
    });

    function drainPendingFromAndroid() {
      try {
        const raw = bridge.getPendingSmsQueue();
        const items = JSON.parse(raw || '[]');
        if (items.length > 0) {
          bridge.clearPendingSmsQueue();
          processIncomingNativeSmsItems(items, true);
        }
      } catch (e) { /* ignore */ }
    }

    window.onNativeBankSmsReceived = (smsJsonStr) => {
      try {
        const item = JSON.parse(smsJsonStr);
        bridge.clearPendingSmsQueue();
        processIncomingNativeSmsItems([item], true);
      } catch (e) { /* ignore */ }
    };
    window.onNativeAppResume = () => {
      refreshPermUI();
      drainPendingFromAndroid();
    };
    window.onNativeSmsPermissionResult = (granted) => {
      refreshPermUI();
      toast(granted ? 'دسترسی پیامک فعال شد ✓' : 'مجوز دسترسی به پیامک داده نشد');
    };
    window.onNativeOpenSmsTab = () => {
      navTo('sms');
    };

    drainPendingFromAndroid();
    renderNativeSmsQueue();
  }

  // ================= INIT =================
  initTheme();
  initLock();
  processRecurringDueTransactions();
  renderDashboard();
  renderAccounts();
  updateSyncUI();
  handleIncomingSharedSms();
  initNativeSmsBridge();

  if (getAuthToken() && navigator.onLine) {
    setTimeout(syncNow, 1200);
  }
  window.addEventListener('online', () => {
    updateSyncUI();
    if (getAuthToken()) syncNow();
  });
  window.addEventListener('offline', () => {
    updateSyncUI();
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('service-worker.js', { updateViaCache: 'none' }).then((reg) => {
        reg.update().catch(() => {});
      }).catch(() => {});

      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!refreshing) {
          refreshing = true;
          window.location.reload();
        }
      });
    });
  }
})();
