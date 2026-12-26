/* 齿间刷题 · 界面与状态（零依赖，file:// 可直接运行）
 * 依赖：bank.js（window.QUIZ_BANK）、core.js（window.QuizCore）
 * 存储：localStorage 键 cjq_state_v1
 */
(function () {
  'use strict';

  var Core = window.QuizCore;
  var STORAGE_KEY = 'cjq_state_v1';
  var APP_VERSION = '1.1.1';
  var APP_VERSION_CODE = 3;
  // 应用内更新清单（与仓库根目录 update.json 对应）；主源失败时尝试备用 CDN
  var UPDATE_JSON_URLS = [
    'https://raw.githubusercontent.com/xjin1070/chijian-quiz/main/update.json',
    'https://cdn.jsdelivr.net/gh/xjin1070/chijian-quiz@main/update.json'
  ];

  var LEVEL_LABEL = { unmeasured: '未测', weak: '薄弱', fair: '一般', good: '熟练', mastered: '精通' };
  var TYPE_LABEL = { single: '单选', multiple: '多选', judge: '判断', fill: '填空' };
  var MODE_LABEL = { practice: '练习', exam: '考试', assess: '测评' };
  var PRACTICE_MODE_LABEL = {
    sequential: '顺序练习', random: '随机练习', weak: '薄弱强化', unseen: '未做题练习',
    wrong: '错题重练', favorite: '收藏练习', kp: '专项练习'
  };
  var WEEK_SHORT = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  var WEEK_LONG = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

  var ICONS = {
    home: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h13V10"/><path d="M9.5 20v-6h5v6"/></svg>',
    practice: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>',
    bank: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 19a2 2 0 0 1 2-2h14"/></svg>',
    analysis: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V11"/><path d="M10 20V4"/><path d="M16 20v-6"/><path d="M21 20H3"/></svg>',
    me: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/></svg>',
    star: '<svg class="ic" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.4"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.8L12 16.9l-5.3 2.7 1.1-5.8L3.5 9.7l5.9-.8z"/></svg>'
  };

  var NAV = [
    { key: 'home', label: '首页', icon: ICONS.home, routes: ['home', 'exam'] },
    { key: 'practice', label: '练习', icon: ICONS.practice, routes: ['practice'] },
    { key: 'bank', label: '题库', icon: ICONS.bank, routes: ['bank'] },
    { key: 'analysis', label: '分析', icon: ICONS.analysis, routes: ['analysis', 'assess'] },
    { key: 'me', label: '我的', icon: ICONS.me, routes: ['me'] }
  ];

  /* ================= 状态 ================= */

  var storageOk = true;
  var state = null;
  var ui = {
    route: 'home',
    lastRoute: null,
    result: null,
    draft: {},
    qShownAt: 0,
    shownKey: '',
    examTimer: null,
    autoNextTimer: null,
    bankQuery: '',
    bankSubject: '',
    bankKp: '',
    bankPage: 1,
    bankFlag: '',
    expandedSubjects: {},
    practice: { subjects: [], chapter: '', mode: 'random', count: 20 },
    assessScope: '',
    exam: { subjects: [], count: 25, duration: 'auto' },
    guardFn: null,
    pendingImport: null,
    pendingExamAuto: false
  };

  function defaultState() {
    return {
      attempts: [],
      wrong: {},
      favorites: {},
      sessions: [],
      current: null,
      settings: { instant: true, autoNext: false, shuffleOptions: false, fontSize: 'md' },
      customQuestions: []
    };
  }

  function normalizeState(raw) {
    var base = defaultState();
    if (!raw || typeof raw !== 'object') return base;
    var s = raw;
    var out = base;
    out.attempts = Array.isArray(s.attempts) ? s.attempts.filter(function (a) { return a && typeof a === 'object'; }) : [];
    out.wrong = (s.wrong && typeof s.wrong === 'object' && !Array.isArray(s.wrong)) ? s.wrong : {};
    out.favorites = (s.favorites && typeof s.favorites === 'object' && !Array.isArray(s.favorites)) ? s.favorites : {};
    out.sessions = Array.isArray(s.sessions) ? s.sessions.filter(function (x) { return x && typeof x === 'object'; }) : [];
    out.current = (s.current && typeof s.current === 'object' && Array.isArray(s.current.ids)) ? s.current : null;
    if (out.current) {
      out.current.responses = (out.current.responses && typeof out.current.responses === 'object') ? out.current.responses : {};
      if (typeof out.current.idx !== 'number' || out.current.idx < 0) out.current.idx = 0;
      if (!out.current.optionOrders || typeof out.current.optionOrders !== 'object') out.current.optionOrders = {};
      if (!out.current.kpBefore || typeof out.current.kpBefore !== 'object') out.current.kpBefore = {};
    }
    var st = (s.settings && typeof s.settings === 'object') ? s.settings : {};
    out.settings.instant = st.instant !== false;
    out.settings.autoNext = st.autoNext === true;
    out.settings.shuffleOptions = st.shuffleOptions === true;
    out.settings.fontSize = (st.fontSize === 'sm' || st.fontSize === 'lg') ? st.fontSize : 'md';
    out.customQuestions = Array.isArray(s.customQuestions) ? s.customQuestions.filter(function (q) { return q && typeof q === 'object' && q.id != null; }) : [];
    return out;
  }

  function loadState() {
    var raw = null;
    try { raw = window.localStorage.getItem(STORAGE_KEY); }
    catch (e) { storageOk = false; }
    if (!raw) return defaultState();
    try {
      var parsed = JSON.parse(raw);
      return normalizeState(parsed);
    } catch (e) {
      return defaultState();
    }
  }

  function save() {
    if (!storageOk) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      storageOk = false;
      toast('本地存储不可用，数据仅保存在当前页面');
    }
  }

  /* ================= 小工具 ================= */

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function truncate(s, n) {
    s = String(s == null ? '' : s);
    return s.length > n ? s.slice(0, n) + '…' : s;
  }
  function stars(d) {
    var n = Math.max(1, Math.min(3, parseInt(d, 10) || 1));
    return '★★★★★'.slice(0, n) + '☆☆☆'.slice(0, 3 - n);
  }
  function pct(correct, total) {
    if (!total) return 0;
    return Math.round(correct / total * 100);
  }
  function fmtDuration(sec) {
    sec = Math.max(0, Math.round(Number(sec) || 0));
    if (sec < 60) return sec + ' 秒';
    var m = Math.floor(sec / 60), s = sec % 60;
    if (m < 60) return m + ' 分 ' + s + ' 秒';
    var h = Math.floor(m / 60); m = m % 60;
    return h + ' 小时 ' + m + ' 分';
  }
  function fmtClock(ms) {
    var total = Math.max(0, Math.ceil(ms / 1000));
    var h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
    return h > 0 ? (h + ':' + pad2(m) + ':' + pad2(s)) : (pad2(m) + ':' + pad2(s));
  }
  function fmtDateTime(ts) {
    var d = new Date(ts || Date.now());
    return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function genId(prefix) {
    return (prefix || 'x') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }
  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }

  function toast(msg) {
    var root = document.getElementById('toast-root');
    if (!root) return;
    var el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    root.appendChild(el);
    setTimeout(function () {
      el.classList.add('out');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 280);
    }, 2200);
  }

  function openModal(html) {
    var root = document.getElementById('modal-root');
    if (!root) return;
    root.innerHTML = '<div class="modal-mask" data-act="modal-mask"><div class="modal" role="dialog" aria-modal="true">' + html + '</div></div>';
    root.classList.add('open');
    document.body.classList.add('modal-open');
  }
  function closeModal() {
    var root = document.getElementById('modal-root');
    if (!root) return;
    root.classList.remove('open');
    root.innerHTML = '';
    document.body.classList.remove('modal-open');
  }
  function modalConfirm(title, text, confirmLabel, confirmAct, extraHtml) {
    openModal(
      '<h2 class="modal-title">' + esc(title) + '</h2>' +
      '<p class="modal-text">' + esc(text) + '</p>' +
      (extraHtml || '') +
      '<div class="modal-actions">' +
      '<button class="btn ghost" data-act="modal-close">取消</button>' +
      '<button class="btn primary" data-act="' + esc(confirmAct) + '">' + esc(confirmLabel) + '</button>' +
      '</div>'
    );
  }

  /* ================= 数据访问 ================= */

  function bankMeta() {
    var b = window.QUIZ_BANK;
    return (b && b.meta && typeof b.meta === 'object') ? b.meta : { name: '齿间刷题 · 口腔医考知识点掌握系统', version: '1.0.0', totalQuestions: 0, subjects: [] };
  }
  function bankQuestions() {
    var b = window.QUIZ_BANK;
    return (b && Array.isArray(b.questions)) ? b.questions.filter(Boolean) : [];
  }
  function allQuestions() {
    var custom = Array.isArray(state.customQuestions) ? state.customQuestions : [];
    return bankQuestions().concat(custom);
  }
  function questionMap() {
    var m = new Map();
    allQuestions().forEach(function (q) {
      if (q && q.id != null) m.set(String(q.id), q);
    });
    return m;
  }
  function subjectList(qs) {
    var seen = {}, out = [];
    qs.forEach(function (q) {
      var s = q.subject == null || q.subject === '' ? '未分类' : String(q.subject);
      if (!seen[s]) { seen[s] = 1; out.push(s); }
    });
    return out;
  }
  function chapterList(qs, subjects) {
    var seen = {}, out = [];
    qs.forEach(function (q) {
      if (subjects && subjects.length && subjects.indexOf(q.subject) < 0) return;
      var c = q.chapter == null || q.chapter === '' ? '未分类' : String(q.chapter);
      if (!seen[c]) { seen[c] = 1; out.push(c); }
    });
    return out;
  }
  function kpList(qs, subjects) {
    var seen = {}, out = [];
    qs.forEach(function (q) {
      if (subjects && subjects.length && subjects.indexOf(q.subject) < 0) return;
      var key = Core.kpKey(q.subject, q.knowledgePoint);
      if (!seen[key]) {
        seen[key] = 1;
        out.push({ key: key, subject: q.subject, knowledgePoint: q.knowledgePoint || '未分类' });
      }
    });
    return out;
  }
  function shortSubject(name) {
    var s = String(name == null ? '' : name);
    s = s.replace(/^口腔/, '').replace(/医学$/, '').replace(/学$/, '').replace(/病$/, '');
    if (s.length > 6) s = s.slice(0, 6);
    return s || String(name || '');
  }
  function snapshotMastery(qs) {
    var out = {};
    Core.computeKpStats(qs, state.attempts).forEach(function (k) { out[k.key] = k.mastery; });
    return out;
  }
  function viewQuestion(q, cur) {
    if (!q) return q;
    if (cur && cur.optionOrders) {
      var order = cur.optionOrders[String(q.id)];
      if (Array.isArray(order)) return Core.applyOptionOrder(q, order);
    }
    return q;
  }
  function hasResponse(cur, qid) {
    return !!cur && !!cur.responses && Object.prototype.hasOwnProperty.call(cur.responses, String(qid));
  }
  function normalizeSelection(type, v) {
    if (v === undefined || v === null) return [];
    if (type === 'multiple') {
      if (Array.isArray(v)) return v.map(function (x) { return String(x).toUpperCase(); });
      return String(v).toUpperCase().replace(/[^A-Z]/g, '').split('');
    }
    return [String(v)];
  }
  function isCorrectOption(q, key) {
    if (q.type === 'multiple') return String(q.answer || '').toUpperCase().indexOf(String(key).toUpperCase()) >= 0;
    if (q.type === 'judge') return Core.normalizeJudge(q.answer) === Core.normalizeJudge(key);
    return String(q.answer || '').trim().toUpperCase() === String(key).trim().toUpperCase();
  }
  function formatAnswer(q) {
    if (!q) return '';
    if (q.type === 'multiple') return String(q.answer || '').split('').join('、');
    if (q.type === 'fill') return String(q.answer || '').split('|').join(' / ');
    return String(q.answer == null ? '' : q.answer);
  }
  function formatResponse(q, response) {
    if (response === undefined || response === null) return '未作答';
    if (q && q.type === 'multiple') return String(response).split('').join('、');
    return String(response);
  }
  function modeText(mode) { return MODE_LABEL[mode] || mode || ''; }

  /* ================= 路由与渲染入口 ================= */

  function currentRoute() {
    var h = String(location.hash || '').replace(/^#/, '').split('?')[0];
    return ['home', 'practice', 'bank', 'analysis', 'me', 'exam', 'assess'].indexOf(h) >= 0 ? h : 'home';
  }
  function go(route) {
    if (currentRoute() === route) {
      ui.result = null;
      closeModal();
      render();
    } else {
      location.hash = '#' + route;
    }
  }
  function clearTimers() {
    if (ui.examTimer) { clearInterval(ui.examTimer); ui.examTimer = null; }
    if (ui.autoNextTimer) { clearTimeout(ui.autoNextTimer); ui.autoNextTimer = null; }
  }
  function applyFont() {
    document.documentElement.setAttribute('data-font-size', state.settings.fontSize || 'md');
  }

  function renderChrome(route) {
    var active = 'home';
    NAV.forEach(function (n) { if (n.routes.indexOf(route) >= 0) active = n.key; });
    var meta = bankMeta();
    var side = document.getElementById('sidebar');
    if (side) {
      side.innerHTML =
        '<a class="brand" href="#home">' +
          '<span class="brand-logo">齿</span>' +
          '<span class="brand-text"><span class="brand-name">齿间刷题</span><span class="brand-sub">口腔医考 · 掌握度系统</span></span>' +
        '</a>' +
        '<nav class="side-nav">' +
          NAV.map(function (n) {
            return '<a class="side-link' + (n.key === active ? ' active' : '') + '" href="#' + n.key + '">' + n.icon + '<span>' + n.label + '</span></a>';
          }).join('') +
        '</nav>' +
        '<div class="side-foot">' +
          '<div class="side-tip">' + esc(meta.name || '齿间刷题') + '</div>' +
          '<div class="side-ver">v' + esc(meta.version || APP_VERSION) + ' · 本地离线运行</div>' +
        '</div>';
    }
    var bottom = document.getElementById('bottom-nav');
    if (bottom) {
      bottom.innerHTML = NAV.map(function (n) {
        return '<a class="bn-item' + (n.key === active ? ' active' : '') + '" href="#' + n.key + '">' + n.icon + '<span>' + n.label + '</span></a>';
      }).join('');
    }
  }

  function render() {
    clearTimers();
    var route = currentRoute();
    ui.route = route;
    renderChrome(route);
    var view = document.getElementById('view');
    if (!view) return;
    switch (route) {
      case 'home': view.innerHTML = renderHome(); break;
      case 'practice': view.innerHTML = renderPractice(); break;
      case 'assess': view.innerHTML = renderAssess(); break;
      case 'exam': view.innerHTML = renderExam(); break;
      case 'bank': view.innerHTML = renderBank(); if (route === 'bank' && !ui.result) renderBankList(); break;
      case 'analysis': view.innerHTML = renderAnalysis(); break;
      case 'me': view.innerHTML = renderMe(); break;
      default: view.innerHTML = renderHome();
    }
    if (route === 'exam' && !ui.result && state.current && state.current.mode === 'exam') startExamTimer();
    if (route !== ui.lastRoute) {
      ui.lastRoute = route;
      window.scrollTo(0, 0);
    }
  }

  /* ================= 首页 ================= */

  function quickCounts(qs) {
    var byId = questionMap();
    var wrongCount = Object.keys(state.wrong || {}).filter(function (id) { return byId.has(String(id)); }).length;
    var kpStats = Core.computeKpStats(qs, state.attempts);
    var weakKps = kpStats.filter(function (k) { return k.mastery === null || k.mastery < 60; }).length;
    return { wrongCount: wrongCount, weakKps: weakKps };
  }

  function weakestKps(qs, subject, limit) {
    var scope = subject ? qs.filter(function (q) { return q.subject === subject; }) : qs;
    var stats = Core.computeKpStats(scope, state.attempts);
    var rank = { weak: 0, fair: 1, unmeasured: 2, good: 3, mastered: 4 };
    return stats.slice().sort(function (a, b) {
      if (rank[a.level] !== rank[b.level]) return rank[a.level] - rank[b.level];
      var ma = a.mastery === null ? 999 : a.mastery;
      var mb = b.mastery === null ? 999 : b.mastery;
      return ma - mb;
    }).slice(0, limit);
  }

  function renderHome() {
    var qs = allQuestions();
    var attempts = state.attempts;
    var byId = questionMap();
    var totalAttempts = attempts.length;
    var correctAttempts = attempts.filter(function (a) { return a.correct === true; }).length;
    var practicedSet = {};
    attempts.forEach(function (a) { if (a && byId.has(String(a.qid))) practicedSet[String(a.qid)] = 1; });
    var practiced = Object.keys(practicedSet).length;
    var kpStats = Core.computeKpStats(qs, attempts);
    var measured = kpStats.filter(function (k) { return k.mastery !== null; });
    var mastered = measured.filter(function (k) { return k.mastery >= 80; }).length;
    var streakDays = Core.calcStreakDays(attempts);
    var dist = { unmeasured: 0, weak: 0, fair: 0, good: 0, mastered: 0 };
    kpStats.forEach(function (k) { dist[k.level] = (dist[k.level] || 0) + 1; });
    var totalKps = kpStats.length;
    var counts = quickCounts(qs);
    var now = new Date();
    var hour = now.getHours();
    var greet = hour < 6 ? '夜深了' : hour < 11 ? '早上好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好';
    var dateStr = now.getFullYear() + '年' + (now.getMonth() + 1) + '月' + now.getDate() + '日 ' + WEEK_LONG[now.getDay()];
    var weakest = weakestKps(qs, null, 5);

    var cur = state.current;
    var resumeHtml = '';
    if (cur) {
      var totalQ = cur.ids.length;
      var curNo = Math.min(cur.idx + 1, totalQ);
      resumeHtml =
        '<div class="resume-banner card" data-testid="resume-banner">' +
          '<div class="resume-info"><span class="resume-dot"></span><div><b>继续上次：' + esc(cur.title || '未命名') + '</b><span class="muted">（第 ' + curNo + ' / ' + totalQ + ' 题）</span></div></div>' +
          '<div class="resume-actions">' +
            '<button class="btn ghost sm" data-act="discard-current">放弃</button>' +
            '<button class="btn primary sm" data-act="continue-current">继续答题</button>' +
          '</div>' +
        '</div>';
    }

    var distBar = totalKps
      ? '<div class="dist-bar">' + ['weak', 'fair', 'good', 'mastered', 'unmeasured'].map(function (lv) {
          if (!dist[lv]) return '';
          return '<span class="dist-seg seg-' + lv + '" style="width:' + (dist[lv] / totalKps * 100).toFixed(2) + '%" title="' + LEVEL_LABEL[lv] + ' ' + dist[lv] + ' 个"></span>';
        }).join('') + '</div>' +
        '<div class="dist-legend">' + ['unmeasured', 'weak', 'fair', 'good', 'mastered'].map(function (lv) {
          return '<span class="legend-item"><i class="dot seg-' + lv + '"></i>' + LEVEL_LABEL[lv] + ' <b>' + (dist[lv] || 0) + '</b></span>';
        }).join('') + '</div>'
      : '<p class="muted">题库中暂无知识点数据。</p>';

    var weakHtml = weakest.length
      ? '<ul class="weak-list">' + weakest.map(function (k) {
          return '<li class="weak-item">' +
            '<div class="weak-main">' +
              '<span class="weak-name">' + esc(k.knowledgePoint) + '</span>' +
              '<span class="weak-sub">' + esc(k.subject) + ' · 作答 ' + k.attempts + ' 次</span>' +
            '</div>' +
            '<div class="weak-right">' +
              '<span class="badge level-' + k.level + '">' + LEVEL_LABEL[k.level] + '</span>' +
              '<span class="weak-val">' + (k.mastery === null ? '—' : k.mastery + '%') + '</span>' +
              '<button class="btn soft sm" data-act="kp-practice" data-subject="' + esc(k.subject) + '" data-kp="' + esc(k.knowledgePoint) + '">专项练习</button>' +
            '</div>' +
          '</li>';
        }).join('') + '</ul>'
      : '<p class="muted">暂无知识点，导入题库后即可开始。</p>';

    return '<section class="page home-page" data-testid="home">' +
      '<div class="hero card">' +
        '<div class="hero-main">' +
          '<div class="hero-date">' + esc(dateStr) + ' · ' + greet + '</div>' +
          '<h1 class="hero-title">齿间刷题</h1>' +
          '<p class="hero-sub">口腔医考知识点掌握系统 · 练一道，会一道</p>' +
        '</div>' +
        '<div class="hero-badge"><span class="hero-badge-num">' + qs.length + '</span><span class="hero-badge-label">题库总量</span></div>' +
      '</div>' +
      resumeHtml +
      '<div class="stat-grid">' +
        statCard('已练题数', practiced, '去重后作答过的题目', 'teal') +
        statCard('总正确率', totalAttempts ? pct(correctAttempts, totalAttempts) + '%' : '—', '累计作答 ' + totalAttempts + ' 次', 'blue') +
        statCard('已掌握知识点', mastered, '掌握度 ≥ 80 的知识点', 'green') +
        statCard('连续学习天数', streakDays, '含今天向前连续', 'amber') +
      '</div>' +
      '<div class="quick-grid">' +
        '<button class="quick-item primary" data-act="quick-practice"><span class="quick-title">开始练习</span><span class="quick-sub">按学科 / 模式自由组卷</span></button>' +
        '<button class="quick-item" data-act="quick-assess"><span class="quick-title">掌握度测评</span><span class="quick-sub">按知识点智能组卷</span></button>' +
        '<button class="quick-item" data-act="quick-exam"><span class="quick-title">模拟考试</span><span class="quick-sub">倒计时 · 答题卡 · 交卷</span></button>' +
        '<button class="quick-item" data-act="quick-wrong"><span class="quick-title">错题重练</span><span class="quick-sub">错题本 ' + counts.wrongCount + ' 题</span></button>' +
        '<button class="quick-item" data-act="quick-weak"><span class="quick-title">薄弱强化</span><span class="quick-sub">待加强 ' + counts.weakKps + ' 个知识点</span></button>' +
      '</div>' +
      '<div class="card kp-overview">' +
        '<div class="card-head"><h2>知识点掌握概况</h2><span class="muted">共 ' + totalKps + ' 个知识点</span></div>' +
        distBar +
        '<h3 class="sub-title">最需要加强的 5 个知识点</h3>' +
        weakHtml +
      '</div>' +
    '</section>';
  }

  function statCard(label, value, sub, tone) {
    return '<div class="stat-card card tone-' + tone + '">' +
      '<div class="stat-label">' + esc(label) + '</div>' +
      '<div class="stat-value">' + esc(value) + '</div>' +
      '<div class="stat-sub">' + esc(sub) + '</div>' +
    '</div>';
  }

  /* ================= 练习 ================= */

  function filterQuestions(qs, cfg) {
    var subjects = cfg.subjects || [];
    var chapter = cfg.chapter || '';
    return qs.filter(function (q) {
      if (subjects.length && subjects.indexOf(q.subject) < 0) return false;
      if (chapter && (q.chapter == null || q.chapter === '' ? '未分类' : q.chapter) !== chapter) return false;
      return true;
    });
  }

  function practicePoolCount(qs, cfg) {
    var filtered = filterQuestions(qs, cfg);
    var attempts = state.attempts;
    if (cfg.mode === 'wrong') return filtered.filter(function (q) { return !!state.wrong[String(q.id)]; }).length;
    if (cfg.mode === 'favorite') return filtered.filter(function (q) { return !!state.favorites[String(q.id)]; }).length;
    if (cfg.mode === 'unseen') {
      var answered = {};
      attempts.forEach(function (a) { if (a) answered[String(a.qid)] = 1; });
      return filtered.filter(function (q) { return !answered[String(q.id)]; }).length;
    }
    if (cfg.mode === 'weak') {
      var stats = Core.computeKpStats(qs, attempts);
      var weakKeys = {};
      stats.forEach(function (k) { if (k.mastery === null || k.mastery < 60) weakKeys[k.key] = 1; });
      var weak = filtered.filter(function (q) { return !!weakKeys[Core.kpKey(q.subject, q.knowledgePoint)]; });
      return weak.length ? weak.length : filtered.length;
    }
    return filtered.length;
  }

  function renderPractice() {
    if (ui.result && ui.result.mode === 'practice') return renderPracticeResult();
    if (state.current && state.current.mode === 'practice') return renderPracticeSession();
    return renderPracticeSetup();
  }

  function renderPracticeSetup() {
    var qs = allQuestions();
    if (!qs.length) return emptyPage('练习', '题库为空', '没有可用的题目。请检查 bank.js，或在「题库」页导入自定义题库 JSON。');
    var subjects = subjectList(qs);
    var cfg = ui.practice;
    cfg.subjects = cfg.subjects.filter(function (s) { return subjects.indexOf(s) >= 0; });
    var chapters = chapterList(qs, cfg.subjects);
    if (cfg.chapter && chapters.indexOf(cfg.chapter) < 0) cfg.chapter = '';
    var pool = practicePoolCount(qs, cfg);
    var countLabel = cfg.count === 0 ? '全部' : cfg.count + ' 题';
    var finalCount = cfg.count === 0 ? pool : Math.min(cfg.count, pool);

    var modes = [['sequential', '顺序'], ['random', '随机'], ['weak', '薄弱强化'], ['unseen', '未做题'], ['wrong', '错题重练'], ['favorite', '收藏']];
    var counts = [10, 20, 30, 50, 0];

    return '<section class="page practice-page" data-testid="practice-setup">' +
      pageHead('练习', '选择范围与模式，开始一组练习') +
      '<div class="card setup-card">' +
        '<div class="setup-block">' +
          '<div class="setup-label">学科 <span class="muted">（可多选，不选 = 全部）</span></div>' +
          '<div class="chips">' +
            '<button class="chip' + (cfg.subjects.length === 0 ? ' active' : '') + '" data-act="pr-subject" data-subject="">全部学科</button>' +
            subjects.map(function (s) {
              return '<button class="chip' + (cfg.subjects.indexOf(s) >= 0 ? ' active' : '') + '" data-act="pr-subject" data-subject="' + esc(s) + '">' + esc(s) + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
        '<div class="setup-block">' +
          '<div class="setup-label">章节</div>' +
          '<select class="select" id="pr-chapter">' +
            '<option value="">全部章节</option>' +
            chapters.map(function (c) { return '<option value="' + esc(c) + '"' + (cfg.chapter === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') +
          '</select>' +
        '</div>' +
        '<div class="setup-block">' +
          '<div class="setup-label">模式</div>' +
          '<div class="chips">' +
            modes.map(function (m) {
              return '<button class="chip' + (cfg.mode === m[0] ? ' active' : '') + '" data-act="pr-mode" data-mode="' + m[0] + '">' + m[1] + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
        '<div class="setup-block">' +
          '<div class="setup-label">题量</div>' +
          '<div class="chips">' +
            counts.map(function (c) {
              return '<button class="chip' + (cfg.count === c ? ' active' : '') + '" data-act="pr-count" data-count="' + c + '">' + (c === 0 ? '全部' : c) + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
        '<label class="check-row">' +
          '<input type="checkbox" id="pr-shuffle"' + (state.settings.shuffleOptions ? ' checked' : '') + '>' +
          '<span>打乱选项顺序（每次抽题随机重排 A/B/C/D）</span>' +
        '</label>' +
        '<div class="setup-foot">' +
          '<div class="setup-preview">当前条件可练 <b>' + pool + '</b> 题' + (pool ? '，本组将抽 <b>' + finalCount + '</b> 题' : '') + '</div>' +
          '<button class="btn primary lg" data-act="pr-start">开始练习</button>' +
        '</div>' +
      '</div>' +
      '<p class="page-note">提示：练习中可随时退出，进度自动保存；下次从首页「继续上次」接着做。</p>' +
    '</section>';
  }

  function pageHead(title, sub, rightHtml) {
    return '<div class="page-head"><div><h1>' + esc(title) + '</h1>' + (sub ? '<p class="muted">' + esc(sub) + '</p>' : '') + '</div>' + (rightHtml || '') + '</div>';
  }

  function emptyPage(title, heading, text) {
    return '<section class="page">' + pageHead(title) +
      '<div class="card empty-state"><div class="empty-emoji">🦷</div><h2>' + esc(heading) + '</h2><p>' + esc(text) + '</p></div></section>';
  }

  function createPracticeSession(opts) {
    opts = opts || {};
    var qs = allQuestions();
    var paper;
    if (Array.isArray(opts.ids) && opts.ids.length) {
      var byId = questionMap();
      paper = opts.ids.map(function (id) { return byId.get(String(id)); }).filter(Boolean);
    } else {
      paper = Core.buildPracticePaper(qs, {
        subjects: opts.subjects || [],
        chapters: opts.chapters || [],
        kp: opts.kp || null,
        mode: opts.mode || 'random',
        count: opts.count == null ? 20 : opts.count,
        shuffleOptions: !!opts.shuffleOptions
      }, state);
    }
    if (!paper.length) return false;
    var optionOrders = {};
    paper.forEach(function (q) { if (q._optionOrder) optionOrders[String(q.id)] = q._optionOrder; });
    var mode = opts.mode || 'random';
    var subjectLabel = opts.subject || (opts.kp && opts.kp.subject) || ((opts.subjects && opts.subjects.length) ? opts.subjects.join('、') : '全科');
    var title = opts.title || ((PRACTICE_MODE_LABEL[mode] || '练习') + ' · ' + paper.length + ' 题');
    state.current = {
      id: genId('p'),
      mode: 'practice',
      practiceMode: mode,
      title: title,
      subject: subjectLabel,
      ids: paper.map(function (q) { return String(q.id); }),
      idx: 0,
      responses: {},
      startedAt: Date.now(),
      optionOrders: optionOrders,
      kpBefore: snapshotMastery(qs),
      config: {
        subjects: (opts.subjects || []).slice(),
        chapters: (opts.chapters || []).slice(),
        kp: opts.kp || null,
        mode: mode,
        count: opts.count == null ? 20 : opts.count,
        title: opts.title || '',
        subject: subjectLabel
      }
    };
    ui.draft = {};
    ui.shownKey = '';
    ui.qShownAt = Date.now();
    save();
    return true;
  }

  function withCurrentGuard(fn) {
    if (state.current) {
      ui.guardFn = fn;
      modalConfirm('覆盖未完成的进度？', '你还有一项未完成的「' + (state.current.title || '练习') + '」（第 ' + (state.current.idx + 1) + '/' + state.current.ids.length + ' 题）。开始新的会覆盖它。', '继续开始', 'guard-confirm');
      return;
    }
    fn();
  }

  function startPracticeFromSetup() {
    var cfg = ui.practice;
    var subjLabel = cfg.subjects.length ? cfg.subjects.join('、') : '全科';
    var ok = createPracticeSession({
      subjects: cfg.subjects.slice(),
      chapters: cfg.chapter ? [cfg.chapter] : [],
      mode: cfg.mode,
      count: cfg.count,
      shuffleOptions: state.settings.shuffleOptions,
      title: (PRACTICE_MODE_LABEL[cfg.mode] || '练习') + ' · ' + subjLabel,
      subject: subjLabel
    });
    if (!ok) { toast('当前条件下没有题目，换个筛选试试'); return; }
    go('practice');
  }

  function quickPractice(mode) {
    var title = mode === 'wrong' ? '错题重练' : '薄弱强化';
    var ok = createPracticeSession({
      mode: mode, count: 20, subjects: [], chapters: [],
      shuffleOptions: state.settings.shuffleOptions,
      title: title,
      subject: mode === 'wrong' ? '错题本' : '薄弱强化'
    });
    if (!ok) {
      toast(mode === 'wrong' ? '错题本还是空的，先去做几道题吧' : '当前没有可练的题目');
      return;
    }
    go('practice');
  }

  function kpPractice(subject, kp) {
    var ok = createPracticeSession({
      mode: 'kp',
      kp: { subject: subject, knowledgePoint: kp },
      count: 20,
      shuffleOptions: state.settings.shuffleOptions,
      title: '专项练习 · ' + kp,
      subject: subject
    });
    if (!ok) { toast('该知识点下暂无题目'); return; }
    go('practice');
  }

  function sessionStats(cur) {
    var byId = questionMap();
    var answered = 0, correct = 0;
    cur.ids.forEach(function (id) {
      if (!hasResponse(cur, id)) return;
      var q = byId.get(String(id));
      if (!q) return;
      answered++;
      if (Core.gradeAnswer(viewQuestion(q, cur), cur.responses[id])) correct++;
    });
    return { answered: answered, correct: correct };
  }

  function renderPracticeSession() {
    var cur = state.current;
    var byId = questionMap();
    cur.ids = cur.ids.filter(function (id) { return byId.has(String(id)); });
    if (!cur.ids.length) { state.current = null; save(); return renderPracticeSetup(); }
    if (cur.idx >= cur.ids.length) cur.idx = cur.ids.length - 1;
    if (cur.idx < 0) cur.idx = 0;

    var qid = String(cur.ids[cur.idx]);
    var baseQ = byId.get(qid);
    if (!baseQ) { state.current = null; save(); return renderPracticeSetup(); }
    var q = viewQuestion(baseQ, cur);
    var shownKey = cur.id + ':' + cur.idx;
    if (ui.shownKey !== shownKey) {
      ui.shownKey = shownKey;
      ui.qShownAt = Date.now();
      ui.draft = {};
    }
    var answered = hasResponse(cur, qid);
    var response = cur.responses[qid];
    var correct = answered ? Core.gradeAnswer(q, response) : null;
    var stats = sessionStats(cur);
    var acc = stats.answered ? pct(stats.correct, stats.answered) : 0;
    var isLast = cur.idx === cur.ids.length - 1;
    var fav = !!state.favorites[qid];
    var pctBar = Math.round((cur.idx + 1) / cur.ids.length * 100);
    var draft = ui.draft[qid];
    var needsSubmit = !(state.settings.instant && (q.type === 'single' || q.type === 'judge'));
    var kind = cur.mode === 'assess' ? '掌握度测评' : '练习';

    return '<section class="page session-page" data-testid="practice-session">' +
      '<div class="card session-top">' +
        '<div class="session-top-row">' +
          '<div class="session-title-wrap"><span class="session-kind">' + kind + '</span><span class="session-title">' + esc(cur.title) + '</span></div>' +
          '<div class="session-stat"><span>进度</span><b>' + (cur.idx + 1) + ' / ' + cur.ids.length + '</b></div>' +
          '<div class="session-stat"><span>正确率</span><b>' + acc + '%</b></div>' +
          '<button class="btn ghost sm" data-act="exit-session">退出</button>' +
        '</div>' +
        '<div class="progress"><div class="progress-fill" style="width:' + pctBar + '%"></div></div>' +
      '</div>' +
      '<div class="card q-card">' +
        '<div class="q-meta">' +
          '<span class="badge type-' + esc(q.type) + '">' + (TYPE_LABEL[q.type] || q.type) + '</span>' +
          '<span class="tag">' + esc(q.subject) + '</span>' +
          '<span class="tag">' + esc(q.knowledgePoint || '未分类') + '</span>' +
          '<span class="stars" title="难度 ' + (q.difficulty || 1) + '">' + stars(q.difficulty) + '</span>' +
          '<span class="q-no">第 ' + (cur.idx + 1) + ' 题</span>' +
          '<button class="fav-btn' + (fav ? ' active' : '') + '" data-act="fav" data-qid="' + esc(qid) + '" title="' + (fav ? '取消收藏' : '收藏本题') + '">' + (fav ? '★ 已收藏' : '☆ 收藏') + '</button>' +
        '</div>' +
        '<div class="q-stem">' + esc(q.stem) + '</div>' +
        renderOptions(q, { answered: answered, response: response, draft: draft, correct: correct }) +
        (answered ? renderFeedback(q, response, correct) : '') +
        '<div class="q-actions">' +
          '<button class="btn ghost" data-act="prev"' + (cur.idx === 0 ? ' disabled' : '') + '>上一题</button>' +
          '<span class="qa-spacer"></span>' +
          (answered
            ? '<button class="btn primary" data-act="next">' + (isLast ? '完成练习' : '下一题') + '</button>'
            : (needsSubmit
              ? '<button class="btn primary" data-act="submit">提交答案</button>'
              : '<span class="hint">' + (q.type === 'fill' ? '输入答案后按 Enter 或点击提交' : '点击选项即判题') + '</span>')) +
        '</div>' +
      '</div>' +
      '<div class="q-footnote">键盘：← 上一题 · 1-6 选择选项 · Enter 提交 / 下一题' + (cur.mode === 'assess' ? ' · 测评结果计入掌握度' : '') + '</div>' +
    '</section>';
  }

  function renderOptions(q, st) {
    if (q.type === 'fill') {
      var val = st.answered ? String(st.response == null ? '' : st.response) : (st.draft == null ? '' : st.draft);
      return '<div class="fill-wrap"><input id="fill-input" class="fill-input" type="text" autocomplete="off" placeholder="请输入答案（多个写法任一即可）" value="' + esc(val) + '"' + (st.answered ? ' disabled' : '') + '>' +
        (st.answered ? '' : '<span class="fill-tip">按 Enter 提交</span>') + '</div>';
    }
    var opts;
    if (q.type === 'judge') {
      opts = [{ key: '对', text: '对（正确）' }, { key: '错', text: '错（错误）' }];
    } else {
      opts = (q.options || []).map(function (t, i) { return { key: String.fromCharCode(65 + i), text: t }; });
    }
    var selected = normalizeSelection(q.type, st.answered ? st.response : st.draft);
    var multi = q.type === 'multiple';
    return '<div class="opts' + (multi ? ' multi' : '') + '" data-type="' + esc(q.type) + '">' +
      opts.map(function (o) {
        var cls = 'opt';
        if (selected.indexOf(o.key) >= 0) cls += ' selected';
        if (st.answered) {
          if (isCorrectOption(q, o.key)) cls += ' correct';
          else if (selected.indexOf(o.key) >= 0) cls += ' wrong';
        }
        return '<button class="' + cls + '" data-act="opt" data-opt="' + esc(o.key) + '"' + (st.answered ? ' disabled' : '') + '>' +
          '<span class="opt-key">' + esc(o.key) + '</span><span class="opt-text">' + esc(o.text) + '</span>' +
          (multi && selected.indexOf(o.key) >= 0 ? '<span class="opt-check">✓</span>' : '') +
        '</button>';
      }).join('') +
    '</div>';
  }

  function renderFeedback(q, response, correct) {
    return '<div class="feedback ' + (correct ? 'ok' : 'bad') + '" data-testid="feedback">' +
      '<div class="fb-head">' + (correct ? '<span class="fb-icon">✓</span> 回答正确' : '<span class="fb-icon">✗</span> 回答错误') + '</div>' +
      '<div class="fb-line"><b>正确答案：</b>' + esc(formatAnswer(q)) +
        (correct ? '' : '　<b>你的答案：</b>' + esc(formatResponse(q, response))) + '</div>' +
      (q.explanation ? '<div class="fb-line"><b>解析：</b>' + esc(q.explanation) + '</div>' : '') +
      (q.source ? '<div class="fb-line muted"><b>出处：</b>' + esc(q.source) + '</div>' : '') +
    '</div>';
  }

  function currentQ() {
    var cur = state.current;
    if (!cur) return null;
    var qid = String(cur.ids[cur.idx]);
    var baseQ = questionMap().get(qid);
    if (!baseQ) return null;
    return { qid: qid, baseQ: baseQ, q: viewQuestion(baseQ, cur), cur: cur };
  }

  function handlePracticeOpt(key) {
    var info = currentQ();
    if (!info || info.cur.mode === 'exam') return;
    if (hasResponse(info.cur, info.qid)) return;
    var q = info.q;
    if (q.type === 'single' || q.type === 'judge') {
      if (state.settings.instant) { submitAnswer(key); return; }
      ui.draft[info.qid] = key;
      render();
      return;
    }
    if (q.type === 'multiple') {
      var arr = Array.isArray(ui.draft[info.qid]) ? ui.draft[info.qid].slice() : [];
      var idx = arr.indexOf(key);
      if (idx >= 0) arr.splice(idx, 1); else arr.push(key);
      arr.sort();
      ui.draft[info.qid] = arr;
      render();
    }
  }

  function doSubmit() {
    var info = currentQ();
    if (!info || info.cur.mode === 'exam') return;
    if (hasResponse(info.cur, info.qid)) return;
    var q = info.q;
    var response;
    if (q.type === 'fill') {
      var input = document.getElementById('fill-input');
      var val = input ? input.value : (ui.draft[info.qid] || '');
      if (!String(val).trim()) { toast('请先填写答案'); return; }
      response = String(val).trim();
    } else if (q.type === 'multiple') {
      var arr = Array.isArray(ui.draft[info.qid]) ? ui.draft[info.qid].slice().sort() : [];
      if (!arr.length) { toast('请至少选择一个选项'); return; }
      response = arr.join('');
    } else {
      if (!ui.draft[info.qid]) { toast('请先选择答案'); return; }
      response = ui.draft[info.qid];
    }
    submitAnswer(response);
  }

  function submitAnswer(response) {
    var info = currentQ();
    if (!info || info.cur.mode === 'exam') return;
    if (hasResponse(info.cur, info.qid)) return;
    var cur = info.cur, q = info.q, qid = info.qid;
    var correct = Core.gradeAnswer(q, response);
    var now = Date.now();
    var ms = Math.max(0, now - (ui.qShownAt || now));
    cur.responses[qid] = response;
    state.attempts.push({ qid: qid, ts: now, correct: correct, ms: ms, mode: cur.mode });
    if (correct) {
      if (state.wrong[qid]) delete state.wrong[qid];
    } else {
      var prev = state.wrong[qid];
      state.wrong[qid] = { count: prev ? prev.count + 1 : 1, ts: now };
    }
    delete ui.draft[qid];
    save();
    render();
    if (correct && state.settings.autoNext && state.current && state.current.id === cur.id) {
      ui.autoNextTimer = setTimeout(function () { ui.autoNextTimer = null; advance(); }, 1000);
    }
  }

  function advance() {
    var cur = state.current;
    if (!cur) return;
    if (cur.mode === 'exam') { examNext(); return; }
    if (cur.idx < cur.ids.length - 1) {
      cur.idx++;
      save();
      ui.draft = {};
      render();
    } else {
      finishSession();
    }
  }

  function prevQuestion() {
    var cur = state.current;
    if (!cur || cur.mode === 'exam') return;
    if (ui.autoNextTimer) { clearTimeout(ui.autoNextTimer); ui.autoNextTimer = null; }
    if (cur.idx > 0) {
      cur.idx--;
      save();
      render();
    }
  }

  function diffKp(beforeMap, qs, ids) {
    var byId = questionMap();
    var keys = {};
    (ids || []).forEach(function (id) {
      var q = byId.get(String(id));
      if (q) keys[Core.kpKey(q.subject, q.knowledgePoint)] = 1;
    });
    return Core.computeKpStats(qs, state.attempts).filter(function (k) { return keys[k.key]; }).map(function (k) {
      var before = Object.prototype.hasOwnProperty.call(beforeMap, k.key) ? beforeMap[k.key] : null;
      return { key: k.key, subject: k.subject, knowledgePoint: k.knowledgePoint, before: before == null ? null : before, after: k.mastery, level: k.level };
    });
  }

  function renderKpChanges(list) {
    if (!list.length) return '<p class="muted">本组题目未涉及知识点统计。</p>';
    return '<div class="change-list">' + list.map(function (c) {
      var b = c.before === null ? '未测' : c.before + '%';
      var a = c.after === null ? '未测' : c.after + '%';
      var arrow = '→', cls = 'flat';
      if (c.before !== null && c.after !== null) {
        if (c.after > c.before) { arrow = '↑ ' + (c.after - c.before); cls = 'up'; }
        else if (c.after < c.before) { arrow = '↓ ' + (c.before - c.after); cls = 'down'; }
      } else if (c.before === null && c.after !== null) {
        arrow = '↑ 新增'; cls = 'up';
      }
      return '<div class="change-row">' +
        '<span class="change-name">' + esc(c.knowledgePoint) + '<em>' + esc(c.subject) + '</em></span>' +
        '<span class="change-vals">' + b + ' → <b>' + a + '</b> <span class="delta ' + cls + '">' + arrow + '</span></span>' +
      '</div>';
    }).join('') + '</div>';
  }

  function finishSession() {
    var cur = state.current;
    if (!cur) return;
    if (cur.mode === 'exam') { finishExam(false); return; }
    var qs = allQuestions();
    var byId = questionMap();
    var ids = cur.ids.filter(function (id) { return byId.has(String(id)); });
    var correctCount = 0;
    var wrongIds = [];
    ids.forEach(function (id) {
      if (!hasResponse(cur, id)) return;
      var q = byId.get(String(id));
      var ok = Core.gradeAnswer(viewQuestion(q, cur), cur.responses[id]);
      if (ok) correctCount++; else wrongIds.push(String(id));
    });
    var endedAt = Date.now();
    var durationSec = Math.max(1, Math.round((endedAt - (cur.startedAt || endedAt)) / 1000));
    var session = {
      id: cur.id,
      mode: cur.mode,
      title: cur.title,
      subject: cur.subject || '全科',
      startedAt: cur.startedAt,
      endedAt: endedAt,
      total: ids.length,
      correct: correctCount,
      durationSec: durationSec
    };
    state.sessions.push(session);
    var result = {
      mode: cur.mode,
      session: session,
      ids: ids.slice(),
      responses: cur.responses,
      wrongIds: wrongIds,
      kpChanges: diffKp(cur.kpBefore || {}, qs, ids),
      config: cur.config || null,
      scope: cur.subject || '全科',
      accuracy: pct(correctCount, ids.length)
    };
    if (cur.mode === 'assess') {
      var scopeSubject = cur.subject && cur.subject !== '全科' ? cur.subject : null;
      var scopeQs = scopeSubject ? qs.filter(function (q) { return q.subject === scopeSubject; }) : qs;
      var kpKeys = {};
      ids.forEach(function (id) {
        var q = byId.get(String(id));
        if (q) kpKeys[Core.kpKey(q.subject, q.knowledgePoint)] = 1;
      });
      result.coveredKps = Object.keys(kpKeys).length;
      result.weakest = weakestKps(qs, scopeSubject, 8);
      result.subjectStats = Core.computeSubjectStats(scopeQs, state.attempts);
    }
    state.current = null;
    save();
    ui.result = result;
    render();
  }

  function renderPracticeResult() {
    var r = ui.result;
    var byId = questionMap();
    var s = r.session;
    var wrongQs = (r.wrongIds || []).map(function (id) { return byId.get(String(id)); }).filter(Boolean);
    var wrongHtml = wrongQs.length
      ? '<ul class="wrong-mini-list">' + wrongQs.slice(0, 12).map(function (q) {
          return '<li><span class="badge type-' + esc(q.type) + '">' + (TYPE_LABEL[q.type] || q.type) + '</span>' +
            '<span class="wm-stem">' + esc(truncate(q.stem, 60)) + '</span>' +
            '<span class="wm-ans">正确答案：<b>' + esc(formatAnswer(q)) + '</b></span></li>';
        }).join('') + '</ul>' + (wrongQs.length > 12 ? '<p class="muted">…… 还有 ' + (wrongQs.length - 12) + ' 道错题</p>' : '')
      : '<p class="muted">本组全部答对，太棒了！</p>';

    return '<section class="page result-page" data-testid="practice-result">' +
      '<div class="card result-hero">' +
        '<div class="result-hero-main">' +
          '<div class="result-kicker">练习完成</div>' +
          '<h1>' + esc(s.title) + '</h1>' +
          '<div class="result-stats">' +
            '<div class="rs"><span>题量</span><b>' + s.total + '</b></div>' +
            '<div class="rs"><span>正确率</span><b>' + r.accuracy + '%</b></div>' +
            '<div class="rs"><span>答对</span><b>' + s.correct + ' / ' + s.total + '</b></div>' +
            '<div class="rs"><span>用时</span><b>' + fmtDuration(s.durationSec) + '</b></div>' +
          '</div>' +
        '</div>' +
        '<div class="score-ring" style="--p:' + r.accuracy + '">' +
          '<svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="ring-bg"/><circle cx="60" cy="60" r="52" class="ring-fg" style="stroke-dasharray:' + (r.accuracy / 100 * 326.7).toFixed(1) + ' 326.7"/></svg>' +
          '<div class="score-num">' + r.accuracy + '<small>%</small></div>' +
        '</div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="card-head"><h2>知识点掌握度变化</h2><span class="muted">本次开始前 → 现在</span></div>' +
        renderKpChanges(r.kpChanges || []) +
      '</div>' +
      '<div class="card">' +
        '<div class="card-head"><h2>本组错题（' + wrongQs.length + '）</h2>' +
          (wrongQs.length ? '<button class="btn soft sm" data-act="retry-wrong">错题重练</button>' : '') +
        '</div>' +
        wrongHtml +
      '</div>' +
      '<div class="result-actions">' +
        '<button class="btn primary" data-act="again">再来一组</button>' +
        '<button class="btn ghost" data-act="go-home">返回首页</button>' +
      '</div>' +
    '</section>';
  }

  /* ================= 掌握度测评 ================= */

  function renderAssess() {
    if (ui.result && ui.result.mode === 'assess') return renderAssessReport();
    if (state.current && state.current.mode === 'assess') return renderPracticeSession();
    var qs = allQuestions();
    if (!qs.length) return emptyPage('掌握度测评', '题库为空', '没有可用的题目，无法组卷。');
    var subjects = subjectList(qs);
    var scope = ui.assessScope;
    if (scope && subjects.indexOf(scope) < 0) scope = '';
    var paper = Core.buildAssessmentPaper(qs, state, { subject: scope || null, max: 30 });
    var kpKeys = {};
    paper.forEach(function (q) { kpKeys[Core.kpKey(q.subject, q.knowledgePoint)] = 1; });
    var scopeLabel = scope || '全科';

    return '<section class="page assess-page" data-testid="assess-setup">' +
      pageHead('掌握度测评', '按知识点智能组卷，全面评估当前掌握水平') +
      '<div class="card setup-card">' +
        '<div class="setup-block">' +
          '<div class="setup-label">测评范围</div>' +
          '<div class="chips">' +
            '<button class="chip' + (!scope ? ' active' : '') + '" data-act="as-scope" data-scope="">全科</button>' +
            subjects.map(function (s) {
              return '<button class="chip' + (scope === s ? ' active' : '') + '" data-act="as-scope" data-scope="' + esc(s) + '">' + esc(s) + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
        '<div class="assess-preview">' +
          '<div class="ap-item"><span>预计题量</span><b>' + paper.length + '</b></div>' +
          '<div class="ap-item"><span>覆盖知识点</span><b>' + Object.keys(kpKeys).length + '</b></div>' +
          '<div class="ap-item"><span>当前范围</span><b>' + esc(scopeLabel) + '</b></div>' +
        '</div>' +
        '<ul class="assess-rules">' +
          '<li>按知识点分组组卷，每个知识点最多 2 题，总数上限 30 题。</li>' +
          '<li>优先抽取未测 / 薄弱知识点下作答次数较少的题目。</li>' +
          '<li>答题即时反馈，<b>测评结果计入掌握度</b>。</li>' +
        '</ul>' +
        '<div class="setup-foot">' +
          '<div class="setup-preview">测评结束后生成报告：正确率、覆盖知识点、各学科掌握度、最薄弱 8 个知识点。</div>' +
          '<button class="btn primary lg" data-act="as-start">开始测评</button>' +
        '</div>' +
      '</div>' +
    '</section>';
  }

  function startAssess() {
    var qs = allQuestions();
    var scope = ui.assessScope || '';
    var paper = Core.buildAssessmentPaper(qs, state, { subject: scope || null, max: 30 });
    if (!paper.length) { toast('该范围下暂无题目'); return; }
    var subjectLabel = scope || '全科';
    state.current = {
      id: genId('a'),
      mode: 'assess',
      title: '掌握度测评 · ' + subjectLabel,
      subject: subjectLabel,
      ids: paper.map(function (q) { return String(q.id); }),
      idx: 0,
      responses: {},
      startedAt: Date.now(),
      optionOrders: {},
      kpBefore: snapshotMastery(qs),
      config: { scope: scope }
    };
    ui.draft = {};
    ui.shownKey = '';
    ui.qShownAt = Date.now();
    save();
    go('assess');
  }

  function renderAssessReport() {
    var r = ui.result;
    var s = r.session;
    var subjStats = r.subjectStats || [];
    var weakest = r.weakest || [];
    var changedAll = (r.kpChanges || []).filter(function (c) {
      if (c.before === c.after) return false;
      if (c.before === null && c.after === 0) return false; // 未测 → 0 不算变化
      return true;
    }).sort(function (a, b) {
      var da = (a.after === null ? 0 : a.after) - (a.before === null ? 0 : a.before);
      var db = (b.after === null ? 0 : b.after) - (b.before === null ? 0 : b.before);
      return db - da;
    });
    var changed = changedAll.slice(0, 12);

    var subjHtml = subjStats.length
      ? subjStats.map(function (sub) {
          var m = sub.mastery === null ? null : Math.round(sub.mastery);
          var lv = m === null ? 'unmeasured' : Core.levelOf(m);
          return '<div class="bar-row">' +
            '<span class="bar-name">' + esc(sub.subject) + '</span>' +
            '<div class="progress grow"><div class="progress-fill" style="width:' + (m || 0) + '%"></div></div>' +
            '<span class="bar-val">' + (m === null ? '未测' : m + '%') + '</span>' +
            '<span class="badge level-' + lv + '">' + LEVEL_LABEL[lv] + '</span>' +
          '</div>';
        }).join('')
      : '<p class="muted">暂无学科数据。</p>';

    var weakestHtml = weakest.length
      ? '<div class="weak-grid">' + weakest.map(function (k) {
          return '<div class="weak-card">' +
            '<div class="wc-top"><span class="badge level-' + k.level + '">' + LEVEL_LABEL[k.level] + '</span><span class="wc-val">' + (k.mastery === null ? '—' : k.mastery + '%') + '</span></div>' +
            '<div class="wc-name">' + esc(k.knowledgePoint) + '</div>' +
            '<div class="wc-sub">' + esc(k.subject) + ' · 作答 ' + k.attempts + ' 次</div>' +
            '<div class="progress"><div class="progress-fill" style="width:' + (k.mastery || 0) + '%"></div></div>' +
            '<button class="btn soft sm" data-act="kp-practice" data-subject="' + esc(k.subject) + '" data-kp="' + esc(k.knowledgePoint) + '">专项练习</button>' +
          '</div>';
        }).join('') + '</div>'
      : '<p class="muted">暂无知识点数据。</p>';

    return '<section class="page result-page" data-testid="assess-report">' +
      '<div class="card result-hero">' +
        '<div class="result-hero-main">' +
          '<div class="result-kicker">测评报告 · ' + esc(r.scope) + '</div>' +
          '<h1>' + esc(s.title) + '</h1>' +
          '<div class="result-stats">' +
            '<div class="rs"><span>总体正确率</span><b>' + r.accuracy + '%</b></div>' +
            '<div class="rs"><span>覆盖知识点</span><b>' + (r.coveredKps || 0) + '</b></div>' +
            '<div class="rs"><span>作答题量</span><b>' + s.correct + ' / ' + s.total + '</b></div>' +
            '<div class="rs"><span>用时</span><b>' + fmtDuration(s.durationSec) + '</b></div>' +
          '</div>' +
        '</div>' +
        '<div class="score-ring">' +
          '<svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="ring-bg"/><circle cx="60" cy="60" r="52" class="ring-fg" style="stroke-dasharray:' + (r.accuracy / 100 * 326.7).toFixed(1) + ' 326.7"/></svg>' +
          '<div class="score-num">' + r.accuracy + '<small>%</small></div>' +
        '</div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="card-head"><h2>各学科掌握度</h2><span class="muted">已测知识点 mastery 平均值</span></div>' +
        '<div class="bar-list">' + subjHtml + '</div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="card-head"><h2>最薄弱的 8 个知识点</h2><span class="muted">优先补强</span></div>' +
        weakestHtml +
      '</div>' +
      '<div class="card">' +
        '<div class="card-head"><h2>与测评前相比的掌握度变化</h2><span class="muted">测评前 → 现在' + (changedAll.length > 12 ? ' · 显示变化最大的 12 个（共 ' + changedAll.length + ' 个）' : '') + '</span></div>' +
        (changed.length ? renderKpChanges(changed) : '<p class="muted">本次测评未产生掌握度变化（继续加油）。</p>') +
      '</div>' +
      '<p class="page-note center">测评结果已计入掌握度；数据保存在本机浏览器。</p>' +
      '<div class="result-actions">' +
        '<button class="btn primary" data-act="assess-again">再测一次</button>' +
        '<button class="btn ghost" data-act="go-home">返回首页</button>' +
      '</div>' +
    '</section>';
  }

  /* ================= 考试 ================= */

  function renderExam() {
    if (ui.result && ui.result.mode === 'exam') return renderExamResult();
    var cur = state.current;
    if (cur && cur.mode === 'exam') {
      if (cur.examEndsAt && Date.now() >= cur.examEndsAt) {
        finishExam(true);
        return renderExamResult();
      }
      return renderExamSession();
    }
    return renderExamSetup();
  }

  function examAutoDuration(count) { return Math.max(60, 72 * count); }

  function renderExamSetup() {
    var qs = allQuestions();
    if (!qs.length) return emptyPage('模拟考试', '题库为空', '没有可用的题目。');
    var subjects = subjectList(qs);
    var cfg = ui.exam;
    cfg.subjects = cfg.subjects.filter(function (s) { return subjects.indexOf(s) >= 0; });
    var pool = filterQuestions(qs, { subjects: cfg.subjects }).length;
    var paperCount = Math.min(cfg.count, pool);
    var autoSec = examAutoDuration(paperCount);
    var autoMin = Math.round(autoSec / 60);
    var durSec = cfg.duration === 'auto' ? autoSec : cfg.duration * 60;
    var counts = [20, 25, 50, 100];
    var durs = [['auto', '默认（72 秒/题）'], [15, '15 分钟'], [30, '30 分钟'], [45, '45 分钟'], [60, '60 分钟']];

    return '<section class="page exam-page" data-testid="exam-setup">' +
      pageHead('模拟考试', '限时作答 · 答题卡 · 交卷统计') +
      '<div class="card setup-card">' +
        '<div class="setup-block">' +
          '<div class="setup-label">学科 <span class="muted">（可多选，不选 = 全科）</span></div>' +
          '<div class="chips">' +
            '<button class="chip' + (cfg.subjects.length === 0 ? ' active' : '') + '" data-act="ex-subject" data-subject="">全科</button>' +
            subjects.map(function (s) {
              return '<button class="chip' + (cfg.subjects.indexOf(s) >= 0 ? ' active' : '') + '" data-act="ex-subject" data-subject="' + esc(s) + '">' + esc(s) + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
        '<div class="setup-block">' +
          '<div class="setup-label">题量</div>' +
          '<div class="chips">' +
            counts.map(function (c) {
              return '<button class="chip' + (cfg.count === c ? ' active' : '') + '" data-act="ex-count" data-count="' + c + '">' + c + ' 题</button>';
            }).join('') +
          '</div>' +
        '</div>' +
        '<div class="setup-block">' +
          '<div class="setup-label">时长 <span class="muted">（默认每题 72 秒' + (cfg.duration === 'auto' ? '，本卷约 ' + autoMin + ' 分钟' : '') + '）</span></div>' +
          '<div class="chips">' +
            durs.map(function (d) {
              return '<button class="chip' + (cfg.duration === d[0] ? ' active' : '') + '" data-act="ex-duration" data-dur="' + d[0] + '">' + d[1] + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
        '<div class="assess-preview">' +
          '<div class="ap-item"><span>可抽题量</span><b>' + paperCount + '</b></div>' +
          '<div class="ap-item"><span>考试时长</span><b>' + Math.round(durSec / 60) + ' 分钟</b></div>' +
          '<div class="ap-item"><span>交卷方式</span><b>手动 / 到点自动</b></div>' +
        '</div>' +
        '<div class="setup-foot">' +
          '<div class="setup-preview">' + (pool < cfg.count ? '当前筛选下只有 ' + pool + ' 题，将按实际题量组卷。' : '交卷后按百分制计分，并写入掌握度统计。') + '</div>' +
          '<button class="btn primary lg" data-act="ex-start">开始考试</button>' +
        '</div>' +
      '</div>' +
    '</section>';
  }

  function startExam() {
    var qs = allQuestions();
    var cfg = ui.exam;
    var paper = Core.buildPracticePaper(qs, { subjects: cfg.subjects.slice(), mode: 'random', count: cfg.count, shuffleOptions: false }, state);
    if (!paper.length) { toast('当前条件下没有题目'); return; }
    var durSec = cfg.duration === 'auto' ? examAutoDuration(paper.length) : cfg.duration * 60;
    durSec = Math.max(60, Math.round(durSec));
    var subjLabel = cfg.subjects.length ? cfg.subjects.join('、') : '全科';
    var now = Date.now();
    state.current = {
      id: genId('e'),
      mode: 'exam',
      title: '模拟考试 · ' + subjLabel,
      subject: subjLabel,
      ids: paper.map(function (q) { return String(q.id); }),
      idx: 0,
      responses: {},
      startedAt: now,
      examDurationSec: durSec,
      examEndsAt: now + durSec * 1000,
      optionOrders: {},
      kpBefore: {},
      config: { subjects: cfg.subjects.slice(), count: cfg.count, duration: cfg.duration }
    };
    save();
    go('exam');
  }

  function renderExamSession() {
    var cur = state.current;
    var byId = questionMap();
    cur.ids = cur.ids.filter(function (id) { return byId.has(String(id)); });
    if (!cur.ids.length) { state.current = null; save(); return renderExamSetup(); }
    if (cur.idx >= cur.ids.length) cur.idx = cur.ids.length - 1;
    var qid = String(cur.ids[cur.idx]);
    var q = byId.get(qid);
    if (!q) { state.current = null; save(); return renderExamSetup(); }

    var answeredCount = 0;
    cur.ids.forEach(function (id) {
      var v = cur.responses[id];
      if (v !== undefined && String(v).trim() !== '') answeredCount++;
    });
    var remain = (cur.examEndsAt || Date.now()) - Date.now();
    var card = cur.ids.map(function (id, i) {
      var v = cur.responses[id];
      var has = v !== undefined && String(v).trim() !== '';
      var cls = 'ans-cell' + (has ? ' answered' : '') + (i === cur.idx ? ' current' : '');
      return '<button class="' + cls + '" data-act="exam-goto" data-idx="' + i + '">' + (i + 1) + '</button>';
    }).join('');

    return '<section class="page session-page exam-session-page" data-testid="exam-session">' +
      '<div class="card session-top exam-top">' +
        '<div class="session-top-row">' +
          '<div class="session-title-wrap"><span class="session-kind">模拟考试</span><span class="session-title">' + esc(cur.title) + '</span></div>' +
          '<div class="exam-timer' + (remain < 300000 ? ' urgent' : '') + '" id="exam-timer">' + fmtClock(remain) + '</div>' +
          '<div class="session-stat"><span>已答</span><b>' + answeredCount + ' / ' + cur.ids.length + '</b></div>' +
          '<button class="btn primary sm" data-act="exam-submit">交卷</button>' +
          '<button class="btn ghost sm" data-act="exit-session">退出</button>' +
        '</div>' +
        '<div class="progress"><div class="progress-fill" style="width:' + Math.round(answeredCount / cur.ids.length * 100) + '%"></div></div>' +
      '</div>' +
      '<div class="exam-layout">' +
        '<div class="card q-card">' +
          '<div class="q-meta">' +
            '<span class="badge type-' + esc(q.type) + '">' + (TYPE_LABEL[q.type] || q.type) + '</span>' +
            '<span class="tag">' + esc(q.subject) + '</span>' +
            '<span class="tag">' + esc(q.knowledgePoint || '未分类') + '</span>' +
            '<span class="stars">' + stars(q.difficulty) + '</span>' +
            '<span class="q-no">第 ' + (cur.idx + 1) + ' 题</span>' +
          '</div>' +
          '<div class="q-stem">' + esc(q.stem) + '</div>' +
          renderExamOptions(q, cur.responses[qid]) +
          '<div class="q-actions exam-nav">' +
            '<button class="btn ghost" data-act="exam-prev"' + (cur.idx === 0 ? ' disabled' : '') + '>上一题</button>' +
            '<button class="btn primary" data-act="exam-next">' + (cur.idx === cur.ids.length - 1 ? '已是最后一题' : '下一题') + '</button>' +
          '</div>' +
        '</div>' +
        '<aside class="card answer-card">' +
          '<div class="card-head"><h2>答题卡</h2><span class="muted">已答 ' + answeredCount + ' / ' + cur.ids.length + '</span></div>' +
          '<div class="answer-grid">' + card + '</div>' +
          '<div class="answer-legend"><span><i class="cell-dot answered"></i>已答</span><span><i class="cell-dot current"></i>当前</span><span><i class="cell-dot"></i>未答</span></div>' +
          '<p class="muted small">点击题号可跳转。交卷后按百分制计分并写入掌握度。</p>' +
        '</aside>' +
      '</div>' +
      '<div class="q-footnote">键盘：1-6 选择选项 · Enter 下一题 · 倒计时结束自动交卷</div>' +
    '</section>';
  }

  function renderExamOptions(q, response) {
    if (q.type === 'fill') {
      var val = response == null ? '' : String(response);
      return '<div class="fill-wrap"><input id="exam-fill-input" class="fill-input" type="text" autocomplete="off" placeholder="请输入答案" value="' + esc(val) + '"><span class="fill-tip">输入即保存</span></div>';
    }
    var opts;
    if (q.type === 'judge') opts = [{ key: '对', text: '对（正确）' }, { key: '错', text: '错（错误）' }];
    else opts = (q.options || []).map(function (t, i) { return { key: String.fromCharCode(65 + i), text: t }; });
    var selected = normalizeSelection(q.type, response);
    return '<div class="opts' + (q.type === 'multiple' ? ' multi' : '') + '" data-type="' + esc(q.type) + '">' +
      opts.map(function (o) {
        var cls = 'opt' + (selected.indexOf(o.key) >= 0 ? ' selected' : '');
        return '<button class="' + cls + '" data-act="ex-opt" data-opt="' + esc(o.key) + '"><span class="opt-key">' + esc(o.key) + '</span><span class="opt-text">' + esc(o.text) + '</span>' +
          (q.type === 'multiple' && selected.indexOf(o.key) >= 0 ? '<span class="opt-check">✓</span>' : '') + '</button>';
      }).join('') +
    '</div>';
  }

  function examSelect(optKey) {
    var cur = state.current;
    if (!cur || cur.mode !== 'exam') return;
    var q = questionMap().get(String(cur.ids[cur.idx]));
    if (!q) return;
    var qid = String(cur.ids[cur.idx]);
    if (q.type === 'multiple') {
      var curVal = cur.responses[qid] ? String(cur.responses[qid]) : '';
      var arr = curVal.split('').filter(Boolean);
      var i = arr.indexOf(optKey);
      if (i >= 0) arr.splice(i, 1); else arr.push(optKey);
      arr.sort();
      if (arr.length) cur.responses[qid] = arr.join(''); else delete cur.responses[qid];
    } else {
      cur.responses[qid] = optKey;
    }
    save();
    render();
  }

  function examNext() {
    var cur = state.current;
    if (!cur || cur.mode !== 'exam') return;
    if (cur.idx < cur.ids.length - 1) {
      cur.idx++;
      save();
      render();
    } else {
      toast('已经是最后一题，可以交卷了');
    }
  }

  function examPrev() {
    var cur = state.current;
    if (!cur || cur.mode !== 'exam') return;
    if (cur.idx > 0) { cur.idx--; save(); render(); }
  }

  function startExamTimer() {
    if (ui.examTimer) { clearInterval(ui.examTimer); ui.examTimer = null; }
    var cur = state.current;
    if (!cur || cur.mode !== 'exam' || !cur.examEndsAt) return;
    var tick = function () {
      var c = state.current;
      if (!c || c.mode !== 'exam' || c.id !== cur.id) {
        if (ui.examTimer) { clearInterval(ui.examTimer); ui.examTimer = null; }
        return;
      }
      var remain = c.examEndsAt - Date.now();
      if (remain <= 0) {
        if (ui.examTimer) { clearInterval(ui.examTimer); ui.examTimer = null; }
        finishExam(true);
        return;
      }
      var el = document.getElementById('exam-timer');
      if (el) {
        el.textContent = fmtClock(remain);
        if (remain < 300000) el.classList.add('urgent');
      }
    };
    tick();
    ui.examTimer = setInterval(tick, 250);
  }

  function confirmExamSubmit() {
    var cur = state.current;
    if (!cur || cur.mode !== 'exam') return;
    var answered = 0;
    cur.ids.forEach(function (id) {
      var v = cur.responses[id];
      if (v !== undefined && String(v).trim() !== '') answered++;
    });
    var unanswered = cur.ids.length - answered;
    modalConfirm('确定交卷吗？', '已答 ' + answered + ' 题，未答 ' + unanswered + ' 题。交卷后不能修改。', '确认交卷', 'exam-submit-confirm');
  }

  function finishExam(auto) {
    var cur = state.current;
    if (!cur || cur.mode !== 'exam') return;
    var qs = allQuestions();
    var byId = questionMap();
    var endedAt = Date.now();
    var ids = cur.ids.filter(function (id) { return byId.has(String(id)); });
    var correctCount = 0, answeredCount = 0;
    var items = [];
    var wrongItems = [];
    ids.forEach(function (id) {
      var q = byId.get(String(id));
      var resp = cur.responses[id];
      var has = resp !== undefined && String(resp).trim() !== '';
      if (!has) {
        items.push({ qid: String(id), correct: false, answered: false, response: null });
        wrongItems.push({ qid: String(id), response: null, unanswered: true });
        return;
      }
      answeredCount++;
      var ok = Core.gradeAnswer(q, resp);
      if (ok) correctCount++;
      state.attempts.push({ qid: String(id), ts: endedAt, correct: ok, ms: 0, mode: 'exam' });
      if (ok) {
        if (state.wrong[id]) delete state.wrong[id];
      } else {
        var prev = state.wrong[id];
        state.wrong[id] = { count: prev ? prev.count + 1 : 1, ts: endedAt };
        wrongItems.push({ qid: String(id), response: resp, unanswered: false });
      }
      items.push({ qid: String(id), correct: ok, answered: true, response: resp });
    });

    var durationSec = Math.max(1, Math.round((endedAt - (cur.startedAt || endedAt)) / 1000));
    var session = {
      id: cur.id,
      mode: 'exam',
      title: cur.title,
      subject: cur.subject || '全科',
      startedAt: cur.startedAt,
      endedAt: endedAt,
      total: ids.length,
      correct: correctCount,
      durationSec: durationSec
    };
    state.sessions.push(session);

    var bySubjectMap = {};
    items.forEach(function (it) {
      var q = byId.get(it.qid);
      if (!q) return;
      var s = q.subject || '未分类';
      if (!bySubjectMap[s]) bySubjectMap[s] = { subject: s, total: 0, correct: 0, answered: 0 };
      bySubjectMap[s].total++;
      if (it.answered) bySubjectMap[s].answered++;
      if (it.correct) bySubjectMap[s].correct++;
    });
    var bySubject = Object.keys(bySubjectMap).map(function (k) { return bySubjectMap[k]; });

    var result = {
      mode: 'exam',
      auto: !!auto,
      session: session,
      items: items,
      wrongItems: wrongItems,
      bySubject: bySubject,
      score: pct(correctCount, ids.length),
      wrongOnly: false
    };
    state.current = null;
    save();
    ui.result = result;
    render();
  }

  function renderExamResult() {
    var r = ui.result;
    var s = r.session;
    var byId = questionMap();
    var wrongItems = r.wrongItems || [];
    if (r.wrongOnly) return renderExamWrongReview(r);

    var subjRows = (r.bySubject || []).map(function (b) {
      var acc = pct(b.correct, b.total);
      return '<div class="bar-row">' +
        '<span class="bar-name">' + esc(b.subject) + '</span>' +
        '<div class="progress grow"><div class="progress-fill" style="width:' + acc + '%"></div></div>' +
        '<span class="bar-val">' + b.correct + '/' + b.total + '</span>' +
        '<span class="badge level-' + (acc >= 60 ? 'good' : 'weak') + '">' + acc + '%</span>' +
      '</div>';
    }).join('');

    var wrongByKp = {};
    var kpOrder = [];
    wrongItems.forEach(function (it) {
      var q = byId.get(String(it.qid));
      if (!q) return;
      var key = Core.kpKey(q.subject, q.knowledgePoint);
      if (!wrongByKp[key]) { wrongByKp[key] = { subject: q.subject, kp: q.knowledgePoint, items: [] }; kpOrder.push(key); }
      wrongByKp[key].items.push({ it: it, q: q });
    });
    var wrongHtml = kpOrder.length
      ? kpOrder.map(function (key) {
          var g = wrongByKp[key];
          return '<div class="wrong-group">' +
            '<div class="wg-head"><span class="tag">' + esc(g.subject) + '</span><b>' + esc(g.kp) + '</b><span class="muted">' + g.items.length + ' 题</span></div>' +
            '<ul class="wrong-mini-list">' + g.items.map(function (x) {
              var q = x.q, it = x.it;
              return '<li><span class="badge type-' + esc(q.type) + '">' + (TYPE_LABEL[q.type] || q.type) + '</span>' +
                '<span class="wm-stem">' + esc(truncate(q.stem, 56)) + '</span>' +
                '<span class="wm-ans">' + (it.unanswered ? '未作答' : '你的答案：' + esc(formatResponse(q, it.response))) + ' · 正确：<b>' + esc(formatAnswer(q)) + '</b></span></li>';
            }).join('') + '</ul>' +
          '</div>';
        }).join('')
      : '<p class="muted">全部答对，太棒了！</p>';

    var unanswered = wrongItems.filter(function (x) { return x.unanswered; }).length;

    return '<section class="page result-page" data-testid="exam-result">' +
      '<div class="card result-hero">' +
        '<div class="result-hero-main">' +
          '<div class="result-kicker">' + (r.auto ? '考试时间到 · 已自动交卷' : '考试已交卷') + '</div>' +
          '<h1>' + esc(s.title) + '</h1>' +
          '<div class="result-stats">' +
            '<div class="rs"><span>得分</span><b>' + r.score + '</b></div>' +
            '<div class="rs"><span>正确数</span><b>' + s.correct + ' / ' + s.total + '</b></div>' +
            '<div class="rs"><span>用时</span><b>' + fmtDuration(s.durationSec) + '</b></div>' +
            '<div class="rs"><span>未作答</span><b>' + unanswered + '</b></div>' +
          '</div>' +
        '</div>' +
        '<div class="score-ring">' +
          '<svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="ring-bg"/><circle cx="60" cy="60" r="52" class="ring-fg" style="stroke-dasharray:' + (r.score / 100 * 326.7).toFixed(1) + ' 326.7"/></svg>' +
          '<div class="score-num">' + r.score + '<small>分</small></div>' +
        '</div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="card-head"><h2>按学科汇总</h2></div>' +
        '<div class="bar-list">' + (subjRows || '<p class="muted">暂无数据</p>') + '</div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="card-head"><h2>错题（按知识点，' + wrongItems.length + ' 题）</h2>' +
          (wrongItems.length ? '<button class="btn soft sm" data-act="exam-wrong-only">只看错题</button>' : '') +
        '</div>' +
        wrongHtml +
      '</div>' +
      '<div class="result-actions">' +
        (wrongItems.length ? '<button class="btn primary" data-act="exam-wrong-only">只看错题</button>' : '') +
        '<button class="btn ghost" data-act="go-home">返回首页</button>' +
      '</div>' +
    '</section>';
  }

  function renderExamWrongReview(r) {
    var byId = questionMap();
    var cards = (r.wrongItems || []).map(function (it) {
      var q = byId.get(String(it.qid));
      if (!q) return '';
      var selected = it.response === null ? [] : normalizeSelection(q.type, it.response);
      var optsHtml = '';
      if (q.type === 'fill') {
        optsHtml = '<div class="review-fill">你的答案：<b>' + (it.unanswered ? '未作答' : esc(String(it.response))) + '</b>　正确答案：<b>' + esc(formatAnswer(q)) + '</b></div>';
      } else {
        var opts = q.type === 'judge'
          ? [{ key: '对', text: '对（正确）' }, { key: '错', text: '错（错误）' }]
          : (q.options || []).map(function (t, i) { return { key: String.fromCharCode(65 + i), text: t }; });
        optsHtml = '<div class="opts">' + opts.map(function (o) {
          var cls = 'opt';
          if (isCorrectOption(q, o.key)) cls += ' correct';
          else if (selected.indexOf(o.key) >= 0) cls += ' wrong';
          return '<div class="' + cls + '"><span class="opt-key">' + esc(o.key) + '</span><span class="opt-text">' + esc(o.text) + '</span></div>';
        }).join('') + '</div>';
      }
      return '<div class="card review-card">' +
        '<div class="q-meta"><span class="badge type-' + esc(q.type) + '">' + (TYPE_LABEL[q.type] || q.type) + '</span>' +
        '<span class="tag">' + esc(q.subject) + '</span><span class="tag">' + esc(q.knowledgePoint || '') + '</span></div>' +
        '<div class="q-stem">' + esc(q.stem) + '</div>' + optsHtml +
        (it.unanswered ? '<div class="fb-line"><b>你的答案：</b>未作答</div>' : '') +
        '<div class="fb-line"><b>正确答案：</b>' + esc(formatAnswer(q)) + '</div>' +
        (q.explanation ? '<div class="fb-line"><b>解析：</b>' + esc(q.explanation) + '</div>' : '') +
        (q.source ? '<div class="fb-line muted"><b>出处：</b>' + esc(q.source) + '</div>' : '') +
      '</div>';
    }).join('');

    return '<section class="page result-page" data-testid="exam-wrong-review">' +
      pageHead('只看错题', '共 ' + (r.wrongItems || []).length + ' 题 · 得分 ' + r.score,
        '<button class="btn ghost" data-act="exam-back-result">返回成绩</button>') +
      (cards || '<div class="card empty-state"><h2>没有错题</h2><p>这次考试全部答对。</p></div>') +
    '</section>';
  }

  /* ================= 题库 ================= */

  function filteredBankQuestions() {
    var qs = allQuestions();
    var query = (ui.bankQuery || '').trim().toLowerCase();
    return qs.filter(function (q) {
      if (ui.bankSubject && q.subject !== ui.bankSubject) return false;
      if (ui.bankKp && Core.kpKey(q.subject, q.knowledgePoint) !== ui.bankKp) return false;
      if (ui.bankFlag === 'wrong' && !state.wrong[String(q.id)]) return false;
      if (ui.bankFlag === 'fav' && !state.favorites[String(q.id)]) return false;
      if (!query) return true;
      var hay = [q.stem, q.subject, q.knowledgePoint, q.chapter, q.explanation, q.source, q.id].join(' ').toLowerCase();
      return hay.indexOf(query) >= 0;
    });
  }

  function renderBank() {
    var qs = allQuestions();
    var subjects = subjectList(qs);
    if (ui.bankSubject && subjects.indexOf(ui.bankSubject) < 0) { ui.bankSubject = ''; ui.bankKp = ''; }
    var kps = kpList(qs, ui.bankSubject ? [ui.bankSubject] : null);
    if (ui.bankKp && !kps.some(function (k) { return k.key === ui.bankKp; })) ui.bankKp = '';
    var builtin = bankQuestions().length;
    var custom = (state.customQuestions || []).length;

    return '<section class="page bank-page" data-testid="bank">' +
      '<div class="page-head">' +
        '<div><h1>题库</h1><p class="muted">共 ' + qs.length + ' 题 · 内置 ' + builtin + ' 题 · 自定义 ' + custom + ' 题</p></div>' +
        '<div class="head-actions">' +
          '<button class="btn primary" data-act="bank-import">导入题库</button>' +
          '<button class="btn ghost" data-act="export-state">导出学习数据</button>' +
          '<button class="btn ghost" data-act="import-state">导入学习数据</button>' +
          '<button class="btn ghost danger-text" data-act="reset-state">重置学习数据</button>' +
        '</div>' +
      '</div>' +
      '<div class="card bank-toolbar">' +
        '<input id="bank-search" class="input search" type="search" placeholder="搜索题干、知识点、学科、出处…" value="' + esc(ui.bankQuery) + '">' +
        '<select id="bank-subject" class="select">' +
          '<option value="">全部学科</option>' +
          subjects.map(function (s) { return '<option value="' + esc(s) + '"' + (ui.bankSubject === s ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') +
        '</select>' +
        '<select id="bank-kp" class="select">' +
          '<option value="">全部知识点</option>' +
          kps.map(function (k) { return '<option value="' + esc(k.key) + '"' + (ui.bankKp === k.key ? ' selected' : '') + '>' + esc(k.knowledgePoint) + '</option>'; }).join('') +
        '</select>' +
        '<div class="chips bank-flags">' +
          '<button class="chip' + (!ui.bankFlag ? ' active' : '') + '" data-act="bank-flag" data-flag="">全部</button>' +
          '<button class="chip' + (ui.bankFlag === 'wrong' ? ' active' : '') + '" data-act="bank-flag" data-flag="wrong">错题本 ' + Object.keys(state.wrong || {}).length + '</button>' +
          '<button class="chip' + (ui.bankFlag === 'fav' ? ' active' : '') + '" data-act="bank-flag" data-flag="fav">收藏 ' + Object.keys(state.favorites || {}).length + '</button>' +
        '</div>' +
      '</div>' +
      '<div id="bank-list" class="bank-list"></div>' +
      '<input type="file" id="bank-import-file" accept=".json,application/json" hidden>' +
      '<input type="file" id="state-import-file" accept=".json,application/json" hidden>' +
    '</section>';
  }

  function renderBankList() {
    var listEl = document.getElementById('bank-list');
    if (!listEl) return;
    var list = filteredBankQuestions();
    var pageSize = 20;
    var pages = Math.max(1, Math.ceil(list.length / pageSize));
    if (ui.bankPage > pages) ui.bankPage = pages;
    if (ui.bankPage < 1) ui.bankPage = 1;
    var start = (ui.bankPage - 1) * pageSize;
    var slice = list.slice(start, start + pageSize);

    var attemptsByQid = {};
    state.attempts.forEach(function (a) {
      if (!a) return;
      var k = String(a.qid);
      if (!attemptsByQid[k]) attemptsByQid[k] = { n: 0, c: 0 };
      attemptsByQid[k].n++;
      if (a.correct === true) attemptsByQid[k].c++;
    });

    if (!slice.length) {
      var emptyTitle = '没有匹配的题目';
      var emptyText = '换个关键词或清空筛选条件试试。';
      var emptyIcon = '🔍';
      if (ui.bankFlag === 'wrong' && !ui.bankQuery) { emptyTitle = '错题本还是空的'; emptyText = '做错的题会自动收进错题本，也可以到「练习 → 错题重练」集中复习。'; emptyIcon = '📕'; }
      else if (ui.bankFlag === 'fav' && !ui.bankQuery) { emptyTitle = '还没有收藏的题目'; emptyText = '在答题页或题目详情里点「收藏」，就能在这里找到它们。'; emptyIcon = '☆'; }
      listEl.innerHTML = '<div class="empty-state card"><div class="empty-emoji">' + emptyIcon + '</div><h2>' + emptyTitle + '</h2><p>' + emptyText + '</p></div>';
      return;
    }

    var rows = slice.map(function (q) {
      var st = attemptsByQid[String(q.id)];
      var side = st
        ? '<span class="muted">作答 ' + st.n + ' 次</span><span class="' + (st.c / st.n >= 0.6 ? 'ok-text' : 'bad-text') + '">正确率 ' + pct(st.c, st.n) + '%</span>'
        : '<span class="muted">未作答</span>';
      return '<button class="bank-row" data-act="bank-detail" data-qid="' + esc(q.id) + '">' +
        '<div class="bank-row-main">' +
          '<div class="bank-stem">' + esc(truncate(q.stem, 86)) + '</div>' +
          '<div class="bank-meta">' +
            '<span class="badge type-' + esc(q.type) + '">' + (TYPE_LABEL[q.type] || q.type) + '</span>' +
            '<span class="tag">' + esc(q.subject) + '</span>' +
            '<span class="tag">' + esc(q.knowledgePoint || '未分类') + '</span>' +
            '<span class="stars">' + stars(q.difficulty) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="bank-side">' + side + '</div>' +
      '</button>';
    }).join('');

    listEl.innerHTML =
      '<div class="bank-rows">' + rows + '</div>' +
      '<div class="pager">' +
        '<button class="btn ghost sm" data-act="bank-page" data-page="' + (ui.bankPage - 1) + '"' + (ui.bankPage <= 1 ? ' disabled' : '') + '>上一页</button>' +
        '<span class="pager-info">第 ' + ui.bankPage + ' / ' + pages + ' 页 · 共 ' + list.length + ' 题</span>' +
        '<button class="btn ghost sm" data-act="bank-page" data-page="' + (ui.bankPage + 1) + '"' + (ui.bankPage >= pages ? ' disabled' : '') + '>下一页</button>' +
      '</div>';
  }

  function openQuestionDetail(qid) {
    var q = questionMap().get(String(qid));
    if (!q) return;
    var fav = !!state.favorites[String(qid)];
    var attempts = state.attempts.filter(function (a) { return a && String(a.qid) === String(qid); }).sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
    var optsHtml = '';
    if (q.type !== 'fill' && q.type !== 'judge' && Array.isArray(q.options)) {
      optsHtml = '<ol class="detail-opts">' + q.options.map(function (o, i) {
        var letter = String.fromCharCode(65 + i);
        var ok = q.type === 'multiple' ? String(q.answer).indexOf(letter) >= 0 : String(q.answer).toUpperCase() === letter;
        return '<li class="' + (ok ? 'correct' : '') + '"><span class="opt-key">' + letter + '</span><span>' + esc(o) + '</span></li>';
      }).join('') + '</ol>';
    }
    var attHtml = attempts.length
      ? '<ul class="detail-attempts">' + attempts.slice(0, 10).map(function (a) {
          return '<li><span class="' + (a.correct ? 'ok-text' : 'bad-text') + '">' + (a.correct ? '✓ 正确' : '✗ 错误') + '</span>' +
            '<span>' + fmtDateTime(a.ts) + '</span><span class="muted">' + (MODE_LABEL[a.mode] || a.mode || '') + '</span></li>';
        }).join('') + '</ul>' + (attempts.length > 10 ? '<p class="muted">仅显示最近 10 次</p>' : '')
      : '<p class="muted">暂无作答记录</p>';

    openModal(
      '<div class="detail-head">' +
        '<div class="detail-badges">' +
          '<span class="badge type-' + esc(q.type) + '">' + (TYPE_LABEL[q.type] || q.type) + '</span>' +
          '<span class="tag">' + esc(q.subject) + '</span>' +
          '<span class="tag">' + esc(q.knowledgePoint || '未分类') + '</span>' +
          '<span class="stars">' + stars(q.difficulty) + '</span>' +
          '<span class="muted small">' + esc(q.id) + '</span>' +
        '</div>' +
        '<button class="btn ghost sm" data-act="modal-close">关闭</button>' +
      '</div>' +
      '<div class="detail-stem">' + esc(q.stem) + '</div>' +
      optsHtml +
      '<div class="detail-answer"><b>答案：</b>' + esc(formatAnswer(q)) + '</div>' +
      (q.explanation ? '<div class="detail-line"><b>解析：</b>' + esc(q.explanation) + '</div>' : '') +
      (q.source ? '<div class="detail-line muted"><b>出处：</b>' + esc(q.source) + '</div>' : '') +
      (q.chapter ? '<div class="detail-line muted"><b>章节：</b>' + esc(q.chapter) + '</div>' : '') +
      '<div class="detail-line"><b>作答记录</b></div>' + attHtml +
      '<div class="modal-actions">' +
        '<button class="btn ' + (fav ? 'soft' : 'ghost') + '" data-act="bank-fav" data-qid="' + esc(qid) + '">' + (fav ? '★ 取消收藏' : '☆ 收藏本题') + '</button>' +
        '<button class="btn primary" data-act="modal-close">完成</button>' +
      '</div>'
    );
  }

  /* ---------- 导入 / 导出 / 重置 ---------- */

  function exportState() {
    var copy = JSON.parse(JSON.stringify(state));
    delete copy.current;
    var now = new Date();
    var fileName = '齿间刷题-学习数据-' + now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) + '.json';
    if (window.AndroidApp && typeof window.AndroidApp.saveFile === 'function') {
      try {
        var saved = window.AndroidApp.saveFile(fileName, JSON.stringify(copy, null, 2));
        if (typeof saved === 'string' && saved.indexOf('error:') === 0) {
          toast('导出失败：' + saved.slice(6));
          return;
        }
        toast('已导出学习数据 JSON');
      } catch (e) {
        toast('导出失败');
      }
      return;
    }
    var blob = new Blob([JSON.stringify(copy, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    toast('已导出学习数据 JSON');
  }

  function handleStateImportFile(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var data;
      try { data = JSON.parse(String(reader.result || '')); }
      catch (e) { openModal('<h2 class="modal-title">导入失败</h2><p class="modal-text">文件不是有效的 JSON。</p><div class="modal-actions"><button class="btn primary" data-act="modal-close">知道了</button></div>'); return; }
      if (!data || typeof data !== 'object' || !Array.isArray(data.attempts)) {
        openModal('<h2 class="modal-title">导入失败</h2><p class="modal-text">文件缺少 attempts 字段，不是本软件导出的学习数据。</p><div class="modal-actions"><button class="btn primary" data-act="modal-close">知道了</button></div>');
        return;
      }
      var norm = normalizeState(data);
      ui.pendingImport = norm;
      modalConfirm(
        '导入学习数据？',
        '将覆盖当前学习数据：作答 ' + norm.attempts.length + ' 条、学习记录 ' + norm.sessions.length + ' 条、错题 ' + Object.keys(norm.wrong).length + ' 道、收藏 ' + Object.keys(norm.favorites).length + ' 道、自定义题目 ' + norm.customQuestions.length + ' 道。此操作不可撤销。',
        '确认导入', 'import-state-confirm'
      );
    };
    reader.readAsText(file, 'utf-8');
  }

  function normalizeImportedQuestion(raw, index) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: '不是题目对象' };
    var type = String(raw.type == null ? '' : raw.type).trim().toLowerCase();
    if (['single', 'multiple', 'judge', 'fill'].indexOf(type) < 0) return { error: 'type 必须为 single / multiple / judge / fill' };
    var stem = String(raw.stem == null ? '' : raw.stem).trim();
    if (!stem) return { error: '缺少题干 stem' };
    var id = raw.id == null ? '' : String(raw.id).trim();
    if (!id) return { error: '缺少题号 id' };
    var answer = raw.answer == null ? '' : raw.answer;
    var options;
    if (type === 'single' || type === 'multiple') {
      if (!Array.isArray(raw.options) || raw.options.length < 2) return { error: '选择题需要至少 2 个选项 options' };
      options = raw.options.map(function (o) { return String(o == null ? '' : o).trim(); });
      if (options.some(function (o) { return !o; })) return { error: 'options 存在空选项' };
      if (Array.isArray(answer)) answer = answer.join('');
      var letters = String(answer).toUpperCase().replace(/[^A-Z]/g, '');
      if (type === 'single') {
        if (letters.length !== 1) return { error: '单选题 answer 应为单个字母' };
      } else {
        letters = letters.split('').filter(function (c, i, a) { return a.indexOf(c) === i; }).sort().join('');
        if (letters.length < 2) return { error: '多选题 answer 应至少包含 2 个字母' };
      }
      for (var i = 0; i < letters.length; i++) {
        if (letters.charCodeAt(i) - 65 > options.length - 1) return { error: 'answer 超出选项范围' };
      }
      answer = letters;
    } else if (type === 'judge') {
      var norm = Core.normalizeJudge(answer);
      if (norm !== '对' && norm !== '错') return { error: '判断题 answer 应为 对 / 错' };
      answer = norm;
    } else {
      answer = String(answer).trim();
      if (!answer) return { error: '填空题缺少 answer' };
    }
    var subject = String(raw.subject == null ? '' : raw.subject).trim() || '自定义题库';
    var q = {
      id: id,
      type: type,
      stem: stem,
      answer: answer,
      explanation: String(raw.explanation == null ? '' : raw.explanation).trim(),
      subject: subject,
      chapter: String(raw.chapter == null ? '' : raw.chapter).trim(),
      knowledgePoint: String(raw.knowledgePoint == null ? '' : raw.knowledgePoint).trim() || '综合',
      difficulty: clamp(parseInt(raw.difficulty, 10) || 1, 1, 3),
      source: String(raw.source == null ? '' : raw.source).trim() || '自定义导入',
      custom: true
    };
    if (options) q.options = options;
    return { q: q };
  }

  function handleBankImportFile(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var data;
      try { data = JSON.parse(String(reader.result || '')); }
      catch (e) { openModal('<h2 class="modal-title">导入失败</h2><p class="modal-text">文件不是有效的 JSON。</p><div class="modal-actions"><button class="btn primary" data-act="modal-close">知道了</button></div>'); return; }
      var arr = Array.isArray(data) ? data : (data && Array.isArray(data.questions) ? data.questions : null);
      if (!arr) {
        openModal('<h2 class="modal-title">导入失败</h2><p class="modal-text">JSON 需为题目数组，或包含 questions 数组的对象。</p><div class="modal-actions"><button class="btn primary" data-act="modal-close">知道了</button></div>');
        return;
      }
      var existing = {};
      allQuestions().forEach(function (q) { existing[String(q.id)] = 1; });
      var added = [], errors = [];
      arr.forEach(function (raw, i) {
        var res = normalizeImportedQuestion(raw, i);
        if (res.error) { errors.push('第 ' + (i + 1) + ' 题：' + res.error); return; }
        if (existing[res.q.id]) { errors.push('第 ' + (i + 1) + ' 题：题号 ' + res.q.id + ' 已存在，已跳过'); return; }
        existing[res.q.id] = 1;
        added.push(res.q);
      });
      if (added.length) {
        state.customQuestions = (state.customQuestions || []).concat(added);
        save();
      }
      render();
      var errHtml = errors.length
        ? '<ul class="import-errors">' + errors.slice(0, 12).map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('') + '</ul>' + (errors.length > 12 ? '<p class="muted">…… 另有 ' + (errors.length - 12) + ' 条问题</p>' : '')
        : '';
      openModal(
        '<h2 class="modal-title">题库导入完成</h2>' +
        '<p class="modal-text">共读取 ' + arr.length + ' 题：成功导入 <b>' + added.length + '</b> 题，跳过 <b>' + (arr.length - added.length) + '</b> 题。' + (added.length ? '已加入「自定义题库」，立即生效。' : '') + '</p>' +
        errHtml +
        '<div class="modal-actions"><button class="btn primary" data-act="modal-close">知道了</button></div>'
      );
    };
    reader.readAsText(file, 'utf-8');
  }

  /* ================= 分析 ================= */

  function radarSvg(subjects) {
    var n = subjects.length;
    var W = 360, H = 320, cx = 180, cy = 158, R = 96;
    var pt = function (i, r) {
      var ang = -Math.PI / 2 + i * 2 * Math.PI / n;
      return [cx + Math.cos(ang) * r, cy + Math.sin(ang) * r];
    };
    var s = '<svg class="chart-svg radar" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="学科掌握度雷达图">';
    [0.25, 0.5, 0.75, 1].forEach(function (f) {
      var pts = [];
      for (var i = 0; i < n; i++) { var p = pt(i, R * f); pts.push(p[0].toFixed(1) + ',' + p[1].toFixed(1)); }
      s += '<polygon points="' + pts.join(' ') + '" fill="none" stroke="#e2e8f0" stroke-width="1"/>';
    });
    for (var i = 0; i < n; i++) {
      var e = pt(i, R);
      s += '<line x1="' + cx + '" y1="' + cy + '" x2="' + e[0].toFixed(1) + '" y2="' + e[1].toFixed(1) + '" stroke="#e2e8f0" stroke-width="1"/>';
      var l = pt(i, R + 20);
      var anchor = Math.abs(l[0] - cx) < 8 ? 'middle' : (l[0] > cx ? 'start' : 'end');
      var val = subjects[i].mastery === null ? '未测' : Math.round(subjects[i].mastery) + '%';
      var color = subjects[i].mastery === null ? '#b45309' : '#334155';
      s += '<text x="' + l[0].toFixed(1) + '" y="' + l[1].toFixed(1) + '" text-anchor="' + anchor + '" font-size="10.5" fill="' + color + '">' + esc(shortSubject(subjects[i].subject)) + '</text>';
      s += '<text x="' + l[0].toFixed(1) + '" y="' + (l[1] + 13).toFixed(1) + '" text-anchor="' + anchor + '" font-size="10" font-weight="600" fill="' + color + '">' + val + '</text>';
    }
    var poly = subjects.map(function (sub, i) {
      var v = sub.mastery === null ? 0 : Math.max(0, Math.min(100, sub.mastery));
      var p = pt(i, R * v / 100);
      return p[0].toFixed(1) + ',' + p[1].toFixed(1);
    });
    s += '<polygon points="' + poly.join(' ') + '" fill="rgba(15,118,110,.18)" stroke="#0f766e" stroke-width="2" stroke-linejoin="round"/>';
    subjects.forEach(function (sub, i) {
      var v = sub.mastery === null ? 0 : Math.max(0, Math.min(100, sub.mastery));
      var p = pt(i, R * v / 100);
      s += '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3" fill="#0f766e"/>';
    });
    s += '</svg>';
    return s;
  }

  function bars7Svg(attempts) {
    var today = new Date();
    today.setHours(0, 0, 0, 0);
    var counts = {};
    attempts.forEach(function (a) { if (a && a.ts) { var k = Core.dayKey(a.ts); counts[k] = (counts[k] || 0) + 1; } });
    var days = [];
    for (var i = 6; i >= 0; i--) {
      var d = new Date(today.getTime());
      d.setDate(d.getDate() - i);
      var k = Core.dayKey(d.getTime());
      days.push({ d: d, count: counts[k] || 0 });
    }
    var max = 1;
    days.forEach(function (x) { if (x.count > max) max = x.count; });
    var W = 360, H = 176, baseY = 128, topY = 26, barW = 26;
    var gap = (W - 36) / 7;
    var s = '<svg class="chart-svg bars" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="最近 7 天答题柱状图">';
    [0.5, 1].forEach(function (f) {
      var y = baseY - (baseY - topY) * f;
      s += '<line x1="14" y1="' + y.toFixed(1) + '" x2="' + (W - 10) + '" y2="' + y.toFixed(1) + '" stroke="#f1f5f9" stroke-width="1"/>';
    });
    days.forEach(function (day, i) {
      var x = 18 + i * gap + (gap - barW) / 2;
      var h = Math.round((baseY - topY) * day.count / max);
      var y = baseY - h;
      var isToday = i === 6;
      if (day.count > 0) {
        s += '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barW + '" height="' + h + '" rx="5" fill="' + (isToday ? '#0f766e' : '#5eead4') + '"/>';
        s += '<text x="' + (x + barW / 2).toFixed(1) + '" y="' + (y - 6).toFixed(1) + '" text-anchor="middle" font-size="11" font-weight="600" fill="#0f766e">' + day.count + '</text>';
      } else {
        s += '<rect x="' + x.toFixed(1) + '" y="' + (baseY - 2) + '" width="' + barW + '" height="2" rx="1" fill="#e2e8f0"/>';
      }
      s += '<text x="' + (x + barW / 2).toFixed(1) + '" y="' + (baseY + 18) + '" text-anchor="middle" font-size="10" fill="#64748b">' + (day.d.getMonth() + 1) + '/' + day.d.getDate() + '</text>';
      s += '<text x="' + (x + barW / 2).toFixed(1) + '" y="' + (baseY + 32) + '" text-anchor="middle" font-size="9.5" fill="#94a3b8">' + (isToday ? '今天' : WEEK_SHORT[day.d.getDay()]) + '</text>';
    });
    s += '<line x1="12" y1="' + baseY + '" x2="' + (W - 8) + '" y2="' + baseY + '" stroke="#cbd5e1" stroke-width="1"/>';
    s += '</svg>';
    return s;
  }

  function renderAnalysis() {
    var qs = allQuestions();
    var attempts = state.attempts;
    var totalAttempts = attempts.length;
    var correct = attempts.filter(function (a) { return a.correct === true; }).length;
    var totalSec = state.sessions.reduce(function (sum, s) { return sum + (Number(s.durationSec) || 0); }, 0);
    var streakDays = Core.calcStreakDays(attempts);
    var subjStats = Core.computeSubjectStats(qs, attempts);
    var kpStats = Core.computeKpStats(qs, attempts);

    var radarHtml;
    if (subjStats.length >= 2) {
      var radarSubs = subjStats.slice().sort(function (a, b) { return b.totalQuestions - a.totalQuestions; }).slice(0, 12);
      radarHtml = radarSvg(radarSubs) +
        (subjStats.some(function (s) { return s.mastery === null; }) ? '<p class="chart-note">标注「未测」的学科按 0 处理。</p>' : '');
    } else {
      radarHtml = '<div class="chart-empty"><p>至少需要 2 个学科才能绘制雷达图。</p><p class="muted">当前题库包含 ' + subjStats.length + ' 个学科。</p></div>';
    }

    var subjCards = subjStats.map(function (sub) {
      var m = sub.mastery === null ? null : Math.round(sub.mastery);
      var lv = m === null ? 'unmeasured' : Core.levelOf(m);
      var expanded = !!ui.expandedSubjects[sub.subject];
      var kps = kpStats.filter(function (k) { return k.subject === sub.subject; });
      var kpRows = kps.map(function (k) {
        return '<div class="kp-row">' +
          '<div class="kp-info"><b>' + esc(k.knowledgePoint) + '</b><span class="muted">作答 ' + k.attempts + ' 次 · 正确率 ' + (k.attempts ? Math.round(k.accuracy * 100) : 0) + '%</span></div>' +
          '<div class="kp-meter"><div class="progress"><div class="progress-fill" style="width:' + (k.mastery || 0) + '%"></div></div><span class="kp-val">' + (k.mastery === null ? '—' : k.mastery + '%') + '</span></div>' +
          '<span class="badge level-' + k.level + '">' + LEVEL_LABEL[k.level] + '</span>' +
          '<button class="btn soft sm" data-act="kp-practice" data-subject="' + esc(k.subject) + '" data-kp="' + esc(k.knowledgePoint) + '">练这个</button>' +
        '</div>';
      }).join('');
      return '<div class="subj-card' + (expanded ? ' expanded' : '') + '">' +
        '<button class="subj-head" data-act="toggle-subject" data-subject="' + esc(sub.subject) + '">' +
          '<div class="subj-title"><h3>' + esc(sub.subject) + '</h3><span class="muted">已测 ' + sub.measuredKps + ' / ' + sub.kps + ' 个知识点 · 题目 ' + sub.totalQuestions + ' 道 · 作答 ' + sub.answeredQuestions + ' 题 · 正确率 ' + Math.round(sub.accuracy * 100) + '%</span></div>' +
          '<div class="subj-right"><span class="subj-mastery">' + (m === null ? '未测' : m + '%') + '</span><span class="badge level-' + lv + '">' + LEVEL_LABEL[lv] + '</span><span class="chev">' + (expanded ? '▴' : '▾') + '</span></div>' +
          '<div class="progress subj-progress"><div class="progress-fill" style="width:' + (m || 0) + '%"></div></div>' +
        '</button>' +
        (expanded ? '<div class="subj-body">' + (kpRows || '<p class="muted">该学科暂无知识点。</p>') + '</div>' : '') +
      '</div>';
    }).join('');

    var sessions = state.sessions.slice().reverse().slice(0, 20);
    var sessionHtml = sessions.length
      ? '<ul class="session-list">' + sessions.map(function (s) {
          return '<li>' +
            '<span class="sl-time">' + fmtDateTime(s.endedAt) + '</span>' +
            '<span class="badge mode-' + esc(s.mode) + '">' + modeText(s.mode) + '</span>' +
            '<span class="sl-title">' + esc(s.title || '') + '</span>' +
            '<span class="sl-meta">' + (s.total || 0) + ' 题 · 正确率 ' + pct(s.correct || 0, s.total || 0) + '% · ' + fmtDuration(s.durationSec || 0) + '</span>' +
          '</li>';
        }).join('') + '</ul>'
      : '<p class="muted">还没有学习记录，去练习一组吧。</p>';

    return '<section class="page analysis-page" data-testid="analysis">' +
      pageHead('学习分析', '掌握度、趋势与学习记录', '<button class="btn primary" data-act="go-assess">掌握度测评</button>') +
      '<div class="stat-grid">' +
        statCard('累计答题', totalAttempts, '全部作答次数', 'teal') +
        statCard('总正确率', totalAttempts ? pct(correct, totalAttempts) + '%' : '—', '答对 ' + correct + ' 次', 'blue') +
        statCard('学习时长', totalSec ? fmtDuration(totalSec) : '—', '来自 ' + state.sessions.length + ' 次学习', 'green') +
        statCard('连续学习天数', streakDays, '含今天向前连续', 'amber') +
      '</div>' +
      '<div class="grid-2">' +
        '<div class="card chart-card"><div class="card-head"><h2>学科掌握度雷达图</h2></div>' + radarHtml + '</div>' +
        '<div class="card chart-card"><div class="card-head"><h2>最近 7 天答题</h2></div>' + bars7Svg(attempts) +
          '<p class="chart-note">柱高 = 当天作答次数（含练习、测评、考试）</p></div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="card-head"><h2>各学科掌握度</h2><span class="muted">点击学科展开知识点</span></div>' +
        (subjCards || '<p class="muted">暂无学科数据。</p>') +
      '</div>' +
      '<div class="card">' +
        '<div class="card-head"><h2>最近学习记录</h2><span class="muted">最多显示 20 条</span></div>' +
        sessionHtml +
      '</div>' +
    '</section>';
  }

  /* ================= 我的 ================= */

  /* ---------- 检查更新 ---------- */

  function checkUpdateWeb() {
    // 安卓端：交给原生（弹窗 + 下载 APK + 拉起系统安装器）
    if (window.AndroidApp && typeof window.AndroidApp.checkUpdate === 'function') {
      window.AndroidApp.checkUpdate();
      return;
    }
    function show(title, html) {
      openModal('<h2 class="modal-title">' + esc(title) + '</h2>' + html +
        '<div class="modal-actions"><button class="btn primary" data-act="modal-close">知道了</button></div>');
    }
    var idx = 0;
    function attempt() {
      if (idx >= UPDATE_JSON_URLS.length) {
        show('检查更新失败', '<p class="modal-text">无法连接更新服务（需要联网）。当前版本 v' + esc(APP_VERSION) + '，可到发布页手动下载新版。</p>');
        return;
      }
      var url = UPDATE_JSON_URLS[idx++];
      var settled = false;
      var timer = setTimeout(function () {
        if (!settled) { settled = true; attempt(); }
      }, 6000);
      fetch(url, { cache: 'no-store' }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }).then(function (info) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (info && Number(info.versionCode) > APP_VERSION_CODE) {
          var link = info.apkUrl ? '<a class="btn primary" href="' + esc(info.apkUrl) + '" target="_blank" rel="noopener">下载新版 APK</a> ' : '';
          show('发现新版本 v' + (info.versionName || ''),
            '<p class="modal-text">' + esc(info.notes || '') + '</p>' +
            '<p class="modal-text">当前 v' + esc(APP_VERSION) + ' → 新版本 v' + esc(info.versionName || '') + '</p>' +
            '<p class="modal-text">' + link +
            '<a class="btn ghost" href="https://github.com/xjin1070/chijian-quiz/releases" target="_blank" rel="noopener">打开发布页</a></p>');
        } else if (info && Number(info.versionCode) > 0) {
          show('已是最新版本', '<p class="modal-text">当前版本 v' + esc(APP_VERSION) + ' 已是最新。</p>');
        } else {
          attempt();
        }
      }).catch(function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        attempt();
      });
    }
    attempt();
  }

  function renderMe() {
    var s = state.settings;
    var meta = bankMeta();
    var qs = allQuestions();
    var builtin = bankQuestions().length;
    var custom = (state.customQuestions || []).length;

    function switchRow(key, title, desc) {
      return '<label class="set-row">' +
        '<span class="set-info"><span class="set-title">' + esc(title) + '</span><span class="set-desc">' + esc(desc) + '</span></span>' +
        '<input type="checkbox" class="switch" data-setting="' + key + '"' + (s[key] ? ' checked' : '') + '>' +
      '</label>';
    }

    return '<section class="page me-page" data-testid="me">' +
      pageHead('我的', '设置、数据与关于') +
      '<div class="card">' +
        '<div class="card-head"><h2>答题设置</h2><span class="muted">即时生效</span></div>' +
        switchRow('instant', '即时判题', '单选 / 判断题点选后立即判题并显示解析') +
        switchRow('autoNext', '自动下一题', '答对后 1 秒自动进入下一题') +
        switchRow('shuffleOptions', '打乱选项', '练习组卷时随机重排选项顺序') +
        '<div class="set-row">' +
          '<span class="set-info"><span class="set-title">字号</span><span class="set-desc">调整界面文字大小</span></span>' +
          '<span class="chips">' +
            [['sm', '小'], ['md', '中'], ['lg', '大']].map(function (f) {
              return '<button class="chip' + (s.fontSize === f[0] ? ' active' : '') + '" data-act="font-size" data-size="' + f[0] + '">' + f[1] + '</button>';
            }).join('') +
          '</span>' +
        '</div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="card-head"><h2>学习数据</h2><span class="muted">保存在本机浏览器 localStorage（键 cjq_state_v1）</span></div>' +
        '<div class="data-stats">' +
          '<div class="ds"><b>' + state.attempts.length + '</b><span>作答记录</span></div>' +
          '<div class="ds"><b>' + state.sessions.length + '</b><span>学习记录</span></div>' +
          '<div class="ds"><b>' + Object.keys(state.wrong).length + '</b><span>错题</span></div>' +
          '<div class="ds"><b>' + Object.keys(state.favorites).length + '</b><span>收藏</span></div>' +
          '<div class="ds"><b>' + qs.length + '</b><span>题库总量</span></div>' +
        '</div>' +
        '<div class="data-actions">' +
          '<button class="btn primary" data-act="export-state">导出学习数据</button>' +
          '<button class="btn ghost" data-act="import-state">导入学习数据</button>' +
          '<button class="btn ghost danger-text" data-act="reset-state">重置学习数据</button>' +
        '</div>' +
        '<p class="muted small">导出文件为 JSON（不含未完成进度）；导入会覆盖当前全部学习数据。</p>' +
      '</div>' +
      '<div class="card about-card">' +
        '<div class="card-head"><h2>关于</h2><span class="muted">v' + esc(APP_VERSION) + '</span></div>' +
        '<div class="set-row">' +
          '<span class="set-info"><span class="set-title">软件版本</span><span class="set-desc">v' + esc(APP_VERSION) + (window.AndroidApp ? ' · 安卓端' : ' · 网页版') + ' · 检查 GitHub 上的新版本</span></span>' +
          '<button class="btn ghost sm" data-act="check-update">检查更新</button>' +
        '</div>' +
        '<div class="about-block"><h3>软件说明</h3><p>「齿间刷题」是口腔执业（助理）医师考试的知识点刷题工具：按知识点掌握度智能组卷、错题重练、模拟考试与掌握度测评，纯静态网页、本地离线运行，学习数据只保存在本机浏览器。</p></div>' +
        '<div class="about-block"><h3>掌握度算法</h3><p>掌握度 = 100 × (0.45 × 最近正确率 + 0.30 × 总正确率 + 0.15 × 知识点覆盖 + 0.10 × min(1, 连续答对 / 3))，四舍五入取整。最近正确率取最近 10 次作答的加权平均（越新权重越大）；知识点覆盖 = 答对过的不同题目数 / 该知识点题目总数。</p>' +
        '<p>等级：<span class="badge level-weak">薄弱</span> &lt;40，<span class="badge level-fair">一般</span> 40–59，<span class="badge level-good">熟练</span> 60–79，<span class="badge level-mastered">精通</span> ≥80（≥80 视为已掌握）；未作答为「未测」。</p></div>' +
        '<div class="about-block"><h3>题库来源</h3><p>' + esc(meta.name || '齿间刷题') + ' · 版本 ' + esc(meta.version || '1.0.0') + (meta.generatedAt ? ' · 生成于 ' + esc(meta.generatedAt) : '') + '。内置题目 ' + builtin + ' 道（来自口腔医考复习笔记整理），自定义题库 ' + custom + ' 道。题库文件为 bank.js，可由 tools/merge_bank.py 重新生成。</p></div>' +
      '</div>' +
      '<input type="file" id="state-import-file" accept=".json,application/json" hidden>' +
    '</section>';
  }

  /* ================= 弹层动作 ================= */

  function doResetState() {
    state = defaultState();
    try { window.localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
    save();
    applyFont();
    ui.result = null;
    ui.practice = { subjects: [], chapter: '', mode: 'random', count: 20 };
    ui.exam = { subjects: [], count: 25, duration: 'auto' };
    ui.assessScope = '';
    ui.expandedSubjects = {};
    closeModal();
    toast('已重置全部学习数据');
    go('home');
  }

  /* ================= 事件 ================= */

  function handleAction(act, el, e) {
    switch (act) {
      /* 导航 / 首页 */
      case 'modal-mask':
        if (e && e.target === el) closeModal();
        break;
      case 'modal-close': closeModal(); break;
      case 'guard-confirm': {
        closeModal();
        var fn = ui.guardFn; ui.guardFn = null;
        if (fn) fn();
        break;
      }
      case 'continue-current': {
        var cur = state.current;
        if (!cur) { render(); break; }
        var byId = questionMap();
        if (!cur.ids.some(function (id) { return byId.has(String(id)); })) {
          state.current = null; save(); toast('上次的题目已不存在'); render(); break;
        }
        go(cur.mode === 'exam' ? 'exam' : cur.mode === 'assess' ? 'assess' : 'practice');
        break;
      }
      case 'discard-current':
        modalConfirm('放弃未完成的进度？', '放弃后「' + (state.current ? state.current.title : '') + '」的作答进度将被清除，已作答题目产生的记录会保留。', '确认放弃', 'discard-confirm');
        break;
      case 'discard-confirm':
        state.current = null; save(); closeModal(); toast('已放弃未完成的进度'); render();
        break;
      case 'quick-practice': go('practice'); break;
      case 'quick-assess': go('assess'); break;
      case 'quick-exam': go('exam'); break;
      case 'quick-wrong': withCurrentGuard(function () { quickPractice('wrong'); }); break;
      case 'quick-weak': withCurrentGuard(function () { quickPractice('weak'); }); break;
      case 'kp-practice':
        withCurrentGuard(function () { kpPractice(el.getAttribute('data-subject'), el.getAttribute('data-kp')); });
        break;

      /* 练习设置 */
      case 'pr-subject': {
        var subj = el.getAttribute('data-subject') || '';
        if (!subj) ui.practice.subjects = [];
        else {
          var i = ui.practice.subjects.indexOf(subj);
          if (i >= 0) ui.practice.subjects.splice(i, 1); else ui.practice.subjects.push(subj);
        }
        render();
        break;
      }
      case 'pr-mode': ui.practice.mode = el.getAttribute('data-mode'); render(); break;
      case 'pr-count': ui.practice.count = parseInt(el.getAttribute('data-count'), 10) || 0; render(); break;
      case 'pr-start': startPracticeFromSetup(); break;

      /* 答题 */
      case 'opt': handlePracticeOpt(el.getAttribute('data-opt')); break;
      case 'submit': doSubmit(); break;
      case 'next': advance(); break;
      case 'prev': prevQuestion(); break;
      case 'fav': {
        var fq = String(el.getAttribute('data-qid'));
        if (state.favorites[fq]) delete state.favorites[fq]; else state.favorites[fq] = Date.now();
        save(); render();
        break;
      }
      case 'exit-session':
        save();
        toast('已保存进度，可在首页「继续上次」接着做');
        go('home');
        break;

      /* 结果页 */
      case 'again': {
        var cfg = ui.result && ui.result.config;
        if (!cfg) { go('practice'); break; }
        var ok = createPracticeSession({
          subjects: cfg.subjects || [], chapters: cfg.chapters || [], kp: cfg.kp || null,
          mode: cfg.mode || 'random', count: cfg.count == null ? 20 : cfg.count,
          shuffleOptions: state.settings.shuffleOptions, title: cfg.title || '', subject: cfg.subject || ''
        });
        if (!ok) { toast('当前条件下没有题目'); go('practice'); break; }
        go('practice');
        break;
      }
      case 'retry-wrong': withCurrentGuard(function () { quickPractice('wrong'); }); break;
      case 'go-home': go('home'); break;
      case 'assess-again': go('assess'); break;
      case 'assess-scope': break;

      /* 测评 */
      case 'as-scope': ui.assessScope = el.getAttribute('data-scope') || ''; render(); break;
      case 'as-start': withCurrentGuard(function () { startAssess(); }); break;

      /* 考试 */
      case 'ex-subject': {
        var es = el.getAttribute('data-subject') || '';
        if (!es) ui.exam.subjects = [];
        else {
          var j = ui.exam.subjects.indexOf(es);
          if (j >= 0) ui.exam.subjects.splice(j, 1); else ui.exam.subjects.push(es);
        }
        render();
        break;
      }
      case 'ex-count': ui.exam.count = parseInt(el.getAttribute('data-count'), 10) || 25; render(); break;
      case 'ex-duration': {
        var d = el.getAttribute('data-dur');
        ui.exam.duration = d === 'auto' ? 'auto' : parseInt(d, 10);
        render();
        break;
      }
      case 'ex-start': withCurrentGuard(function () { startExam(); }); break;
      case 'ex-opt': examSelect(el.getAttribute('data-opt')); break;
      case 'exam-prev': examPrev(); break;
      case 'exam-next': examNext(); break;
      case 'exam-goto': {
        var idx = parseInt(el.getAttribute('data-idx'), 10);
        if (state.current && !isNaN(idx) && idx >= 0 && idx < state.current.ids.length) {
          state.current.idx = idx; save(); render();
        }
        break;
      }
      case 'exam-submit': confirmExamSubmit(); break;
      case 'exam-submit-confirm': closeModal(); finishExam(false); break;
      case 'exam-wrong-only': if (ui.result) { ui.result.wrongOnly = true; render(); } break;
      case 'exam-back-result': if (ui.result) { ui.result.wrongOnly = false; render(); } break;

      /* 题库 */
      case 'bank-import': { var fi = document.getElementById('bank-import-file'); if (fi) fi.click(); break; }
      case 'export-state': exportState(); break;
      case 'import-state': { var si = document.getElementById('state-import-file'); if (si) si.click(); break; }
      case 'import-state-confirm': {
        if (ui.pendingImport) {
          state = ui.pendingImport;
          ui.pendingImport = null;
          save();
          applyFont();
          closeModal();
          toast('学习数据已导入');
          go('home');
        }
        break;
      }
      case 'reset-state':
        modalConfirm('重置学习数据？', '将清空全部作答记录、错题本、收藏、学习记录、自定义题库与设置，恢复为初始状态。', '继续', 'reset-confirm-1');
        break;
      case 'reset-confirm-1':
        modalConfirm('再次确认重置？', '此操作不可恢复，建议先「导出学习数据」备份。', '确认重置', 'reset-confirm-2');
        break;
      case 'reset-confirm-2': doResetState(); break;
      case 'bank-flag': {
        ui.bankFlag = el.getAttribute('data-flag') || '';
        ui.bankPage = 1;
        render();
        break;
      }
      case 'bank-page': {
        var p = parseInt(el.getAttribute('data-page'), 10);
        if (!isNaN(p)) { ui.bankPage = p; renderBankList(); }
        break;
      }
      case 'bank-detail': openQuestionDetail(el.getAttribute('data-qid')); break;
      case 'bank-fav': {
        var bq = String(el.getAttribute('data-qid'));
        if (state.favorites[bq]) delete state.favorites[bq]; else state.favorites[bq] = Date.now();
        save();
        openQuestionDetail(bq);
        if (document.getElementById('bank-list')) renderBankList();
        break;
      }

      /* 分析 / 我的 */
      case 'toggle-subject': {
        var ts = el.getAttribute('data-subject');
        ui.expandedSubjects[ts] = !ui.expandedSubjects[ts];
        render();
        break;
      }
      case 'go-assess': go('assess'); break;
      case 'font-size':
        state.settings.fontSize = el.getAttribute('data-size') || 'md';
        save(); applyFont(); render();
        break;
      case 'check-update': checkUpdateWeb(); break;
      default: break;
    }
  }

  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el) return;
    var act = el.getAttribute('data-act');
    if (!act) return;
    handleAction(act, el, e);
  });

  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t || !t.id && !t.getAttribute) return;
    var id = t.id || '';
    if (id === 'pr-chapter') { ui.practice.chapter = t.value || ''; render(); return; }
    if (id === 'pr-shuffle') { state.settings.shuffleOptions = !!t.checked; save(); return; }
    if (id === 'bank-subject') { ui.bankSubject = t.value || ''; ui.bankKp = ''; ui.bankPage = 1; render(); return; }
    if (id === 'bank-kp') { ui.bankKp = t.value || ''; ui.bankPage = 1; renderBankList(); return; }
    if (id === 'bank-import-file') { var f1 = t.files && t.files[0]; t.value = ''; if (f1) handleBankImportFile(f1); return; }
    if (id === 'state-import-file') { var f2 = t.files && t.files[0]; t.value = ''; if (f2) handleStateImportFile(f2); return; }
    if (t.getAttribute && t.getAttribute('data-setting')) {
      var name = t.getAttribute('data-setting');
      if (name === 'instant' || name === 'autoNext' || name === 'shuffleOptions') {
        state.settings[name] = !!t.checked;
        save();
      }
    }
  });

  document.addEventListener('input', function (e) {
    var t = e.target;
    if (!t) return;
    if (t.id === 'bank-search') {
      ui.bankQuery = t.value || '';
      ui.bankPage = 1;
      renderBankList();
      return;
    }
    if (t.id === 'fill-input') {
      var cur = state.current;
      if (cur) ui.draft[String(cur.ids[cur.idx])] = t.value;
      return;
    }
    if (t.id === 'exam-fill-input') {
      var c = state.current;
      if (!c || c.mode !== 'exam') return;
      var qid = String(c.ids[c.idx]);
      if (String(t.value).trim() === '') delete c.responses[qid]; else c.responses[qid] = t.value;
      save();
      var cell = document.querySelector('.ans-cell[data-idx="' + c.idx + '"]');
      if (cell) cell.classList.toggle('answered', String(t.value).trim() !== '');
      return;
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var modalRoot = document.getElementById('modal-root');
    if (modalRoot && modalRoot.classList.contains('open')) {
      if (e.key === 'Escape') closeModal();
      return;
    }
    var t = e.target;
    var isField = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    if (isField) {
      if (t.id === 'fill-input' && e.key === 'Enter') { e.preventDefault(); doSubmit(); }
      return;
    }
    var route = currentRoute();
    if (route !== 'practice' && route !== 'assess' && route !== 'exam') return;
    if (ui.result) return;
    var cur = state.current;
    if (!cur) return;
    var byId = questionMap();
    var qid = String(cur.ids[cur.idx]);
    var baseQ = byId.get(qid);
    if (!baseQ) return;

    if (cur.mode === 'exam') {
      if (e.key >= '1' && e.key <= '6') {
        var n = parseInt(e.key, 10);
        var q = baseQ;
        if (q.type === 'judge') { if (n === 1) examSelect('对'); else if (n === 2) examSelect('错'); }
        else if (q.type !== 'fill') { var opts = q.options || []; if (n <= opts.length) examSelect(String.fromCharCode(64 + n)); }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        examNext();
      }
      return;
    }

    var vq = viewQuestion(baseQ, cur);
    var answered = hasResponse(cur, qid);
    if (e.key === 'ArrowLeft') { e.preventDefault(); prevQuestion(); return; }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (answered) advance(); else doSubmit();
      return;
    }
    if (e.key >= '1' && e.key <= '6') {
      var num = parseInt(e.key, 10);
      if (vq.type === 'fill') return;
      if (vq.type === 'judge') {
        if (num === 1) handlePracticeOpt('对'); else if (num === 2) handlePracticeOpt('错');
      } else {
        var os = vq.options || [];
        if (num <= os.length) handlePracticeOpt(String.fromCharCode(64 + num));
      }
    }
  });

  window.addEventListener('hashchange', function () {
    ui.result = null;
    closeModal();
    render();
  });

  /* ================= 启动 ================= */

  function init() {
    state = loadState();
    applyFont();
    if (!storageOk) toast('浏览器本地存储不可用，学习数据仅保存在当前页面');
    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
