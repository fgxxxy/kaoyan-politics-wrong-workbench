(() => {
  'use strict';
  const data = window.WRONG_WORKBENCH_DATA;
  if (!data?.questions?.length) return;

  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const cardKey = source => JSON.stringify([source.part, source.theme, source.point]);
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
  const cards = [...cardsByKey.values()];
  const parts = [...new Set(cards.map(card => card.part))];
  const state = { part: '全部', scope: 'affected', query: '' };
  const $ = selector => document.querySelector(selector);
  const linkedCount = cards.reduce((count, card) => count + card.questions.length, 0);
  const affectedCount = cards.filter(card => card.questions.length).length;

  $('#knowledge-point-count').textContent = affectedCount;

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
    const text = [card.part, card.theme, card.point, card.text, ...card.questions.flatMap(question => [question.label, question.stem])].join(' ').toLocaleLowerCase('zh-CN');
    return text.includes(state.query);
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
      $('#knowledge-groups').innerHTML = '<div class="knowledge-empty">没有匹配的知识点。试试换一个关键词。</div>';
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
          const long = card.text.length > 240;
          const chips = card.questions.map(question => `<button type="button" class="knowledge-question-chip" data-card="${index}" data-question="${escapeHtml(question.id)}" title="重做 ${escapeHtml(question.label)}">${escapeHtml(question.label)}</button>`).join('');
          const relation = card.questions.length ? `<p class="knowledge-linked-label">涉及的错题</p><div class="knowledge-question-links">${chips}</div><button class="knowledge-review-button" type="button" data-review="${index}">重做这一知识点的错题 <span aria-hidden="true">→</span></button>` : '<p class="knowledge-no-link">当前备份没有错题关联；这不代表已经掌握。</p>';
          html += `<article class="knowledge-point-card"><div class="knowledge-point-top"><span>${escapeHtml(card.part)} / ${escapeHtml(card.theme)}</span><b>${card.questions.length ? `${card.questions.length} 道错题` : '暂无关联错题'}</b></div><h5>${escapeHtml(card.point)}</h5><div class="knowledge-point-text ${long ? 'clamped' : ''}" id="knowledge-text-${index}">${escapeHtml(card.text)}</div>${long ? `<button class="knowledge-expand" type="button" data-expand="${index}" aria-expanded="false">展开知识内容 ↓</button>` : ''}<div class="knowledge-card-divider"></div>${relation}</article>`;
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
    const expand = event.target.closest('button[data-expand]');
    if (expand) {
      const text = $(`#knowledge-text-${expand.dataset.expand}`);
      const open = text.classList.toggle('clamped');
      expand.setAttribute('aria-expanded', String(!open));
      expand.textContent = open ? '展开知识内容 ↓' : '收起知识内容 ↑';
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

  render();
})();
