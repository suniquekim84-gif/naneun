/* 나은찡 대시보드 — 무료 실시간 동기화 (Supabase)
   ------------------------------------------------------------------
   폰(선정 님)과 나은찡 폰이 같은 기록을 함께 봅니다. Supabase 의
   public.jjini_sync 표에 id = 2 한 줄로 전체 상태(state)를 담아 둡니다.
   (찌니 대시보드는 같은 표의 id = 1 을 쓰므로 서로 섞이지 않습니다.)

   · 앱을 열 때 : 서버 기록과 이 기기 기록을 '항목별로 합쳐' 씁니다.
   · 바꿀 때    : 0.3초 쉬었다가(디바운스) updatedAt·deviceId 를 붙여 올립니다.
   · 다른 기기  : Realtime 구독으로 바로, 안 되면 10초마다 확인해서 받아 옵니다.

   찌니 대시보드(v46~v48)에서 배운 대로, 통째로 덮어쓰지 않고
   마지막으로 서버와 같았던 기록(naneun.sync.base.v1)을 기준으로
   base·이 기기·서버 세 가지를 항목별로 비교합니다.
     · 한쪽만 바뀐 항목  → 바뀐 쪽 (오프라인 체크가 지워지지 않음)
     · 양쪽 다 바뀐 항목 → 규칙(최근 것·합집합)
   올리기도 '읽고 → 합치고 → 올리기' 순서로 하고, 올린 직후 한 번 더
   확인해 그 사이에 다른 기기가 덮어썼으면 다시 합쳐 되살립니다.
   ------------------------------------------------------------------ */
