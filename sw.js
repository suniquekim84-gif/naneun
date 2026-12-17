/* 나은찡 대시보드 — 오프라인 캐시 (서비스 워커)
   홈 화면에 추가한 뒤 인터넷이 잠깐 끊겨도 열리도록 정적 파일만 저장합니다.
   앱 화면(HTML·JS·CSS·JSON)은 network-first — 새 버전을 올리면 기기에서 바로 반영되고,
   인터넷이 없을 때만 저장해 둔 사본을 씁니다. 폰트·아이콘은 cache-first 로 빠르게 씁니다. */
var CACHE = 'naneun-v17';

var ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.json',
  './js/store.js',
  './js/lock.js',
  './js/app.js',
  './js/sync.js',
  './assets/fonts/NanumSquareRound.woff2',
  './assets/fonts/NanumSquareRoundB.woff',
  './assets/fonts/NanumSquareRoundEB.woff',
  './assets/fonts/GmarketSansBold.woff',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon.svg'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      var fresh = ASSETS.map(function (p) { return p + (p.indexOf('?') === -1 ? '?' : '&') + 'v=' + CACHE; });
      return cache.addAll(fresh).catch(function () { /* 일부 파일이 없어도 설치는 계속 */ });
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key !== CACHE) return caches.delete(key);
        return null;
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

function saveCopy(req, res) {
  if (!res || !res.ok || res.type !== 'basic') return res;
  var copy = res.clone();
  caches.open(CACHE).then(function (cache) { cache.put(req, copy); }).catch(function () {});
  return res;
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;

  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  var isDocument = req.mode === 'navigate';
  /* 앱 화면을 이루는 파일 — 새로 올린 버전이 바로 보이도록 network-first */
  var isAppFile = isDocument || /\.(?:html|js|css|json)$/i.test(url.pathname);

  if (isAppFile) {
    event.respondWith(
      fetch(req).then(function (res) {
        return saveCopy(req, res);
      }).catch(function () {
        return caches.match(req, { ignoreSearch: true }).then(function (hit) {
          if (hit) return hit;
          if (isDocument) return caches.match('./index.html', { ignoreSearch: true });
          return new Response('', { status: 504, statusText: 'offline' });
        });
      })
    );
    return;
  }

  /* 폰트·아이콘 등 — cache-first, 없으면 네트워크에서 받아 저장 */
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        return saveCopy(req, res);
      }).catch(function () {
        if (isDocument) return caches.match('./index.html', { ignoreSearch: true });
        return new Response('', { status: 504, statusText: 'offline' });
      });
    })
  );
});
