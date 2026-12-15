(() => {
  'use strict';
  const data = window.WRONG_WORKBENCH_DATA;
  if (!data || !Array.isArray(data.questions)) {
    document.body.innerHTML = '<p style="padding:40px">题目数据未加载。请确认 index.html、app.js 和 data.js 在同一文件夹。</p>';
    return;
  }

  const wrongQuestions = data.questions;
  let allQuestions = [];
  let xiaoQuestions = [];
  let datiQuestions = [];
  const datiRevealed = new Set();
  let questions = [];
  const catalog = data.catalog || {};
  const knowledgeById = new Map((data.knowledgePoints || []).map(point => [point.id, point]));
  const guideByPoint = new Map((data.knowledgePoints || []).map(point => [JSON.stringify([point.part, point.theme, point.point]), window.WRONG_WORKBENCH_GUIDE?.[point.id]]));
  const detailsByPoint = new Map((data.knowledgePoints || []).map(point => [JSON.stringify([point.part, point.theme, point.point]), window.WRONG_WORKBENCH_DETAILS?.[point.id]]));
  const byId = new Map();
  const storageKey = 'wrong-workbench:v1';
  const stored = loadStored();
  let source = stored.source || null;
  const progress = stored.progress || {};
  let progressSourceExportedAt = stored.progressSourceExportedAt || null;
  const drafts = new Map();
  const revealed = new Set();
  const state = { mode: 'all', wrongOnly: false, part: '全部', theme: '全部', point: '全部', status: 'all', kind: 'all', search: '', selectedId: null, listLimit: 200 };
  let visible = [];
  let toastTimer;

  const $ = selector => document.querySelector(selector);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const sorted = value => [...new Set(String(value || '').replace(/[^A-E]/g, '').split(''))].sort().join('');
  hydrateQuestions();
  state.selectedId = questions[0]?.id || null;
  const isMulti = q => q.kind.includes('多项');
  const attemptCount = q => progress[q.id]?.attempts?.length || 0;
  const statusOf = q => {
    const attempts = progress[q.id]?.attempts || [];
    if (!attempts.length) return 'unseen';
    return attempts.at(-1).correct ? 'correct' : 'wrong';
  };
  const statusText = { unseen: '未重做', wrong: '仍需巩固', correct: '本次做对' };
  const isFocusWrong = q => q.isWrong || statusOf(q) === 'wrong';

  function loadStored() {
    try {
      let raw = localStorage.getItem(storageKey);
      if (!raw) {
        const legacyKeys = Object.keys(localStorage).filter(key => key.startsWith(`${storageKey}:`)).sort().reverse();
        raw = legacyKeys.length ? localStorage.getItem(legacyKeys[0]) : null;
        if (raw) localStorage.setItem(storageKey, raw);
      }
      const value = JSON.parse(raw || '{}');
      return value && typeof value === 'object' ? value : {};
    } catch { return {}; }
  }
  function hydrateQuestions() {
    byId.clear();
    allQuestions = Object.values(catalog).map(item => {
      const record = source?.records?.[item.id];
      const isWrong = record?.r === 'wrong';
      const knowledge = item.knowledgeIds.map(pointId => knowledgeById.get(pointId)).filter(Boolean);
      const first = knowledge[0];
      const question = {
        ...item,
        part: first?.part || item.part,
        theme: first?.theme || '未关联知识点',
        point: first?.point || '未关联知识点',
        knowledge,
        suite: (item.label.match(/^肖爷爷四套卷(\d)-/) || [])[1] ? `第${item.label.match(/^肖爷爷四套卷(\d)-/)[1]}套` : null,
        isWrong,
        previousAnswer: isWrong ? sorted(record.sel || '') : '',
        previousWrongCount: isWrong ? record.n?.wrong || 0 : 0,
        previousRightCount: isWrong ? record.n?.right || 0 : 0,
        lastAttemptAt: isWrong ? record.t || null : null,
        oldNote: '',
      };
      byId.set(item.id, question);
      return question;
    });
    allQuestions.sort((a, b) => {
      for (let index = 0; index < 3; index++) {
        const difference = a.order[index] - b.order[index];
        if (difference) return difference;
      }
      return a.label.localeCompare(b.label, 'zh-CN', { numeric: true });
    });
    wrongQuestions.length = 0;
    wrongQuestions.push(...allQuestions.filter(question => question.isWrong));
    xiaoQuestions = allQuestions.filter(question => question.suite);
    datiQuestions = (window.XIAO4_DATI || []).map((item, index) => {
      const question = {
        id: `dati-${item.suite}-${item.number}`,
        label: `${item.suite} ${item.number} ${item.subject}`,
        kind: '分析题',
        sourceType: '肖四大题',
        part: item.suite,
        theme: item.subject,
        point: `${item.number} ${item.subject}`,
        stem: item.questions.join('\n'),
        options: [],
        answer: '',
        explanation: item.answers.join('\n'),
        knowledge: [],
        suite: null,
        dati: item,
        isWrong: false,
        previousAnswer: '',
        previousWrongCount: 0,
        previousRightCount: 0,
        lastAttemptAt: null,
        oldNote: '',
        order: [9, index, item.number],
      };
      byId.set(question.id, question);
      return question;
    });
    questions = modeQuestions();
  }
  function modeQuestions() {
    if (state.mode === 'wrong') return wrongQuestions;
    if (state.mode === 'xiao4') return xiaoQuestions;
    if (state.mode === 'dati') return datiQuestions;
    return allQuestions;
  }
  function modeLabel() {
    if (state.mode === 'wrong') return '全部错题';
    if (state.mode === 'xiao4') return '肖爷爷四套卷';
    if (state.mode === 'dati') return '肖四大题 20';
    return '全部题目';
  }
  function questionCards(q) {
    if (state.mode === 'xiao4' && q.suite) return [{ part: '肖爷爷四套卷', theme: q.suite, point: q.suite }];
    return q.knowledge.length ? q.knowledge : [{ part: q.part, theme: q.theme, point: q.point }];
  }
  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify({ source, progress, progressSourceExportedAt })); }
    catch { toast('浏览器未允许保存进度，请导出复习记录。'); }
  }
  function toast(message) {
    const node = $('#toast');
    node.textContent = message;
    node.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.remove('show'), 3300);
  }

  function renderStats() {
    const reviewed = questions.filter(q => attemptCount(q) > 0).length;
    const mastered = questions.filter(q => statusOf(q) === 'correct').length;
    $('#hero-wrong').textContent = questions.length;
    $('#hero-wrong-label').textContent = state.mode === 'wrong' ? '当前错题' : state.mode === 'xiao4' ? '肖爷爷四套卷' : state.mode === 'dati' ? '肖四大题' : '全部题目';
    $('#hero-reviewed').textContent = reviewed;
    $('#hero-mastered').textContent = mastered;
    $('#sidebar-total').textContent = questions.length;
    const modeAllButton = $('#mode-all-button');
    const modeWrongButton = $('#mode-wrong-button');
    const modeXiaoButton = $('#mode-xiao4-button');
    const modeDatiButton = $('#mode-dati-button');
    modeAllButton.textContent = `全部题目 ${allQuestions.length}`;
    modeWrongButton.textContent = source ? `我的错题 ${wrongQuestions.length}` : '我的错题（未导入）';
    modeXiaoButton.textContent = `肖爷爷四套卷 ${xiaoQuestions.length}`;
    modeDatiButton.textContent = `肖四大题 ${datiQuestions.length}`;
    modeAllButton.classList.toggle('active', state.mode === 'all');
    modeWrongButton.classList.toggle('active', state.mode === 'wrong');
    modeXiaoButton.classList.toggle('active', state.mode === 'xiao4');
    modeDatiButton.classList.toggle('active', state.mode === 'dati');
    modeAllButton.setAttribute('aria-pressed', state.mode === 'all');
    modeWrongButton.setAttribute('aria-pressed', state.mode === 'wrong');
    modeXiaoButton.setAttribute('aria-pressed', state.mode === 'xiao4');
    modeDatiButton.setAttribute('aria-pressed', state.mode === 'dati');
    $('#workspace-title').textContent = state.mode === 'wrong' ? '按知识点重做错题' : state.mode === 'xiao4' ? '肖爷爷四套卷' : state.mode === 'dati' ? '肖四大题 20' : '全部题目';
    $('#workspace-description').textContent = state.mode === 'wrong'
      ? '只显示原工作台备份中当前状态为错题的题目。答案在提交前保持隐藏，提交后可看原答与解析。'
      : state.mode === 'xiao4'
        ? '只显示肖爷爷四套卷的题目，左侧可按第 1–4 套分开刷。答案在提交前保持隐藏，提交后看解析。'
        : state.mode === 'dati'
          ? '肖秀荣四套卷 20 道分析题（每套 34–38 题），左侧可按卷一至卷四和学科筛选。设问完整显示，答案默认隐藏，点「看答案」展开自测。'
          : '原工作台全部题目已内置，打开就能刷，不用导入。导入「一页纸做题备份」后可切换到只看我的错题。答案在提交前保持隐藏。';
    $('#question-list-title').textContent = state.mode === 'wrong' ? '错题列表' : state.mode === 'xiao4' ? '肖爷爷四套卷列表' : state.mode === 'dati' ? '肖四大题列表' : '题目列表';
    const wrongOnlyButton = $('#wrong-only-button');
    const focusWrongCount = questions.filter(isFocusWrong).length;
    wrongOnlyButton.textContent = `只看错题 ${focusWrongCount}`;
    wrongOnlyButton.classList.toggle('active', state.wrongOnly || state.mode === 'wrong');
    wrongOnlyButton.setAttribute('aria-pressed', state.wrongOnly || state.mode === 'wrong');
    const statusFilter = $('#status-filter');
    const maxAttempts = Math.max(3, ...questions.map(attemptCount));
    statusFilter.innerHTML = `<option value="all">全部</option><option value="unseen">未重做</option><option value="wrong">仍需巩固</option><option value="correct">本次做对</option><optgroup label="重做次数">${Array.from({ length: maxAttempts }, (_, index) => `<option value="attempts:${index + 1}">重做 ${index + 1} 次</option>`).join('')}</optgroup>`;
    statusFilter.value = state.status;
    const date = source?.exportedAt ? new Date(source.exportedAt) : null;
    const formatted = date && !Number.isNaN(date.getTime()) ? new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(date) : source?.exportedAt || '';
    $('#header-date').textContent = source ? `已导入 ${formatted}` : `全部题目 ${allQuestions.length} 道`;
    $('#hero-source').textContent = source ? `来自 ${formatted} 的原工作台备份 · 共做 ${source.counts?.done ?? '—'} 道` : '全部题目已内置 · 导入备份后可只看错题';
    $('.footer span:last-child').textContent = source ? `已导入 ${formatted} 的做题记录 · 仅保存在此浏览器` : `全部题目 ${allQuestions.length} 道已内置 · 导入备份可只看错题`;
    $('#hero-import-button').hidden = !!source;
    const saved = Object.keys(progress).length;
    const restored = questions.filter(q => progress[q.id]?.attempts?.length).length;
    const importStatus = $('#import-status');
    if (!source && saved) {
      importStatus.textContent = `已保存 ${saved} 道题的复习记录。这个旧版文件没有错题清单，请继续导入「一页纸做题备份」JSON；导入后会自动对应重做历史。`;
      importStatus.hidden = false;
    } else if (source && saved) {
      importStatus.textContent = `已导入 ${questions.length} 道当前错题，对应恢复 ${restored} 道题的重做历史。${saved > restored ? `另有 ${saved - restored} 道历史题不在当前错题清单中，记录仍已保存。` : ''}`;
      importStatus.hidden = false;
    } else {
      importStatus.hidden = true;
    }
  }

  function renderTree() {
    const parts = [];
    const themesByPart = new Map();
    for (const q of questions) {
      for (const card of questionCards(q)) {
        if (!themesByPart.has(card.part)) { parts.push(card.part); themesByPart.set(card.part, new Map()); }
        const themes = themesByPart.get(card.part);
        if (!themes.has(card.theme)) themes.set(card.theme, new Set());
        themes.get(card.theme).add(q.id);
      }
    }
    let html = `<button class="subject-button ${state.part === '全部' ? 'active' : ''}" data-part="全部" type="button"><span>${modeLabel()}</span><span>${questions.length}</span></button>`;
    for (const part of parts) {
      const themes = themesByPart.get(part);
      const count = new Set([...themes.values()].flatMap(ids => [...ids])).size;
      html += `<div class="subject-group"><button class="subject-button ${state.part === part && state.theme === '全部' ? 'active' : ''}" data-part="${esc(part)}" type="button"><span>${esc(part)}</span><span>${count}</span></button><div class="theme-items">`;
      for (const [theme, ids] of themes) {
        html += `<button class="theme-button ${state.part === part && state.theme === theme ? 'active' : ''}" data-part="${esc(part)}" data-theme="${esc(theme)}" type="button"><span>${esc(theme)}</span><span>${ids.size}</span></button>`;
      }
      html += '</div></div>';
    }
    $('#subject-tree').innerHTML = html;
    const themeSelect = $('#theme-filter');
    const options = state.part === '全部' ? [] : [...(themesByPart.get(state.part)?.keys() || [])];
    themeSelect.innerHTML = '<option value="全部">全部专题</option>' + options.map(theme => `<option value="${esc(theme)}">${esc(theme)}</option>`).join('');
    themeSelect.value = state.theme;
    const points = state.theme === '全部' ? [] : [...new Set(questions.flatMap(q => questionCards(q).filter(card => card.part === state.part && card.theme === state.theme).map(card => card.point)))];
    const pointSelect = $('#point-filter');
    pointSelect.innerHTML = '<option value="全部">全部知识点</option>' + points.map(point => `<option value="${esc(point)}">${esc(point)}</option>`).join('');
    pointSelect.value = state.point;
  }

  function matches(q) {
    if (state.wrongOnly && state.mode !== 'wrong' && !isFocusWrong(q)) return false;
    if (state.part !== '全部' && !questionCards(q).some(card => card.part === state.part && (state.theme === '全部' || card.theme === state.theme) && (state.point === '全部' || card.point === state.point))) return false;
    if (state.status.startsWith('attempts:')) {
      if (attemptCount(q) !== Number(state.status.slice(9))) return false;
    } else if (state.status !== 'all' && statusOf(q) !== state.status) return false;
    if (state.kind === 'single' && isMulti(q)) return false;
    if (state.kind === 'multi' && !isMulti(q)) return false;
    if (state.search) {
      const haystack = [q.label, q.stem, q.dati ? q.explanation : '', q.part, q.theme, q.point, ...q.options.map(option => option.text), ...q.knowledge.flatMap(card => [card.part, card.theme, card.point])].join(' ').toLocaleLowerCase('zh-CN');
      if (!haystack.includes(state.search)) return false;
    }
    return true;
  }

  function renderPath() {
    const bits = [modeLabel()];
    if (state.wrongOnly && state.mode !== 'wrong') bits.push('只看错题');
    if (state.part !== '全部') bits.push(state.part);
    if (state.theme !== '全部') bits.push(state.theme);
    if (state.point !== '全部') bits.push(state.point);
    $('#current-path').innerHTML = bits.map((bit, index) => `${index ? '<span>›</span>' : ''}<b>${esc(bit)}</b>`).join('');
  }

  function renderList(keepCurrent = false) {
    visible = questions.filter(matches);
    if (keepCurrent && state.selectedId && !visible.some(q => q.id === state.selectedId)) {
      const current = byId.get(state.selectedId);
      if (current) visible = [...visible, current].sort((a, b) => questions.indexOf(a) - questions.indexOf(b));
    }
    if (!visible.some(q => q.id === state.selectedId)) state.selectedId = visible[0]?.id || null;
    const selectedIndex = visible.findIndex(q => q.id === state.selectedId);
    if (selectedIndex >= state.listLimit) state.listLimit = selectedIndex + 1;
    const shown = visible.slice(0, state.listLimit);
    $('#result-count').textContent = `${visible.length} 道`;
    $('#question-list').innerHTML = visible.length ? shown.map(q => {
      const status = statusOf(q);
      const count = attemptCount(q);
      return `<button class="question-item ${state.selectedId === q.id ? 'active' : ''}" type="button" role="option" aria-selected="${state.selectedId === q.id}" data-id="${esc(q.id)}"><div class="question-item-top"><strong>${esc(q.label)}</strong><span>${q.isWrong ? '错题 · ' : ''}${q.dati ? '大题' : isMulti(q) ? '多选' : '单选'}</span></div><div class="question-item-title">${esc(q.stem)}</div><div class="question-item-bottom"><i class="status-dot ${status}"></i><span class="question-item-status">${statusText[status]} · ${esc(state.mode === 'xiao4' && q.suite ? q.suite : q.point)}</span>${count ? `<span class="question-item-attempts">重做 ${count} 次</span>` : ''}</div></button>`;
    }).join('') + (visible.length > shown.length ? `<button class="question-more" type="button" data-action="more">加载更多（已显示 ${shown.length} / ${visible.length}）</button>` : '') : `<div class="empty-list">${state.mode === 'wrong' && !source ? '还没导入错题记录。<br>导入原工作台备份后，这里只显示你的错题。' : state.wrongOnly ? '当前范围还没有错题。<br>导入原工作台备份，或先做一遍题目，做错的会自动出现在这里。' : '没有符合条件的题目。<br>试试清空搜索或切换筛选条件。'}</div>`;
    renderQuestion();
  }

  window.wrongWorkbenchOpenQuestion = id => {
    if (!byId.has(id)) return false;
    if (byId.get(id).isWrong) { state.mode = 'wrong'; questions = wrongQuestions; }
    state.listLimit = 200;
    state.part = '全部';
    state.theme = '全部';
    state.point = '全部';
    state.status = 'all';
    state.kind = 'all';
    state.search = '';
    state.selectedId = id;
    $('#search-input').value = '';
    $('#status-filter').value = 'all';
    $('#kind-filter').value = 'all';
    renderStats(); renderTree(); renderPath(); renderList();
    $('#question-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    return true;
  };

  window.wrongWorkbenchOpenKnowledge = (part, theme, point, id) => {
    const question = byId.get(id);
    if (!question || !question.knowledge.some(card => card.part === part && card.theme === theme && card.point === point)) return false;
    if (question.isWrong) { state.mode = 'wrong'; questions = wrongQuestions; }
    state.listLimit = 200;
    state.part = part;
    state.theme = theme;
    state.point = point;
    state.status = 'all';
    state.kind = 'all';
    state.search = '';
    state.selectedId = id;
    $('#search-input').value = '';
    $('#status-filter').value = 'all';
    $('#kind-filter').value = 'all';
    renderStats(); renderTree(); renderPath(); renderList();
    $('#question-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    return true;
  };

  function renderQuestion() {
    const panel = $('#question-panel');
    const q = byId.get(state.selectedId);
    if (!q) {
      panel.innerHTML = state.mode === 'wrong' && !source ? '<div class="empty-panel"><strong>还没导入错题记录</strong><span>点击「导入原工作台备份」，选择从一页纸工作台导出的 JSON 文件；或者切回「全部题目」直接刷题。</span><button class="submit-button" type="button" data-action="import-source">导入原工作台备份</button></div>' : '<div class="empty-panel"><strong>没有找到题目</strong><span>选择其他专题或清空筛选条件。</span></div>';
      return;
    }
    const currentIndex = visible.findIndex(item => item.id === q.id);
    if (q.dati) {
      const showDatiAnswer = datiRevealed.has(q.id);
      const datiNav = `<div class="question-nav"><button class="nav-button" type="button" data-action="previous" ${currentIndex <= 0 ? 'disabled' : ''}>← 上一题</button><span class="answer-hint">${currentIndex + 1} / ${visible.length}</span><button class="next-button" type="button" data-action="next" ${currentIndex < 0 || currentIndex >= visible.length - 1 ? 'disabled' : ''}>下一题 →</button></div>`;
      const datiMaterialHtml = (q.dati.material || []).map(({ kind, text }) => {
        if (kind === 'material') return `<h5>${esc(text)}</h5>`;
        const paragraphClass = kind === 'citation' ? ' class="dati-citation"' : '';
        return `<p${paragraphClass}>${esc(text)}</p>`;
      }).join('');
      const datiQuestionsHtml = q.dati.questions.map(question => `<p class="dati-question">${esc(question)}</p>`).join('');
      const datiSourceUrls = { '卷一': 'https://bu.cnies.org/posts/graduate-entrance/politics/2027-xiao4/shijuan/paper-01/', '卷二': 'https://bu.cnies.org/posts/graduate-entrance/politics/2027-xiao4/shijuan/paper-02/', '卷三': 'https://bu.cnies.org/posts/graduate-entrance/politics/2027-xiao4/shijuan/paper-03/', '卷四': 'https://bu.cnies.org/posts/graduate-entrance/politics/2027-xiao4/shijuan/paper-04/' };
      const datiSourceLink = datiSourceUrls[q.dati.suite] ? `<a class="nav-button dati-source-link" href="${datiSourceUrls[q.dati.suite]}" target="_blank" rel="noopener">查看整套试卷 ↗</a>` : '';
      const datiAnswersHtml = showDatiAnswer ? `<section class="analysis-block dati-answer"><h3>参考答案（背诵稿）</h3>${q.dati.answers.map((answer, index) => `<p><strong>（${index + 1}）</strong>${esc(answer)}</p>`).join('')}</section>` : '';
      panel.innerHTML = `<div class="question-meta"><span class="micro-tag">${esc(q.label)}</span><span class="micro-tag kind">分析题</span><span class="micro-tag">肖四大题</span><span class="question-number">第 ${currentIndex + 1} / ${visible.length} 道</span></div><p class="question-path">肖四大题 / ${esc(q.dati.suite)} / ${esc(q.dati.subject)}</p><h3 class="question-stem">${esc(q.dati.suite)} · 第 ${q.dati.number} 题（${esc(q.dati.subject)}）</h3>
        ${datiMaterialHtml ? `<section class="dati-material"><h4>原题材料</h4>${datiMaterialHtml}</section>` : ''}
        <section class="dati-prompts"><h4>原卷设问</h4>${datiQuestionsHtml}</section>
        <div class="answer-actions"><button class="submit-button" type="button" data-action="toggle-dati-answer" aria-expanded="${showDatiAnswer}">${showDatiAnswer ? '收起答案' : '看答案'}</button><span class="answer-hint">${showDatiAnswer ? '对照答案检查背诵' : '先自己默背，再点开核对'}</span>${datiSourceLink}</div>${datiAnswersHtml}${datiNav}`;
      return;
    }
    const draft = drafts.get(q.id) || new Set();
    const showAnswer = revealed.has(q.id);
    const localAttempts = progress[q.id]?.attempts || [];
    const latest = localAttempts.at(-1);
    const kind = isMulti(q) ? '多选' : '单选';
    const options = q.options.map(option => {
      const selected = draft.has(option.letter);
      const correct = showAnswer && q.answer.includes(option.letter);
      const incorrect = showAnswer && selected && !q.answer.includes(option.letter);
      const className = ['option-button', selected ? 'selected' : '', correct ? 'correct' : '', incorrect ? 'incorrect' : ''].filter(Boolean).join(' ');
      const indicator = showAnswer ? `<span class="option-indicator">${correct ? '正确选项' : incorrect ? '你的选择' : ''}</span>` : '';
      return `<button class="${className}" type="button" data-letter="${esc(option.letter)}" aria-pressed="${selected}" ${showAnswer ? 'disabled' : ''}><span class="option-letter">${esc(option.letter)}</span><span class="option-text">${esc(option.text)}</span>${indicator}</button>`;
    }).join('');
    let result = '';
    if (showAnswer && latest) {
      result = `<div class="result-banner ${latest.correct ? '' : 'wrong'}"><span class="result-icon">${latest.correct ? '✓' : '↗'}</span><div><strong>${latest.correct ? '这次答对了' : '这次还需巩固'}</strong><p>本次作答 ${esc(latest.selected)} · 标准答案 ${esc(sorted(q.answer))}</p></div></div>`;
    }
    const answerActions = showAnswer
      ? '<button class="submit-button" type="button" data-action="retry">再做一次</button><button class="text-button" type="button" data-action="copy">复制题目</button>'
      : `<button class="submit-button" type="button" data-action="submit" ${draft.size ? '' : 'disabled'}>提交答案</button><span class="answer-hint">${isMulti(q) ? '可选多项，提交后公布解析' : '请选择一项，提交后公布解析'}</span>`;
    let analysis = '';
    if (showAnswer) {
      const explanation = String(q.explanation).split(/\n+/).map(line => `<p>${esc(line)}</p>`).join('');
      const oldNote = q.oldNote ? `<div class="personal-note"><strong>旧错因记录</strong>${esc(q.oldNote)}</div>` : '';
      const cards = q.knowledge.map((card, index) => {
        const key = JSON.stringify([card.part, card.theme, card.point]);
        const note = guideByPoint.get(key);
        const detail = detailsByPoint.get(key);
        const facts = Array.isArray(detail?.facts) ? detail.facts.map(fact => `<li>${esc(fact)}</li>`).join('') : '';
        return `<details class="knowledge-card" ${index === 0 ? 'open' : ''}><summary><strong>${esc(card.point)}</strong></summary>${note ? `<p class="book-page">肖秀荣《2027 考研政治背诵手册》既有页码索引 · ${esc(note.pages)}（PDF 页）</p>` : ''}${facts ? `<h4>具体知识</h4><ul class="knowledge-facts">${facts}</ul>` : ''}${detail?.logic ? `<h4>原理与脉络</h4><p>${esc(detail.logic)}</p>` : ''}${detail?.exam ? `<h4>做题时怎样判断</h4><p>${esc(detail.exam)}</p>` : ''}${note ? `<h4>知识链提要</h4><p>${esc(note.lesson)}</p><h4>易混辨析</h4><p>${esc(note.pitfall)}</p>` : ''}<details class="original-note"><summary>原工作台知识卡（未逐条核校）</summary><p>${esc(card.text)}</p></details></details>`;
      }).join('');
      analysis = `<section class="analysis-block"><h3>答案与题库解析</h3><div class="answer-line">标准答案 <strong>${esc(sorted(q.answer))}</strong>${q.isWrong ? `　·　原备份所选 <strong>${esc(sorted(q.previousAnswer)) || '未记录'}</strong>` : ''}</div>${explanation}${oldNote}</section><section class="knowledge-block"><h3>知识点详解</h3>${cards ? `<p class="detail-source">以下讲解依据题库解析与知识卡整理；手册页码沿用既有索引。</p>${cards}` : '<p class="detail-source">本题暂未关联原工作台知识点卡，先看上面的题库解析。</p>'}</section><section class="history-block">${q.isWrong ? `<strong>原工作台历史</strong>：做错 ${q.previousWrongCount} 次，做对 ${q.previousRightCount} 次。<br>` : ''}<strong>本网页重做</strong>：${localAttempts.length} 次。${q.isWrong ? '原备份记录不会被本网页改写。' : '导入原工作台备份后，错题会在「我的错题」里单独列出。'}</section>`;
    }
    const nav = `<div class="question-nav"><button class="nav-button" type="button" data-action="previous" ${currentIndex <= 0 ? 'disabled' : ''}>← 上一题</button><span class="answer-hint">${currentIndex + 1} / ${visible.length}</span><button class="next-button" type="button" data-action="next" ${currentIndex < 0 || currentIndex >= visible.length - 1 ? 'disabled' : ''}>下一题 →</button></div>`;
    panel.innerHTML = `<div class="question-meta"><span class="micro-tag">${esc(q.label)}</span><span class="micro-tag ${isMulti(q) ? 'multi' : 'kind'}">${kind}</span><span class="micro-tag">${esc(q.sourceType || '题库')}</span><span class="micro-tag">本页重做 ${localAttempts.length} 次</span><span class="question-number">第 ${currentIndex + 1} / ${visible.length} 道</span></div><p class="question-path">${q.suite ? `肖爷爷四套卷 / ${esc(q.suite)}` : `${esc(q.part)} / ${esc(q.theme)} / ${esc(q.point)}`}</p><h3 class="question-stem">${esc(q.stem)}</h3><div class="option-list">${options}</div>${result}<div class="answer-actions">${answerActions}</div>${analysis}${nav}`;
  }

  function grade() {
    if (state.mode === 'dati') return;
    const q = byId.get(state.selectedId);
    const draft = drafts.get(q.id);
    if (!draft?.size || revealed.has(q.id)) return;
    const selected = sorted([...draft].join(''));
    const correct = selected === sorted(q.answer);
    if (!progress[q.id]) progress[q.id] = { attempts: [] };
    progress[q.id].attempts.push({ selected, correct, at: new Date().toISOString() });
    revealed.add(q.id);
    save();
    renderStats();
    renderList(true);
    $('#question-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function navigate(direction) {
    const index = visible.findIndex(q => q.id === state.selectedId);
    const target = visible[index + direction];
    if (!target) return;
    state.selectedId = target.id;
    renderList();
    $('#question-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function copyQuestion() {
    const q = byId.get(state.selectedId);
    const body = `${q.label}｜${isMulti(q) ? '多选' : '单选'}\n${q.stem}\n${q.options.map(option => `${option.letter}. ${option.text}`).join('\n')}`;
    try { await navigator.clipboard.writeText(body); toast('题目已复制'); }
    catch {
      const area = document.createElement('textarea');
      area.value = body; document.body.append(area); area.select();
      const copied = document.execCommand('copy'); area.remove();
      toast(copied ? '题目已复制' : '浏览器未允许复制，请手动选择题目文字。');
    }
  }

  function exportProgress() {
    const payload = { format: 'wrong-workbench-progress', version: 2, sourceExportedAt: source?.exportedAt || progressSourceExportedAt, savedAt: new Date().toISOString(), source, progress };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.href = url; link.download = `错题工作台复习记录-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('复习记录已导出');
  }

  function importProgress(imported) {
    if (!imported.progress || Array.isArray(imported.progress) || typeof imported.progress !== 'object') {
      throw new Error('复习记录缺少有效的 progress 数据');
    }
    if (imported.source?.records) {
      source = imported.source;
      state.mode = 'wrong';
      state.wrongOnly = false;
      hydrateQuestions();
      resetViewAfterImport();
    }
    progressSourceExportedAt = imported.sourceExportedAt || imported.source?.exportedAt || progressSourceExportedAt;
    let saved = 0;
    for (const [id, value] of Object.entries(imported.progress)) {
      if (!Array.isArray(value?.attempts)) continue;
      progress[id] = { attempts: value.attempts.filter(attempt => typeof attempt?.selected === 'string' && typeof attempt.correct === 'boolean') };
      saved++;
    }
    return source ? `复习记录已导入，保存 ${saved} 道题的重做历史` : `已保存 ${saved} 道题的重做历史；请继续导入原工作台备份以显示错题`;
  }

  function resetViewAfterImport() {
    drafts.clear(); revealed.clear();
    state.listLimit = 200;
    state.part = '全部'; state.theme = '全部'; state.point = '全部'; state.status = 'all'; state.kind = 'all'; state.search = '';
    state.selectedId = questions[0]?.id || null;
    $('#status-filter').value = 'all'; $('#kind-filter').value = 'all'; $('#search-input').value = '';
  }

  function importSource(imported) {
      if (!imported.questions || Array.isArray(imported.questions) || typeof imported.questions !== 'object') {
        throw new Error('原工作台备份缺少题目数据');
      }
      const records = {};
      let missing = 0;
      for (const [id, record] of Object.entries(imported.questions)) {
        if (record?.r !== 'wrong') continue;
        if (!catalog[id]) { missing++; continue; }
        records[id] = {
          r: 'wrong',
          sel: Array.isArray(record.sel) ? record.sel.join('') : String(record.sel || ''),
          n: { wrong: Number(record.n?.wrong) || 0, right: Number(record.n?.right) || 0 },
          t: record.t || null,
        };
      }
      source = { exportedAt: imported.exportedAt || new Date().toISOString(), counts: imported.counts || {}, records };
      state.mode = 'wrong';
      state.wrongOnly = false;
      hydrateQuestions();
      resetViewAfterImport();
      const restored = questions.filter(q => progress[q.id]?.attempts?.length).length;
      return `已导入 ${questions.length} 道当前错题${restored ? `，恢复 ${restored} 道重做历史` : ''}${missing ? `，${missing} 道未在题库中找到` : ''}`;
  }

  async function importFile(file) {
    if (!file) return;
    try {
      const imported = JSON.parse(await file.text());
      let message;
      if (imported?.format === 'wrong-workbench-progress') message = importProgress(imported);
      else if (imported?.format === 'paladiyu-workbench-backup') message = importSource(imported);
      else throw new Error('无法识别此 JSON；请选择「一页纸做题备份」或「错题工作台复习记录」');
      save(); renderStats(); renderTree(); renderPath(); renderList();
      window.dispatchEvent(new Event('wrong-workbench-data-changed'));
      toast(message);
    } catch (error) { toast(`导入失败：${error.message}`); }
    $('#import-source-file').value = '';
    $('#import-progress-file').value = '';
  }

  function setMode(mode) {
    if (mode === 'wrong' && !source) {
      toast('先导入原工作台备份，才能只看我的错题');
      $('#import-source-file').click();
      return;
    }
    state.mode = mode;
    questions = modeQuestions();
    state.listLimit = 200;
    state.part = '全部'; state.theme = '全部'; state.point = '全部'; state.status = 'all'; state.kind = 'all'; state.search = '';
    state.selectedId = questions[0]?.id || null;
    $('#search-input').value = '';
    $('#status-filter').value = 'all'; $('#kind-filter').value = 'all';
    renderStats(); renderTree(); renderPath(); renderList();
  }
  $('#mode-all-button').addEventListener('click', () => setMode('all'));
  $('#mode-wrong-button').addEventListener('click', () => setMode('wrong'));
  $('#mode-xiao4-button').addEventListener('click', () => setMode('xiao4'));
  $('#mode-dati-button').addEventListener('click', () => setMode('dati'));
  $('#wrong-only-button').addEventListener('click', () => {
    if (state.mode === 'wrong') { toast('已经只看错题了'); return; }
    if (state.mode === 'dati') { toast('肖四大题模式不适用只看错题'); return; }
    state.wrongOnly = !state.wrongOnly;
    state.listLimit = 200;
    renderStats(); renderPath(); renderList();
    if (state.wrongOnly && !questions.some(isFocusWrong)) toast('当前范围还没有错题，导入原工作台备份后错题会出现在这里');
  });
  $('#subject-tree').addEventListener('click', event => {
    const button = event.target.closest('button[data-part]');
    if (!button) return;
    state.part = button.dataset.part;
    state.theme = button.dataset.theme || '全部';
    state.point = '全部';
    state.listLimit = 200;
    renderTree(); renderPath(); renderList();
  });
  $('#question-list').addEventListener('click', event => {
    if (event.target.closest('button[data-action="more"]')) {
      state.listLimit += 200;
      renderList(true);
      return;
    }
    const button = event.target.closest('button[data-id]');
    if (!button) return;
    state.selectedId = button.dataset.id;
    renderList();
    if (window.innerWidth <= 700) $('#question-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('#question-panel').addEventListener('click', event => {
    const option = event.target.closest('button[data-letter]');
    if (option) {
      const q = byId.get(state.selectedId);
      if (revealed.has(q.id)) return;
      const draft = drafts.get(q.id) || new Set();
      if (!isMulti(q)) draft.clear();
      if (draft.has(option.dataset.letter)) draft.delete(option.dataset.letter);
      else draft.add(option.dataset.letter);
      drafts.set(q.id, draft); renderQuestion(); return;
    }
    const action = event.target.closest('button[data-action]')?.dataset.action;
    if (action === 'toggle-dati-answer') { if (datiRevealed.has(state.selectedId)) datiRevealed.delete(state.selectedId); else datiRevealed.add(state.selectedId); renderQuestion(); }
    if (action === 'submit') grade();
    if (action === 'retry') { revealed.delete(state.selectedId); drafts.delete(state.selectedId); renderQuestion(); $('#question-panel').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    if (action === 'previous') navigate(-1);
    if (action === 'next') navigate(1);
    if (action === 'copy') copyQuestion();
    if (action === 'import-source') $('#import-source-file').click();
  });
  $('#search-input').addEventListener('input', event => { state.search = event.target.value.trim().toLocaleLowerCase('zh-CN'); state.listLimit = 200; renderList(); });
  $('#status-filter').addEventListener('change', event => { state.status = event.target.value; state.listLimit = 200; renderList(); });
  $('#kind-filter').addEventListener('change', event => { state.kind = event.target.value; state.listLimit = 200; renderList(); });
  $('#theme-filter').addEventListener('change', event => { state.theme = event.target.value; state.point = '全部'; state.listLimit = 200; renderTree(); renderPath(); renderList(); });
  $('#point-filter').addEventListener('change', event => { state.point = event.target.value; state.listLimit = 200; renderPath(); renderList(); });
  $('#nav-all-questions').addEventListener('click', () => { state.mode = 'all'; questions = allQuestions; state.listLimit = 200; state.part = '全部'; state.theme = '全部'; state.point = '全部'; state.status = 'all'; state.kind = 'all'; state.search = ''; $('#status-filter').value = 'all'; $('#kind-filter').value = 'all'; $('#search-input').value = ''; renderStats(); renderTree(); renderPath(); renderList(); });
  for (const selector of ['#export-button', '#export-button-secondary']) $(selector).addEventListener('click', exportProgress);
  $('#hero-import-button').addEventListener('click', () => $('#import-source-file').click());
  $('#import-source-button').addEventListener('click', () => $('#import-source-file').click());
  $('#import-source-file').addEventListener('change', event => importFile(event.target.files[0]));
  $('#import-progress-button').addEventListener('click', () => $('#import-progress-file').click());
  $('#import-progress-file').addEventListener('change', event => importFile(event.target.files[0]));
  document.addEventListener('keydown', event => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) || event.altKey || event.ctrlKey || event.metaKey) return;
    const q = byId.get(state.selectedId);
    if (!q) return;
    if (event.key === 'ArrowLeft') navigate(-1);
    else if (event.key === 'ArrowRight') navigate(1);
    else if (/^[1-5]$/.test(event.key) && !revealed.has(q.id)) {
      const letter = 'ABCDE'[Number(event.key) - 1];
      const option = $('#question-panel').querySelector(`button[data-letter="${letter}"]`);
      if (option) option.click();
    } else if (event.key === 'Enter' && !revealed.has(q.id)) grade();
  });

  renderStats(); renderTree(); renderPath(); renderList();
})();