(function () {
  'use strict';

  var BASE = 'https://gaqsgvdjbmgfghrttrzf.supabase.co';
  var API_KEY = 'sb_publishable_KS3QMiC54JEt0Z5XhM4i6Q_hivc84M5';
  var TABLE = 'jjini_sync';
  var ROW_ID = 2;                     /* 찌니 대시보드(1)와 섞이지 않게 꼭 2 */

  var META_KEY = 'naneun.sync.v1';        /* { updatedAt, deviceId } */
  var DEVICE_KEY = 'naneun.sync.device';
  var BASE_KEY = 'naneun.sync.base.v1';   /* 마지막으로 서버와 같았던 기록 (병합 기준) */

  var PUSH_DELAY = 300;      /* 로컬 변경 → 올리기까지 */
  var POLL_MS = 10000;       /* 안전망 확인 주기 */
  var WS_RETRY_MAX = 30000;

  var ready = false;         /* 첫 동기화가 끝났는지 */
  var applying = false;      /* 서버 기록을 쓰는 중 (다시 올리지 않도록) */
  var pushTimer = null;
  var fetchTimer = null;
  var pollTimer = null;
  var ws = null;
  var wsRef = 0;
  var wsRetry = 2000;
  var wsTimer = null;
  var heartbeatTimer = null;
  var status = 'idle';
  var lastRemoteFp = null;      /* 마지막으로 서버와 맞춘 내용(되돌림 방지) */
  var suppressUntil = 0;        /* 다른 기기 기록을 받은 직후에는 올리지 않습니다 */
  var syncing = null;
  var syncAgain = false;
  var pushing = null;
  var pushAgain = false;

  /* ---------------- 작은 도우미 ---------------- */
  function readJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 용량 초과 등 */ }
  }

  function meta() {
    var m = readJSON(META_KEY, null);
    return (m && typeof m === 'object') ? m : {};
  }

  function setMeta(next) { writeJSON(META_KEY, next || {}); }

  function deviceId() {
    var id = null;
    try { id = localStorage.getItem(DEVICE_KEY); } catch (e) { id = null; }
    if (!id) {
      id = 'dev-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      try { localStorage.setItem(DEVICE_KEY, id); } catch (e) { /* noop */ }
    }
    return id;
  }

  function headers(extra) {
    var h = {
      'apikey': API_KEY,
      'Authorization': 'Bearer ' + API_KEY,
      'Accept': 'application/json'
    };
    if (extra) Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
    return h;
  }

  function numOf(v) { var n = Number(v); return isFinite(n) ? n : 0; }

  /* ---------------- 병합 도우미 ---------------- */
  function stableStringify(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
    return '{' + Object.keys(v).sort().map(function (k) {
      return JSON.stringify(k) + ':' + stableStringify(v[k]);
    }).join(',') + '}';
  }

  function sameValue(a, b) { return stableStringify(a) === stableStringify(b); }

  /** 세 기록 중 고르기 — 한쪽만 바뀌었으면 바뀐 쪽, 둘 다 바뀌었으면 서버 쪽 */
  function pick3(bv, lv, rv) {
    if (rv === undefined) return lv;
    if (lv === undefined) return rv;
    if (sameValue(lv, rv)) return lv;
    if (sameValue(bv, lv)) return rv;
    if (sameValue(bv, rv)) return lv;
    return rv;
  }

  /** 참/거짓 — base 가 없으면 한쪽이라도 참이면 참(체크가 지워지지 않게) */
  function pickBool(bv, lv, rv) {
    var b = bv === true, l = lv === true, r = rv === true;
    if (l === r) return l;
    if (b === l) return r;
    if (b === r) return l;
    return l || r;
  }

  function keyUnion() {
    var keys = {};
    for (var i = 0; i < arguments.length; i++) {
      var src = arguments[i];
      if (!src || typeof src !== 'object') continue;
      Object.keys(src).forEach(function (k) { keys[k] = true; });
    }
    return Object.keys(keys);
  }

  function idMap(list) {
    var map = {};
    (Array.isArray(list) ? list : []).forEach(function (it) {
      if (it && it.id != null) map[it.id] = it;
    });
    return map;
  }

  /** 키가 같은 목록 합치기 (준비물·수행평가·오답노트·휴강·과목 등) */
  function mergeList(bList, lList, rList, keyOf, mergeOne) {
    var bl = Array.isArray(bList) ? bList : [];
    var ll = Array.isArray(lList) ? lList : [];
    var rl = Array.isArray(rList) ? rList : [];
    var bMap = {}, rMap = {};
    bl.forEach(function (it) { var k = keyOf(it); if (k != null) bMap[k] = it; });
    rl.forEach(function (it) { var k = keyOf(it); if (k != null) rMap[k] = it; });
    var used = {};
    var out = [];

    function push(it) {
      var k = keyOf(it);
      if (!it || k == null || used[k]) return;
      used[k] = true;
      out.push(it);
    }

    function fields(b, l, r) {
      var merged = {};
      keyUnion(b, l, r).forEach(function (k) {
        var v = pick3(b ? b[k] : undefined, l[k], r[k]);
        if (v !== undefined) merged[k] = v;
      });
      if (merged.id == null) merged.id = (l.id != null ? l.id : r.id);
      return merged;
    }

    ll.forEach(function (li) {
      if (!li) return;
      var k = keyOf(li);
      if (k == null) return;
      var bi = bMap[k], ri = rMap[k];
      if (ri) {
        push(mergeOne ? mergeOne(bi, li, ri) : fields(bi, li, ri));
        return;
      }
      if (bi && sameValue(bi, li)) return;      /* 이 기기는 그대로 → 서버가 지움 */
      push(Object.assign({}, li));
    });
    rl.forEach(function (ri) {
      if (!ri) return;
      var k = keyOf(ri);
      if (k == null || used[k]) return;
      var bi = bMap[k];
      if (bi && sameValue(bi, ri)) return;      /* 서버는 그대로 → 이 기기에서 지움 */
      push(Object.assign({}, ri));
    });
    return out;
  }

  function byId(it) { return it && it.id != null ? String(it.id) : null; }

  /** 과목은 이름이 같으면 같은 과목입니다 (기기마다 id 가 달라도 한 줄로) */
  function byName(it) { return it && it.name ? 'name:' + it.name : byId(it); }

  function mergeListById(bList, lList, rList, mergeOne) {
    return mergeList(bList, lList, rList, byId, mergeOne);
  }

  /** { 과목: true } 같은 체크 표 합치기 */
  function mergeFlagMap(b, l, r) {
    var out = {};
    keyUnion(b, l, r).forEach(function (k) {
      var v = pickBool(b ? b[k] : undefined, l ? l[k] : undefined, r ? r[k] : undefined);
      if (v) out[k] = true;
    });
    return out;
  }

  /** 요일별 일정 { 0: [ ... ], 1: [ ... ] } */
  function mergeWeek(b, l, r) {
    var out = {};
    keyUnion(b, l, r).forEach(function (day) {
      var list = mergeListById(
        b && b[day], l && l[day], r && r[day]
      );
      if (list.length || (b && b[day]) || (l && l[day]) || (r && r[day])) out[day] = list;
    });
    return out;
  }

  /** 날짜별 준비물·과제 { '2026-12-15': [ {id, text, done} ] } */
  function mergeByDateLists(b, l, r) {
    var out = {};
    keyUnion(l, r).forEach(function (day) {
      var list = mergeListById(
        b && b[day], l && l[day], r && r[day]
      );
      out[day] = list;
    });
    return out;
  }

  /** 기말 범위 체크 { partId: true } */
  function normDone(v) {
    if (!v) return null;
    if (Array.isArray(v)) return { subjects: v, review: false };
    return {
      subjects: Array.isArray(v.subjects) ? v.subjects : [],
      review: !!v.review
    };
  }

  /** 오늘의 공부 기록 { '날짜': { subjects: [{subject, from, to}], review } } */
  function mergeDoneEntry(b, l, r) {
    var bl = normDone(b), ll = normDone(l), rl = normDone(r);
    if (!ll) return rl;
    if (!rl) return ll;
    var map = {};
    var order = [];
    function add(list, src) {
      (list || []).forEach(function (s) {
        if (!s || !s.subject) return;
        var k = s.subject;
        if (!map[k]) { map[k] = { b: undefined, l: undefined, r: undefined }; order.push(k); }
        map[k][src] = s;
      });
    }
    add(bl && bl.subjects, 'b');
    add(ll.subjects, 'l');
    add(rl.subjects, 'r');
    var subjects = [];
    order.forEach(function (k) {
      var m = map[k];
      var v = (m.l && m.r) ? pick3(m.b, m.l, m.r) : (m.l || m.r);
      if (v) subjects.push(v);
    });
    return { subjects: subjects, review: pickBool(bl && bl.review, ll.review, rl.review) };
  }

  function mergeStudyDone(b, l, r) {
    var out = {};
    keyUnion(l, r).forEach(function (day) {
      var v = mergeDoneEntry(b && b[day], l && l[day], r && r[day]);
      if (v) out[day] = v;
    });
    return out;
  }

  /** 평가 반영 비율 [{ name, mid, final, perf, aCut }] — 과목 이름으로 합치기 */
  function mergeEvalPlan(b, l, r) {
    var nameOf = function (x) { return x && x.name; };
    var maps = [b, l, r].map(function (list) {
      var m = {};
      (Array.isArray(list) ? list : []).forEach(function (it) {
        var k = nameOf(it);
        if (k != null) m[k] = it;
      });
      return m;
    });
    var out = [];
    var seen = {};
    function add(list) {
      (Array.isArray(list) ? list : []).forEach(function (it) {
        var k = nameOf(it);
        if (k == null || seen[k]) return;
        seen[k] = true;
        var merged = {};
        keyUnion(maps[0][k], maps[1][k], maps[2][k]).forEach(function (f) {
          var v = pick3(maps[0][k] ? maps[0][k][f] : undefined,
                        maps[1][k] ? maps[1][k][f] : undefined,
                        maps[2][k] ? maps[2][k][f] : undefined);
          if (v !== undefined) merged[f] = v;
        });
        out.push(merged);
      });
    }
    add(l); add(r); add(b);
    return out;
  }

  /** 평가 입력값 { 과목: { final: '80', perf: '90' } } */
  function mergeEvalInputs(b, l, r) {
    var out = {};
    keyUnion(l, r).forEach(function (name) {
      var bl = b && b[name];
      var ll = l && l[name];
      var rl = r && r[name];
      var merged = {};
      keyUnion(bl, ll, rl).forEach(function (k) {
        var v = pick3(bl ? bl[k] : undefined, ll ? ll[k] : undefined, rl ? rl[k] : undefined);
        if (v !== undefined) merged[k] = v;
      });
      out[name] = merged;
    });
    return out;
  }

  /** 시험 [{ id, name, subjects: [{ id, name, score, avg, grade, rank }] }]
      — 점수는 과목 단위로 합쳐서 한쪽에서 고친 점수가 사라지지 않게 합니다. */
  function mergeExams(b, l, r) {
    return mergeListById(b, l, r, function (bi, li, ri) {
      var merged = {};
      keyUnion(bi, li, ri).forEach(function (k) {
        if (k === 'subjects') return;
        var v = pick3(bi ? bi[k] : undefined, li[k], ri[k]);
        if (v !== undefined) merged[k] = v;
      });
      if (merged.id == null) merged.id = li.id;
      merged.subjects = mergeList(bi && bi.subjects, li.subjects, ri.subjects, byName);
      return merged;
    });
  }

  /** 전체 상태 합치기 — remote 가 없으면 이 기기 기록 그대로 */
  function mergeState(local, base, remote) {
    var l = local || {}, b = base || {}, r = remote || null;
    if (!r) return l;
    return {
      version: pick3(b.version, l.version, r.version),
      createdAt: pick3(b.createdAt, l.createdAt, r.createdAt),
      week: mergeWeek(b.week, l.week, r.week),
      breaks: mergeListById(b.breaks, l.breaks, r.breaks),
      examPrep: pick3(b.examPrep, l.examPrep, r.examPrep),
      examChecks: mergeFlagMap(b.examChecks, l.examChecks, r.examChecks),
      studyPlan: pick3(b.studyPlan, l.studyPlan, r.studyPlan),
      studyDone: mergeStudyDone(b.studyDone, l.studyDone, r.studyDone),
      exams: mergeExams(b.exams, l.exams, r.exams),
      selectedExamId: pick3(b.selectedExamId, l.selectedExamId, r.selectedExamId),
      evalPlan: mergeEvalPlan(b.evalPlan, l.evalPlan, r.evalPlan),
      evalInputs: mergeEvalInputs(b.evalInputs, l.evalInputs, r.evalInputs),
      todos: mergeByDateLists(b.todos, l.todos, r.todos),
      performance: mergeListById(b.performance, l.performance, r.performance),
      mistakes: mergeListById(b.mistakes, l.mistakes, r.mistakes),
      school: pick3(b.school, l.school, r.school)
    };
  }

  /* ---------------- 올리기 / 내려받기 ---------------- */
  function localState() {
    if (window.Store && typeof window.Store.get === 'function') return window.Store.get();
    return readJSON('naneun.state.v1', null);
  }

  function snapshot() {
    return {
      updatedAt: Date.now(),
      deviceId: deviceId(),
      state: localState()
    };
  }

  /** 기록 내용만 비교하는 지문 — 서버와 같으면 다시 올리지 않아요 (핑퐁 방지) */
  function fingerprint(p) {
    if (!p) return '';
    try { return stableStringify({ state: p.state || null }); } catch (e) { return ''; }
  }

  function readBase() {
    var b = readJSON(BASE_KEY, null);
    if (!b || typeof b !== 'object') return null;
    return (b.state && typeof b.state === 'object') ? b.state : null;
  }

  function setBase(p) {
    if (!p) return;
    writeJSON(BASE_KEY, { state: p.state || null });
  }

  function fetchRemote() {
    var url = BASE + '/rest/v1/' + TABLE + '?id=eq.' + ROW_ID + '&select=payload';
    return fetch(url, { headers: headers(), cache: 'no-store' }).then(function (res) {
      if (!res.ok) throw new Error('http ' + res.status);
      return res.json();
    }).then(function (rows) {
      var row = Array.isArray(rows) ? rows[0] : rows;
      return (row && row.payload) || null;
    });
  }

  function needsPush(merged, remote) {
    return !sameValue(merged || null, (remote && remote.state) || null);
  }

  /* 받은(합친) 기록을 이 기기에 씁니다. 돌려주는 값: 화면을 다시 그려야 하는지 */
  function applyMerged(merged) {
    var changed = false;
    applying = true;
    try {
      if (merged && window.Store && typeof window.Store.applyMerged === 'function') {
        changed = window.Store.applyMerged(merged).changed;
      }
    } catch (e) {
      /* 한 부분이 깨져도 나머지는 반영합니다 */
    } finally {
      applying = false;
    }
    if (changed) suppressUntil = Date.now() + 3000;
    return changed;
  }

  /* 올리기 전에 서버 기록과 먼저 합칩니다 (읽고 → 합치고 → 올리기).
     이 기기 기록을 그대로 올리면, 잠깐 다른 기기 기록을 못 받은 사이
     그 기기에서 체크한 것이 지워집니다. */
  function pushOnce(attempt) {
    setStatus('syncing');
    return fetchRemote().then(function (remote) {
      if (remote && remote.updatedAt) {
        var merged = mergeState(snapshot().state, readBase(), remote.state || null);
        applyMerged(merged);
        lastRemoteFp = fingerprint(remote);
        setBase(remote);                 /* 서버가 지금 가진 내용 */
        if (!needsPush(merged, remote)) {
          setMeta({ updatedAt: remote.updatedAt, deviceId: remote.deviceId });
          setStatus('ok');
          return true;
        }
      }
      var payload = snapshot();
      var fp = fingerprint(payload);
      setMeta({ updatedAt: payload.updatedAt, deviceId: payload.deviceId });
      return fetch(BASE + '/rest/v1/' + TABLE, {
        method: 'POST',
        headers: headers({
          'Content-Type': 'application/json',
          'Prefer': 'resolution=merge-duplicates,return=minimal'
        }),
        body: JSON.stringify([{ id: ROW_ID, payload: payload }])
      }).then(function (res) {
        if (!res.ok) throw new Error('http ' + res.status);
        lastRemoteFp = fp;
        setBase(payload);          /* 이제 서버는 이 내용과 같습니다 */
        /* 확인 — 올린 사이에 다른 기기가 덮어섰다면 그 기록과 다시 합쳐 되살립니다 */
        if (attempt >= 2) { setStatus('ok'); return true; }
        return fetchRemote().then(function (now) {
          if (now && now.updatedAt && fingerprint(now) !== fp) {
            return pushOnce(attempt + 1);
          }
          setStatus('ok');
          return true;
        });
      });
    }).catch(function () {
      setStatus('error');
      return false;
    });
  }

  function push() {
    if (pushing) { pushAgain = true; return pushing; }
    if (lastRemoteFp && fingerprint(snapshot()) === lastRemoteFp) {
      setStatus('ok');
      return Promise.resolve(true);
    }
    pushing = pushOnce(0).then(function (ok) {
      pushing = null;
      if (pushAgain) {
        pushAgain = false;
        if (ok) push();
      }
      return ok;
    });
    return pushing;
  }

  /* 한 번 맞추기 — 서버 기록과 이 기기 기록을 항목별로 합칩니다 */
  function runSync() {
    setStatus('syncing');
    return fetchRemote().then(function (remote) {
      if (!remote || !remote.updatedAt) {
        ready = true;
        return push();               /* 서버에 아직 기록이 없으면 이 기기 기록을 올립니다 */
      }

      lastRemoteFp = fingerprint(remote);
      var mine = meta();
      var firstTime = !(numOf(mine.updatedAt) > 0);

      /* 이 기기에서 동기화를 처음 켜는 경우에도 통째로 덮어쓰지 않고
         합칩니다(base 없이) — 이 기기에 이미 적어 둔 기록이 사라지지 않게. */
      var merged = mergeState(localState(), firstTime ? null : readBase(), remote.state || null);
      applyMerged(merged);
      setBase(remote);                 /* 서버가 지금 가진 내용 */
      ready = true;

      if (needsPush(merged, remote)) {
        return push();
      }
      if (firstTime) setMeta({ updatedAt: remote.updatedAt, deviceId: remote.deviceId });
      setStatus('ok');
      return true;
    });
  }

  function syncOnce() {
    if (syncing) { syncAgain = true; return syncing; }
    syncing = runSync().catch(function () {
      setStatus('error');
      ready = true;
      return false;
    }).then(function (res) {
      syncing = null;
      if (syncAgain) {
        syncAgain = false;
        syncOnce();
      }
      return res;
    });
    return syncing;
  }

  function scheduleFetch(delay) {
    if (fetchTimer) return;
    fetchTimer = setTimeout(function () {
      fetchTimer = null;
      syncOnce();
    }, delay || 300);
  }

  /* ---------------- 실시간 (WebSocket) ---------------- */
  function wsSend(msg) {
    if (!ws || ws.readyState !== 1) return;
    try { ws.send(JSON.stringify(msg)); } catch (e) { /* noop */ }
  }

  function stopRealtime() {
    if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; }
    if (ws) {
      try { ws.onclose = null; ws.close(); } catch (e) { /* noop */ }
      ws = null;
    }
  }

  function scheduleReconnect() {
    if (wsTimer) return;
    wsTimer = setTimeout(function () {
      wsTimer = null;
      connectRealtime();
    }, wsRetry);
    wsRetry = Math.min(WS_RETRY_MAX, wsRetry * 2);
  }

  function connectRealtime() {
    if (!('WebSocket' in window)) return;
    if (document.hidden) return;           /* 화면이 꺼져 있으면 10초 확인에 맡깁니다 */
    stopRealtime();

    var url = BASE.replace('https://', 'wss://') +
      '/realtime/v1/websocket?apikey=' + encodeURIComponent(API_KEY) + '&vsn=1.0.0';
    try { ws = new WebSocket(url); } catch (e) { scheduleReconnect(); return; }

    ws.onopen = function () {
      wsRetry = 2000;
      wsSend({
        topic: 'realtime:public:' + TABLE,
        event: 'phx_join',
        payload: {
          config: {
            broadcast: { self: false },
            presence: { key: '' },
            postgres_changes: [{ event: '*', schema: 'public', table: TABLE }]
          }
        },
        ref: String(++wsRef)
      });
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      heartbeatTimer = setInterval(function () {
        wsSend({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++wsRef) });
      }, 25000);
    };

    ws.onmessage = function (ev) {
      var msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (!msg || !msg.event) return;
      if (msg.event === 'postgres_changes') {
        var rec = msg.payload && (msg.payload.record || msg.payload.new);
        if (rec && rec.id != null && Number(rec.id) !== ROW_ID) return;   /* 찌니(1) 행은 무시 */
        scheduleFetch(250);     /* 값은 REST 로 다시 읽어 정확히 맞춥니다 */
      }
    };

    ws.onclose = function () {
      if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; }
      ws = null;
      scheduleReconnect();
    };

    ws.onerror = function () {
      try { if (ws) ws.close(); } catch (e) { /* noop */ }
    };
  }

  /* ---------------- 안전망 (10초 확인) ---------------- */
  function startPolling() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(function () {
      if (document.hidden) return;
      syncOnce();
    }, POLL_MS);
  }

  /* ---------------- 로컬 변경 알림 ---------------- */
  function touch() {
    if (applying) return;
    if (!ready) return;                 /* 첫 동기화가 끝나기 전에는 이 기기 시각을 쓰지 않습니다 */
    var wait = 0;
    if (Date.now() < suppressUntil) wait = (suppressUntil - Date.now()) + 20;
    if (!wait) {
      var m = meta();
      m.updatedAt = Date.now();
      m.deviceId = deviceId();
      setMeta(m);
      setStatus('syncing');
    }
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(function () {
      pushTimer = null;
      push();
    }, wait || PUSH_DELAY);
  }

  /** Store.save() 를 감싸 이 기기에서 바뀐 것을 알아챕니다 */
  function hookStore() {
    if (!window.Store || typeof window.Store.save !== 'function') return;
    if (window.Store.__naneunSyncHooked) return;
    var original = window.Store.save;
    window.Store.save = function () {
      var out = original.apply(this, arguments);
      try { touch(); } catch (e) { /* noop */ }
      return out;
    };
    window.Store.__naneunSyncHooked = true;
  }

  /* ---------------- 상태 표시 (설정 화면) ---------------- */
  var LABEL = {
    idle: '동기화 준비 중',
    syncing: '동기화 중…',
    ok: '동기화됨',
    error: '연결 안 됨 · 다시 시도할게요'
  };

  function setStatus(next) {
    status = next;
    var text = document.getElementById('sync-status-text');
    var box = document.getElementById('sync-status');
    if (box) {
      box.hidden = false;
      box.setAttribute('data-status', next);
    }
    if (text) text.textContent = LABEL[next] || LABEL.idle;
  }

  /* ---------------- 시작 ---------------- */
  function init() {
    setStatus('syncing');
    deviceId();
    hookStore();

    syncOnce().then(function () {
      ready = true;
      connectRealtime();
      startPolling();
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        stopRealtime();
      } else {
        syncOnce();
        connectRealtime();
      }
    });

    window.addEventListener('focus', function () { syncOnce(); });
    window.addEventListener('online', function () {
      syncOnce();
      connectRealtime();
    });
    window.addEventListener('offline', function () { setStatus('error'); });
    window.addEventListener('pagehide', function () { stopRealtime(); });
  }

  window.NaneunSync = {
    init: init,
    touch: touch,
    syncNow: function () { return syncOnce(); },
    pushNow: push,
    deviceId: deviceId,
    status: function () { return status; },
    rowId: ROW_ID,
    /* 점검용 — 쓰기 없음 */
    base: function () { return readBase(); },
    preview: function (local, remote) { return mergeState(local || localState(), readBase(), remote); }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* 저장소가 준비된 다음에 시작합니다 (앱이 기기 기록을 먼저 읽어요) */
  function boot() {
    var tries = 0;
    (function waitStore() {
      var readyStore = window.Store && typeof window.Store.get === 'function' && window.Store.get();
      if (readyStore || tries >= 40) { init(); return; }
      tries++;
      setTimeout(waitStore, 100);
    })();
  }
})();
