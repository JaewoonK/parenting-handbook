(function () {
  'use strict';

  const STAGES = window.PARENTING_STAGES || [];
  const READ_STORAGE_KEY = 'parenting_handbook_read_v1';

  const els = {
    sidebar: document.getElementById('sidebar'),
    backdrop: document.getElementById('sidebar-backdrop'),
    menuToggle: document.getElementById('menu-toggle'),
    menuClose: document.getElementById('menu-close'),
    mobileSearchBtn: document.getElementById('mobile-search-btn'),
    mobileStageLabel: document.getElementById('mobile-stage-label'),
    mobileTopicLabel: document.getElementById('mobile-topic-label'),
    searchInput: document.getElementById('search-input'),
    searchResults: document.getElementById('search-results'),
    navContainer: document.getElementById('nav-container'),
    joyNavBtn: document.getElementById('joy-nav-btn'),
    joyNavTitle: document.getElementById('joy-nav-title'),
    joyNavSub: document.getElementById('joy-nav-sub'),
    stageList: document.getElementById('stage-list'),
    activeStageHeading: document.getElementById('active-stage-heading'),
    stageProgress: document.getElementById('stage-progress'),
    topicList: document.getElementById('topic-list'),
    mainContent: document.getElementById('main-content'),
    article: document.getElementById('topic-article'),
    toast: document.getElementById('toast')
  };

  let state = {
    view: 'topic', // 'topic' | 'joy'
    stageId: STAGES[0] ? STAGES[0].id : '',
    topicId: STAGES[0] && STAGES[0].topics[0] ? STAGES[0].topics[0].id : '',
    mythFilter: 'all',
    readSet: loadReadSet()
  };

  let toastTimer = null;

  function loadReadSet() {
    try {
      const raw = localStorage.getItem(READ_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(parsed) ? parsed : []);
    } catch {
      return new Set();
    }
  }

  function saveReadSet() {
    try {
      localStorage.setItem(READ_STORAGE_KEY, JSON.stringify([...state.readSet]));
    } catch {
      // Ignore storage errors in private mode
    }
  }

  function topicKey(stageId, topicId) {
    return `${stageId}/${topicId}`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function findStage(stageId) {
    return STAGES.find((s) => s.id === stageId) || STAGES[0];
  }

  function findTopic(stage, topicId) {
    if (!stage) return null;
    return stage.topics.find((t) => t.id === topicId) || stage.topics[0];
  }

  function getFlatTopicOrder() {
    const list = [];
    for (const stage of STAGES) {
      for (const topic of stage.topics) {
        list.push({ stageId: stage.id, stageShort: stage.shortLabel, topicId: topic.id, title: topic.title });
      }
    }
    return list;
  }

  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 2000);
  }

  async function copyText(text, successMsg) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      showToast(successMsg);
    } catch {
      showToast('복사에 실패했습니다. 직접 선택해 복사해 주세요.');
    }
  }

  function buildShareSummary(stage, topic) {
    const lines = [];
    lines.push(`[육아 핸드북 · ${stage.shortLabel}] ${topic.title}`);
    lines.push('');
    lines.push(`핵심: ${topic.tldr}`);

    if (topic.myths && topic.myths.length > 0) {
      lines.push('');
      lines.push('■ 흔한 오해 vs 팩트');
      for (const m of topic.myths) {
        lines.push(`- 오해: ${m.myth}`);
        lines.push(`  → 팩트: ${m.fact}`);
      }
    }

    if (topic.metrics && topic.metrics.length > 0) {
      lines.push('');
      lines.push('■ 핵심 기준');
      for (const item of topic.metrics) {
        lines.push(`- ${item.label}: ${item.value}`);
      }
    }

    if (topic.redFlags && topic.redFlags.length > 0) {
      lines.push('');
      lines.push('■ 바로 병원 갈 신호');
      for (const flag of topic.redFlags) {
        lines.push(`- ${flag}`);
      }
    }

    return lines.join('\n');
  }

  function navigateJoy(opts = {}) {
    state.view = 'joy';
    if (window.location.hash !== '#baby' && !opts.skipHash) {
      window.location.hash = '#baby';
    }
    renderSidebar();
    const badge = window.JoyUI ? window.JoyUI.getSidebarBadge() : { title: '우리 아기 맞춤' };
    els.mobileStageLabel.textContent = '우리 아기';
    els.mobileTopicLabel.textContent = badge.title;
    document.title = `${badge.title} · 육아 핸드북`;
    if (window.JoyUI) {
      window.JoyUI.renderView(els.article);
    }
    if (!opts.keepDrawerOpen) {
      closeDrawer();
    }
    if (!opts.keepScroll) {
      window.scrollTo(0, 0);
    }
  }

  function navigate(stageId, topicId, opts = {}) {
    if (stageId === 'joy') {
      navigateJoy(opts);
      return;
    }
    const stage = findStage(stageId);
    const topic = findTopic(stage, topicId);
    if (!stage || !topic) return;

    state.view = 'topic';
    state.stageId = stage.id;
    state.topicId = topic.id;

    const targetHash = `#${stage.id}/${topic.id}`;
    if (window.location.hash !== targetHash && !opts.skipHash) {
      window.location.hash = targetHash;
    }

    renderSidebar();
    renderArticle(stage, topic);
    if (!opts.keepDrawerOpen) {
      closeDrawer();
    }

    if (!opts.keepScroll) {
      window.scrollTo(0, 0);
    }
  }

  function parseHash() {
    const hash = window.location.hash.replace(/^#/, '');
    if (hash === 'baby') {
      return { stageId: 'joy', topicId: '' };
    }
    if (!hash) {
      return { stageId: STAGES[0].id, topicId: STAGES[0].topics[0].id };
    }
    const [stageId, topicId] = hash.split('/');
    const stage = findStage(stageId);
    const topic = findTopic(stage, topicId);
    return { stageId: stage.id, topicId: topic.id };
  }

  function renderSidebar() {
    const activeStage = findStage(state.stageId);

    // Joy top button
    if (els.joyNavBtn && window.JoyUI) {
      const badge = window.JoyUI.getSidebarBadge();
      els.joyNavTitle.textContent = badge.title;
      els.joyNavSub.textContent = badge.sub;
      els.joyNavBtn.classList.toggle('active', state.view === 'joy');
    }

    // Stage buttons
    els.stageList.innerHTML = STAGES.map((stage) => {
      const isActive = state.view === 'topic' && stage.id === activeStage.id;
      return `
        <button
          type="button"
          class="stage-btn ${isActive ? 'active' : ''}"
          data-stage="${escapeHtml(stage.id)}"
          role="tab"
          aria-selected="${isActive}"
        >
          ${escapeHtml(stage.shortLabel)}
        </button>
      `;
    }).join('');

    // Topic list for active stage
    els.activeStageHeading.textContent = activeStage.title;

    const countableTopics = activeStage.topics.filter((t) => !t.isMythIndex);
    const readCount = countableTopics.filter((t) => state.readSet.has(topicKey(activeStage.id, t.id))).length;
    els.stageProgress.textContent = countableTopics.length > 0 ? `${readCount}/${countableTopics.length} 읽음` : '';

    els.topicList.innerHTML = activeStage.topics.map((topic) => {
      const isActive = state.view === 'topic' && topic.id === state.topicId;
      const isRead = state.readSet.has(topicKey(activeStage.id, topic.id));
      return `
        <li>
          <button
            type="button"
            class="topic-btn ${isActive ? 'active' : ''} ${isRead ? 'is-read' : ''}"
            data-stage="${escapeHtml(activeStage.id)}"
            data-topic="${escapeHtml(topic.id)}"
          >
            <span class="topic-dot" aria-hidden="true"></span>
            <span>${escapeHtml(topic.title)}</span>
          </button>
        </li>
      `;
    }).join('');
  }

  function renderMythIndex(stage, topic) {
    const allMyths = [];
    for (const s of STAGES) {
      for (const t of s.topics) {
        if (t.isMythIndex || !t.myths || t.myths.length === 0) continue;
        for (const m of t.myths) {
          allMyths.push({
            stageId: s.id,
            stageShort: s.shortLabel,
            topicId: t.id,
            topicTitle: t.title,
            myth: m.myth,
            fact: m.fact
          });
        }
      }
    }

    const filterOptions = [
      { id: 'all', label: `전체 (${allMyths.length})` },
      ...STAGES.map((s) => {
        const count = allMyths.filter((m) => m.stageId === s.id).length;
        return { id: s.id, label: `${s.shortLabel} (${count})` };
      }).filter((f) => !f.label.endsWith('(0)'))
    ];

    const filtered = state.mythFilter === 'all'
      ? allMyths
      : allMyths.filter((m) => m.stageId === state.mythFilter);

    return `
      <div class="filter-row" role="group" aria-label="시기별 필터">
        ${filterOptions.map((opt) => `
          <button
            type="button"
            class="filter-pill ${state.mythFilter === opt.id ? 'active' : ''}"
            data-myth-filter="${escapeHtml(opt.id)}"
          >
            ${escapeHtml(opt.label)}
          </button>
        `).join('')}
      </div>
      <div class="myth-list">
        ${filtered.map((item) => `
          <div class="myth-card">
            <div class="myth-row">
              <span class="badge badge-myth">오해</span>
              <span class="myth-text">${escapeHtml(item.myth)}</span>
            </div>
            <div class="myth-row">
              <span class="badge badge-fact">팩트</span>
              <span class="fact-text">${escapeHtml(item.fact)}</span>
            </div>
            <button
              type="button"
              class="myth-source-link"
              data-jump-stage="${escapeHtml(item.stageId)}"
              data-jump-topic="${escapeHtml(item.topicId)}"
            >
              ${escapeHtml(item.stageShort)} · ${escapeHtml(item.topicTitle)} 자세히 보기 →
            </button>
          </div>
        `).join('')}
      </div>
    `;
  }

  function renderArticle(stage, topic) {
    els.mobileStageLabel.textContent = stage.shortLabel;
    els.mobileTopicLabel.textContent = topic.title;
    document.title = `${topic.title} · 육아 핸드북`;

    const isRead = state.readSet.has(topicKey(stage.id, topic.id));
    const flatOrder = getFlatTopicOrder();
    const currentIdx = flatOrder.findIndex((x) => x.stageId === stage.id && x.topicId === topic.id);
    const prevItem = currentIdx > 0 ? flatOrder[currentIdx - 1] : null;
    const nextItem = currentIdx >= 0 && currentIdx < flatOrder.length - 1 ? flatOrder[currentIdx + 1] : null;

    let bodyHtml = '';

    if (topic.isMythIndex) {
      bodyHtml = renderMythIndex(stage, topic);
    } else {
      // 1. Myths vs Facts
      if (topic.myths && topic.myths.length > 0) {
        bodyHtml += `
          <section class="block">
            <h2 class="block-heading">당연한 줄 알았던 오해 vs 팩트</h2>
            <div class="myth-list">
              ${topic.myths.map((m) => `
                <div class="myth-card">
                  <div class="myth-row">
                    <span class="badge badge-myth">오해</span>
                    <span class="myth-text">${escapeHtml(m.myth)}</span>
                  </div>
                  <div class="myth-row">
                    <span class="badge badge-fact">팩트</span>
                    <span class="fact-text">${escapeHtml(m.fact)}</span>
                  </div>
                </div>
              `).join('')}
            </div>
          </section>
        `;
      }

      // 2. Key Metrics
      if (topic.metrics && topic.metrics.length > 0) {
        bodyHtml += `
          <section class="block">
            <h2 class="block-heading">핵심 수치 · 기준</h2>
            <div class="metrics-grid">
              ${topic.metrics.map((m) => `
                <div class="metric-item">
                  <div class="metric-label">${escapeHtml(m.label)}</div>
                  <div class="metric-value">${escapeHtml(m.value)}</div>
                </div>
              `).join('')}
            </div>
          </section>
        `;
      }

      // 3. Actionable Guide Sections
      if (topic.sections && topic.sections.length > 0) {
        bodyHtml += `
          <section class="block">
            <h2 class="block-heading">실전 가이드</h2>
            ${topic.sections.map((sec) => `
              <div class="guide-group">
                <h3 class="guide-subheading">${escapeHtml(sec.heading)}</h3>
                <ul class="guide-list">
                  ${sec.items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
                </ul>
              </div>
            `).join('')}
          </section>
        `;
      }

      // 4. Proactive Preview (Coming up next)
      if (topic.preview) {
        bodyHtml += `
          <section class="block">
            <div class="preview-box">
              <div class="preview-label">미리 알아둘 다음 변화</div>
              <div>${escapeHtml(topic.preview)}</div>
            </div>
          </section>
        `;
      }

      // 5. Red Flags
      if (topic.redFlags && topic.redFlags.length > 0) {
        bodyHtml += `
          <section class="block">
            <div class="danger-box">
              <h2 class="danger-heading">바로 병원 · 응급실 갈 신호</h2>
              <ul class="danger-list">
                ${topic.redFlags.map((flag) => `<li>${escapeHtml(flag)}</li>`).join('')}
              </ul>
            </div>
          </section>
        `;
      }
    }

    els.article.innerHTML = `
      <div class="article-meta-bar">
        <div class="breadcrumb">${escapeHtml(stage.title)}</div>
        <div class="article-actions">
          ${!topic.isMythIndex ? `
            <button type="button" id="btn-copy-summary" class="action-btn" title="카톡 공유용 요약 복사">요약 복사</button>
          ` : ''}
          <button type="button" id="btn-copy-link" class="action-btn" title="이 주제 링크 복사">링크 복사</button>
          ${!topic.isMythIndex ? `
            <button type="button" id="btn-toggle-read" class="action-btn ${isRead ? 'is-active' : ''}">
              ${isRead ? '✓ 읽음' : '읽음 표시'}
            </button>
          ` : ''}
        </div>
      </div>

      <h1 class="article-title">${escapeHtml(topic.title)}</h1>

      <div class="tldr-box">
        <span class="tldr-label">핵심</span>${escapeHtml(topic.tldr)}
      </div>

      ${(() => {
        const joyNote = window.JoyUI ? window.JoyUI.getTopicNote(stage.id, topic.id) : null;
        if (!joyNote) return '';
        const bName = window.JoyUI.getBabyName ? window.JoyUI.getBabyName() : '우리 아기';
        return `
          <div class="joy-topic-note">
            <div class="joy-topic-note-head">
              <span class="joy-topic-note-label">${escapeHtml(bName)} 맞춤 메모</span>
              <button type="button" class="myth-source-link" style="margin:0" data-open-joy="1">${escapeHtml(bName)} 페이지 →</button>
            </div>
            <div>${escapeHtml(joyNote)}</div>
          </div>
        `;
      })()}

      ${bodyHtml}

      <nav class="article-pager" aria-label="이전 및 다음 주제">
        ${prevItem ? `
          <button type="button" class="pager-btn prev" data-jump-stage="${escapeHtml(prevItem.stageId)}" data-jump-topic="${escapeHtml(prevItem.topicId)}">
            <span class="pager-dir">← 이전 (${escapeHtml(prevItem.stageShort)})</span>
            <span class="pager-title">${escapeHtml(prevItem.title)}</span>
          </button>
        ` : '<span></span>'}
        ${nextItem ? `
          <button type="button" class="pager-btn next" data-jump-stage="${escapeHtml(nextItem.stageId)}" data-jump-topic="${escapeHtml(nextItem.topicId)}">
            <span class="pager-dir">다음 (${escapeHtml(nextItem.stageShort)}) →</span>
            <span class="pager-title">${escapeHtml(nextItem.title)}</span>
          </button>
        ` : ''}
      </nav>

      <footer class="disclaimer">
        미국소아과학회(AAP) · CDC · FDA · WHO 기준을 바탕으로 정리한 가족 학습용 요약입니다.
        아기별 특이사항이나 응급 증상은 반드시 소아과 전문의(Pediatrician / ER)의 진료를 우선합니다.
      </footer>
    `;

    // Bind article buttons
    const btnCopyLink = document.getElementById('btn-copy-link');
    if (btnCopyLink) {
      btnCopyLink.addEventListener('click', () => {
        copyText(window.location.href, '현재 주제 링크를 복사했습니다');
      });
    }

    const btnCopySummary = document.getElementById('btn-copy-summary');
    if (btnCopySummary) {
      btnCopySummary.addEventListener('click', () => {
        copyText(buildShareSummary(stage, topic), '공유용 핵심 요약을 복사했습니다');
      });
    }

    const btnToggleRead = document.getElementById('btn-toggle-read');
    if (btnToggleRead) {
      btnToggleRead.addEventListener('click', () => {
        const key = topicKey(stage.id, topic.id);
        if (state.readSet.has(key)) {
          state.readSet.delete(key);
        } else {
          state.readSet.add(key);
        }
        saveReadSet();
        renderSidebar();
        renderArticle(stage, topic);
      });
    }
  }

  // Search
  function getSearchableCorpus(topic) {
    const parts = [topic.title, topic.tldr];
    if (topic.myths) {
      for (const m of topic.myths) {
        parts.push(m.myth, m.fact);
      }
    }
    if (topic.metrics) {
      for (const m of topic.metrics) {
        parts.push(m.label, m.value);
      }
    }
    if (topic.sections) {
      for (const sec of topic.sections) {
        parts.push(sec.heading, ...sec.items);
      }
    }
    if (topic.preview) parts.push(topic.preview);
    if (topic.redFlags) parts.push(...topic.redFlags);
    return parts;
  }

  function highlightMatch(text, query) {
    const idx = text.toLowerCase().indexOf(query.toLowerCase());
    if (idx === -1) return escapeHtml(text.slice(0, 90));
    const start = Math.max(0, idx - 24);
    const end = Math.min(text.length, idx + query.length + 56);
    const prefix = start > 0 ? '…' : '';
    const suffix = end < text.length ? '…' : '';
    const slice = text.slice(start, end);
    const relIdx = idx - start;
    const before = escapeHtml(slice.slice(0, relIdx));
    const match = escapeHtml(slice.slice(relIdx, relIdx + query.length));
    const after = escapeHtml(slice.slice(relIdx + query.length));
    return `${prefix}${before}<mark>${match}</mark>${after}${suffix}`;
  }

  function renderSearch(queryRaw) {
    const query = queryRaw.trim();
    if (!query) {
      els.searchResults.hidden = true;
      els.navContainer.hidden = false;
      return;
    }

    const qLower = query.toLowerCase();
    const matches = [];

    for (const stage of STAGES) {
      for (const topic of stage.topics) {
        if (topic.isMythIndex) continue;
        const parts = getSearchableCorpus(topic);
        const matchedPart = parts.find((p) => p.toLowerCase().includes(qLower));
        if (matchedPart) {
          const titleMatch = topic.title.toLowerCase().includes(qLower);
          matches.push({
            stageId: stage.id,
            stageShort: stage.shortLabel,
            topicId: topic.id,
            title: topic.title,
            snippet: matchedPart === topic.title ? topic.tldr : matchedPart,
            score: titleMatch ? 2 : 1
          });
        }
      }
    }

    matches.sort((a, b) => b.score - a.score);

    els.navContainer.hidden = true;
    els.searchResults.hidden = false;

    if (matches.length === 0) {
      els.searchResults.innerHTML = `<div class="search-meta">"${escapeHtml(query)}"에 대한 검색 결과가 없습니다.</div>`;
      return;
    }

    els.searchResults.innerHTML = `
      <div class="search-meta">검색 결과 ${matches.length}건</div>
      ${matches.map((m) => `
        <button
          type="button"
          class="search-item"
          data-jump-stage="${escapeHtml(m.stageId)}"
          data-jump-topic="${escapeHtml(m.topicId)}"
        >
          <div class="search-item-stage">${escapeHtml(m.stageShort)}</div>
          <div class="search-item-title">${highlightMatch(m.title, query)}</div>
          <div class="search-item-snippet">${highlightMatch(m.snippet, query)}</div>
        </button>
      `).join('')}
    `;
  }

  function clearSearch() {
    els.searchInput.value = '';
    els.searchResults.hidden = true;
    els.navContainer.hidden = false;
  }

  // Mobile drawer
  function openDrawer(focusSearch = false) {
    els.sidebar.classList.add('open');
    els.backdrop.hidden = false;
    if (focusSearch) {
      setTimeout(() => els.searchInput.focus(), 120);
    }
  }

  function closeDrawer() {
    els.sidebar.classList.remove('open');
    els.backdrop.hidden = true;
  }

  // Event Delegation
  if (els.joyNavBtn) {
    els.joyNavBtn.addEventListener('click', () => {
      navigateJoy();
    });
  }

  els.stageList.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-stage]');
    if (!btn) return;
    const stageId = btn.dataset.stage;
    const stage = findStage(stageId);
    if (stage && stage.topics[0]) {
      navigate(stage.id, stage.topics[0].id, { keepDrawerOpen: window.innerWidth <= 860 });
    }
  });

  els.topicList.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-topic]');
    if (!btn) return;
    navigate(btn.dataset.stage, btn.dataset.topic);
  });

  els.searchResults.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-jump-stage]');
    if (!btn) return;
    clearSearch();
    navigate(btn.dataset.jumpStage, btn.dataset.jumpTopic);
  });

  els.article.addEventListener('click', (e) => {
    const openJoyBtn = e.target.closest('[data-open-joy]');
    if (openJoyBtn) {
      navigateJoy();
      return;
    }

    const jumpBtn = e.target.closest('[data-jump-stage]');
    if (jumpBtn) {
      navigate(jumpBtn.dataset.jumpStage, jumpBtn.dataset.jumpTopic);
      return;
    }

    const filterBtn = e.target.closest('[data-myth-filter]');
    if (filterBtn) {
      state.mythFilter = filterBtn.dataset.mythFilter;
      const stage = findStage(state.stageId);
      const topic = findTopic(stage, state.topicId);
      renderArticle(stage, topic);
    }
  });

  els.searchInput.addEventListener('input', (e) => {
    renderSearch(e.target.value);
  });

  els.menuToggle.addEventListener('click', () => openDrawer(false));
  els.menuClose.addEventListener('click', closeDrawer);
  els.backdrop.addEventListener('click', closeDrawer);
  els.mobileSearchBtn.addEventListener('click', () => openDrawer(true));

  window.addEventListener('hashchange', () => {
    const { stageId, topicId } = parseHash();
    navigate(stageId, topicId, { skipHash: true });
  });

  document.addEventListener('keydown', (e) => {
    const inInput = document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA');

    if (e.key === '/' && !inInput) {
      e.preventDefault();
      if (window.innerWidth <= 860) openDrawer(true);
      else els.searchInput.focus();
      return;
    }

    if (e.key === 'Escape') {
      if (els.searchInput.value) {
        clearSearch();
        els.searchInput.blur();
      } else {
        closeDrawer();
      }
      return;
    }

    if (!inInput && state.view === 'topic' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const flatOrder = getFlatTopicOrder();
      const idx = flatOrder.findIndex((x) => x.stageId === state.stageId && x.topicId === state.topicId);
      if (e.key === 'ArrowLeft' && idx > 0) {
        const prev = flatOrder[idx - 1];
        navigate(prev.stageId, prev.topicId);
      } else if (e.key === 'ArrowRight' && idx >= 0 && idx < flatOrder.length - 1) {
        const next = flatOrder[idx + 1];
        navigate(next.stageId, next.topicId);
      }
    }
  });

  // Init
  const initial = parseHash();
  navigate(initial.stageId, initial.topicId, { skipHash: !window.location.hash });

  if (window.JoyUI) {
    window.JoyUI.init({
      onStateChange() {
        renderSidebar();
        if (state.view === 'topic') {
          const stage = findStage(state.stageId);
          const topic = findTopic(stage, state.topicId);
          if (stage && topic) renderArticle(stage, topic);
        } else if (state.view === 'joy') {
          window.JoyUI.renderView(els.article);
        }
      },
      onJumpTopic(stageId, topicId) {
        navigate(stageId, topicId);
      },
      showToast,
      copyText
    });
  }
})();
