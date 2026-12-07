/* 나은찡 대시보드 — 잠금 화면
   ------------------------------------------------------------------
   앱을 열면 4자리 PIN을 먼저 물어봅니다. 한 번 맞추면 이 기기에는
   '열림' 표시가 남아 다음부터는 바로 열립니다.

   PIN은 코드에 그대로 쓰지 않고 소금(salt)을 섞은 SHA-256 해시로 견줍니다.
   기본 PIN은 0718이고, 설정에서 바꾸면 바뀐 해시가 이 기기에만 저장됩니다.
   ------------------------------------------------------------------ */
(function () {
  'use strict';

  var FLAG_KEY = 'naneun.lock.v1';
  var HASH_KEY = 'naneun.pin.v1';
  var FLAG_OK = 'ok';
  var SALT = 'naneun-dashboard';
  var PIN_LEN = 4;

  /* sha256('naneun-dashboard:0718') */
  var DEFAULT_HASH = '4f5ac59e8a6af4afaa43607266c652d94711de3b4a923fcad8ccceed4715b1b3';

  var input = '';
  var busy = false;
  var shakeTimer = null;

  function el(id) { return document.getElementById(id); }

  function storageGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function storageSet(key, value) {
    try {
      if (value == null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch (e) { /* 저장소를 못 쓰면 다음에 다시 물어봐요 */ }
  }

  function unlocked() { return storageGet(FLAG_KEY) === FLAG_OK; }
  function currentHash() { return storageGet(HASH_KEY) || DEFAULT_HASH; }

  function toHex(buffer) {
    var bytes = new Uint8Array(buffer);
    var out = '';
    for (var i = 0; i < bytes.length; i++) out += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
    return out;
  }

  function djb2(text) {
    var h = 5381;
    for (var i = 0; i < text.length; i++) h = ((h * 33) + text.charCodeAt(i)) >>> 0;
    var hex = h.toString(16);
    while (hex.length < 8) hex = '0' + hex;
    return hex;
  }

  /** PIN을 SHA-256 해시로 (Promise<string>) */
  function hash(pin) {
    var text = SALT + ':' + pin;
    if (window.crypto && window.crypto.subtle && window.crypto.subtle.digest && window.TextEncoder) {
      return window.crypto.subtle
        .digest('SHA-256', new TextEncoder().encode(text))
        .then(toHex)
        .catch(function () { return 'djb2:' + djb2(text); });
    }
    return Promise.resolve('djb2:' + djb2(text));
  }

  function verify(pin) {
    var expected = currentHash();
    return hash(pin).then(function (h) { return h === expected; });
  }

  function paintDots() {
    var dots = el('lock-dots');
    if (!dots) return;
    Array.prototype.forEach.call(dots.children, function (dot, i) {
      dot.className = i < input.length ? 'on' : '';
    });
  }

  function message(text) {
    var node = el('lock-msg');
    if (node) node.textContent = text || '';
  }

  function shake() {
    var dots = el('lock-dots');
    if (!dots) return;
    dots.classList.remove('is-wrong');
    void dots.offsetWidth;
    dots.classList.add('is-wrong');
    clearTimeout(shakeTimer);
    shakeTimer = setTimeout(function () { dots.classList.remove('is-wrong'); }, 520);
  }

  function showLock() {
    document.documentElement.classList.add('is-locked');
    input = '';
    paintDots();
    message('');
  }

  function hideLock() {
    document.documentElement.classList.remove('is-locked');
    input = '';
    paintDots();
    message('');
  }

  function submit() {
    if (busy || input.length !== PIN_LEN) return;
    busy = true;
    message('확인 중…');
    verify(input).then(function (ok) {
      busy = false;
      if (ok) {
        storageSet(FLAG_KEY, FLAG_OK);
        hideLock();
      } else {
        shake();
        message('PIN이 맞지 않아요');
        input = '';
        setTimeout(paintDots, 220);
      }
    });
  }

  function press(key) {
    if (busy) return;
    if (key === 'del') {
      input = input.slice(0, -1);
      message('');
      paintDots();
      return;
    }
    if (!/^[0-9]$/.test(key) || input.length >= PIN_LEN) return;
    input += key;
    message('');
    paintDots();
    if (input.length === PIN_LEN) submit();
  }

  function mount() {
    var pad = el('lock-pad');
    if (pad) {
      pad.addEventListener('click', function (e) {
        var key = e.target.closest('[data-key]');
        if (key) press(key.dataset.key);
      });
    }

    document.addEventListener('keydown', function (e) {
      if (!document.documentElement.classList.contains('is-locked')) return;
      if (/^[0-9]$/.test(e.key)) { press(e.key); return; }
      if (e.key === 'Backspace') { press('del'); return; }
      if (e.key === 'Enter') submit();
    });

    if (unlocked()) hideLock();
    else showLock();
  }

  window.NaneunLock = {
    isUnlocked: unlocked,
    /** 다시 잠그기 */
    lock: function () {
      storageSet(FLAG_KEY, null);
      showLock();
    },
    /** PIN 없이 열기 (테스트용) */
    unlock: function () {
      storageSet(FLAG_KEY, FLAG_OK);
      hideLock();
    },
    /** PIN 바꾸기: 성공하면 true */
    changePin: function (pin) {
      if (!/^[0-9]{4}$/.test(pin)) return Promise.resolve(false);
      return hash(pin).then(function (h) {
        storageSet(HASH_KEY, h);
        storageSet(FLAG_KEY, null);
        return true;
      });
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
