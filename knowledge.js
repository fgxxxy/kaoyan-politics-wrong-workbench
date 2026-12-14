(() => {
  'use strict';
  const data = window.WRONG_WORKBENCH_DATA;
  const guide = window.WRONG_WORKBENCH_GUIDE || {};
  const details = window.WRONG_WORKBENCH_DETAILS || {};
  if (!data || !Array.isArray(data.questions)) return;

  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const cardKey = source => JSON.stringify([source.part, source.theme, source.point]);
  let cards = [];
  let parts = [];
  const state = { part: '全部', scope: data.questions.length ? 'affected' : 'all', query: '' };
  const $ = selector => document.querySelector(selector);
  let linkedCount = 0;
  let affectedCount = 0;

  function rebuildCards() {
    const cardsByKey = new Map((data.knowledgePoints || []).map(source => [cardKey(source), { ...source, questionIds: [], questions: [] }]));
    for (const question of data.questions) {
      for (const source of question.knowledge) {
        const key = cardKey(source);
        if (!cardsByKey.has(key)) cardsByKey.set(key, { ...source, questionIds: [], questions: [] });
        const card = cardsByKey.get(key);
        if (!card.questionIds.includes(question.id)) {
          card.questionIds.push(question.id);
          card.questions.push(question);
        }
      }
    }
    cards = [...cardsByKey.values()];
    parts = [...new Set(cards.map(card => card.part))];
    linkedCount = cards.reduce((count, card) => count + card.questions.length, 0);
    affectedCount = cards.filter(card => card.questions.length).length;
    $('#knowledge-point-count').textContent = affectedCount;
    render();
  }

  function renderScope() {
    $('#knowledge-scope-tabs').innerHTML = `<button type="button" class="knowledge-tab ${state.scope === 'affected' ? 'active' : ''}" data-scope="affected" aria-pressed="${state.scope === 'affected'}">错题涉及 <span>${affectedCount}</span></button><button type="button" class="knowledge-tab ${state.scope === 'all' ? 'active' : ''}" data-scope="all" aria-pressed="${state.scope === 'all'}">全部知识点 <span>${cards.length}</span></button>`;
  }

  function renderTabs() {
    $('#knowledge-part-tabs').innerHTML = ['全部', ...parts].map(part => {
      const count = part === '全部' ? cards.length : cards.filter(card => card.part === part).length;
      return `<button type="button" class="knowledge-tab ${part === state.part ? 'active' : ''}" data-part="${escapeHtml(part)}" aria-pressed="${part === state.part}">${escapeHtml(part)} <span>${count}</span></button>`;
    }).join('');
  }

  function cardMatches(card) {
    if (state.scope === 'affected' && !card.questions.length) return false;
    if (state.part !== '全部' && state.part !== card.part) return false;
    if (!state.query) return true;
    const note = guide[card.id] || {};
    const detail = details[card.id] || {};
    const text = [card.part, card.theme, card.point, card.text, note.pages, note.lesson, note.pitfall, ...(detail.facts || []), detail.logic, detail.exam, ...card.questions.flatMap(question => [question.label, question.stem])].join(' ').toLocaleLowerCase('zh-CN');
    return text.includes(state.query);
  }

  function questionAnalysis(question, cardIndex) {
    const options = question.options.map(option => {
      const correct = question.answer.includes(option.letter);
      const selected = question.previousAnswer.includes(option.letter);
      const mark = correct ? selected ? '正确选中' : '上次漏选' : selected ? '上次误选' : '排除';
      return `<li class="${correct ? 'is-correct' : selected ? 'is-mistake' : ''}"><b>${escapeHtml(option.letter)}.</b> ${escapeHtml(option.text)} <span>${mark}</span></li>`;
    }).join('');
    const explanation = String(question.explanation || '').split(/\n+/).filter(Boolean).map(line => `<p>${escapeHtml(line)}</p>`).join('');
    return `<details class="knowledge-question-analysis"><summary><span class="analysis-label">${escapeHtml(question.label)} · ${String(question.kind).includes('多') || question.answer.length > 1 ? '多选' : '单选'}</span><span class="analysis-stem-preview">${escapeHtml(question.stem)}</span></summary><div class="analysis-question-body"><p class="analysis-stem-full">${escapeHtml(question.stem)}</p><ol class="analysis-option-list">${options}</ol><p class="analysis-answer-compare">原备份作答 <b>${escapeHtml(question.previousAnswer || '未记录')}</b>　标准答案 <b>${escapeHtml(question.answer)}</b></p><h6>题库原解析</h6>${explanation || '<p>原题库暂无解析。</p>'}${question.oldNote ? `<h6>旧错因记录</h6><p>${escapeHtml(question.oldNote)}</p>` : ''}<button class="knowledge-review-button" type="button" data-open-question="${escapeHtml(question.id)}" data-open-card="${cardIndex}">前往重做此题 →</button></div></details>`;
  }

  function render() {
    renderScope();
    renderTabs();
    const matching = cards.filter(cardMatches);
    const matchingQuestions = new Set(matching.flatMap(card => card.questionIds));
    $('#knowledge-index-summary').textContent = state.query || state.part !== '全部'
      ? `找到 ${matching.length} 个知识点，关联 ${matchingQuestions.size} 道不同错题。`
      : `${cards.length} 个知识点中，${affectedCount} 个涉及当前错题；共 ${linkedCount} 条题目关联，覆盖 ${data.questions.length} 道当前错题。一个错题可能涉及多个知识点。`;
    if (!matching.length) {
      $('#knowledge-groups').innerHTML = data.questions.length ? '<div class="knowledge-empty">没有匹配的知识点。试试换一个关键词。</div>' : '<div class="knowledge-empty">还没有导入错题记录。导入原工作台备份后，这里会显示错题涉及的知识点；全部题目可在下方工作台直接刷。</div>';
      return;
    }
    let html = '';
    for (const part of parts) {
      const partCards = matching.filter(card => card.part === part);
      if (!partCards.length) continue;
      const partQuestions = new Set(partCards.flatMap(card => card.questionIds));
      html += `<section class="knowledge-part-group" aria-label="${escapeHtml(part)}知识点"><div class="knowledge-part-heading"><h3>${escapeHtml(part)}</h3><span>${partCards.length} 个知识点 · ${partQuestions.size} 道错题</span></div>`;
      for (const theme of [...new Set(partCards.map(card => card.theme))]) {
        const themeCards = partCards.filter(card => card.theme === theme);
        html += `<div class="knowledge-theme-group"><div class="knowledge-theme-heading"><h4>${escapeHtml(theme)}</h4><span>${themeCards.length} 个知识点</span></div><div class="knowledge-index-grid">`;
        for (const card of themeCards) {
          const index = cards.indexOf(card);
          const chips = card.questions.map(question => `<button type="button" class="knowledge-question-chip" data-card="${index}" data-question="${escapeHtml(question.id)}" title="重做 ${escapeHtml(question.label)}">${escapeHtml(question.label)}</button>`).join('');
          const note = guide[card.id] || {};
          const detail = details[card.id] || {};
          const facts = Array.isArray(detail.facts) ? detail.facts.map(fact => `<li>${escapeHtml(fact)}</li>`).join('') : '';
          const relation = card.questions.length ? `<p class="knowledge-linked-label">第一步 · 重做本知识点错题</p><div class="knowledge-question-links">${chips}</div><button class="knowledge-review-button" type="button" data-review="${index}">按模块开始重做 <span aria-hidden="true">→</span></button>` : '<p class="knowledge-no-link">当前备份没有错题关联；这不代表已经掌握。</p>';
          const lecture = `<details class="knowledge-lecture"><summary>第二步 · 学具体知识与做题方法 <span aria-hidden="true">↓</span></summary><div class="knowledge-lecture-body"><p class="book-page">肖秀荣《2027 考研政治背诵手册》既有页码索引 · ${escapeHtml(note.pages || '请按本专题查找')}（PDF 页）</p>${facts ? `<h6>具体知识</h6><ul class="knowledge-facts">${facts}</ul>` : ''}${detail.logic ? `<h6>原理与脉络</h6><p>${escapeHtml(detail.logic)}</p>` : ''}${detail.exam ? `<h6>做题时怎样判断</h6><p>${escapeHtml(detail.exam)}</p>` : ''}<h6>知识链提要</h6><p>${escapeHtml(note.lesson || card.text)}</p><h6>易混点</h6><p>${escapeHtml(note.pitfall || '结合下列题目原解析辨认题干的限定词。')}</p><details class="original-note"><summary>原工作台知识卡（未逐条核校）</summary><p>${escapeHtml(card.text)}</p></details></div></details>`;
          const analyses = card.questions.length ? `<details class="knowledge-analysis-list"><summary>第三步 · 对照完整原题与题库解析（${card.questions.length} 道）</summary><div class="knowledge-analysis-body">${card.questions.map(question => questionAnalysis(question, index)).join('')}</div></details>` : '';
          html += `<article class="knowledge-point-card"><div class="knowledge-point-top"><span>${escapeHtml(card.part)} / ${escapeHtml(card.theme)}</span><b>${card.questions.length ? `${card.questions.length} 道错题` : '暂无关联错题'}</b></div><h5>${escapeHtml(card.point)}</h5><div class="knowledge-card-divider"></div>${relation}${lecture}${analyses}</article>`;
        }
        html += '</div></div>';
      }
      html += '</section>';
    }
    $('#knowledge-groups').innerHTML = html;
  }

  $('#knowledge-part-tabs').addEventListener('click', event => {
    const tab = event.target.closest('button[data-part]');
    if (!tab) return;
    state.part = tab.dataset.part;
    render();
  });
  $('#knowledge-scope-tabs').addEventListener('click', event => {
    const tab = event.target.closest('button[data-scope]');
    if (!tab) return;
    state.scope = tab.dataset.scope;
    render();
  });
  $('#knowledge-search').addEventListener('input', event => {
    state.query = event.target.value.trim().toLocaleLowerCase('zh-CN');
    render();
  });
  $('#knowledge-groups').addEventListener('click', event => {
    const openQuestion = event.target.closest('button[data-open-question]');
    if (openQuestion) {
      const card = cards[Number(openQuestion.dataset.openCard)];
      if (card) window.wrongWorkbenchOpenKnowledge?.(card.part, card.theme, card.point, openQuestion.dataset.openQuestion);
      return;
    }
    const chip = event.target.closest('button[data-question]');
    if (chip) {
      const card = cards[Number(chip.dataset.card)];
      window.wrongWorkbenchOpenKnowledge?.(card.part, card.theme, card.point, chip.dataset.question);
      return;
    }
    const review = event.target.closest('button[data-review]');
    if (review) {
      const card = cards[Number(review.dataset.review)];
      window.wrongWorkbenchOpenKnowledge?.(card.part, card.theme, card.point, card.questionIds[0]);
    }
  });

  window.addEventListener('wrong-workbench-data-changed', () => { if (data.questions.length) state.scope = 'affected'; rebuildCards(); });
  rebuildCards();
})();
