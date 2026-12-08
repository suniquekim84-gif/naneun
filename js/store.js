/* 나은찡 대시보드 — 데이터 저장소
   ------------------------------------------------------------------
   모든 기록은 이 기기의 localStorage 한 곳에만 저장합니다.
   화면 코드는 Store.get()/Store.save() 만 쓰고, 저장 위치를 바꾸고 싶을 때
   (예: 나중에 Supabase 동기화) 이 파일만 고치면 되도록 모았습니다.
   ------------------------------------------------------------------ */
(function () {
  'use strict';

  var KEY = 'naneun.state.v1';
  var VERSION = 1;

  /* ---------- 날짜 도우미 (다른 화면에서도 같이 씁니다) ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function dateKey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function parseKey(key) {
    var p = String(key).split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }

  function shiftKey(key, days) {
    var d = parseKey(key);
    d.setDate(d.getDate() + days);
    return dateKey(d);
  }

  function daysBetween(fromKey, toKey) {
    var a = parseKey(fromKey), b = parseKey(toKey);
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }

  function uid(prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  /* ---------- 기본값 ---------- */
  function weekItem(id, title, start, end, kind) {
    return { id: id, title: title, start: start, end: end || '', kind: kind || 'etc' };
  }

  function defaultWeek() {
    return {
      1: [weekItem('mon-1', '하교', '15:25', '', 'school'), weekItem('mon-2', '수학 학원', '17:00', '19:00', 'academy')],
      2: [weekItem('tue-1', '하교', '16:20', '', 'school'), weekItem('tue-2', '영어 학원', '17:15', '19:35', 'academy'), weekItem('tue-3', '댄스', '20:00', '20:50', 'dance')],
      3: [weekItem('wed-1', '하교', '15:25', '', 'school'), weekItem('wed-2', '수학 학원', '17:00', '19:00', 'academy')],
      4: [weekItem('thu-1', '하교', '16:20', '', 'school'), weekItem('thu-2', '영어 학원', '17:15', '19:35', 'academy'), weekItem('thu-3', '댄스', '20:00', '20:50', 'dance')],
      5: [weekItem('fri-1', '하교', '15:25', '', 'school'), weekItem('fri-2', '수학 학원', '17:00', '19:00', 'academy')],
      6: [],
      0: []
    };
  }

  function subject(id, name, range, parts) {
    return {
      id: id,
      name: name,
      range: range,
      parts: parts.map(function (label, i) {
        return { id: id + '-p' + (i + 1), label: label };
      })
    };
  }

  /* ---------- 출제 범위 글자 다루기 (시험 범위를 앱에서 직접 고칠 때) ---------- */
  /** "교과서 100~155 · 178~193쪽" → [{from:100,to:155},{from:178,to:193}]
      괄호 안((3~4단원) 같은) 숫자는 쪽수로 보지 않습니다. */
  function parseRange(text) {
    var raw = String(text == null ? '' : text).replace(/\([^)]*\)/g, ' ');
    var segs = [];
    raw.split(/[,/·ㆍ、|]/).forEach(function (piece) {
      var m = piece.match(/(\d+)\s*[~\-–]\s*(\d+)/);
      if (m) {
        var a = Number(m[1]), b = Number(m[2]);
        if (a > b) { var t = a; a = b; b = t; }
        if (a > 0 && b > 0) segs.push({ from: a, to: b });
        return;
      }
      var one = piece.match(/(\d+)\s*쪽/);
      if (one && Number(one[1]) > 0) segs.push({ from: Number(one[1]), to: Number(one[1]) });
    });
    return segs;
  }

  /** 구간을 20쪽 안팎으로 나눠 체크 구간(parts)을 만듭니다. */
  function buildParts(id, segs) {
    var out = [];
    (segs || []).forEach(function (seg) {
      var pages = seg.to - seg.from + 1;
      var n = Math.max(1, Math.min(8, Math.round(pages / 20)));
      var base = Math.floor(pages / n), rem = pages % n;
      var from = seg.from;
      for (var i = 0; i < n; i++) {
        var size = base + (i < rem ? 1 : 0);
        var to = from + size - 1;
        out.push({ id: id + '-p' + (out.length + 1), label: from + '~' + to + '쪽' });
        from = to + 1;
      }
    });
    return out;
  }

  /** 과목 하나 만들기 (범위 글자에서 체크 구간을 자동으로) */
  function makeSubject(id, name, rangeText) {
    return { id: id, name: name, range: rangeText, parts: buildParts(id, parseRange(rangeText)) };
  }

  function defaultExamPrep() {
    return {
      title: '2026 2학기 기말',
      school: '방교중 1학년',
      startDate: '2026-12-15',
      endDate: '2026-12-17',
      days: [
        {
          date: '2026-12-15',
          label: '12/15 (화)',
          note: '1교시 자치·자습 09:10~09:55',
          slots: [
            { subject: '사회', start: '10:05', end: '11:00' },
            { subject: '국어', start: '11:10', end: '12:05' }
          ]
        },
        {
          date: '2026-12-16',
          label: '12/16 (수)',
          note: '1교시 자치·자습 09:10~09:55',
          slots: [
            { subject: '과학', start: '10:05', end: '11:00' },
            { subject: '영어', start: '11:10', end: '12:05' }
          ]
        },
        {
          date: '2026-12-17',
          label: '12/17 (목)',
          note: '1교시 자치·자습 09:10~09:55',
          slots: [
            { subject: '도덕', start: '10:05', end: '11:00' },
            { subject: '수학', start: '11:10', end: '12:05' }
          ]
        }
      ],
      subjects: [
        subject('korean', '국어', '교과서 88~191쪽 (3~4단원)', ['88~115쪽', '116~143쪽', '144~167쪽', '168~191쪽']),
        subject('social', '사회', '교과서 164~237쪽', ['164~180쪽', '181~200쪽', '201~220쪽', '221~237쪽']),
        subject('science', '과학', '교과서 156~193 · 244~261쪽', ['156~172쪽', '173~193쪽', '244~252쪽', '253~261쪽']),
        subject('english', '영어', '교과서 110~143쪽', ['110~120쪽', '121~131쪽', '132~143쪽']),
        subject('ethics', '도덕', '교과서 100~155 · 178~193쪽', ['100~119쪽', '120~139쪽', '140~155쪽', '178~193쪽']),
        subject('math', '수학', '교과서 194~271 · 278~280쪽', ['194~213쪽', '214~233쪽', '234~253쪽', '254~271쪽', '278~280쪽'])
      ]
    };
  }

  function examSubject(name, score, avg, grade, rank) {
    return {
      /* 과목 id 는 이름으로 고정 — 기기가 달라도 같은 과목으로 합칩니다 */
      id: 'sub-' + name.replace(/[^가-힣a-z0-9]/gi, ''),
      name: name, score: score || '', avg: avg || '', grade: grade || '', rank: rank || ''
    };
  }

  /* 2026 2학기 중간고사 — 실제 점수는 공개 코드에 두지 않고 동기화 기록(Supabase)에서 받습니다 */
  function defaultExam() {
    return {
      id: 'exam-2026-2-mid',
      name: '2026 2학기 중간고사',
      date: '',
      type: 'midterm',
      subjects: [
        examSubject('국어'),
        examSubject('수학'),
        examSubject('영어'),
        examSubject('사회'),
        examSubject('도덕'),
        examSubject('과학')
      ]
    };
  }

  /* 2학기 과목별 평가 반영 비율 (학교 평가계획) */
  function defaultEvalPlan() {
    return [
      { name: '국어', mid: 30, final: 30, perf: 40, aCut: 90 },
      { name: '사회', mid: 0, final: 50, perf: 50, aCut: 90 },
      { name: '도덕', mid: 0, final: 50, perf: 50, aCut: 90 },
      { name: '수학', mid: 30, final: 30, perf: 40, aCut: 90 },
      { name: '과학', mid: 0, final: 50, perf: 50, aCut: 90 },
      { name: '기술·가정', mid: 0, final: 0, perf: 100, aCut: 90 },
      { name: '정보', mid: 0, final: 0, perf: 100, aCut: 90 },
      { name: '체육', mid: 0, final: 0, perf: 100, aCut: 80 },
      { name: '음악', mid: 0, final: 0, perf: 100, aCut: 80 },
      { name: '미술', mid: 0, final: 0, perf: 100, aCut: 80 },
      { name: '영어', mid: 30, final: 30, perf: 40, aCut: 90 }
    ];
  }

  /* 1학년 시간표 (반 번호는 넣지 않습니다) */
  function period(subject, room) {
    return { subject: subject, room: room || '' };
  }

  function defaultSchool() {
    return {
      grade: '1학년',
      periods: ['09:00', '10:05', '11:00', '11:55', '13:45', '14:40', '15:35'],
      days: {
        1: [period('체육'), period('국어'), period('기가'), period('도덕'), period('수학'), period('음악', '음악실2 502')],
        2: [period('영어'), period('미술'), period('국어'), period('과학'), period('사회'), period('수학'), period('진로')],
        3: [period('체육'), period('미술'), period('수학'), period('음악', '음악실2 502'), period('영어'), period('과학')],
        4: [period('기가'), period('도덕'), period('영어'), period('국어'), period('정보', '스마트실 401'), period('사회'), period('체육')],
        5: [period('국어'), period('수학'), period('과학'), period('사회'), period('스포츠1'), period('정보', '스마트실 401')],
        6: [],
        0: []
      }
    };
  }

  function defaults() {
    return {
      version: VERSION,
      createdAt: new Date().toISOString(),
      week: defaultWeek(),
      breaks: [
        { id: 'dance-break-2026-12', kind: 'dance', title: '댄스', from: '2026-12-08', to: '2026-12-17', label: '기말 휴강' }
      ],
      examPrep: defaultExamPrep(),
      examChecks: {},
      studyPlan: [
        { from: '2026-12-08', to: '2026-12-10', subjects: ['사회', '국어'] },
        { from: '2026-12-11', to: '2026-12-13', subjects: ['과학', '영어', '도덕'] },
        { from: '2026-12-14', to: '2026-12-14', subjects: ['도덕', '수학'], review: true }
      ],
      studyDone: {},
      exams: [defaultExam()],
      selectedExamId: 'exam-2026-2-mid',
      evalPlan: defaultEvalPlan(),
      evalInputs: {},
      todos: {},
      performance: [],
      mistakes: [],
      school: defaultSchool()
    };
  }

  /* ---------- 불러오기·저장 ---------- */
  /** 시험 정보는 그대로 두고, 칸이 빠진 과목·구간만 채워 넣습니다 (기록은 지우지 않습니다) */
  function normalizeExamPrep(ep, baseEp) {
    var src = (ep && typeof ep === 'object') ? ep : {};
    var b = baseEp || {};
    var out = {};
    Object.keys(src).forEach(function (k) { out[k] = src[k]; });
    ['title', 'school', 'startDate', 'endDate'].forEach(function (k) {
      if (!out[k]) out[k] = b[k];
    });
    if (!Array.isArray(out.days)) out.days = b.days || [];
    var list = Array.isArray(out.subjects) ? out.subjects : (b.subjects || []);
    out.subjects = list.map(function (s, i) {
      if (!s || typeof s !== 'object') return null;
      var id = s.id || ('subject-' + i + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5));
      var name = typeof s.name === 'string' && s.name ? s.name : '과목' + (i + 1);
      var range = typeof s.range === 'string' ? s.range : '';
      var parts = Array.isArray(s.parts) ? s.parts.filter(function (p) { return p && p.id && p.label; }) : [];
      if (!parts.length) parts = buildParts(id, parseRange(range));
      return { id: id, name: name, range: range, parts: parts };
    }).filter(Boolean);
    return out;
  }

  /** 공부 계획 — 날짜와 과목 이름, 그리고 그날 직접 정한 분량(custom)만 남깁니다 */
  function normalizeStudyPlan(list, baseList) {
    if (!Array.isArray(list)) return baseList || [];
    return list.map(function (w) {
      if (!w || typeof w !== 'object' || !w.from) return null;
      var out = {
        from: String(w.from),
        to: String(w.to || w.from),
        subjects: Array.isArray(w.subjects) ? w.subjects.filter(function (n) { return typeof n === 'string' && n; }) : []
      };
      if (w.review) out.review = true;
      if (w.custom && typeof w.custom === 'object') {
        var custom = {};
        Object.keys(w.custom).forEach(function (k) {
          var day = w.custom[k];
          if (!day || !Array.isArray(day.subjects)) return;
          var subs = day.subjects.map(function (c) {
            if (!c || !c.subject) return null;
            var from = Number(c.from), to = Number(c.to);
            if (!(from > 0) || !(to >= from)) return null;
            return { subject: String(c.subject), from: Math.round(from), to: Math.round(to) };
          }).filter(Boolean);
          custom[k] = { subjects: subs };
        });
        out.custom = custom;
      }
      return out;
    }).filter(Boolean);
  }

  function mergeDefaults(saved) {
    var base = defaults();
    if (!saved || typeof saved !== 'object') return base;
    var merged = base;
    Object.keys(saved).forEach(function (k) { merged[k] = saved[k]; });
    // 오래된 저장본에 빠진 칸은 기본값으로 채웁니다.
    if (!merged.week || typeof merged.week !== 'object') merged.week = base.week;
    if (!Array.isArray(merged.breaks)) merged.breaks = base.breaks;
    merged.examPrep = normalizeExamPrep(merged.examPrep, base.examPrep);
    if (!merged.examPrep.subjects.length) merged.examPrep = base.examPrep;
    if (!merged.examChecks || typeof merged.examChecks !== 'object') merged.examChecks = {};
    if (!Array.isArray(merged.exams) || !merged.exams.length) {
      merged.exams = base.exams;
      merged.selectedExamId = base.selectedExamId;
    }
    if (!merged.evalPlan || !Array.isArray(merged.evalPlan) || !merged.evalPlan.length) merged.evalPlan = base.evalPlan;
    if (!merged.evalInputs || typeof merged.evalInputs !== 'object') merged.evalInputs = {};
    merged.studyPlan = normalizeStudyPlan(merged.studyPlan, base.studyPlan);
    if (!merged.studyDone || typeof merged.studyDone !== 'object') merged.studyDone = {};
    if (!Array.isArray(merged.performance)) merged.performance = [];
    if (!Array.isArray(merged.mistakes)) merged.mistakes = [];
    if (!merged.todos || typeof merged.todos !== 'object') merged.todos = {};
    if (!merged.school || !merged.school.days) merged.school = base.school;
    if (!merged.selectedExamId || !merged.exams.some(function (e) { return e.id === merged.selectedExamId; })) {
      merged.selectedExamId = merged.exams[0].id;
    }
    return merged;
  }

  function read() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return defaults();
      return mergeDefaults(JSON.parse(raw));
    } catch (e) {
      return defaults();
    }
  }

  var state = read();

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      if (window.console) console.warn('저장하지 못했어요', e);
    }
    if (window.NaneunApp && window.NaneunApp.onStoreChange) window.NaneunApp.onStoreChange();
  }

  function reset() {
    state = defaults();
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
    if (window.NaneunApp && window.NaneunApp.onStoreChange) window.NaneunApp.onStoreChange(true);
  }

  /* ---------- 동기화(sync.js)에서 쓰는 도우미 ---------- */
  /** 키 순서와 상관없이 같은 내용인지 비교할 수 있게 문자열로 만듭니다 */
  function stableStringify(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
    return '{' + Object.keys(v).sort().map(function (k) {
      return JSON.stringify(k) + ':' + stableStringify(v[k]);
    }).join(',') + '}';
  }

  function sameValue(a, b) { return stableStringify(a) === stableStringify(b); }

  /** 다른 기기와 합친 기록을 그대로 이 기기 기록으로 씁니다. { state, changed } 를 돌려줍니다. */
  function applyMerged(incoming) {
    if (!incoming || typeof incoming !== 'object') return { state: state, changed: false };
    var next = mergeDefaults(incoming);
    if (sameValue(next, state)) return { state: state, changed: false };
    state = next;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 용량 초과 등 */ }
    notify();
    return { state: state, changed: true };
  }

  /** 화면 다시 그리기 */
  function notify() {
    if (window.NaneunApp && window.NaneunApp.onStoreChange) window.NaneunApp.onStoreChange(true);
  }

  /* ---------- 스케줄 계산 ---------- */
  function isBreakItem(item, key) {
    if (!item || !key) return null;
    return (state.breaks || []).filter(function (b) {
      return b.kind === item.kind && key >= b.from && key <= b.to;
    })[0] || null;
  }

  /** 그 날의 일정 (주간 스케줄 + 시험 시간표), 시작 시각 순 */
  function dayItems(key) {
    var idx = parseKey(key).getDay();
    var list = (state.week[idx] || []).map(function (it) {
      var copy = {
        id: it.id, title: it.title, start: it.start, end: it.end, kind: it.kind,
        breakInfo: null
      };
      var b = isBreakItem(it, key);
      if (b) { copy.breakInfo = b; copy.end = ''; }
      return copy;
    });

    var prep = state.examPrep;
    if (prep) {
      var day = (prep.days || []).filter(function (d) { return d.date === key; })[0];
      if (day) {
        day.slots.forEach(function (s, i) {
          list.push({
            id: 'exam-' + key + '-' + i,
            title: s.subject + ' 시험',
            start: s.start,
            end: s.end,
            kind: 'exam',
            breakInfo: null
          });
        });
      }
    }

    list.sort(function (a, b) { return a.start < b.start ? -1 : a.start > b.start ? 1 : 0; });
    return list;
  }

  /** 그 날의 학교 시간표 (교시별) */
  function schoolDay(key) {
    var idx = parseKey(key).getDay();
    var school = state.school || {};
    return {
      grade: school.grade || '1학년',
      periods: school.periods || [],
      subjects: (school.days && school.days[idx]) || []
    };
  }

  /** 과목평균·내 점수를 계산하기 쉽게 숫자로 */
  function num(v) {
    if (v === '' || v == null) return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }

  /** "164~180쪽" 같은 범위 글자에서 시작·끝 쪽수 */
  function parsePages(label) {
    var m = String(label || '').match(/(\d+)\s*[~\-–]\s*(\d+)/);
    return m ? { from: Number(m[1]), to: Number(m[2]) } : null;
  }

  function subjectTotalPages(sub) {
    return (sub.parts || []).reduce(function (acc, p) {
      var span = parsePages(p.label);
      return acc + (span ? span.to - span.from + 1 : 0);
    }, 0);
  }

  /** 그 날의 공부 기록 { subjects: [...], review: true } — 예전 배열 저장본도 읽습니다 */
  function doneRanges(key) {
    var rec = (state.studyDone || {})[key];
    if (!rec) return [];
    return Array.isArray(rec) ? rec : (rec.subjects || []);
  }

  function doneReview(key) {
    var rec = (state.studyDone || {})[key];
    return !!(rec && !Array.isArray(rec) && rec.review);
  }

  /** 범위 체크 + 오늘의 공부 기록으로 이미 끝낸 쪽수 모음 */
  function coverageFor(sub) {
    var covered = {};
    (sub.parts || []).forEach(function (p) {
      if (state.examChecks && state.examChecks[p.id]) {
        var span = parsePages(p.label);
        if (span) for (var i = span.from; i <= span.to; i++) covered[i] = true;
      }
    });
    Object.keys(state.studyDone || {}).forEach(function (key) {
      doneRanges(key).forEach(function (r) {
        if (r && r.subject === sub.name && r.from && r.to) {
          for (var i = r.from; i <= r.to; i++) covered[i] = true;
        }
      });
    });
    return covered;
  }

  function subjectProgress(sub) {
    var total = subjectTotalPages(sub);
    var covered = coverageFor(sub);
    var done = 0;
    (sub.parts || []).forEach(function (p) {
      var span = parsePages(p.label);
      if (!span) return;
      for (var i = span.from; i <= span.to; i++) if (covered[i]) done++;
    });
    done = Math.min(done, total);
    return { total: total, done: done, pct: total ? Math.round((done / total) * 100) : 0, covered: covered };
  }

  /** 기말 대비 전체 진도 (쪽수 기준, 한 가지 숫자) */
  function prepStats() {
    var total = 0, done = 0;
    (state.examPrep.subjects || []).forEach(function (sub) {
      var p = subjectProgress(sub);
      total += p.total;
      done += p.done;
    });
    return { total: total, done: done, pct: total ? Math.round((done / total) * 100) : 0 };
  }

  /** 아직 안 한 쪽부터 count쪽까지 (과목 범위 순서대로) */
  function remainingRange(sub, count) {
    var covered = coverageFor(sub);
    var pages = [];
    (sub.parts || []).forEach(function (p) {
      var span = parsePages(p.label);
      if (span) for (var i = span.from; i <= span.to; i++) pages.push(i);
    });
    pages.sort(function (a, b) { return a - b; });
    var from = null, to = null, taken = 0;
    for (var i = 0; i < pages.length; i++) {
      if (covered[pages[i]]) continue;
      if (from == null) from = pages[i];
      to = pages[i];
      taken++;
      if (taken >= count) break;
    }
    return from == null ? null : { from: from, to: to, count: taken };
  }

  function studyWindow(key) {
    return (state.studyPlan || []).filter(function (w) {
      return key >= w.from && key <= w.to;
    })[0] || null;
  }

  /** 이름으로 시험 과목 찾기 */
  function findExamSubject(name) {
    return ((state.examPrep && state.examPrep.subjects) || []).filter(function (s) { return s.name === name; })[0] || null;
  }

  /** 공부 계획에 직접 정해 둔 그날 분량 { subjects: [{subject, from, to}] } — 없으면 null */
  function planCustom(win, key) {
    if (!win || !win.custom || typeof win.custom !== 'object') return null;
    var day = win.custom[key];
    if (!day || !Array.isArray(day.subjects)) return null;
    return day;
  }

  /** 그 날 배정된 과목과 분량 — 직접 정한 분량이 있으면 그것을 먼저 씁니다 */
  function studyAssignment(key) {
    var win = studyWindow(key);
    if (!win) return null;
    var daysLeft = Math.max(1, daysBetween(key, win.to) + 1);

    var manual = planCustom(win, key);
    if (manual) {
      var manualItems = manual.subjects.map(function (c) {
        var name = c.subject;
        var saved = doneRanges(key).filter(function (r) { return r.subject === name; })[0];
        if (saved) return { subject: name, range: saved, done: true, complete: false, manual: true };
        var from = Number(c.from), to = Number(c.to);
        if (!(from > 0) || !(to >= from)) return null;
        return { subject: name, range: { from: from, to: to, count: to - from + 1 }, done: false, complete: false, manual: true };
      }).filter(Boolean);
      return { window: win, daysLeft: daysLeft, items: manualItems, review: !!win.review, manual: true };
    }

    var items = win.subjects.map(function (name) {
      var sub = (state.examPrep.subjects || []).filter(function (s) { return s.name === name; })[0];
      if (!sub) return null;
      var saved = doneRanges(key).filter(function (r) { return r.subject === name; })[0];
      if (saved) {
        return { subject: name, range: saved, done: true, complete: false };
      }
      var prog = subjectProgress(sub);
      var remaining = prog.total - prog.done;
      if (remaining <= 0) return { subject: name, range: null, done: true, complete: true };
      var share = Math.max(1, Math.ceil(remaining / daysLeft));
      return { subject: name, range: remainingRange(sub, share), done: false, complete: false };
    }).filter(Boolean);
    return { window: win, daysLeft: daysLeft, items: items, review: !!win.review };
  }

  window.Store = {
    KEY: KEY,
    get: function () { return state; },
    save: save,
    reset: reset,
    applyMerged: applyMerged,
    notify: notify,
    sameValue: sameValue,
    uid: uid,
    dayItems: dayItems,
    isBreakItem: isBreakItem,
    schoolDay: schoolDay,
    num: num,
    parsePages: parsePages,
    subjectProgress: subjectProgress,
    prepStats: prepStats,
    remainingRange: remainingRange,
    studyWindow: studyWindow,
    studyAssignment: studyAssignment,
    findExamSubject: findExamSubject,
    planCustom: planCustom,
    parseRange: parseRange,
    buildParts: buildParts,
    makeSubject: makeSubject,
    doneRanges: doneRanges,
    doneReview: doneReview,
    coverageFor: coverageFor,
    dateKey: dateKey,
    parseKey: parseKey,
    shiftKey: shiftKey,
    daysBetween: daysBetween,
    defaults: defaults,
    exportJSON: function () {
      var copy = JSON.parse(JSON.stringify(state));
      return { app: 'naneun-dashboard', exportedAt: new Date().toISOString(), state: copy };
    },
    importJSON: function (data) {
      var incoming = data && data.state ? data.state : data;
      if (!incoming || typeof incoming !== 'object') throw new Error('형식이 맞지 않아요');
      if (!incoming.week && !incoming.examPrep && !incoming.exams) throw new Error('나은찡 대시보드 데이터가 아니에요');
      state = mergeDefaults(incoming);
      save();
      return state;
    }
  };
})();
