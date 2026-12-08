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
  var evalOpen = false;
  var ttDay = null;
  var ttWeekOpen = false;
  var toastTimer = null;
  var examEdit = null;    /* { mode: 'edit' | 'new', id, name, range } */
  var studyEdit = null;   /* { index: 숫자 | 'new', subject, from, to } */
  var planEdit = null;    /* { index: 숫자 | 'new' } */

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

  function prepProgress() {
    return S.prepStats();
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
    var prep = prepProgress();
    var items = S.dayItems(key);

    $('header-sub').textContent = fmtDate(key) + ' · ' + (info.phase === 'before' ? '시험 D-' + info.daysLeft : info.title);
    $('hero-kicker').textContent = info.prep.school + ' · ' + info.prep.title;
    $('dd-badge').textContent = info.label;
    $('dd-title').textContent = info.title;
    $('next-line').innerHTML = nextLine(key, items);
    $('dd-bar').style.width = prep.pct + '%';
    $('hero-date').textContent = fmtDateLong(key) + ' · 준비 ' + prep.pct + '%';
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

    /* 오늘 시간표 */
    var sd = S.schoolDay(key);
    var dowToday = S.parseKey(key).getDay();
    var hasClass = sd.subjects.length > 0 && dowToday !== 0 && dowToday !== 6;
    $('today-tt-sub').textContent = hasClass
      ? sd.grade + ' · ' + DAY_KOR[dowToday] + '요일 · ' + sd.subjects.length + '교시'
      : sd.grade + ' · ' + DAY_KOR[dowToday] + '요일';
    var ttBox = $('today-tt');
    ttBox.innerHTML = '';
    if (hasClass) {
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
    var prog = prepProgress();

    $('exam-kicker').textContent = prep.school + ' · ' + prep.title;
    $('exam-dd').textContent = info.label;
    $('exam-range').textContent = fmtRange(prep.startDate, prep.endDate);
    var subjects = prep.subjects || [];
    $('exam-dday-sub').textContent = subjects.length + '과목 · ' + (prep.days || []).length + '일';
    $('exam-bar').style.width = prog.pct + '%';
    $('exam-progress-text').textContent = '진도 ' + prog.done + ' / ' + prog.total + '쪽 · ' + prog.pct + '%';
    $('exam-today-note').textContent = info.phase === 'during' ? '오늘은 ' + info.title : '';
    $('subject-count').textContent = subjects.length + '과목';
    renderStudy();
    renderMistakes();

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

    /* 과목별 범위 */
    var checks = state().examChecks || {};
    var wrap = $('exam-subjects');
    wrap.innerHTML = '';
    subjects.forEach(function (sub) {
      var editing = examEdit && examEdit.mode === 'edit' && examEdit.id === sub.id;
      var parts = sub.parts || [];
      var progSub = S.subjectProgress(sub);
      var pct = progSub.pct;
      var allChecked = parts.length && parts.every(function (p) { return checks[p.id]; });
      var node = document.createElement('div');
      node.className = 'subject-card' + (pct >= 100 ? ' is-done' : '') + (editing ? ' is-editing' : '');

      var headHtml = '<div class="subject-head"><div><p class="subject-name">' + esc(sub.name) + '</p>' +
        '<p class="subject-range">' + esc(sub.range) + '</p></div>' +
        '<div class="subject-tools"><span class="subject-rate">' + pct + '%</span>' +
        (editing ? '' : '<button class="mini-btn" type="button" data-action="edit-subject" data-subject="' + esc(sub.id) + '">수정</button>' +
          '<button class="del-btn" type="button" data-action="del-exam-subject" data-subject="' + esc(sub.id) + '" aria-label="과목 삭제">×</button>') +
        '</div></div>';

      if (editing) {
        node.innerHTML = headHtml + subjectFormHtml(sub);
        wrap.appendChild(node);
        return;
      }

      var partHtml = parts.map(function (p) {
        var span = S.parsePages(p.label);
        var full = false;
        if (span) {
          full = true;
          for (var i = span.from; i <= span.to; i++) if (!progSub.covered[i]) { full = false; break; }
        }
        var on = checks[p.id] || full;
        return '<label class="part"><input type="checkbox" data-part="' + esc(p.id) + '"' + (on ? ' checked' : '') + '>' +
          '<span class="box">✓</span><span class="part-label">' + esc(p.label) + '</span></label>';
      }).join('');

      node.innerHTML = headHtml +
        '<div class="subject-bar"><i style="width:' + pct + '%"></i></div>' +
        '<div class="parts">' + partHtml + '</div>' +
        (parts.length ? '<button class="subject-all" type="button" data-action="toggle-subject" data-subject="' + esc(sub.id) + '">' +
          (allChecked ? '전체 해제' : '전체 체크') + '</button>' : '');
      wrap.appendChild(node);
    });

    if (examEdit && examEdit.mode === 'new') {
      var newCard = document.createElement('div');
      newCard.className = 'subject-card is-editing';
      newCard.innerHTML = subjectFormHtml(null);
      wrap.appendChild(newCard);
    }
    var addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'ghost-btn wide';
    addBtn.setAttribute('data-action', 'add-exam-subject');
    addBtn.textContent = '+ 과목 추가';
    addBtn.hidden = !!(examEdit && examEdit.mode === 'new');
    wrap.appendChild(addBtn);
  }

  /** 과목 수정·추가 폼 (name·range 를 적으면 저장할 때 체크 구간을 다시 만들어요) */
  function subjectFormHtml(sub) {
    var isNew = !sub;
    return '<form class="subject-form inline-form" data-form="subject" data-subject="' + esc(isNew ? 'new' : sub.id) + '">' +
      '<label class="field"><span>과목 이름</span>' +
        '<input class="input" name="name" value="' + esc(isNew ? '' : sub.name) + '" maxlength="12" autocomplete="off" placeholder="예: 한문" /></label>' +
      '<label class="field"><span>출제 범위 (쪽수)</span>' +
        '<input class="input" name="range" value="' + esc(isNew ? '' : sub.range) + '" maxlength="60" autocomplete="off" placeholder="100~155 · 178~193" /></label>' +
      '<p class="form-hint">`·`로 나눠 여러 구간을 넣을 수 있어요. 20쪽 안팎으로 체크 구간을 나눠서 만들어요.</p>' +
      '<div class="form-actions"><button class="primary-btn" type="submit">저장</button>' +
        '<button class="ghost-btn" type="button" data-action="cancel-subject">취소</button></div>' +
      '</form>';
  }

  /* =========================================================
     오늘의 공부
     ========================================================= */
  /** 오늘의 공부로 범위가 꽉 찬 구간은 범위 체크도 같이 켜 둡니다 (진도율 한 가지) */
  function autoCheckParts(name) {
    var sub = (state().examPrep.subjects || []).filter(function (s) { return s.name === name; })[0];
    if (!sub) return;
    var covered = S.subjectProgress(sub).covered;
    var checks = state().examChecks || (state().examChecks = {});
    (sub.parts || []).forEach(function (p) {
      var span = S.parsePages(p.label);
      if (!span) return;
      var full = true;
      for (var i = span.from; i <= span.to; i++) if (!covered[i]) { full = false; break; }
      if (full) checks[p.id] = true;
    });
  }

  /** 과목 이름을 바꾸면 계획·공부 기록·오답 노트의 이름도 함께 바꿉니다 */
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
  }

  /** 그 과목에서 '오늘의 공부 완료' 기록으로 덮인 쪽 (범위 체크는 빼고) */
  function doneCoverage(name) {
    var covered = {};
    Object.keys(state().studyDone || {}).forEach(function (k) {
      S.doneRanges(k).forEach(function (r) {
        if (r && r.subject === name && r.from && r.to) {
          for (var i = r.from; i <= r.to; i++) covered[i] = true;
        }
      });
    });
    return covered;
  }

  function uncheckPartsInRange(name, range) {
    var sub = (state().examPrep.subjects || []).filter(function (s) { return s.name === name; })[0];
    if (!sub) return;
    var covered = doneCoverage(name);
    var checks = state().examChecks || (state().examChecks = {});
    (sub.parts || []).forEach(function (p) {
      var span = S.parsePages(p.label);
      if (!span) return;
      if (span.from < range.from || span.to > range.to) return;
      var stillCovered = true;
      for (var i = span.from; i <= span.to; i++) if (!covered[i]) { stillCovered = false; break; }
      if (!stillCovered) delete checks[p.id];
    });
  }

  function studyRangeText(r) {
    if (!r) return '범위 없음';
    return r.from + '~' + r.to + '쪽 · ' + (r.count || (r.to - r.from + 1)) + '쪽';
  }

  /* ---------- 오늘의 공부 직접 정하기 ---------- */
  /** 그날 직접 정한 분량의 바탕 — 이미 직접 정했으면 그것, 아니면 자동 배분 결과 */
  function customBaseFor(key) {
    var win = S.studyWindow(key);
    if (!win) return [];
    var manual = S.planCustom(win, key);
    if (manual) {
      return manual.subjects.map(function (c) { return { subject: c.subject, from: c.from, to: c.to }; });
    }
    var plan = S.studyAssignment(key);
    return (plan ? plan.items : []).filter(function (it) { return it.range && !it.complete; })
      .map(function (it) { return { subject: it.subject, from: it.range.from, to: it.range.to }; });
  }

  /** 오늘 날짜를 담을 공부 계획이 없으면 하루짜리 계획을 만듭니다 */
  function ensurePlanWindow(key) {
    var win = S.studyWindow(key);
    if (win) return win;
    var plans = state().studyPlan || (state().studyPlan = []);
    win = { from: key, to: key, subjects: [] };
    plans.push(win);
    return win;
  }

  function studyFormHtml(item) {
    var subjects = state().examPrep.subjects || [];
    var names = subjects.map(function (s) { return s.name; });
    var cur = item ? item.subject : (studyEdit && studyEdit.subject) || (names[0] || '');
    var from = item && item.range ? item.range.from : (studyEdit && studyEdit.from) || '';
    var to = item && item.range ? item.range.to : (studyEdit && studyEdit.to) || '';
    var opts = names.map(function (n) {
      return '<option value="' + esc(n) + '"' + (n === cur ? ' selected' : '') + '>' + esc(n) + '</option>';
    }).join('');
    return '<form class="study-form inline-form" data-form="study" data-index="' + esc(String(studyEdit ? studyEdit.index : '')) + '">' +
      '<label class="field"><span>과목</span><select class="input" name="subject">' + opts + '</select></label>' +
      '<div class="form-row">' +
        '<label class="field"><span>시작 쪽</span><input class="input" name="from" inputmode="numeric" maxlength="4" value="' + esc(from) + '" placeholder="예: 100" /></label>' +
        '<label class="field"><span>끝 쪽</span><input class="input" name="to" inputmode="numeric" maxlength="4" value="' + esc(to) + '" placeholder="예: 120" /></label>' +
      '</div>' +
      '<div class="form-actions"><button class="primary-btn" type="submit">저장</button>' +
        '<button class="ghost-btn" type="button" data-action="cancel-study">취소</button></div>' +
      '</form>';
  }

  function renderStudy() {
    var key = todayKey();
    var plan = S.studyAssignment(key);
    var list = $('study-list');
    list.innerHTML = '';
    $('study-day').textContent = fmtDate(key);
    $('study-empty').hidden = true;
    $('study-review').hidden = true;
    var actions = $('study-actions');
    if (actions) actions.innerHTML = '';

    if (!plan) {
      $('study-sub').textContent = '시험 대비 기간이 아니에요';
      $('study-empty').textContent = '오늘은 배정된 공부가 없어요. + 과목 추가로 오늘 공부를 직접 정할 수 있어요.';
      $('study-empty').hidden = false;
    } else {
      $('study-sub').textContent = plan.manual
        ? '내가 직접 정한 오늘 분량이에요'
        : (plan.daysLeft > 1
          ? '남은 ' + plan.daysLeft + '일로 남은 쪽수를 나눠서 알려 줘요'
          : '마지막 날이에요. 남은 범위를 다 끝내요');
      $('study-empty').hidden = plan.items.length > 0;
      if (!plan.items.length) $('study-empty').textContent = '오늘은 배정된 공부가 없어요. + 과목 추가로 직접 정할 수 있어요.';

      plan.items.forEach(function (it, idx) {
        var li = document.createElement('li');
        if (studyEdit && studyEdit.index === idx) {
          li.className = 'study-item is-editing';
          li.innerHTML = studyFormHtml(it);
          list.appendChild(li);
          return;
        }
        li.className = 'study-item' + (it.done ? ' is-done' : '');
        var rangeText = it.complete ? '범위 끝까지 완료' : studyRangeText(it.range);
        li.innerHTML = '<div class="study-item-main">' +
          '<span class="study-subject">' + esc(it.subject) + '</span>' +
          '<span class="study-range">' + (rangeText ? esc(rangeText) : '남은 범위 없음') +
            (it.manual && it.range ? ' <em class="manual-tag">직접</em>' : '') + '</span>' +
          '</div>' +
          '<button class="study-check' + (it.done ? ' is-on' : '') + '" type="button" data-action="toggle-study" data-subject="' + esc(it.subject) + '" aria-pressed="' + (it.done ? 'true' : 'false') + '">' +
          (it.done ? '완료 ✓' : '체크') + '</button>' +
          '<div class="study-item-tools">' +
            (it.complete ? '' : '<button class="mini-btn" type="button" data-action="edit-study" data-index="' + idx + '">수정</button>') +
            '<button class="del-btn" type="button" data-action="drop-study" data-index="' + idx + '" aria-label="오늘 목록에서 빼기">×</button>' +
          '</div>';
        list.appendChild(li);
      });

      if (plan.review) {
        var done = S.doneReview(key);
        $('study-review').hidden = false;
        $('study-review').classList.toggle('is-done', done);
        $('study-review-btn').textContent = done ? '완료 ✓' : '완료';
      }
    }

    if (studyEdit && studyEdit.index === 'new') {
      var newLi = document.createElement('li');
      newLi.className = 'study-item is-editing';
      newLi.innerHTML = studyFormHtml(null);
      list.appendChild(newLi);
    }

    if (actions) {
      if (!(studyEdit && studyEdit.index === 'new')) {
        var addB = document.createElement('button');
        addB.type = 'button';
        addB.className = 'mini-btn';
        addB.setAttribute('data-action', 'add-study');
        addB.textContent = '+ 과목 추가';
        actions.appendChild(addB);
      }
      if (plan && plan.manual) {
        var autoB = document.createElement('button');
        autoB.type = 'button';
        autoB.className = 'mini-btn';
        autoB.setAttribute('data-action', 'auto-study');
        autoB.textContent = '자동 배분으로';
        actions.appendChild(autoB);
      }
    }

    renderPlanList(key);
  }

  /* ---------- 공부 계획 편집 ---------- */
  function planFormHtml(index) {
    var isNew = index === 'new' || index == null;
    var w = isNew ? null : (state().studyPlan || [])[index];
    var subjects = state().examPrep.subjects || [];
    var chosen = w ? (w.subjects || []) : [];
    var from = w ? w.from : todayKey();
    var to = w ? w.to : todayKey();
    var chips = subjects.map(function (s) {
      return '<label class="chip-check"><input type="checkbox" name="subject" value="' + esc(s.name) + '"' +
        (chosen.indexOf(s.name) >= 0 ? ' checked' : '') + ' /><span>' + esc(s.name) + '</span></label>';
    }).join('');
    return '<form class="plan-form inline-form" data-form="plan" data-index="' + esc(String(index)) + '">' +
      '<div class="form-row">' +
        '<label class="field"><span>시작</span><input class="input" type="date" name="from" value="' + esc(from) + '" /></label>' +
        '<label class="field"><span>끝</span><input class="input" type="date" name="to" value="' + esc(to) + '" /></label>' +
      '</div>' +
      '<div class="chip-checks">' + (chips || '<span class="form-hint">먼저 시험 과목을 추가해 주세요.</span>') + '</div>' +
      '<label class="check-line"><input type="checkbox" name="review"' + (w && w.review ? ' checked' : '') + ' /> 오답 총정리까지</label>' +
      '<div class="form-actions"><button class="primary-btn" type="submit">저장</button>' +
        '<button class="ghost-btn" type="button" data-action="cancel-plan">취소</button></div>' +
      '</form>';
  }

  function renderPlanList(key) {
    var box = $('study-plan');
    if (!box) return;
    box.innerHTML = '';
    var plans = state().studyPlan || [];

    var head = document.createElement('div');
    head.className = 'study-plan-head';
    head.innerHTML = '<p class="study-plan-title">공부 계획</p>' +
      (planEdit && planEdit.index === 'new' ? '' : '<button class="mini-btn" type="button" data-action="add-plan">+ 계획 추가</button>');
    box.appendChild(head);

    if (!plans.length && !(planEdit && planEdit.index === 'new')) {
      var none = document.createElement('p');
      none.className = 'hint';
      none.textContent = '아직 공부 계획이 없어요. + 계획 추가로 기간과 과목을 정해 보세요.';
      box.appendChild(none);
    }

    plans.forEach(function (w, i) {
      if (planEdit && planEdit.index === i) {
        var form = document.createElement('div');
        form.className = 'plan-block is-editing';
        form.innerHTML = planFormHtml(i);
        box.appendChild(form);
        return;
      }
      var block = document.createElement('div');
      block.className = 'plan-block' + (key >= w.from && key <= w.to ? ' is-today' : '');
      var chips = [];
      var d = w.from;
      var guard = 0;
      while (d <= w.to && guard < 60) {
        var dd = S.parseKey(d);
        var done = S.doneRanges(d).length > 0 || S.doneReview(d);
        var customDay = S.planCustom(w, d);
        chips.push('<span class="plan-day' + (d === key ? ' is-today' : '') + (done ? ' is-done' : '') + '">' +
          (d === key ? '오늘' : (dd.getMonth() + 1) + '/' + dd.getDate()) + (done ? ' ✓' : '') + (customDay ? ' ✎' : '') + '</span>');
        d = S.shiftKey(d, 1);
        guard++;
      }
      block.innerHTML = '<div class="plan-top"><span class="plan-range">' + fmtRange(w.from, w.to) + '</span>' +
        '<span class="plan-tools">' +
        '<button class="mini-btn" type="button" data-action="edit-plan" data-index="' + i + '">수정</button>' +
        '<button class="del-btn" type="button" data-action="del-plan" data-index="' + i + '" aria-label="계획 삭제">×</button>' +
        '</span></div>' +
        '<p class="plan-sub">' + esc((w.subjects || []).join(' · ') || '과목 없음') + (w.review ? ' + 오답 총정리' : '') + '</p>' +
        '<div class="plan-days">' + chips.join('') + '</div>';
      box.appendChild(block);
    });

    if (planEdit && planEdit.index === 'new') {
      var nf = document.createElement('div');
      nf.className = 'plan-block is-editing';
      nf.innerHTML = planFormHtml('new');
      box.appendChild(nf);
    }
  }

  /* =========================================================
     오답 노트
     ========================================================= */
  function mistakeSubjects() {
    return (state().examPrep.subjects || []).map(function (s) { return s.name; });
  }

  function renderMistakes() {
    var sel = $('mistake-subject');
    var current = sel.value;
    sel.innerHTML = mistakeSubjects().map(function (n) {
      return '<option value="' + esc(n) + '">' + esc(n) + '</option>';
    }).join('');
    if (current && mistakeSubjects().indexOf(current) >= 0) sel.value = current;

    var items = state().mistakes || [];
    $('mistake-count').textContent = items.length + '개';
    var box = $('mistake-list');
    box.innerHTML = '';
    if (!items.length) {
      $('mistake-empty').hidden = false;
      return;
    }
    $('mistake-empty').hidden = true;
    var groups = {};
    items.forEach(function (m) {
      groups[m.subject] = groups[m.subject] || [];
      groups[m.subject].push(m);
    });
    Object.keys(groups).forEach(function (name) {
      var open = groups[name].filter(function (m) { return !m.done; }).length;
      var g = document.createElement('div');
      g.className = 'mistake-group';
      g.innerHTML = '<p class="mistake-group-title">' + esc(name) + '<span>복습 ' + (groups[name].length - open) + ' / ' + groups[name].length + '</span></p>' +
        groups[name].map(function (m) {
          return '<div class="mistake-row' + (m.done ? ' is-done' : '') + '">' +
            '<button class="todo-check" type="button" data-action="toggle-mistake" data-id="' + esc(m.id) + '" aria-label="복습 완료">✓</button>' +
            '<span class="mistake-text">' + esc(m.note) + '</span>' +
            '<button class="del-btn" type="button" data-action="del-mistake" data-id="' + esc(m.id) + '" aria-label="삭제">×</button></div>';
        }).join('');
      box.appendChild(g);
    });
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

    $('tt-title').textContent = (school.grade || '1학년') + ' 시간표';
    $('tt-sub').textContent = '1교시 ' + ((school.periods || [])[0] || '09:00') + ' 시작 · 7교시까지';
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

    /* 선택 요일 교시별 */
    var key = S.shiftKey(todayK, ttDay - dow);
    var cur = (ttDay === dow) ? currentSchoolPeriod(todayK) : null;
    var rows = schoolRows(key);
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

      case 'toggle-subject': {
        var subId = el.getAttribute('data-subject');
        var sub = (state().examPrep.subjects || []).filter(function (s) { return s.id === subId; })[0];
        if (!sub) break;
        var checks = state().examChecks || (state().examChecks = {});
        var allDone = sub.parts.every(function (p) { return checks[p.id]; });
        sub.parts.forEach(function (p) {
          if (allDone) delete checks[p.id];
          else checks[p.id] = true;
        });
        S.save();
        renderExam();
        break;
      }

      case 'toggle-study': {
        var studyName = el.getAttribute('data-subject');
        var todayK = todayKey();
        var doneList = S.doneRanges(todayK).slice();
        var record = state().studyDone[todayK];
        if (!record || Array.isArray(record)) record = { subjects: doneList, review: false };
        var already = doneList.some(function (r) { return r.subject === studyName; });
        var assignment = S.studyAssignment(todayK);
        if (!assignment) break;

        if (!already) {
          var target = assignment.items.filter(function (i) { return i.subject === studyName; })[0];
          if (!target || !target.range) { toast('이미 범위를 다 끝냈어요'); renderExam(); break; }
          record.subjects = doneList.concat([{ subject: studyName, from: target.range.from, to: target.range.to }]);
          state().studyDone[todayK] = record;
          autoCheckParts(studyName);
          S.save();
          toast(studyName + ' ' + target.range.from + '~' + target.range.to + '쪽 완료!');
        } else {
          var removed = doneList.filter(function (r) { return r.subject === studyName; })[0];
          record.subjects = doneList.filter(function (r) { return r.subject !== studyName; });
          if (!record.subjects.length && !record.review) delete state().studyDone[todayK];
          else state().studyDone[todayK] = record;
          if (removed) uncheckPartsInRange(studyName, removed);
          S.save();
          toast(studyName + ' 체크를 풀었어요');
        }
        renderExam();
        break;
      }

      case 'toggle-study-review': {
        var rk = todayKey();
        var rec2 = state().studyDone[rk];
        if (!rec2 || Array.isArray(rec2)) rec2 = { subjects: S.doneRanges(rk), review: false };
        rec2.review = !rec2.review;
        if (!rec2.subjects.length && !rec2.review) delete state().studyDone[rk];
        else state().studyDone[rk] = rec2;
        S.save();
        renderExam();
        toast(rec2.review ? '오답 총정리까지 완료! 🎉' : '오답 총정리를 풀었어요');
        break;
      }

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
        if (!window.confirm('"' + delSub.name + '" 과목과 그 범위 체크·공부 기록을 지울까요? 다른 과목 기록과 성적은 그대로예요.')) break;
        state().examPrep.subjects = state().examPrep.subjects.filter(function (s) { return s.id !== delSubId; });
        var delChecks = state().examChecks || {};
        (delSub.parts || []).forEach(function (p) { delete delChecks[p.id]; });
        (state().studyPlan || []).forEach(function (w) {
          w.subjects = (w.subjects || []).filter(function (n) { return n !== delSub.name; });
          if (w.custom && typeof w.custom === 'object') {
            Object.keys(w.custom).forEach(function (k) {
              var day = w.custom[k];
              if (!day || !Array.isArray(day.subjects)) return;
              day.subjects = day.subjects.filter(function (c) { return c && c.subject !== delSub.name; });
            });
          }
        });
        var delDones = state().studyDone || {};
        Object.keys(delDones).forEach(function (k) {
          var rec = delDones[k];
          if (!rec || Array.isArray(rec)) return;
          rec.subjects = (rec.subjects || []).filter(function (r) { return r.subject !== delSub.name; });
          if (!rec.subjects.length && !rec.review) delete delDones[k];
        });
        examEdit = null;
        S.save();
        renderExam();
        toast(delSub.name + ' 과목을 지웠어요');
        break;
      }

      /* ---------- 오늘의 공부 직접 정하기 ---------- */
      case 'add-study': {
        var addKey = todayKey();
        var addPlan = S.studyAssignment(addKey);
        var addItems = addPlan ? addPlan.items : [];
        var onList = addItems.map(function (i) { return i.subject; });
        var pool = state().examPrep.subjects || [];
        var pick = pool.filter(function (s) { return onList.indexOf(s.name) < 0; })[0] || pool[0] || null;
        var pre = pick ? S.remainingRange(pick, 20) : null;
        studyEdit = {
          index: 'new',
          subject: pick ? pick.name : '',
          from: pre ? pre.from : '',
          to: pre ? pre.to : ''
        };
        renderExam();
        focusSoon("#study-list .study-form [name='from']");
        break;
      }

      case 'edit-study': {
        var stIdx = Number(el.getAttribute('data-index'));
        var stPlan = S.studyAssignment(todayKey());
        var stIt = stPlan && stPlan.items[stIdx];
        if (!stIt) break;
        studyEdit = {
          index: stIdx,
          subject: stIt.subject,
          from: stIt.range ? stIt.range.from : '',
          to: stIt.range ? stIt.range.to : ''
        };
        renderExam();
        focusSoon("#study-list .study-form [name='from']");
        break;
      }

      case 'cancel-study':
        studyEdit = null;
        renderExam();
        break;

      case 'drop-study': {
        var dropIdx = Number(el.getAttribute('data-index'));
        var dropKey = todayKey();
        var dropWin = S.studyWindow(dropKey);
        if (!dropWin) break;
        var dropBase = customBaseFor(dropKey);
        if (!(dropIdx >= 0) || dropIdx >= dropBase.length) break;
        dropBase.splice(dropIdx, 1);
        dropWin.custom = dropWin.custom || {};
        dropWin.custom[dropKey] = { subjects: dropBase };
        studyEdit = null;
        S.save();
        renderExam();
        toast('오늘 목록에서 뺐어요');
        break;
      }

      case 'auto-study': {
        var autoKey = todayKey();
        var autoWin = S.studyWindow(autoKey);
        if (!autoWin || !autoWin.custom) break;
        delete autoWin.custom[autoKey];
        if (!Object.keys(autoWin.custom).length) delete autoWin.custom;
        var adhoc = autoWin.from === autoWin.to && autoWin.to === autoKey &&
          !(autoWin.subjects || []).length && !autoWin.custom;
        if (adhoc) state().studyPlan = (state().studyPlan || []).filter(function (w) { return w !== autoWin; });
        studyEdit = null;
        S.save();
        renderExam();
        toast('자동 배분으로 돌아갔어요');
        break;
      }

      /* ---------- 공부 계획 직접 정하기 ---------- */
      case 'add-plan':
        planEdit = { index: 'new' };
        renderExam();
        focusSoon("#study-plan [data-form='plan'] [name='from']");
        break;

      case 'edit-plan':
        planEdit = { index: Number(el.getAttribute('data-index')) };
        renderExam();
        focusSoon("#study-plan [data-form='plan'] [name='from']");
        break;

      case 'cancel-plan':
        planEdit = null;
        renderExam();
        break;

      case 'del-plan': {
        var planIdx = Number(el.getAttribute('data-index'));
        var planW = (state().studyPlan || [])[planIdx];
        if (!planW) break;
        if (!window.confirm(fmtRange(planW.from, planW.to) + ' 공부 계획을 지울까요? 그 기간의 오늘의 공부 배정도 함께 사라져요.')) break;
        state().studyPlan.splice(planIdx, 1);
        planEdit = null;
        S.save();
        renderExam();
        toast('계획을 지웠어요');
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

      case 'toggle-mistake': {
        var mid = el.getAttribute('data-id');
        var mm = (state().mistakes || []).filter(function (x) { return x.id === mid; })[0];
        if (!mm) break;
        mm.done = !mm.done;
        S.save();
        renderMistakes();
        break;
      }
      case 'del-mistake': {
        var mid2 = el.getAttribute('data-id');
        state().mistakes = (state().mistakes || []).filter(function (x) { return x.id !== mid2; });
        S.save();
        renderMistakes();
        toast('오답을 지웠어요');
        break;
      }

      case 'reset-prep': {
        if (!window.confirm('시험 범위 체크와 오늘의 공부 기록을 지울까요? 성적·준비물은 그대로 둘게요.')) break;
        state().examChecks = {};
        state().studyDone = {};
        S.save();
        toast('시험 진도를 초기화했어요');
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

  /* ---------- 시험 범위·오늘 분량·공부 계획 폼 저장 ---------- */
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
      if (rangeChanged && !window.confirm('"' + existing.name + '" 범위를 바꾸면 이 과목의 범위 체크가 초기화돼요. 계속할까요?')) return;
      if (rangeChanged) {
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

  function saveStudyForm(form) {
    var key = todayKey();
    var index = form.getAttribute('data-index');
    var subject = String(form.querySelector('[name="subject"]').value || '');
    var from = Number(String(form.querySelector('[name="from"]').value || '').replace(/[^0-9]/g, ''));
    var to = Number(String(form.querySelector('[name="to"]').value || '').replace(/[^0-9]/g, ''));
    if (!subject) { toast('과목을 골라 주세요'); return; }
    if (!(from > 0) || !(to > 0)) { toast('시작·끝 쪽수를 적어 주세요'); return; }
    if (to < from) { var swap = from; from = to; to = swap; }

    var win = ensurePlanWindow(key);
    if (!win) { toast('공부 계획을 만들지 못했어요'); return; }
    var base = customBaseFor(key);
    var target = index === 'new' ? -1 : Number(index);
    var old = target >= 0 ? base[target] : null;
    if (target >= 0 && !old) { studyEdit = null; renderExam(); return; }

    if (old && (old.from !== from || old.to !== to || old.subject !== subject)) {
      var doneRec = S.doneRanges(key).filter(function (r) { return r.subject === old.subject; })[0];
      if (doneRec) {
        if (!window.confirm('이미 완료로 체크한 과목이에요. 분량을 바꾸면 완료 체크도 풀어요. 계속할까요?')) return;
        uncheckPartsInRange(old.subject, doneRec);
        var rec = state().studyDone[key];
        if (rec && !Array.isArray(rec)) {
          rec.subjects = (rec.subjects || []).filter(function (r) { return r.subject !== old.subject; });
          if (!rec.subjects.length && !rec.review) delete state().studyDone[key];
          else state().studyDone[key] = rec;
        }
      }
    }

    var next = base.map(function (c) { return { subject: c.subject, from: c.from, to: c.to }; });
    var entry = { subject: subject, from: from, to: to };
    if (target >= 0) next[target] = entry;
    else next.push(entry);

    win.custom = win.custom || {};
    win.custom[key] = { subjects: next };
    studyEdit = null;
    S.save();
    renderExam();
    toast(subject + ' ' + from + '~' + to + '쪽으로 정했어요');
  }

  function savePlanForm(form) {
    var index = form.getAttribute('data-index');
    var from = form.querySelector('[name="from"]').value;
    var to = form.querySelector('[name="to"]').value || from;
    var fd = new FormData(form);
    var subs = fd.getAll('subject').map(String);
    var review = !!fd.get('review');
    if (!from || !to) { toast('시작·끝 날짜를 골라 주세요'); return; }
    if (to < from) { var swapD = from; from = to; to = swapD; }
    if (!subs.length && !review) { toast('과목을 하나 이상 골라 주세요'); return; }

    var plans = state().studyPlan || (state().studyPlan = []);
    var idx = index === 'new' ? -1 : Number(index);
    var clash = plans.some(function (w, i) {
      if (i === idx) return false;
      return !(to < w.from || from > w.to);
    });
    if (clash && !window.confirm('이미 공부 계획이 있는 날과 겹쳐요. 겹치면 앞에 있는 계획을 써요. 그래도 저장할까요?')) return;

    var prev = idx >= 0 ? plans[idx] : null;
    var next = { from: from, to: to, subjects: subs };
    if (review) next.review = true;
    if (prev && prev.custom) {
      var keep = {};
      Object.keys(prev.custom).forEach(function (k) { if (k >= from && k <= to) keep[k] = prev.custom[k]; });
      if (Object.keys(keep).length) next.custom = keep;
    }
    if (idx >= 0) plans[idx] = next;
    else plans.push(next);
    planEdit = null;
    S.save();
    renderExam();
    toast('공부 계획을 저장했어요');
  }

  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || !form.getAttribute) return;
    var kind = form.getAttribute('data-form');
    if (!kind) return;
    e.preventDefault();
    if (kind === 'subject') saveSubjectForm(form);
    else if (kind === 'study') saveStudyForm(form);
    else if (kind === 'plan') savePlanForm(form);
  });

  /* 과목 체크 */
  document.addEventListener('change', function (e) {
    var input = e.target;
    if (!input || !input.getAttribute) return;
    var partId = input.getAttribute('data-part');
    if (partId) {
      var checks = state().examChecks || (state().examChecks = {});
      if (input.checked) checks[partId] = true;
      else delete checks[partId];
      S.save();
      renderExam();
    }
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

  /* 오답 노트 추가 */
  $('mistake-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var note = $('mistake-note').value.trim();
    if (!note) { toast('틀린 유형을 한 줄로 적어 주세요'); $('mistake-note').focus(); return; }
    state().mistakes.unshift({
      id: S.uid('mis'),
      subject: $('mistake-subject').value || '기타',
      note: note.slice(0, 80),
      done: false,
      createdAt: new Date().toISOString()
    });
    S.save();
    $('mistake-note').value = '';
    renderMistakes();
    toast('오답을 남겼어요');
  });

  /* 저장이 바뀌면 지금 화면 다시 */
  window.NaneunApp = {
    onStoreChange: function () {
      if (activeTab === 'today') renderToday();
      else if (activeTab === 'schedule') renderSchedule();
      else if (activeTab === 'exam') renderExam();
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
