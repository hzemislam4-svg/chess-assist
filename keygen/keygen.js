/* ChessAssist licence keygen core — pure JS, zero deps.
 * Mirrors tools/keygen.py and the app-side License / ca_license code exactly:
 *   key   = CA1-<exp4>-<sig4>-<sig4>-<sig4>-<sig4>
 *   exp4  = 4 Crockford-base32 chars of days-since-2026-01-01 (big-endian, MSB-first 5-bit groups)
 *   sig16 = first 10 bytes of HMAC-SHA256(SECRET, "CA1|<deviceNoDash>|<exp4>") in base32
 * Works in the browser and in Node (module.exports) for testing.
 */
(function (root) {
  'use strict';

  var B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  var BASE_MS = Date.UTC(2026, 0, 1);
  var DAY_MS = 86400000;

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
    if (s.length % 2) s = '0' + s;
    var out = new Uint8Array(s.length >> 1);
    for (var i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 2, 2), 16);
    return out;
  }

  function validSecret(hex) {
    return /^[0-9a-fA-F]{64}$/.test(String(hex || '').trim());
  }

  function normCode(s) {
    s = String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
    return s.replace(/I/g, '1').replace(/L/g, '1').replace(/O/g, '0').replace(/U/g, 'V');
  }

  function validDevice(s) {
    var n = normCode(s);
    if (n.length !== 12) return false;
    for (var i = 0; i < 12; i++) if (B32.indexOf(n.charAt(i)) < 0) return false;
    return true;
  }

  function fmtDevice(s) {
    var n = normCode(s);
    return n.slice(0, 4) + '-' + n.slice(4, 8) + '-' + n.slice(8, 12);
  }

  function daysForDate(ms) {
    return Math.floor((ms - BASE_MS) / DAY_MS);
  }

  function dateForDays(days) {
    return new Date(BASE_MS + days * DAY_MS);
  }

  function isoDate(d) {
    var y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, dd = d.getUTCDate();
    return y + '-' + (m < 10 ? '0' : '') + m + '-' + (dd < 10 ? '0' : '') + dd;
  }

  function todayDays() {
    return daysForDate(Date.now());
  }

  function exp4ForDays(days) {
    if (days < 0) throw new Error('date is before 2026-01-01');
    if (days >= (1 << 20)) throw new Error('date too far in the future');
    var e = '';
    var shifts = [15, 10, 5, 0];
    for (var i = 0; i < 4; i++) e += B32.charAt((days >> shifts[i]) & 31);
    return e;
  }

  function exp4Days(exp4) {
    var v = 0;
    for (var i = 0; i < 4; i++) {
      var idx = B32.indexOf(exp4.charAt(i));
      if (idx < 0) return -1;
      v = (v << 5) | idx;
    }
    return v;
  }

  function signFor(devNoDash, exp4, secretHex) {
    var mac = hmacSha256(hexToBytes(secretHex), strBytes('CA1|' + devNoDash + '|' + exp4));
    var s = b32(mac, 16);
    return s.slice(0, 4) + '-' + s.slice(4, 8) + '-' + s.slice(8, 12) + '-' + s.slice(12, 16);
  }

  function makeKeyForDays(device, days, secretHex) {
    if (!validSecret(secretHex)) throw new Error('secret must be 64 hex chars');
    if (!validDevice(device)) throw new Error('device code must be 12 valid chars (XXXX-XXXX-XXXX)');
    var n = normCode(device);
    var e4 = exp4ForDays(days);
    return 'CA1-' + e4 + '-' + signFor(n, e4, secretHex);
  }

  function normKey(raw) {
    return String(raw || '').toUpperCase().replace(/[^0-9A-Z]/g, '')
      .replace(/I/g, '1').replace(/L/g, '1').replace(/O/g, '0').replace(/U/g, 'V');
  }

  function decodeKey(raw) {
    var n = normKey(raw);
    if (n.length !== 23 || n.slice(0, 3) !== 'CA1') return { ok: false, error: 'not a CA1 key' };
    var e4 = n.slice(3, 7);
    var days = exp4Days(e4);
    if (days < 0) return { ok: false, error: 'bad expiry field' };
    return {
      ok: true,
      exp4: e4,
      sig: n.slice(7, 23),
      days: days,
      date: isoDate(dateForDays(days)),
      validNow: days >= todayDays()
    };
  }

  function verifyKey(device, raw, secretHex) {
    if (!validSecret(secretHex)) return { ok: false, error: 'secret must be 64 hex chars' };
    var d = decodeKey(raw);
    if (!d.ok) return d;
    if (!validDevice(device)) return { ok: false, error: 'device code must be 12 valid chars' };
    var want = signFor(normCode(device), d.exp4, secretHex).replace(/-/g, '');
    return {
      ok: true, exp4: d.exp4, days: d.days, date: d.date, validNow: d.validNow,
      sigOk: want === d.sig
    };
  }

  // Extract the first device code out of a pasted Telegram message ("... كود الجهاز: XXXX-XXXX-XXXX ...")
  // Strict: canonical Crockford chars only, and not part of a longer alphanumeric run (so "device 98YXCWTVXJ4F"
  // is not mistaken for "VICE-98YX-CWTV").
  function strictDevice(cand) {
    if (cand.length !== 12) return false;
    for (var i = 0; i < 12; i++) if (B32.indexOf(cand.charAt(i)) < 0) return false;
    return true;
  }

  function extractDevice(text) {
    var s = String(text || ''), n = s.length;
    for (var i = 0; i < n; i++) {
      if (!/[0-9A-Za-z]/.test(s.charAt(i))) continue;
      if (i > 0 && /[0-9A-Za-z]/.test(s.charAt(i - 1))) continue; // only at the start of an alnum run
      var j = i, cand = '', ok = true;
      while (cand.length < 12 && j < n) {
        var k = 0;
        while (j < n && k < 4 && /[0-9A-Za-z]/.test(s.charAt(j))) { cand += s.charAt(j); j++; k++; }
        if (k < 4) { ok = false; break; }
        if (cand.length < 12 && j < n && /[\s\-]/.test(s.charAt(j))) j++;
      }
      if (!ok || cand.length !== 12) continue;
      if (j < n && /[0-9A-Za-z]/.test(s.charAt(j))) continue; // run longer than 12 → not a code
      cand = cand.toUpperCase();
      if (strictDevice(cand)) return fmtDevice(cand);
    }
    return null;
  }

  function replyText(device, key, date) {
    return 'مفتاح التفعيل لجهازك ' + fmtDevice(device) + ':\n' + key + '\nصالح حتى ' + date +
      '\n\nافتح التطبيق ← «لصق المفتاح من الحافظة وتفعيله».';
  }

  var api = {
    sha256: sha256, hmacSha256: hmacSha256, b32: b32, hexToBytes: hexToBytes,
    validSecret: validSecret, normCode: normCode, validDevice: validDevice, fmtDevice: fmtDevice,
    daysForDate: daysForDate, dateForDays: dateForDays, isoDate: isoDate, todayDays: todayDays,
    exp4ForDays: exp4ForDays, exp4Days: exp4Days, signFor: signFor,
    makeKeyForDays: makeKeyForDays, decodeKey: decodeKey, verifyKey: verifyKey,
    extractDevice: extractDevice, replyText: replyText
  };
  root.CAKeygen = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
