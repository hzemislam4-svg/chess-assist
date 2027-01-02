/* ChessAssist remote control panel — operator only.
 *
 * Reads the app heartbeat topic on ntfy (topic derived from the operator secret:
 *   "ca-hb-" + hex(HMAC-SHA256(SECRET, "NTFY|hb"))[0..8])
 * and writes the signed control state file to the site repo, branch "control",
 * path state.json (contents API, needs a GitHub token stored in localStorage).
 *
 * State file:
 *   {"v":1,"ts":<ms>,"blockAll":bool,"blocked":["RAWDEV12",...],"exp":{"RAWDEV12":"EXP4"},"sig":"..."}
 *   sig = b32(HMAC-SHA256(SECRET, "STATE|1|<ts>|<blockAll 1/0>|<blocked sorted,>|<k:v sorted,>"), 16)
 *
 * Heartbeat (app -> ntfy, plain body):
 *   H1|<rawdev>|<state>|<expISO>|<appver>|<platform>|<epochMs>
 */
(function (root) {
  'use strict';

  var B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  var BASE_MS = Date.UTC(2026, 0, 1);
  var DAY_MS = 86400000;
  var REPO = 'hzemislam4-svg/chess-assist';
  var BRANCH = 'control';
  var API = 'https://api.github.com/repos/' + REPO + '/contents/state.json';
  var NTFY = 'https://ntfy.sh/';
  var SECRET_KEY = 'ca_keygen_secret';
  var TOKEN_KEY = 'ca_gh_token';
  var HB_CACHE = 'ca_hb_cache';
  var ISSUED_KEY = 'ca_issued';

  var K256 = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }

  function sha256(bytes) {
    var l = bytes.length;
    var total = ((l + 9 + 63) >> 6) << 6;
    var m = new Uint8Array(total);
    m.set(bytes);
    m[l] = 0x80;
    var hi = Math.floor(l / 0x20000000) >>> 0;
    var lo = (l << 3) >>> 0;
    m[total - 8] = (hi >>> 24) & 255;
    m[total - 7] = (hi >>> 16) & 255;
    m[total - 6] = (hi >>> 8) & 255;
    m[total - 5] = hi & 255;
    m[total - 4] = (lo >>> 24) & 255;
    m[total - 3] = (lo >>> 16) & 255;
    m[total - 2] = (lo >>> 8) & 255;
    m[total - 1] = lo & 255;
    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var w = new Array(64);
    for (var off = 0; off < total; off += 64) {
      var i;
      for (i = 0; i < 16; i++) {
        w[i] = ((m[off + i * 4] << 24) | (m[off + i * 4 + 1] << 16) | (m[off + i * 4 + 2] << 8) | m[off + i * 4 + 3]) | 0;
      }
      for (i = 16; i < 64; i++) {
        var s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        var s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (i = 0; i < 64; i++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (hh + S1 + ch + K256[i] + w[i]) | 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) | 0;
        hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
      h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
    }
    var out = new Uint8Array(32);
    for (var j = 0; j < 8; j++) {
      out[j * 4] = (h[j] >>> 24) & 255;
      out[j * 4 + 1] = (h[j] >>> 16) & 255;
      out[j * 4 + 2] = (h[j] >>> 8) & 255;
      out[j * 4 + 3] = h[j] & 255;
    }
    return out;
  }

  function hmacSha256(key, msg) {
    var k = key.length > 64 ? sha256(key) : key;
    var ipad = new Uint8Array(64), opad = new Uint8Array(64);
    for (var i = 0; i < 64; i++) {
      var kb = i < k.length ? k[i] : 0;
      ipad[i] = kb ^ 0x36;
      opad[i] = kb ^ 0x5c;
    }
    var inner = new Uint8Array(64 + msg.length);
    inner.set(ipad); inner.set(msg, 64);
    var ih = sha256(inner);
    var outer = new Uint8Array(64 + 32);
    outer.set(opad); outer.set(ih, 64);
    return sha256(outer);
  }

  function strBytes(s) {
    var out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 255;
    return out;
  }

  function b32(data, chars) {
    var out = '', bit = 0;
    for (var n = 0; n < chars; n++) {
      var v = 0;
      for (var k = 0; k < 5; k++) {
        var idx = bit >> 3;
        var b = idx < data.length ? (data[idx] >> (7 - (bit & 7))) & 1 : 0;
        v = (v << 1) | b;
        bit++;
      }
      out += B32.charAt(v & 31);
    }
    return out;
  }

  function hexToBytes(hex) {
    var s = String(hex || '').replace(/[^0-9a-fA-F]/g, '');
    var out = new Uint8Array(s.length >> 1);
    for (var i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 2, 2), 16);
    return out;
  }

  function hex(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
    return s;
  }

  function validSecret(hexStr) {
    return /^[0-9a-fA-F]{64}$/.test(String(hexStr || '').trim());
  }

  function rawDevice(dev) {
    return String(dev || '').toUpperCase().replace(/[^0-9A-Z]/g, '')
      .replace(/I/g, '1').replace(/L/g, '1').replace(/O/g, '0').replace(/U/g, 'V');
  }

  function fmtDevice(raw) {
    var n = rawDevice(raw);
    return n.slice(0, 4) + '-' + n.slice(4, 8) + '-' + n.slice(8, 12);
  }

  function daysForDate(ms) { return Math.floor((ms - BASE_MS) / DAY_MS); }
  function dateForDays(days) { return new Date(BASE_MS + days * DAY_MS); }
  function isoDate(d) {
    var y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, dd = d.getUTCDate();
    return y + '-' + (m < 10 ? '0' : '') + m + '-' + (dd < 10 ? '0' : '') + dd;
  }
  function todayDays() { return daysForDate(Date.now()); }
  function exp4ForDays(days) {
    var e = '', shifts = [15, 10, 5, 0];
    for (var i = 0; i < 4; i++) e += B32.charAt((days >> shifts[i]) & 31);
    return e;
  }
  function exp4Days(exp4) {
    var v = 0;
    for (var i = 0; i < 4; i++) {
      var idx = B32.indexOf(String(exp4 || '').charAt(i));
      if (idx < 0) return -1;
      v = (v << 5) | idx;
    }
    return v;
  }

  // ------------------------------------------------------------ protocol

  function canonicalState(st) {
    var blocked = (st.blocked || []).slice().sort();
    var expObj = st.exp || {};
    var keys = Object.keys(expObj).sort();
    var pairs = keys.map(function (k) { return k + ':' + expObj[k]; });
    return 'STATE|1|' + st.ts + '|' + (st.blockAll ? '1' : '0') + '|' +
      blocked.join(',') + '|' + pairs.join(',');
  }

  function signState(st, secret) {
    st.sig = b32(hmacSha256(hexToBytes(secret), strBytes(canonicalState(st))), 16);
    return st;
  }

  function verifyState(st, secret) {
    if (!st || Number(st.v) !== 1) return false;
    var want = b32(hmacSha256(hexToBytes(secret), strBytes(canonicalState(st))), 16);
    return want === st.sig;
  }

  function hbTopic(secret) {
    var m = hmacSha256(hexToBytes(secret), strBytes('NTFY|hb'));
    return 'ca-hb-' + hex(m.slice(0, 8));
  }

  function b64enc(s) {
    return btoa(unescape(encodeURIComponent(s)));
  }
  function b64dec(s) {
    return decodeURIComponent(escape(atob(String(s || '').replace(/\s+/g, ''))));
  }

  // ------------------------------------------------------------ panel

  function mount() {
    var box = document.getElementById('rp');
    if (!box) return;
    var st = { secret: '', token: '', state: null, sha: '', hb: {}, issued: {}, busy: false, msg: '', lastSync: 0 };

    function lsGet(k, def) {
      try { var v = localStorage.getItem(k); return v === null ? def : v; } catch (e) { return def; }
    }
    function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

    function loadLocal() {
      var s = String(lsGet(SECRET_KEY, '') || '').trim();
      st.secret = validSecret(s) ? s : '';
      st.token = String(lsGet(TOKEN_KEY, '') || '').trim();
      try { st.hb = JSON.parse(lsGet(HB_CACHE, '{}') || '{}') || {}; } catch (e) { st.hb = {}; }
      st.issued = {};
      var arr = [];
      try { arr = JSON.parse(lsGet(ISSUED_KEY, '[]') || '[]') || []; } catch (e) { arr = []; }
      for (var i = 0; i < arr.length; i++) {
        var it = arr[i];
        if (!it || !it.dev) continue;
        var raw = rawDevice(it.dev);
        if (raw.length !== 12) continue;
        if (!st.issued[raw] || (it.ts || 0) > (st.issued[raw].ts || 0)) {
          st.issued[raw] = { ts: it.ts || 0, date: it.date || '', key: it.key || '' };
        }
      }
    }

    function esc(s) {
      return String(s).replace(/[&<>"]/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
      });
    }

    function agoAr(ms) {
      var d = Math.max(0, Date.now() - ms) / 1000;
      if (d < 90) return 'الآن';
      var m = Math.round(d / 60);
      if (m < 60) return 'منذ ' + m + ' دقيقة';
      var h = Math.round(m / 60);
      if (h < 24) return 'منذ ' + h + ' ساعة';
      var dd = Math.round(h / 24);
      return 'منذ ' + dd + ' يوم';
    }

    var STATE_TEXT = {
      ok: 'مُفعّل ويعمل', expired: 'المفتاح منتهي', blocked: 'موقوف', clock: 'ساعة الجهاز مُرجَعة',
      tamper: 'عبث بالبيانات', bad: 'مفتاح غير صالح', none: 'بلا مفتاح'
    };

    function render() {
      if (!st.secret) {
        box.innerHTML = '<h3 class="rp-title">التحكم بالمفاتيح عن بُعد</h3>' +
          '<p class="rp-note">هذه اللوحة تعمل بالمفتاح السري المحفوظ في متصفحك. افتح <a href="https://hzemislam4-svg.github.io/chess-assist/keygen/">مولّد مفاتيح التفعيل</a> مرة واحدة واحفظ المفتاح السري هناك ثم عُد إلى هنا.</p>';
        return;
      }
      if (!st.token) {
        box.innerHTML = '<h3 class="rp-title">التحكم بالمفاتيح عن بُعد</h3>' +
          '<p class="rp-note">ألصق رمز GitHub (Fine-grained token على مستودع <span class="mono">' + REPO + '</span> بصلاحية <b>Contents: Read and write</b>) مرة واحدة — يُحفظ في متصفحك فقط.</p>' +
          '<div class="rp-row-in"><input id="rpToken" type="password" placeholder="github_pat_…" autocomplete="off" spellcheck="false">' +
          '<button id="rpTokenSave" class="rp-btn rp-primary">حفظ الرمز</button></div>' +
          '<div class="rp-msg" id="rpMsg"></div>';
        var b = document.getElementById('rpTokenSave');
        if (b) b.addEventListener('click', function () {
          var v = document.getElementById('rpToken').value.trim();
          if (!v) { setMsg('أدخل الرمز أولاً.', true); return; }
          st.token = v; lsSet(TOKEN_KEY, v); setMsg('تم حفظ الرمز.', false); render(); syncAll();
        });
        setMsg(st.msg, st.msgIsErr);
        return;
      }

      var nBlock = (st.state && st.state.blocked) ? st.state.blocked.length : 0;
      var blockAll = !!(st.state && st.state.blockAll);
      var expMap = (st.state && st.state.exp) || {};
      var raws = {};
      Object.keys(st.hb).forEach(function (k) { raws[k] = 1; });
      Object.keys(st.issued).forEach(function (k) { raws[k] = 1; });
      Object.keys(expMap).forEach(function (k) { raws[k] = 1; });
      ((st.state && st.state.blocked) || []).forEach(function (k) { raws[k] = 1; });
      var list = Object.keys(raws).filter(function (k) { return k.length === 12; });
      list.sort(function (a, b) {
        var ta = (st.hb[a] && st.hb[a].t) || 0, tb = (st.hb[b] && st.hb[b].t) || 0;
        return tb - ta;
      });

      var html = '<h3 class="rp-title">التحكم بالمفاتيح عن بُعد</h3>' +
        '<p class="rp-note">تُظهر اللوحة آخر نبضة من كل جهاز (يُرسلها التطبيق عند فتحه وكل ~15 دقيقة) وحالة المفتاح. ' +
        'الإيقاف أو تعديل المدة يصل التطبيق خلال دقائق عند فتحه. آخر مزامنة: <span id="rpSync">' +
        (st.lastSync ? new Date(st.lastSync).toLocaleString('ar') : '—') + '</span></p>' +
        '<div class="rp-tools">' +
        '<button class="rp-btn" data-act="refresh">تحديث القائمة</button>' +
        (blockAll ? '<button class="rp-btn rp-danger" data-act="gunblk">إلغاء الإيقاف العام</button>'
                  : '<button class="rp-btn rp-danger" data-act="gblk">إيقاف كل الأجهزة</button>') +
        '<span class="rp-msg" id="rpMsg"></span>' +
        '<button class="rp-btn rp-link" data-act="forget">نسيان الرمز</button>' +
        '</div>';

      if (blockAll) html += '<div class="rp-warn">الإيقاف العام مُفعّل: كل الأجهزة موقوفة على مستوى التطبيق.</div>';
      if (!list.length) html += '<p class="rp-empty">لا توجد أجهزة بعد — تظهر هنا بعد أول نبضة من التطبيق أو أول مفتاح تولّده في صفحة المولّد.</p>';

      list.forEach(function (raw) {
        var hb = st.hb[raw] || null;
        var iss = st.issued[raw] || null;
        var blocked = blockAll || ((st.state && st.state.blocked) || []).indexOf(raw) >= 0;
        var ov = expMap[raw] || '';
        var badgeCls = 'rp-badge rp-off', badgeTxt = 'لم يظهر بعد';
        if (blocked) { badgeCls = 'rp-badge rp-bad'; badgeTxt = 'موقوف'; }
        else if (hb) {
          var recent = (Date.now() - hb.t) < 25 * 60 * 1000;
          if (hb.state === 'ok') {
            badgeCls = recent ? 'rp-badge rp-ok' : 'rp-badge rp-idle';
            badgeTxt = recent ? 'يعمل الآن' : 'آخر ظهور ' + agoAr(hb.t);
          } else if (hb.state === 'expired') { badgeCls = 'rp-badge rp-bad'; badgeTxt = 'المفتاح منتهي'; }
          else if (hb.state === 'blocked') { badgeCls = 'rp-badge rp-bad'; badgeTxt = 'موقوف في الجهاز'; }
          else { badgeCls = 'rp-badge rp-idle'; badgeTxt = (STATE_TEXT[hb.state] || hb.state) + ' · ' + agoAr(hb.t); }
        }
        var expTxt = '—';
        if (ov && exp4Days(ov) >= 0) expTxt = isoDate(dateForDays(exp4Days(ov))) + ' (معدّل من اللوحة)';
        else if (hb && hb.exp && hb.exp !== '-') expTxt = hb.exp + ' (من المفتاح)';
        else if (iss && iss.date) expTxt = iss.date + ' (من المولّد)';
        var meta = [];
        if (hb) meta.push('آخر نبضة: ' + agoAr(hb.t));
        if (hb && hb.ver) meta.push('إصدار التطبيق: ' + hb.ver);
        if (hb && hb.plat) meta.push(hb.plat === 'ios' ? 'iOS' : 'Android');
        if (iss && iss.key) meta.push('المفتاح: ' + iss.key);
        html += '<div class="rp-item" data-raw="' + esc(raw) + '">' +
          '<div class="rp-head"><span class="rp-dev mono" dir="ltr">' + esc(fmtDevice(raw)) + '</span>' +
          '<span class="' + badgeCls + '">' + esc(badgeTxt) + '</span>' +
          '<span class="rp-exp">الصلاحية: ' + esc(expTxt) + '</span></div>' +
          (meta.length ? '<div class="rp-meta">' + esc(meta.join(' · ')) + '</div>' : '') +
          '<div class="rp-acts">' +
          (blocked ? '<button class="rp-btn rp-ok-b" data-act="unblk" data-raw="' + esc(raw) + '">تشغيل الجهاز</button>'
                   : '<button class="rp-btn rp-danger" data-act="blk" data-raw="' + esc(raw) + '">إيقاف هذا الجهاز</button>') +
          '<select data-sel="' + esc(raw) + '">' +
          '<option value="3">3 أيام</option><option value="7">7 أيام</option>' +
          '<option value="30" selected>30 يوماً</option><option value="90">90 يوماً</option>' +
          '<option value="365">سنة</option><option value="36500">مدى الحياة</option></select>' +
          '<input type="date" data-dt="' + esc(raw) + '">' +
          '<button class="rp-btn" data-act="setexp" data-raw="' + esc(raw) + '">تعيين المدة</button>' +
          (ov ? '<button class="rp-btn" data-act="clear" data-raw="' + esc(raw) + '">إلغاء التعديل</button>' : '') +
          '</div></div>';
      });

      box.innerHTML = html;
      var msgEl = document.getElementById('rpMsg');
      if (msgEl) { msgEl.textContent = st.msg || ''; msgEl.className = 'rp-msg' + (st.msgIsErr ? ' rp-msg-err' : ' rp-msg-ok'); }

      box.querySelectorAll('button[data-act]').forEach(function (btn) {
        btn.addEventListener('click', function () { onAction(btn.getAttribute('data-act'), btn.getAttribute('data-raw')); });
      });
    }

    function setMsg(t, err) {
      st.msg = t || ''; st.msgIsErr = !!err;
      var el = document.getElementById('rpMsg');
      if (el) { el.textContent = st.msg; el.className = 'rp-msg' + (err ? ' rp-msg-err' : ' rp-msg-ok'); }
    }

    function ghHeaders() {
      var h = { 'Accept': 'application/vnd.github+json' };
      if (st.token) h['Authorization'] = 'Bearer ' + st.token;
      return h;
    }

    function syncState() {
      return fetch(API + '?ref=' + BRANCH, { headers: ghHeaders(), cache: 'no-store' }).then(function (r) {
        if (r.status === 404) return null;
        if (!r.ok) throw new Error('GitHub: ' + r.status);
        return r.json();
      }).then(function (j) {
        if (!j) { st.state = { v: 1, ts: 0, blockAll: false, blocked: [], exp: {} }; st.sha = ''; return; }
        var body = b64dec(j.content);
        var s = JSON.parse(body);
        st.state = s;
        st.sha = j.sha;
      });
    }

    function commit(mutate, label) {
      if (st.busy) return;
      st.busy = true;
      setMsg('جارٍ الحفظ…', false);
      var next = null;
      syncState().then(function () {
        next = JSON.parse(JSON.stringify(st.state || { v: 1, ts: 0, blockAll: false, blocked: [], exp: {} }));
        if (!next.blocked) next.blocked = [];
        if (!next.exp) next.exp = {};
        next.v = 1;
        mutate(next);
        next.ts = Date.now();
        signState(next, st.secret);
        var msg = 'control: ' + (label && label.text ? label.text : 'update') +
          (label && label.dev ? ' ' + fmtDevice(label.dev) : '');
        var payload = { message: msg, content: b64enc(JSON.stringify(next)), branch: BRANCH };
        if (st.sha) payload.sha = st.sha;
        return fetch(API, {
          method: 'PUT',
          headers: Object.assign({ 'Content-Type': 'application/json' }, ghHeaders()),
          body: JSON.stringify(payload)
        });
      }).then(function (r) {
        if (!r.ok) return r.text().then(function (t) { throw new Error('GitHub: ' + r.status + ' ' + t.slice(0, 120)); });
        return r.json();
      }).then(function (j) {
        st.state = next;
        st.sha = (j.content && j.content.sha) || st.sha;
        st.busy = false;
        st.lastSync = Date.now();
        setMsg('تم الحفظ — الحالة الموقّعة صارت على GitHub.', false);
        render();
      }).catch(function (e) {
        st.busy = false;
        setMsg('فشل: ' + (e && e.message ? e.message : e), true);
        render();
      });
    }

    function pollHb() {
      if (!st.secret) return Promise.resolve();
      var url = NTFY + hbTopic(st.secret) + '/json?poll=1&since=all&sched=0';
      return fetch(url, { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (txt) {
        var lines = String(txt || '').split('\n');
        for (var i = 0; i < lines.length; i++) {
          var line = lines[i].trim();
          if (!line) continue;
          var j;
          try { j = JSON.parse(line); } catch (e) { continue; }
          if (!j || j.event !== 'message' || !j.message) continue;
          var p = String(j.message).split('|');
          if (p.length < 7 || p[0] !== 'H1') continue;
          var raw = rawDevice(p[1]);
          if (raw.length !== 12) continue;
          var t = parseInt(p[6], 10);
          if (isNaN(t)) t = (j.time || 0) * 1000;
          var cur = st.hb[raw];
          if (!cur || t > cur.t) {
            st.hb[raw] = { t: t, state: p[2] || '', exp: p[3] || '-', ver: p[4] || '', plat: p[5] || '' };
          }
        }
        lsSet(HB_CACHE, JSON.stringify(st.hb));
      }).catch(function () {});
    }

    function syncAll() {
      if (!st.secret) { render(); return; }
      var tasks = [];
      if (st.token) tasks.push(syncState().catch(function (e) { setMsg('تعذّر قراءة الحالة: ' + e.message, true); }));
      tasks.push(pollHb());
      Promise.all(tasks).then(function () {
        st.lastSync = Date.now();
        if (!st.msgIsErr) setMsg('', false);
        render();
      });
    }

    function onAction(act, raw) {
      if (act === 'refresh') { setMsg('جارٍ التحديث…', false); syncAll(); return; }
      if (act === 'forget') { st.token = ''; try { localStorage.removeItem(TOKEN_KEY); } catch (e) {}; render(); return; }
      if (!st.token) { setMsg('ألصق رمز GitHub أولاً.', true); return; }
      if (act === 'gblk') { commit(function (s) { s.blockAll = true; }, { text: 'block-all' }); return; }
      if (act === 'gunblk') { commit(function (s) { s.blockAll = false; }, { text: 'unblock-all' }); return; }
      if (!raw) return;
      if (act === 'blk') {
        commit(function (s) { if (s.blocked.indexOf(raw) < 0) s.blocked.push(raw); }, { text: 'block', dev: raw });
        return;
      }
      if (act === 'unblk') {
        commit(function (s) { s.blocked = s.blocked.filter(function (x) { return x !== raw; }); }, { text: 'unblock', dev: raw });
        return;
      }
      if (act === 'clear') {
        commit(function (s) { delete s.exp[raw]; }, { text: 'clear-expiry', dev: raw });
        return;
      }
      if (act === 'setexp') {
        var dt = box.querySelector('input[type=date][data-dt="' + raw + '"]');
        var sel = box.querySelector('select[data-sel="' + raw + '"]');
        var days;
        if (dt && dt.value) {
          days = daysForDate(Date.parse(dt.value + 'T00:00:00Z'));
          if (isNaN(days)) { setMsg('تاريخ غير صالح.', true); return; }
          if (days < todayDays()) { setMsg('التاريخ المختار في الماضي.', true); return; }
        } else {
          var n = parseInt(sel ? sel.value : '30', 10);
          if (isNaN(n)) n = 30;
          days = todayDays() + n;
        }
        var e4 = exp4ForDays(days);
        commit(function (s) { s.exp[raw] = e4; }, { text: 'set-expiry ' + e4, dev: raw });
      }
    }

    loadLocal();
    render();
    if (st.secret) syncAll();
    if (typeof window !== 'undefined') {
      window.CARemote = {
        canonicalState: canonicalState, signState: signState, verifyState: verifyState,
        hbTopic: hbTopic, exp4ForDays: exp4ForDays, exp4Days: exp4Days, rawDevice: rawDevice,
        fmtDevice: fmtDevice, _state: st, _sync: syncAll, _render: render, _pollHb: pollHb,
        _commit: commit, _onAction: onAction
      };
    }
  }

  root.CARemoteCore = {
    canonicalState: canonicalState, signState: signState, verifyState: verifyState,
    hbTopic: hbTopic, exp4ForDays: exp4ForDays, exp4Days: exp4Days,
    sha256: sha256, hmacSha256: hmacSha256, b32: b32, hexToBytes: hexToBytes,
    todayDays: todayDays, daysForDate: daysForDate, dateForDays: dateForDays, isoDate: isoDate
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.CARemoteCore;

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
    else mount();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
