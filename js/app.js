/* 나은찡 대시보드 — 화면
   ------------------------------------------------------------------
   store.js 의 데이터를 읽어 화면을 그리고, 누른 것을 다시 저장합니다.
   ------------------------------------------------------------------ */
(function () {
  'use strict';

  var S = window.Store;
  var L = window.NaneunLock;

  var DAY_KOR = ['일', '월', '화', '수', '목', '금', '토'];
  var activeTab = 'today';
  var evalOpen = true;    /* 평가계획·환산 점수는 처음부터 펼쳐서 보여 줍니다 */
  var ttDay = null;
  var ttWeekOpen = false;
  var toastTimer = null;
  var examEdit = null;    /* { mode: 'edit' | 'new', id, name, range } */

  function $(id) { return document.getElementById(id); }
  function state() { return S.get(); }
  function esc(text) {
    return String(text == null ? '' : text).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function todayKey() { return S.dateKey(new Date()); }
  function nowMin() { var n = new Date(); return n.getHours() * 60 + n.getMinutes(); }
  function toMin(t) { var p = String(t || '0:0').split(':'); return Number(p[0]) * 60 + Number(p[1]); }
  function fmtLeft(min) {
    if (min < 1) return '곧 시작';
    var h = Math.floor(min / 60), m = min % 60;
    if (h && m) return h + '시간 ' + m + '분';
    if (h) return h + '시간';
    return m + '분';
  }
  function fmtDate(key) {
    var d = S.parseKey(key);
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + DAY_KOR[d.getDay()] + ')';
  }
  function fmtDateLong(key) {
    var d = S.parseKey(key);
    return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + DAY_KOR[d.getDay()] + '요일';
  }
  function fmtRange(from, to) {
    var a = S.parseKey(from), b = S.parseKey(to);
    return (a.getMonth() + 1) + '월 ' + a.getDate() + '일(' + DAY_KOR[a.getDay()] + ') ~ ' +
      (b.getMonth() + 1) + '월 ' + b.getDate() + '일(' + DAY_KOR[b.getDay()] + ')';
  }

  /** 화면을 다시 그린 뒤 그 입력칸으로 커서를 옮깁니다 */
  function focusSoon(selector) {
    setTimeout(function () {
      var node = document.querySelector(selector);
      if (node && node.focus) node.focus();
    }, 40);
  }

  function toast(text) {
    var node = $('toast');
    if (!node) return;
    node.textContent = text;
    node.hidden = false;
    void node.offsetWidth;
    node.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      node.classList.remove('show');
      setTimeout(function () { node.hidden = true; }, 220);
    }, 2200);
  }

  /* =========================================================
     기말 D-day / 준비 진도
     ========================================================= */
  function examState() {
    var prep = state().examPrep;
    var today = todayKey();
    var start = prep.startDate, end = prep.endDate;
    var info = { prep: prep, today: today, phase: 'before', label: '', title: '', dayNum: 0, daysLeft: 0, examDay: null };

    info.daysLeft = S.daysBetween(today, start);

    if (today < start) {
      info.phase = 'before';
      info.label = 'D-' + info.daysLeft;
      info.title = '시험까지 ' + info.daysLeft + '일';
    } else if (today <= end) {
      info.phase = 'during';
      info.dayNum = S.daysBetween(start, today) + 1;
      info.examDay = (prep.days || []).filter(function (d) { return d.date === today; })[0] || null;
      info.label = info.dayNum + '일차';
      info.title = '시험 ' + info.dayNum + '일차';
      if (info.examDay) {
        info.title += ' · ' + info.examDay.slots.map(function (s) { return s.subject; }).join('·');
      }
    } else {
      info.phase = 'after';
      info.label = '완료';
      info.title = '시험이 끝났어요';
    }
    return info;
  }

  /* =========================================================
     오늘
     ========================================================= */
  function nextLine(key, items) {
    var now = nowMin();
    var live = items.filter(function (i) { return !i.breakInfo; });

    var current = live.filter(function (i) { return i.end && now >= toMin(i.start) && now < toMin(i.end); })[0];
    if (current) {
      return '지금 <b>' + esc(current.title) + '</b> 중 · ' + fmtLeft(toMin(current.end) - now) + ' 남았어요';
    }
    var next = live.filter(function (i) { return toMin(i.start) > now; })[0];
    if (next) {
      return '다음은 <b>' + esc(next.title) + '</b> ' + next.start + ' · ' + fmtLeft(toMin(next.start) - now) + ' 남았어요';
    }
    for (var d = 1; d <= 7; d++) {
      var k = S.shiftKey(key, d);
      var list = S.dayItems(k).filter(function (i) { return !i.breakInfo; });
      if (list.length) {
        return '오늘 일정은 끝났어요 · ' + (d === 1 ? '내일' : fmtDate(k)) + ' <b>' + esc(list[0].title) + '</b> ' + list[0].start;
      }
    }
    return '이번 주는 일정이 없어요';
  }

  function renderToday() {
    var key = todayKey();
    var info = examState();
    var items = S.dayItems(key);

    $('header-sub').textContent = fmtDate(key) + ' · ' + (info.phase === 'before' ? '시험 D-' + info.daysLeft : info.title);
    $('hero-kicker').textContent = info.prep.school + ' · ' + info.prep.title;
    $('dd-badge').textContent = info.label;
    $('dd-title').textContent = info.title;
    $('next-line').innerHTML = nextLine(key, items);
    $('hero-date').textContent = fmtDateLong(key);
    $('today-day').textContent = DAY_KOR[S.parseKey(key).getDay()] + '요일';
    $('today-sub').textContent = items.length ? items.length + '개의 일정이 있어요' : '오늘은 일정이 없어요';

    /* 타임라인 */
    var tl = $('timeline');
    tl.innerHTML = '';
    var now = nowMin();
    var liveItems = items.filter(function (i) { return !i.breakInfo; });
    var nextId = '';
    var upcoming = liveItems.filter(function (i) { return toMin(i.start) > now; })[0];
    if (upcoming) nextId = upcoming.id;
    var currentItem = liveItems.filter(function (i) { return i.end && now >= toMin(i.start) && now < toMin(i.end); })[0];

    items.forEach(function (item) {
      var li = document.createElement('li');
      li.className = 'tl-item kind-' + item.kind;
      if (item.breakInfo) li.classList.add('is-break');
      if (currentItem && currentItem.id === item.id) li.classList.add('is-now');
      if (nextId && nextId === item.id) li.classList.add('is-next');

      var badges = '';
      if (item.breakInfo) badges += '<span class="chip-badge">' + esc(item.breakInfo.label || '휴강') + '</span>';
      if (item.kind === 'exam') badges += '<span class="chip-badge exam">시험</span>';
      if (currentItem && currentItem.id === item.id) badges += '<span class="chip-badge now">지금</span>';
      if (nextId === item.id) badges += '<span class="chip-badge next">다음</span>';

      var meta;
      if (item.breakInfo) meta = '시험 대비 휴강 · 다음 일정에서 빼 두었어요';
      else if (item.end) meta = item.start + ' ~ ' + item.end;
      else meta = item.kind === 'school' ? '이 시간에 하교' : item.start;

      li.innerHTML =
        '<span class="tl-time">' + esc(item.start) + '</span>' +
        '<span class="tl-rail"><span class="tl-dot"></span></span>' +
        '<div class="tl-body"><p class="tl-title">' + esc(item.title) + badges + '</p>' +
        '<p class="tl-meta">' + esc(meta) + '</p></div>';
      tl.appendChild(li);
    });

    $('timeline-empty').hidden = items.length > 0;
    var hasBreak = items.some(function (i) { return i.breakInfo; });
    $('break-note').hidden = !hasBreak;
    if (hasBreak) $('break-note').innerHTML = '댄스는 <strong>시험 때문에 12/17(목)까지 휴강</strong>이에요. 12/18부터 다시 정상이에요.';

    /* 오늘 시간표 — 시험일에는 평소 7교시 대신 시험 시간표 */
    var sd = S.schoolDay(key);
    var dowToday = S.parseKey(key).getDay();
    var examTt = examDayRows(key);
    var hasClass = examTt ? examTt.rows.length > 0 : (sd.subjects.length > 0 && dowToday !== 0 && dowToday !== 6);
    if (examTt) {
      $('today-tt-sub').textContent = examWord(examTt) + ' ' + examTt.dayNum + '일차 · ' +
        (examDismiss(examTt) ? examDismiss(examTt) + ' 하교' : examTt.rows.length + '교시');
    } else {
      $('today-tt-sub').textContent = hasClass
        ? sd.grade + ' · ' + DAY_KOR[dowToday] + '요일 · ' + sd.subjects.length + '교시'
        : sd.grade + ' · ' + DAY_KOR[dowToday] + '요일';
    }
    var ttBox = $('today-tt');
    ttBox.innerHTML = '';
    if (examTt) {
      var ecur = currentExamPeriod(key);
      examTt.rows.forEach(function (r) {
        var li = document.createElement('li');
        li.className = 'tt-chip' + (ecur && ecur.no === r.no ? ' is-now' : '') + (ecur && ecur.next === r.no ? ' is-next' : '');
        li.innerHTML = '<span class="ttc-no">' + r.no + '</span><span class="ttc-sub">' + esc(r.subject) + '</span>';
        ttBox.appendChild(li);
      });
    } else if (hasClass) {
      var cur = currentSchoolPeriod(key);
      sd.subjects.forEach(function (p, i) {
        var li = document.createElement('li');
        li.className = 'tt-chip' + (cur && cur.no === i + 1 ? ' is-now' : '') + (cur && cur.next === i + 1 ? ' is-next' : '');
        li.innerHTML = '<span class="ttc-no">' + (i + 1) + '</span><span class="ttc-sub">' + esc(p.subject) + '</span>';
        ttBox.appendChild(li);
      });
    }
    $('today-tt-empty').hidden = hasClass;

    /* 이번 주 */
    var d = S.parseKey(key);
    var dow = (d.getDay() + 6) % 7;
    var monday = S.shiftKey(key, -dow);
    var sunday = S.shiftKey(monday, 6);
    $('week-sub').textContent = (S.parseKey(monday).getMonth() + 1) + '/' + S.parseKey(monday).getDate() + ' ~ ' +
      (S.parseKey(sunday).getMonth() + 1) + '/' + S.parseKey(sunday).getDate();
    var weekHasExam = false;
    var wl = $('week-list');
    wl.innerHTML = '';
    for (var i = 0; i < 7; i++) {
      var k = S.shiftKey(monday, i);
      var its = S.dayItems(k);
      var dd = S.parseKey(k);
      var sum, flag = '';
      if (its.length) {
        sum = its.map(function (x) { return x.title + ' ' + x.start + (x.breakInfo ? ' 휴강' : ''); }).join(' · ');
      } else {
        sum = '일정 없음';
      }
      if (info.prep.days.some(function (x) { return x.date === k; })) {
        flag = '시험 ' + (S.daysBetween(info.prep.startDate, k) + 1) + '일차';
        weekHasExam = true;
      } else if (its.some(function (x) { return x.breakInfo; })) {
        flag = '휴강';
      }
      var row = document.createElement('li');
      row.className = 'week-row' + (k === key ? ' is-today' : '') + (dd.getDay() === 0 ? ' is-sun' : '') + (dd.getDay() === 6 ? ' is-sat' : '');
      row.innerHTML = '<span class="week-day">' + DAY_KOR[dd.getDay()] + '</span>' +
        '<span class="week-sum">' + esc(sum) + '</span>' +
        (flag ? '<span class="week-flag' + (flag === '휴강' ? ' break' : '') + '">' + esc(flag) + '</span>' : '');
      wl.appendChild(row);
    }
    $('week-pill').textContent = weekHasExam ? '시험 주간' : (info.phase === 'before' ? 'D-' + info.daysLeft : '이번 주');
  }

  /* =========================================================
     시험 대비
     ========================================================= */
  function renderExam() {
    var info = examState();
    var prep = info.prep;

    $('exam-kicker').textContent = prep.school + ' · ' + prep.title;
    $('exam-dd').textContent = info.label;
    $('exam-range').textContent = fmtRange(prep.startDate, prep.endDate);
    var subjects = prep.subjects || [];
    $('exam-dday-sub').textContent = subjects.length + '과목 · ' + (prep.days || []).length + '일';
    $('subject-count').textContent = subjects.length + '과목';

    /* 시험 시간표 */
    var days = $('exam-days');
    days.innerHTML = '';
    (prep.days || []).forEach(function (day) {
      var box = document.createElement('div');
      box.className = 'exam-day' + (day.date === info.today ? ' is-today' : '');
      var rows = day.slots.map(function (s, i) {
        return '<div class="exam-slot"><span class="ord">' + (i + 2) + '</span>' +
          '<span class="name">' + esc(s.subject) + '</span>' +
          '<span class="time">' + esc(s.start) + '~' + esc(s.end) + '</span></div>';
      }).join('');
      box.innerHTML = '<div class="exam-day-head"><span class="exam-day-date">' + esc(day.label) + '</span>' +
        '<span class="exam-day-note">' + esc(day.note || '') + '</span></div>' +
        '<div class="exam-slot"><span class="ord">1</span><span class="name">자치 · 자습</span><span class="time">09:10~09:55</span></div>' +
        rows;
      days.appendChild(box);
    });

    /* 과목별 출제 범위 — 체크 없이 한눈에 */
    var wrap = $('exam-subjects');
    wrap.innerHTML = '';
    subjects.forEach(function (sub) {
      var editing = examEdit && examEdit.mode === 'edit' && examEdit.id === sub.id;
      var node = document.createElement('li');
      node.className = 'range-card' + (editing ? ' is-editing' : '');
      if (editing) {
        node.innerHTML = '<div class="range-card-top"><span class="range-card-name">' + esc(sub.name) + '</span></div>' +
          subjectFormHtml(sub);
      } else {
        node.innerHTML = '<div class="range-card-top">' +
            '<span class="range-card-name">' + esc(sub.name) + '</span>' +
            '<span class="subject-tools">' +
              '<button class="mini-btn" type="button" data-action="edit-subject" data-subject="' + esc(sub.id) + '">수정</button>' +
              '<button class="del-btn" type="button" data-action="del-exam-subject" data-subject="' + esc(sub.id) + '" aria-label="과목 삭제">×</button>' +
            '</span>' +
          '</div>' +
          '<p class="range-card-range">' + (sub.range ? esc(sub.range) : '범위 미입력') + '</p>';
      }
      wrap.appendChild(node);
    });

    if (examEdit && examEdit.mode === 'new') {
      var newCard = document.createElement('li');
      newCard.className = 'range-card is-editing';
      newCard.innerHTML = subjectFormHtml(null);
      wrap.appendChild(newCard);
    }

    var addLi = document.createElement('li');
    addLi.className = 'range-add';
    addLi.innerHTML = '<button class="ghost-btn wide" type="button" data-action="add-exam-subject">+ 과목 추가</button>';
    addLi.hidden = !!(examEdit && examEdit.mode === 'new');
    wrap.appendChild(addLi);
  }

  /** 과목 수정·추가 폼 */
  function subjectFormHtml(sub) {
    var isNew = !sub;
    return '<form class="subject-form inline-form" data-form="subject" data-subject="' + esc(isNew ? 'new' : sub.id) + '">' +
      '<label class="field"><span>과목 이름</span>' +
        '<input class="input" name="name" value="' + esc(isNew ? '' : sub.name) + '" maxlength="12" autocomplete="off" placeholder="예: 한문" /></label>' +
      '<label class="field"><span>출제 범위 (쪽수)</span>' +
        '<input class="input" name="range" value="' + esc(isNew ? '' : sub.range) + '" maxlength="60" autocomplete="off" placeholder="100~155 · 178~193" /></label>' +
      '<p class="form-hint">`·`로 나눠 여러 구간을 넣을 수 있어요.</p>' +
      '<div class="form-actions"><button class="primary-btn" type="submit">저장</button>' +
        '<button class="ghost-btn" type="button" data-action="cancel-subject">취소</button></div>' +
      '</form>';
  }

  /** 과목 이름을 바꾸면 함께 저장된 기록(공부 계획·수행평가 등)의 과목 이름도 같이 바꿉니다 */
  function renameSubjectRefs(oldName, newName) {
    if (!oldName || !newName || oldName === newName) return;
    (state().studyPlan || []).forEach(function (w) {
      w.subjects = (w.subjects || []).map(function (n) { return n === oldName ? newName : n; });
      if (w.custom && typeof w.custom === 'object') {
        Object.keys(w.custom).forEach(function (k) {
          var day = w.custom[k];
          if (!day || !Array.isArray(day.subjects)) return;
          day.subjects.forEach(function (c) { if (c && c.subject === oldName) c.subject = newName; });
        });
      }
    });
    var dones = state().studyDone || {};
    Object.keys(dones).forEach(function (k) {
      var rec = dones[k];
      if (!rec || Array.isArray(rec)) return;
      (rec.subjects || []).forEach(function (r) { if (r && r.subject === oldName) r.subject = newName; });
    });
    (state().mistakes || []).forEach(function (m) { if (m && m.subject === oldName) m.subject = newName; });
    (state().performance || []).forEach(function (p) { if (p && p.subject === oldName) p.subject = newName; });
  }

  /* =========================================================
     시간표
     ========================================================= */
  function schoolRows(key) {
    var d = S.schoolDay(key);
    return d.periods.map(function (t, i) {
      var p = d.subjects[i] || null;
      return { no: i + 1, time: t, subject: p ? p.subject : '', room: p ? p.room : '' };
    });
  }

  /* ---------- 시험일 시간표 (기말고사 기간에는 평소 1~7교시 대신 시험 시간표) ---------- */
  /** `1교시 자치·자습 09:10~09:55` 같은 안내문에서 1교시 이름과 시각을 읽습니다 */
  function selfStudySlot(note) {
    var out = { subject: '자치 · 자습', start: '09:10', end: '09:55' };
    var text = String(note || '');
    var m = text.match(/(\d{1,2}:\d{2})\s*[~\-–]\s*(\d{1,2}:\d{2})/);
    if (m) { out.start = m[1]; out.end = m[2]; }
    var head = text.split(/\d{1,2}:\d{2}/)[0] || '';
    head = head.replace(/\d+\s*교시/, '').replace(/^[\s·,~\-]+|[\s·,~\-]+$/g, '').replace(/\s*·\s*/g, ' · ').trim();
    if (head) out.subject = head;
    return out;
  }

  /** 그 날이 시험일이면 시험 시간표 줄(1교시 자치·자습 + 시험 과목)을, 아니면 null */
  function examDayRows(key) {
    var prep = state().examPrep || {};
    var days = prep.days || [];
    var idx = -1;
    for (var i = 0; i < days.length; i++) {
      if (days[i] && days[i].date === key) { idx = i; break; }
    }
    if (idx < 0) return null;
    var day = days[idx];
    var first = selfStudySlot(day.note);
    var rows = [{ no: 1, time: first.start, end: first.end, subject: first.subject, room: '' }];
    (day.slots || []).forEach(function (s, i) {
      rows.push({ no: i + 2, time: s.start, end: s.end, subject: s.subject, room: '' });
    });
    return { dayNum: idx + 1, day: day, rows: rows, title: prep.title || '' };
  }

  /** `기말고사` / `시험` — 시험 이름에서 골라 씁니다 */
  function examWord(info) {
    return String((info && info.title) || '').indexOf('기말') >= 0 ? '기말고사' : '시험';
  }

  /** 시험일 시간표의 마지막 교시가 끝나는 시각 (하교) */
  function examDismiss(info) {
    var last = info.rows[info.rows.length - 1];
    return last && last.end ? last.end : '';
  }

  /** 지금 시험 교시와 다음 교시 (오늘이 아니면 null) */
  function currentExamPeriod(key) {
    var info = examDayRows(key);
    if (!info || key !== todayKey()) return null;
    var now = nowMin();
    var cur = null, next = null;
    info.rows.forEach(function (r) {
      var start = toMin(r.time);
      var end = r.end ? toMin(r.end) : start + 45;
      if (now >= start && now < end) cur = r;
      if (!cur && !next && start > now) next = r;
    });
    return { no: cur ? cur.no : 0, next: cur ? 0 : (next ? next.no : 0) };
  }

  /** 지금 교시와 다음 교시 (오늘이 아니면 null) */
  function currentSchoolPeriod(key) {
    if (key !== todayKey()) return null;
    var rows = schoolRows(key).filter(function (r) { return r.subject; });
    if (!rows.length) return null;
    var now = nowMin();
    var cur = null, next = null;
    for (var i = 0; i < rows.length; i++) {
      var start = toMin(rows[i].time);
      var end = i + 1 < rows.length ? toMin(rows[i + 1].time) : start + 45;
      if (now >= start && now < end) cur = rows[i];
      if (!cur && start > now && !next) next = rows[i];
    }
    return { no: cur ? cur.no : 0, next: cur ? 0 : (next ? next.no : 0) };
  }

  function renderTimetable() {
    var st = state();
    var school = st.school || {};
    var todayK = todayKey();
    var dow = S.parseKey(todayK).getDay();
    if (ttDay == null) ttDay = (dow === 0 || dow === 6) ? 1 : dow;

    $('tt-today-pill').textContent = DAY_KOR[dow] + '요일';

    /* 요일 탭 */
    var tabs = $('tt-days');
    tabs.innerHTML = '';
    [1, 2, 3, 4, 5].forEach(function (d) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'day-tab' + (ttDay === d ? ' is-active' : '') + (d === dow ? ' is-today' : '');
      b.textContent = DAY_KOR[d];
      b.setAttribute('data-action', 'tt-day');
      b.setAttribute('data-day', d);
      tabs.appendChild(b);
    });

    /* 선택 요일 교시별 — 그 주 그 요일이 시험일이면 시험 시간표 */
    var key = S.shiftKey(todayK, ttDay - dow);
    var examTt = examDayRows(key);
    if (examTt) {
      $('tt-title').textContent = examWord(examTt) + ' ' + examTt.dayNum + '일차 시간표';
      $('tt-sub').textContent = examWord(examTt) + ' ' + examTt.dayNum + '일차 · ' +
        examTt.rows[0].subject.replace(/\s*·\s*/g, '·') + ' ' + examTt.rows[0].time +
        (examDismiss(examTt) ? ' · ' + examDismiss(examTt) + ' 하교' : '');
    } else {
      $('tt-title').textContent = (school.grade || '1학년') + ' 시간표';
      $('tt-sub').textContent = '1교시 ' + ((school.periods || [])[0] || '09:00') + ' 시작 · 7교시까지';
    }
    var cur = examTt
      ? (ttDay === dow ? currentExamPeriod(todayK) : null)
      : (ttDay === dow ? currentSchoolPeriod(todayK) : null);
    var rows = examTt ? examTt.rows : schoolRows(key);
    var list = $('tt-list');
    list.innerHTML = '';
    rows.forEach(function (r) {
      var li = document.createElement('li');
      li.className = 'tt-row' + (r.subject ? '' : ' is-empty') +
        (cur && cur.no === r.no ? ' is-now' : '') + (cur && cur.next === r.no ? ' is-next' : '');
      var badge = '';
      if (cur && cur.no === r.no) badge = '<span class="chip-badge now">지금</span>';
      else if (cur && cur.next === r.no) badge = '<span class="chip-badge next">다음</span>';
      li.innerHTML = '<span class="tt-no">' + r.no + '교시</span>' +
        '<span class="tt-time">' + esc(r.time) + '</span>' +
        '<span class="tt-subject">' + (r.subject ? esc(r.subject) : '—') + badge +
        (r.room ? '<span class="tt-room">' + esc(r.room) + '</span>' : '') + '</span>';
      list.appendChild(li);
    });

    /* 주간 표 */
    $('tt-week-toggle').textContent = ttWeekOpen ? '주간 표 접기' : '주간 표로 보기';
    $('tt-week-wrap').hidden = !ttWeekOpen;
    if (ttWeekOpen) {
      var maxPeriods = (school.periods || []).length;
      var html = '<thead><tr><th>교시</th>' +
        [1, 2, 3, 4, 5].map(function (d) { return '<th' + (d === dow ? ' class="is-today"' : '') + '>' + DAY_KOR[d] + '</th>'; }).join('') +
        '</tr></thead><tbody>';
      for (var i = 0; i < maxPeriods; i++) {
        html += '<tr><th>' + (i + 1) + '<span>' + (school.periods || [])[i] + '</span></th>';
        [1, 2, 3, 4, 5].forEach(function (d) {
          var p = (school.days && school.days[d] && school.days[d][i]) || null;
          html += '<td' + (d === dow ? ' class="is-today"' : '') + '>' + (p ? esc(p.subject) + (p.room ? '<span>' + esc(p.room) + '</span>' : '') : '—') + '</td>';
        });
        html += '</tr>';
      }
      html += '</tbody>';
      $('tt-week').innerHTML = html;
    }
  }

  /* =========================================================
     성적
     ========================================================= */
  function selectedExam() {
    var st = state();
    return st.exams.filter(function (e) { return e.id === st.selectedExamId; })[0] || st.exams[0] || null;
  }

  function numericScore(v) {
    if (v === '' || v == null) return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }

  function examSummary(exam) {
    if (!exam) return { total: 0, avg: null, count: 0 };
    var total = 0, count = 0;
    exam.subjects.forEach(function (s) {
      var n = numericScore(s.score);
      if (n != null) { total += n; count++; }
    });
    return { total: total, avg: count ? total / count : null, count: count };
  }

  function previousExam(exam) {
    var list = state().exams.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    var idx = list.findIndex(function (e) { return e.id === exam.id; });
    if (idx <= 0) return null;
    for (var i = idx - 1; i >= 0; i--) {
      if (examSummary(list[i]).avg != null) return list[i];
    }
    return null;
  }

  function renderScores() {
    var st = state();
    var exam = selectedExam();

    var chips = $('exam-chips');
    chips.innerHTML = '';
    st.exams.forEach(function (e) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (exam && e.id === exam.id ? ' is-active' : '');
      b.textContent = e.name;
      b.setAttribute('data-action', 'select-exam');
      b.setAttribute('data-exam', e.id);
      chips.appendChild(b);
    });
    if (!st.exams.length) {
      var none = document.createElement('span');
      none.className = 'chip dashed';
      none.textContent = '기록이 없어요';
      chips.appendChild(none);
    }

    $('btn-new-exam').hidden = false;
    renderGoal();
    renderEval();

    if (!exam) {
      $('score-exam-name').textContent = '시험을 추가해 주세요';
      $('score-exam-date').textContent = '오른쪽 아래 + 새 시험 추가';
      $('stat-total').textContent = '–';
      $('stat-avg').textContent = '–';
      $('stat-diff').textContent = '–';
      $('stat-diff').className = '';
      $('score-bars').innerHTML = '';
      $('score-empty').hidden = false;
      $('score-inputs').innerHTML = '';
      return;
    }

    $('score-exam-name').textContent = exam.name;
    $('score-exam-date').textContent = (exam.date ? fmtDate(exam.date) : '날짜 미입력') +
      (exam.date && exam.date > todayKey() ? ' · 아직 보기 전' : '') +
      (exam.type === 'midterm' ? ' · 중간고사' : '');
    renderScoreSummary();
  }

  /* ---------- 평가계획 · 환산 점수 ---------- */
  function midExam() {
    return state().exams.filter(function (e) {
      return e.type === 'midterm' || e.name.indexOf('중간') >= 0;
    })[0] || null;
  }

  function midScoreFor(name) {
    var ex = midExam();
    if (!ex) return null;
    var sub = ex.subjects.filter(function (s) { return s.name === name; })[0];
    return sub ? numericScore(sub.score) : null;
  }

  /* ---------- 기말 목표 · 확정 성취도 (모두 저장된 값에서 계산) ---------- */
  function perfScoreFor(name) {
    var inputs = (state().evalInputs || {})[name] || {};
    return numericScore(inputs.perf);
  }

  /** 그 과목 성취도 B 기준 (교과는 A 90·B 80, 체육·예술은 A 80·B 60) */
  function bCutOf(row) {
    return row.aCut >= 90 ? 80 : 60;
  }

  /** 점수를 소수 한 자리로 보기 좋게 (예: 12.5) */
  function fmtScore(n) {
    if (n == null || !isFinite(n)) return '–';
    var r = Math.round(n * 10) / 10;
    return String(r);
  }

  /** 목표 성취도에 닿으려면 기말에서 받아야 하는 점수 */
  function neededFinalTarget(cut, base, finalWeight) {
    if (!(finalWeight > 0)) return null;
    return Math.ceil((cut - base) / (finalWeight / 100) - 1e-9);
  }

  function finalTargetText(v) {
    if (v == null) return '–';
    if (v > 100) return '불가';
    if (v <= 0) return '확보';
    return v + '점';
  }

  function renderGoal() {
    var plan = state().evalPlan || [];

    /* 성취도가 이미 정해진 과목(수행만 100%인 과목 + 기말 점수까지 들어온 과목)과,
       기말 점수를 기다리는 과목 */
    var fixed = [];
    var finalRows = [];
    plan.forEach(function (row) {
      if (row.final > 0) {
        var res = evalResult(row);
        if (res.score == null) { finalRows.push(row); return; }
        var doneGrade = res.score >= row.aCut ? 'A' : (res.score >= bCutOf(row) ? 'B' : 'C');
        fixed.push({ name: row.name, score: res.score, grade: doneGrade, withFinal: true });
        return;
      }
      var perf = perfScoreFor(row.name);
      if (perf == null) return;
      var grade = perf >= row.aCut ? 'A' : (perf >= bCutOf(row) ? 'B' : 'C');
      fixed.push({ name: row.name, score: perf, grade: grade, withFinal: false });
    });
    var aCount = fixed.filter(function (f) { return f.grade === 'A'; }).length;
    var bCount = fixed.filter(function (f) { return f.grade === 'B'; }).length;

    var sumBox = $('goal-sum');
    if (sumBox) {
      sumBox.innerHTML = [
        { cls: 'is-a', label: '확정 A', n: aCount },
        { cls: 'is-b', label: '확정 B', n: bCount },
        { cls: 'is-left', label: '기말 남음', n: finalRows.length }
      ].map(function (b) {
        return '<div class="goal-box ' + b.cls + '"><span>' + b.label + '</span>' +
          '<strong>' + b.n + '<em>과목</em></strong></div>';
      }).join('');
    }

    var body = $('goal-body');
    if (body) {
      body.innerHTML = finalRows.map(function (row) {
        var mid = midScoreFor(row.name);
        var perf = perfScoreFor(row.name);
        var midPart = (row.mid > 0 && mid != null) ? mid * row.mid / 100 : 0;
        var perfPart = (row.perf > 0 && perf != null) ? perf * row.perf / 100 : 0;
        var known = (row.mid === 0 || mid != null) && (row.perf === 0 || perf != null);
        var base = midPart + perfPart;
        return '<tr><td>' + esc(row.name) + '</td>' +
          '<td>' + (row.mid > 0 && mid != null ? fmtScore(mid) : '–') + '</td>' +
          '<td>' + (perf == null ? '–' : fmtScore(perfPart) + '/' + row.perf) + '</td>' +
          '<td class="goal-hit">' + (known ? finalTargetText(neededFinalTarget(row.aCut, base, row.final)) : '–') + '</td>' +
          '<td>' + (known ? finalTargetText(neededFinalTarget(bCutOf(row), base, row.final)) : '–') + '</td></tr>';
      }).join('');
    }

    var doneBox = $('goal-done');
    if (doneBox) {
      doneBox.innerHTML = fixed.length
        ? fixed.map(function (f) {
          return '<span class="goal-chip grade-' + f.grade.toLowerCase() + '"' +
            (f.withFinal ? ' title="기말 점수까지 반영한 환산 점수"' : '') + '>' +
            '<b>' + esc(f.name) + '</b>' + fmtScore(f.score) + '점<em>' + f.grade + '</em></span>';
        }).join('')
        : '<p class="hint">수행 점수를 넣으면 확정 성취도가 보여요.</p>';
    }
  }

  function evalResult(row) {
    var inputs = (state().evalInputs || {})[row.name] || {};
    var parts = [];
    if (row.mid > 0) parts.push({ w: row.mid, v: midScoreFor(row.name), label: '중간' });
    if (row.final > 0) parts.push({ w: row.final, v: numericScore(inputs.final), label: '기말' });
    if (row.perf > 0) parts.push({ w: row.perf, v: numericScore(inputs.perf), label: '수행' });
    var missing = parts.filter(function (p) { return p.v == null; }).map(function (p) { return p.label; });
    var total = parts.reduce(function (acc, p) { return acc + (p.v || 0) * p.w / 100; }, 0);
    return {
      missing: missing,
      score: missing.length ? null : Math.round(total * 10) / 10,
      aCut: row.aCut
    };
  }

  function evalResultText(row, res) {
    if (res.missing.length) return (res.missing.join('·') + ' 미입력');
    if (res.score >= res.aCut) return '환산 ' + res.score + '점 · A 도달';
    return '환산 ' + res.score + '점 · A까지 ' + (Math.round((res.aCut - res.score) * 10) / 10) + '점';
  }

  function renderEval() {
    $('eval-toggle').textContent = evalOpen ? '접기' : '열기';
    $('eval-body').hidden = !evalOpen;

    var plan = state().evalPlan || [];
    $('eval-plan-body').innerHTML = plan.map(function (r) {
      return '<tr><td>' + esc(r.name) + '</td>' +
        '<td>' + (r.mid ? r.mid + '%' : '–') + '</td>' +
        '<td>' + (r.final ? r.final + '%' : '–') + '</td>' +
        '<td>' + (r.perf ? r.perf + '%' : '–') + '</td>' +
        '<td>' + r.aCut + '점</td></tr>';
    }).join('');

    if (!evalOpen) return;

    var inputs = state().evalInputs || {};
    var box = $('eval-calc');
    box.innerHTML = '';
    plan.forEach(function (row) {
      var val = inputs[row.name] || {};
      var res = evalResult(row);
      var done = res.score != null && res.score >= res.aCut;
      var fields = '';
      if (row.final > 0) {
        fields += '<label><span>기말 (' + row.final + '%)</span><input class="input score" data-eval="' + esc(row.name) + '" data-field="final" value="' + esc(val.final || '') + '" inputmode="decimal" maxlength="5" placeholder="–" /></label>';
      }
      if (row.perf > 0) {
        fields += '<label><span>수행 (' + row.perf + '%)</span><input class="input score" data-eval="' + esc(row.name) + '" data-field="perf" value="' + esc(val.perf || '') + '" inputmode="decimal" maxlength="5" placeholder="–" /></label>';
      }
      var el = document.createElement('div');
      el.className = 'eval-row';
      el.innerHTML = '<div class="eval-row-head"><b>' + esc(row.name) + '</b>' +
        '<span class="eval-result ' + (res.score == null ? 'is-empty' : done ? 'is-ok' : 'is-near') + '" data-eval-result="' + esc(row.name) + '">' + evalResultText(row, res) + '</span></div>' +
        '<div class="eval-fields">' + fields + '</div>';
      box.appendChild(el);
    });
  }

  function refreshEvalResults() {
    (state().evalPlan || []).forEach(function (row) {
      var node = document.querySelector('[data-eval-result="' + row.name + '"]');
      if (!node) return;
      var res = evalResult(row);
      node.textContent = evalResultText(row, res);
      node.className = 'eval-result ' + (res.score == null ? 'is-empty' : res.score >= res.aCut ? 'is-ok' : 'is-near');
    });
  }

  function renderScoreSummary() {
    var exam = selectedExam();
    if (!exam) return;
    var sum = examSummary(exam);
    $('stat-total').textContent = sum.count ? sum.total : '–';
    $('stat-avg').textContent = sum.avg != null ? (Math.round(sum.avg * 10) / 10) : '–';

    var prev = previousExam(exam);
    var diffEl = $('stat-diff');
    if (prev && sum.avg != null) {
      var p = examSummary(prev).avg;
      var diff = Math.round((sum.avg - p) * 10) / 10;
      diffEl.textContent = (diff > 0 ? '▲ ' : diff < 0 ? '▼ ' : '– ') + Math.abs(diff);
      diffEl.className = diff > 0 ? 'up' : diff < 0 ? 'down' : '';
    } else {
      diffEl.textContent = '–';
      diffEl.className = '';
    }

    $('score-bars').innerHTML = scoreBarsHtml(exam);
    $('score-empty').hidden = hasAnyScore(exam);

    var wrap = $('score-inputs');
    wrap.innerHTML = '';
    exam.subjects.forEach(function (s) {
      var item = document.createElement('div');
      item.className = 'score-item';
      item.innerHTML =
        '<div class="score-item-head">' +
          '<input class="name-input" data-sub="' + esc(s.id) + '" data-field="name" value="' + esc(s.name) + '" placeholder="과목 이름" />' +
          '<button class="del-btn" type="button" data-action="del-subject" data-sub="' + esc(s.id) + '" aria-label="과목 삭제">×</button>' +
        '</div>' +
        '<div class="score-fields">' +
          '<label><span>내 점수</span><input class="input score" data-sub="' + esc(s.id) + '" data-field="score" value="' + esc(s.score) + '" inputmode="numeric" maxlength="5" placeholder="–" /></label>' +
          '<label><span>과목평균</span><input class="input score" data-sub="' + esc(s.id) + '" data-field="avg" value="' + esc(s.avg) + '" inputmode="decimal" maxlength="5" placeholder="–" /></label>' +
          '<label><span>등급</span><input class="input score" data-sub="' + esc(s.id) + '" data-field="grade" value="' + esc(s.grade) + '" inputmode="numeric" maxlength="2" placeholder="–" /></label>' +
          '<label><span>석차</span><input class="input score" data-sub="' + esc(s.id) + '" data-field="rank" value="' + esc(s.rank) + '" inputmode="numeric" maxlength="5" placeholder="–" /></label>' +
        '</div>';
      wrap.appendChild(item);
    });
  }

  function hasAnyScore(exam) {
    return exam.subjects.some(function (s) {
      return numericScore(s.score) != null || numericScore(s.avg) != null;
    });
  }

  /** 내 점수와 과목평균을 나란히 보여 주는 막대 */
  function scoreBarsHtml(exam) {
    var html = '';
    exam.subjects.forEach(function (s) {
      var mine = numericScore(s.score);
      var avg = numericScore(s.avg);
      if (mine == null && avg == null) return;
      var diff = (mine != null && avg != null) ? Math.round((mine - avg) * 10) / 10 : null;
      var diffTxt = diff == null ? '' : diff > 0 ? '평균 +' + diff : diff < 0 ? '평균 ' + diff : '평균과 같음';
      var diffCls = diff == null ? '' : diff > 0 ? 'up' : diff < 0 ? 'down' : '';
      var extra = [];
      if (s.grade !== '' && s.grade != null) extra.push('등급 ' + esc(s.grade));
      if (s.rank !== '' && s.rank != null) extra.push('석차 ' + esc(s.rank));
      html += '<div class="sbg">' +
        '<div class="sbg-head"><span class="sbg-name">' + esc(s.name) + '</span>' +
          (diffTxt ? '<span class="sbg-diff ' + diffCls + '">' + diffTxt + '</span>' : '') + '</div>' +
        '<div class="sbg-rows">' +
          '<div class="sbg-row"><span class="sbg-label">나</span><div class="sbg-track"><i class="mine" style="width:' + (mine == null ? 0 : Math.max(0, Math.min(100, mine))) + '%"></i></div><b>' + (mine == null ? '–' : mine) + '</b></div>' +
          '<div class="sbg-row is-avg"><span class="sbg-label">평균</span><div class="sbg-track"><i class="avg" style="width:' + (avg == null ? 0 : Math.max(0, Math.min(100, avg))) + '%"></i></div><b>' + (avg == null ? '–' : avg) + '</b></div>' +
        '</div>' +
        (extra.length ? '<p class="sbg-extra">' + extra.join(' · ') + '</p>' : '') +
      '</div>';
    });
    return html;
  }

  function findSubject(id) {
    var exam = selectedExam();
    if (!exam) return null;
    return exam.subjects.filter(function (s) { return s.id === id; })[0] || null;
  }

  /* =========================================================
     수행평가
     ========================================================= */
  function perfSubjects() {
    var names = (state().evalPlan || []).map(function (r) { return r.name; });
    return names.length ? names : ['국어', '수학', '사회', '과학', '영어', '도덕'];
  }

  function renderPerformance() {
    var items = (state().performance || []).slice().sort(function (a, b) {
      if (!a.due && !b.due) return 0;
      if (!a.due) return 1;
      if (!b.due) return -1;
      return a.due < b.due ? -1 : a.due > b.due ? 1 : 0;
    });
    var open = items.filter(function (i) { return !i.done; }).length;
    var soon = items.filter(function (i) {
      return !i.done && i.due && i.due >= todayKey() && S.daysBetween(todayKey(), i.due) <= 3;
    }).length;
    $('perf-sub').textContent = items.length
      ? (open ? open + '개 남았어요' : '전부 끝냈어요 (총 ' + items.length + '개)') + (soon ? ' · 임박 ' + soon + '개' : '')
      : '마감일과 준비물을 챙겨요';

    var list = $('perf-list');
    list.innerHTML = '';
    items.forEach(function (it) {
      var dday = '';
      if (it.due) {
        var diff = S.daysBetween(todayKey(), it.due);
        dday = diff === 0 ? 'D-DAY' : diff > 0 ? 'D-' + diff : '지남';
      }
      var li = document.createElement('li');
      li.className = 'perf-item' + (it.done ? ' is-done' : '') + (it.due && it.due < todayKey() && !it.done ? ' is-over' : '');
      li.innerHTML = '<button class="todo-check" type="button" data-action="toggle-perf" data-id="' + esc(it.id) + '" aria-label="완료 표시">✓</button>' +
        '<div class="perf-main"><p class="perf-title">' + esc(it.title) + '</p>' +
        '<p class="perf-meta"><span class="perf-subject">' + esc(it.subject) + '</span>' +
        (it.due ? ' ' + esc(fmtDate(it.due)) + ' · ' + dday : ' 마감일 없음') +
        (it.note ? ' · ' + esc(it.note) : '') + '</p></div>' +
        '<button class="del-btn" type="button" data-action="del-perf" data-id="' + esc(it.id) + '" aria-label="삭제">×</button>';
      list.appendChild(li);
    });
    $('perf-empty').hidden = items.length > 0;

    /* 과목 선택지 */
    var sel = $('perf-subject');
    var current = sel.value;
    sel.innerHTML = perfSubjects().map(function (n) {
      return '<option value="' + esc(n) + '">' + esc(n) + '</option>';
    }).join('');
    if (current && perfSubjects().indexOf(current) >= 0) sel.value = current;
  }

  /* =========================================================
     스케줄 탭
     ========================================================= */
  function renderSchedule() {
    renderTimetable();
    renderPerformance();

    /* 주간 학원 스케줄 */
    var order = [1, 2, 3, 4, 5, 6, 0];
    var ws = $('week-schedule');
    ws.innerHTML = '';
    order.forEach(function (idx) {
      var items = state().week[idx] || [];
      var row = document.createElement('div');
      row.className = 'ws-row';
      row.innerHTML = '<span class="ws-day">' + DAY_KOR[idx] + '</span><span class="ws-items">' +
        (items.length ? items.map(function (it) {
          return '<b>' + esc(it.title) + '</b> ' + esc(it.start) + (it.end ? '~' + esc(it.end) : '') +
            (it.kind === 'dance' ? ' <em>기말 휴강</em>' : '');
        }).join('<br>') : '일정 없음') + '</span>';
      ws.appendChild(row);
    });

    var breakInfo = (state().breaks || [])[0];
    if (breakInfo) {
      var next = '';
      for (var d = 1; d <= 21; d++) {
        var k = S.shiftKey(todayKey(), d);
        if (S.parseKey(k).getDay() === 2 || S.parseKey(k).getDay() === 4) {
          var item = { kind: 'dance' };
          if (!S.isBreakItem(item, k)) { next = fmtDate(k); break; }
        }
      }
      $('break-hint').textContent = '댄스는 ' + fmtDate(breakInfo.from) + '부터 ' + fmtDate(breakInfo.to) + '까지 휴강이에요' +
        (next ? ', 다음 정상 수업은 ' + next + '이에요.' : '.');
    }
  }

  function renderSettings() {
    /* 설정 탭은 정적 내용만 있어요 */
  }

  /* =========================================================
     화면 전환 · 렌더
     ========================================================= */
  function renderTab(tab) {
    if (tab === 'today') renderToday();
    else if (tab === 'schedule') renderSchedule();
    else if (tab === 'exam') renderExam();
    else if (tab === 'scores') renderScores();
    else if (tab === 'settings') renderSettings();
  }

  function switchTab(tab) {
    if (!tab) return;
    activeTab = tab;
    ['today', 'schedule', 'exam', 'scores', 'settings'].forEach(function (name) {
      var page = $('page-' + name);
      if (page) page.hidden = name !== tab;
    });
    Array.prototype.forEach.call(document.querySelectorAll('.tab-item'), function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-tab') === tab);
    });
    renderTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderAll() {
    renderTab(activeTab);
  }

  /* =========================================================
     이벤트
     ========================================================= */
  function handleAction(action, el) {
    switch (action) {
      case 'tab':
        switchTab(el.getAttribute('data-tab'));
        break;

      case 'lock-now':
        L.lock();
        break;

      /* ---------- 시험 범위 직접 편집 ---------- */
      case 'edit-subject':
        examEdit = { mode: 'edit', id: el.getAttribute('data-subject') };
        renderExam();
        focusSoon("#exam-subjects .subject-form [name='range']");
        break;

      case 'add-exam-subject':
        examEdit = { mode: 'new', id: '' };
        renderExam();
        focusSoon("#exam-subjects .subject-form [name='name']");
        break;

      case 'cancel-subject':
        examEdit = null;
        renderExam();
        break;

      case 'del-exam-subject': {
        var delSubId = el.getAttribute('data-subject');
        var delSub = (state().examPrep.subjects || []).filter(function (s) { return s.id === delSubId; })[0];
        if (!delSub) break;
        if (!window.confirm('"' + delSub.name + '" 과목을 목록에서 지울까요? 성적 기록은 그대로예요.')) break;
        state().examPrep.subjects = state().examPrep.subjects.filter(function (s) { return s.id !== delSubId; });
        var delChecks = state().examChecks || {};
        (delSub.parts || []).forEach(function (p) { delete delChecks[p.id]; });
        examEdit = null;
        S.save();
        renderExam();
        toast(delSub.name + ' 과목을 지웠어요');
        break;
      }

      case 'toggle-perf-form': {
        var pform = $('perf-form');
        pform.hidden = !pform.hidden;
        $('perf-toggle').textContent = pform.hidden ? '+ 추가' : '닫기';
        if (!pform.hidden) {
          $('perf-due').value = $('perf-due').value || todayKey();
          $('perf-title').focus();
        }
        break;
      }
      case 'toggle-perf': {
        var pid = el.getAttribute('data-id');
        var perf = (state().performance || []).filter(function (x) { return x.id === pid; })[0];
        if (!perf) break;
        perf.done = !perf.done;
        S.save();
        renderPerformance();
        toast(perf.done ? '수행평가 완료!' : '다시 할 일로 두었어요');
        break;
      }
      case 'del-perf': {
        var pid2 = el.getAttribute('data-id');
        state().performance = (state().performance || []).filter(function (x) { return x.id !== pid2; });
        S.save();
        renderPerformance();
        toast('지웠어요');
        break;
      }

      case 'select-exam':
        state().selectedExamId = el.getAttribute('data-exam');
        S.save();
        renderScores();
        break;

      case 'new-exam': {
        var form = $('new-exam-form');
        form.hidden = false;
        $('btn-new-exam').hidden = true;
        $('new-exam-name').focus();
        break;
      }
      case 'cancel-new-exam':
        $('new-exam-form').hidden = true;
        $('btn-new-exam').hidden = false;
        $('new-exam-name').value = '';
        break;

      case 'delete-exam': {
        var exam = selectedExam();
        if (!exam) break;
        if (state().exams.length <= 1) { toast('시험은 하나 이상 있어야 해요'); break; }
        if (!window.confirm('"' + exam.name + '" 시험과 점수를 지울까요? 되돌릴 수 없어요.')) break;
        state().exams = state().exams.filter(function (e) { return e.id !== exam.id; });
        state().selectedExamId = state().exams[0].id;
        S.save();
        toast('시험을 지웠어요');
        break;
      }

      case 'add-subject': {
        var ex = selectedExam();
        if (!ex) break;
        ex.subjects.push({ id: S.uid('sub'), name: '', score: '', avg: '', grade: '', rank: '' });
        S.save();
        renderScores();
        var inputs = document.querySelectorAll('#score-inputs .name-input');
        if (inputs.length) inputs[inputs.length - 1].focus();
        break;
      }

      case 'del-subject': {
        var ex2 = selectedExam();
        var sid = el.getAttribute('data-sub');
        if (!ex2) break;
        var target = findSubject(sid);
        if (target && target.score !== '' && target.name) {
          if (!window.confirm('"' + (target.name || '이 과목') + '" 점수를 지울까요?')) break;
        }
        ex2.subjects = ex2.subjects.filter(function (s) { return s.id !== sid; });
        S.save();
        renderScores();
        break;
      }

      case 'tt-day':
        ttDay = Number(el.getAttribute('data-day'));
        renderTimetable();
        break;
      case 'toggle-tt-week':
        ttWeekOpen = !ttWeekOpen;
        renderTimetable();
        break;

      case 'toggle-eval':
        evalOpen = !evalOpen;
        renderEval();
        break;

      case 'export': {
        var data = JSON.stringify(S.exportJSON(), null, 2);
        var blob = new Blob([data], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'naneun-dashboard-' + todayKey() + '.json';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        toast('JSON 파일로 내려받았어요');
        break;
      }
      case 'import':
        $('import-file').click();
        break;

      case 'reset': {
        if (!window.confirm('모든 기록(성적·체크·시간표)을 지울까요? 되돌릴 수 없어요.')) break;
        S.reset();
        toast('처음 상태로 되돌렸어요');
        break;
      }
    }
  }

  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-action]');
    if (!el) return;
    // 과목 체크박스 label 등 내부 클릭은 각자 처리
    handleAction(el.getAttribute('data-action'), el);
  });

  /* ---------- 시험 범위 폼 저장 ---------- */
  function saveSubjectForm(form) {
    var id = form.getAttribute('data-subject');
    var name = String(form.querySelector('[name="name"]').value || '').trim().slice(0, 12);
    var rangeText = String(form.querySelector('[name="range"]').value || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!name) { toast('과목 이름을 적어 주세요'); return; }
    var segs = S.parseRange(rangeText);
    if (!segs.length) { toast('범위는 100~155처럼 쪽수로 적어 주세요'); return; }

    var prep = state().examPrep;
    var existing = (prep.subjects || []).filter(function (s) { return s.id === id; })[0];
    var clash = (prep.subjects || []).filter(function (s) { return s.id !== id && s.name === name; })[0];
    if (clash) { toast('같은 이름의 과목이 이미 있어요'); return; }
    var same = function (a, b) { return JSON.stringify(a) === JSON.stringify(b); };

    if (existing) {
      var rangeChanged = !same(segs, S.parseRange(existing.range));
      if (rangeChanged) {
        /* 화면에는 체크가 없지만, 예전에 체크해 둔 기록이 낯은 범위에 남지 않게 지워 둡니다 */
        var clearChecks = state().examChecks || {};
        (existing.parts || []).forEach(function (p) { delete clearChecks[p.id]; });
      }
      if (existing.name !== name) renameSubjectRefs(existing.name, name);
      existing.name = name;
      existing.range = rangeText;
      if (rangeChanged) existing.parts = S.buildParts(existing.id, segs);
      examEdit = null;
      S.save();
      renderExam();
      toast(existing.name + ' 범위를 저장했어요');
      return;
    }

    var sub = S.makeSubject(S.uid('subject'), name, rangeText);
    prep.subjects.push(sub);
    examEdit = null;
    S.save();
    renderExam();
    toast(name + ' 과목을 추가했어요');
  }

  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || !form.getAttribute) return;
    var kind = form.getAttribute('data-form');
    if (!kind) return;
    e.preventDefault();
    if (kind === 'subject') saveSubjectForm(form);
  });

  /* 성적 입력 */
  document.addEventListener('input', function (e) {
    var input = e.target;
    if (!input || !input.getAttribute) return;

    var evalName = input.getAttribute('data-eval');
    if (evalName) {
      var fieldName = input.getAttribute('data-field');
      var cleanedEval = input.value.replace(/[^0-9.]/g, '');
      if (cleanedEval !== input.value) input.value = cleanedEval;
      var inputs = state().evalInputs || (state().evalInputs = {});
      inputs[evalName] = inputs[evalName] || {};
      inputs[evalName][fieldName] = cleanedEval;
      S.save();
      refreshEvalResults();
      return;
    }

    var subId = input.getAttribute('data-sub');
    var field = input.getAttribute('data-field');
    if (!subId || !field) return;
    var sub = findSubject(subId);
    if (!sub) return;
    if (field === 'score' || field === 'avg' || field === 'grade' || field === 'rank') {
      var cleaned = input.value.replace(/[^0-9.]/g, '');
      if (cleaned !== input.value) input.value = cleaned;
      sub[field] = cleaned;
    } else {
      sub[field] = input.value.slice(0, 20);
    }
    S.save();
    renderScoreSummaryNumbersOnly();
  });

  /** 입력 중에는 입력칸을 다시 그리지 않고 위쪽 숫자·그래프만 갱신 */
  function renderScoreSummaryNumbersOnly() {
    var exam = selectedExam();
    if (!exam) return;
    var sum = examSummary(exam);
    $('stat-total').textContent = sum.count ? sum.total : '–';
    $('stat-avg').textContent = sum.avg != null ? (Math.round(sum.avg * 10) / 10) : '–';

    var prev = previousExam(exam);
    var diffEl = $('stat-diff');
    if (prev && sum.avg != null) {
      var p = examSummary(prev).avg;
      var diff = Math.round((sum.avg - p) * 10) / 10;
      diffEl.textContent = (diff > 0 ? '▲ ' : diff < 0 ? '▼ ' : '– ') + Math.abs(diff);
      diffEl.className = diff > 0 ? 'up' : diff < 0 ? 'down' : '';
    } else {
      diffEl.textContent = '–';
      diffEl.className = '';
    }

    $('score-bars').innerHTML = scoreBarsHtml(exam);
    $('score-empty').hidden = hasAnyScore(exam);
  }

  /* 새 시험 */
  $('new-exam-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = $('new-exam-name').value.trim();
    var date = $('new-exam-date').value || todayKey();
    if (!name) { toast('시험 이름을 적어 주세요'); $('new-exam-name').focus(); return; }
    var exam = {
      id: S.uid('exam'),
      name: name.slice(0, 30),
      date: date,
      subjects: ['국어', '수학', '사회', '과학', '영어', '도덕'].map(function (n) {
        return { id: S.uid('sub'), name: n, score: '', avg: '', grade: '', rank: '' };
      })
    };
    state().exams.push(exam);
    state().selectedExamId = exam.id;
    S.save();
    $('new-exam-name').value = '';
    $('new-exam-form').hidden = true;
    $('btn-new-exam').hidden = false;
    toast('"' + exam.name + '" 시험을 추가했어요');
  });

  /* PIN 변경 */
  $('pin-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var a = $('pin-new').value.trim();
    var b = $('pin-confirm').value.trim();
    var msg = $('pin-msg');
    if (!/^[0-9]{4}$/.test(a)) { msg.textContent = '숫자 4자리로 정해 주세요'; msg.style.color = 'var(--danger)'; return; }
    if (a !== b) { msg.textContent = '두 번 넣은 PIN이 달라요'; msg.style.color = 'var(--danger)'; return; }
    L.changePin(a).then(function (ok) {
      if (!ok) { msg.textContent = '바꾸지 못했어요. 다시 해 주세요'; return; }
      msg.textContent = 'PIN을 바꿨어요. 새 PIN으로 다시 열어 주세요';
      msg.style.color = 'var(--mint)';
      $('pin-new').value = '';
      $('pin-confirm').value = '';
      setTimeout(function () { L.lock(); }, 600);
    });
  });

  /* 가져오기 */
  $('import-file').addEventListener('change', function (e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(String(reader.result));
        S.importJSON(data);
        renderAll();
        toast('데이터를 가져왔어요');
      } catch (err) {
        toast('파일을 읽지 못했어요: ' + err.message);
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  });

  /* 수행평가 추가 */
  $('perf-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var title = $('perf-title').value.trim();
    if (!title) { toast('수행평가 이름을 적어 주세요'); $('perf-title').focus(); return; }
    state().performance.push({
      id: S.uid('perf'),
      subject: $('perf-subject').value || '기타',
      title: title.slice(0, 40),
      due: $('perf-due').value || '',
      note: $('perf-note').value.trim().slice(0, 60),
      done: false,
      createdAt: new Date().toISOString()
    });
    S.save();
    $('perf-title').value = '';
    $('perf-note').value = '';
    $('perf-form').hidden = true;
    $('perf-toggle').textContent = '+ 추가';
    renderPerformance();
    toast('수행평가를 추가했어요');
  });

  /* 저장이 바뀌면 지금 화면 다시 */
  window.NaneunApp = {
    onStoreChange: function () {
      if (activeTab === 'today') renderToday();
      else if (activeTab === 'schedule') renderSchedule();
      else if (activeTab === 'exam') renderExam();
      else if (activeTab === 'scores') renderScores();
      else if (activeTab === 'settings') renderSettings();
    }
  };

  /* 서비스 워커 */
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* 오프라인 캐시는 없어도 괜찮아요 */ });
    });
  }

  /* 시작 */
  $('new-exam-date').value = todayKey();
  switchTab('today');
})();
