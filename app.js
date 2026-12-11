(function () {
  'use strict';

  const READ_STORAGE_KEY = 'parenting_handbook_read_v1';

  const els = {
    sidebar: document.getElementById('sidebar'),
    backdrop: document.getElementById('sidebar-backdrop'),
    menuToggle: document.getElementById('menu-toggle'),
    menuClose: document.getElementById('menu-close'),
    mobileLangBtn: document.getElementById('mobile-lang-btn'),
    mobileSearchBtn: document.getElementById('mobile-search-btn'),
    mobileStageLabel: document.getElementById('mobile-stage-label'),
    mobileTopicLabel: document.getElementById('mobile-topic-label'),
    brandTitle: document.getElementById('brand-title'),
    brandSub: document.getElementById('brand-sub'),
    navStageLabel: document.getElementById('nav-stage-label'),
    sidebarKbdHint: document.getElementById('sidebar-kbd-hint'),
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

  function tr(key, vars) {
    return window.HandbookI18n ? window.HandbookI18n.t(key, vars) : key;
  }

  function getStages() {
    return window.HandbookI18n ? window.HandbookI18n.getStages() : (window.PARENTING_STAGES || []);
  }

  let state = {
    view: 'home', // 'home' | 'topic' | 'joy'
    stageId: getStages()[0] ? getStages()[0].id : '0-1m',
    topicId: getStages()[0] && getStages()[0].topics[0] ? getStages()[0].topics[0].id : '',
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
      // Ignore storage errors
    }
  }

  function topicKey(stageId, topicId) {
    return `${stageId}/${topicId}`;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function findStage(stageId) {
    const stages = getStages();
    return stages.find((s) => s.id === stageId) || stages[0];
  }

  function findTopic(stage, topicId) {
    if (!stage) return null;
    return stage.topics.find((t) => t.id === topicId) || stage.topics[0];
  }

  function getFlatTopicOrder() {
    const list = [];
    for (const stage of getStages()) {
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
    }, 2200);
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
      showToast(tr('toastCopyFail'));
    }
  }

  function buildShareSummary(stage, topic) {
    const lines = [];
    lines.push(`[${tr('brandTitle')} · ${stage.shortLabel}] ${topic.title}`);
    lines.push('');
    lines.push(`${tr('tldrLabel')}: ${topic.tldr}`);

    if (topic.myths && topic.myths.length > 0) {
      lines.push('');
      lines.push(`■ ${tr('mythsHeading')}`);
      for (const m of topic.myths) {
        lines.push(`- ${tr('badgeMyth')}: ${m.myth}`);
        lines.push(`  → ${tr('badgeFact')}: ${m.fact}`);
      }
    }

    if (topic.metrics && topic.metrics.length > 0) {
      lines.push('');
      lines.push(`■ ${tr('metricsHeading')}`);
      for (const item of topic.metrics) {
        lines.push(`- ${item.label}: ${item.value}`);
      }
    }

    if (topic.redFlags && topic.redFlags.length > 0) {
      lines.push('');
      lines.push(`■ ${tr('redFlagsHeading')}`);
      for (const flag of topic.redFlags) {
        lines.push(`- ${flag}`);
      }
    }

    return lines.join('\n');
  }

  function applyStaticChromeLanguage() {
    const lang = window.HandbookI18n ? window.HandbookI18n.getLang() : 'ko';
    if (els.brandTitle) els.brandTitle.textContent = tr('brandTitle');
    if (els.brandSub) els.brandSub.textContent = tr('brandSub');
    if (els.menuToggle) els.menuToggle.textContent = tr('menu');
    if (els.menuClose) els.menuClose.textContent = tr('close');
    if (els.mobileSearchBtn) els.mobileSearchBtn.textContent = tr('search');
    if (els.mobileLangBtn) els.mobileLangBtn.textContent = lang === 'ko' ? 'EN' : '한';
    if (els.searchInput) els.searchInput.placeholder = tr('searchPlaceholder');
    if (els.navStageLabel) els.navStageLabel.textContent = tr('stageLabel');
    if (els.sidebarKbdHint) els.sidebarKbdHint.innerHTML = tr('shortcutHint');

    document.querySelectorAll('[data-set-lang]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.setLang === lang);
    });
  }

  function navigateHome(opts = {}) {
    state.view = 'home';
    if (!opts.skipHash && window.location.hash !== '' && window.location.hash !== '#home') {
      window.location.hash = '#home';
    }
    const currentStageId = window.JoyUI && window.JoyUI.getCurrentStageId ? window.JoyUI.getCurrentStageId() : null;
    if (currentStageId) {
      state.stageId = currentStageId;
    }
    renderSidebar();
    renderHome();
    if (!opts.keepDrawerOpen) closeDrawer();
    if (!opts.keepScroll) window.scrollTo(0, 0);
  }

  function navigateJoy(opts = {}) {
    state.view = 'joy';
    if (window.location.hash !== '#baby' && !opts.skipHash) {
      window.location.hash = '#baby';
    }
    const currentStageId = window.JoyUI && window.JoyUI.getCurrentStageId ? window.JoyUI.getCurrentStageId() : null;
    if (currentStageId) {
      state.stageId = currentStageId;
    }
    renderSidebar();
    const badge = window.JoyUI ? window.JoyUI.getSidebarBadge() : { title: tr('babyNavLockedTitle') };
    els.mobileStageLabel.textContent = tr('babyMobileStage');
    els.mobileTopicLabel.textContent = badge.title;
    document.title = `${badge.title} · ${tr('brandTitle')}`;
    if (window.JoyUI) {
      window.JoyUI.renderView(els.article);
    }
    if (!opts.keepDrawerOpen) closeDrawer();
    if (!opts.keepScroll) window.scrollTo(0, 0);
  }

  function navigate(stageId, topicId, opts = {}) {
    if (stageId === 'home') {
      navigateHome(opts);
      return;
    }
    if (stageId === 'joy' || stageId === 'baby') {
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
    if (!opts.keepDrawerOpen) closeDrawer();
    if (!opts.keepScroll) window.scrollTo(0, 0);
  }

  function parseHash() {
    const hash = window.location.hash.replace(/^#/, '');
    if (!hash || hash === 'home') {
      return { stageId: 'home', topicId: '' };
    }
    if (hash === 'baby') {
      return { stageId: 'baby', topicId: '' };
    }
    const [stageId, topicId] = hash.split('/');
    const stage = findStage(stageId);
    const topic = findTopic(stage, topicId);
    return { stageId: stage.id, topicId: topic.id };
  }

  function renderSidebar() {
    applyStaticChromeLanguage();
    const stages = getStages();
    const activeStage = findStage(state.stageId);
    const currentBabyStage = window.JoyUI && window.JoyUI.getCurrentStageId ? window.JoyUI.getCurrentStageId() : null;

    if (els.joyNavBtn && window.JoyUI) {
      const badge = window.JoyUI.getSidebarBadge();
      els.joyNavTitle.textContent = badge.title;
      els.joyNavSub.textContent = badge.sub;
      els.joyNavBtn.classList.toggle('active', state.view === 'joy');
    }

    els.stageList.innerHTML = stages.map((stage) => {
      const isActive = state.view === 'topic' && stage.id === activeStage.id;
      const isCurrent = currentBabyStage === stage.id;
      return `
        <button
          type="button"
          class="stage-btn ${isActive ? 'active' : ''} ${isCurrent ? 'is-current' : ''}"
          data-stage="${escapeHtml(stage.id)}"
          role="tab"
          aria-selected="${isActive}"
        >
          ${escapeHtml(stage.shortLabel)}
        </button>
      `;
    }).join('');

    els.activeStageHeading.textContent = activeStage.title;

    const countableTopics = activeStage.topics.filter((t) => !t.isMythIndex);
    const readCount = countableTopics.filter((t) => state.readSet.has(topicKey(activeStage.id, t.id))).length;
    els.stageProgress.textContent = countableTopics.length > 0 ? tr('readProgress', { r: readCount, t: countableTopics.length }) : '';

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

  function renderHome() {
    els.mobileStageLabel.textContent = tr('brandTitle');
    els.mobileTopicLabel.textContent = tr('homeTitle');
    document.title = `${tr('brandTitle')} · ${tr('homeTitle')}`;

    const summary = window.JoyUI && window.JoyUI.getHomeSummary ? window.JoyUI.getHomeSummary() : { unlocked: false, stageId: null };
    const stages = getStages().slice();

    // Put the baby's current-age stage first so it is immediately reachable
    if (summary.stageId) {
      const idx = stages.findIndex((s) => s.id === summary.stageId);
      if (idx > 0) {
        const [cur] = stages.splice(idx, 1);
        stages.unshift(cur);
      }
    }

    const babyBarHtml = summary.unlocked
      ? `
        <button type="button" class="home-baby-bar" data-open-joy="1">
          <div class="home-baby-main">
            <div class="home-baby-title">${escapeHtml(summary.name)}${summary.ageLabel ? ` · ${escapeHtml(summary.ageLabel)}` : ''}</div>
            ${summary.nextUpcoming ? `<div class="home-baby-next">${escapeHtml(tr('nextUpcomingLabel'))}: ${escapeHtml(summary.nextUpcoming)}</div>` : ''}
          </div>
          <span class="home-baby-cta">${escapeHtml(tr('openBabySpace'))}</span>
        </button>
      `
      : `
        <button type="button" class="home-baby-bar is-locked" data-open-joy="1">
          <div class="home-baby-main">
            <div class="home-baby-title" style="font-weight:600;font-size:13.5px">${escapeHtml(tr('setupBabyHint'))}</div>
          </div>
        </button>
      `;

    els.article.innerHTML = `
      <div class="home-header">
        <div class="breadcrumb">${escapeHtml(tr('homeBreadcrumb'))}</div>
        <h1 class="article-title" style="margin:6px 0 0">${escapeHtml(tr('homeTitle'))}</h1>
        <p class="home-sub">${escapeHtml(tr('homeSubtitle'))}</p>
      </div>

      ${babyBarHtml}

      <div class="toc-grid">
        ${stages.map((stage) => {
          const isCurrent = summary.stageId === stage.id;
          return `
            <section class="toc-card ${isCurrent ? 'is-current' : ''}">
              <div class="toc-card-head">
                <span class="toc-card-title">${escapeHtml(stage.title)}</span>
                ${isCurrent ? `<span class="toc-current-badge">${escapeHtml(tr('currentStageBadge'))}</span>` : ''}
              </div>
              <ul class="toc-list">
                ${stage.topics.map((topic) => {
                  const isRead = state.readSet.has(topicKey(stage.id, topic.id));
                  return `
                    <li>
                      <button
                        type="button"
                        class="toc-link ${isRead ? 'is-read' : ''}"
                        data-jump-stage="${escapeHtml(stage.id)}"
                        data-jump-topic="${escapeHtml(topic.id)}"
                      >
                        <span class="topic-dot" aria-hidden="true"></span>
                        <span>${escapeHtml(topic.title)}</span>
                      </button>
                    </li>
                  `;
                }).join('')}
              </ul>
            </section>
          `;
        }).join('')}
      </div>

      <footer class="disclaimer">${escapeHtml(tr('disclaimer'))}</footer>
    `;
  }

  function renderMythIndex() {
    const stages = getStages();
    const allMyths = [];
    for (const s of stages) {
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
      { id: 'all', label: tr('filterAll', { n: allMyths.length }) },
      ...stages.map((s) => {
        const count = allMyths.filter((m) => m.stageId === s.id).length;
        return { id: s.id, label: `${s.shortLabel} (${count})` };
      }).filter((f) => !f.label.endsWith('(0)'))
    ];

    const filtered = state.mythFilter === 'all'
      ? allMyths
      : allMyths.filter((m) => m.stageId === state.mythFilter);

    return `
      <div class="filter-row" role="group" aria-label="Stage filter">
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
              <span class="badge badge-myth">${escapeHtml(tr('badgeMyth'))}</span>
              <span class="myth-text">${escapeHtml(item.myth)}</span>
            </div>
            <div class="myth-row">
              <span class="badge badge-fact">${escapeHtml(tr('badgeFact'))}</span>
              <span class="fact-text">${escapeHtml(item.fact)}</span>
            </div>
            <button
              type="button"
              class="myth-source-link"
              data-jump-stage="${escapeHtml(item.stageId)}"
              data-jump-topic="${escapeHtml(item.topicId)}"
            >
              ${escapeHtml(item.stageShort)} · ${escapeHtml(item.topicTitle)} · ${escapeHtml(tr('viewDetail'))}
            </button>
          </div>
        `).join('')}
      </div>
    `;
  }

  function renderArticle(stage, topic) {
    els.mobileStageLabel.textContent = stage.shortLabel;
    els.mobileTopicLabel.textContent = topic.title;
    document.title = `${topic.title} · ${tr('brandTitle')}`;

    const isRead = state.readSet.has(topicKey(stage.id, topic.id));
    const flatOrder = getFlatTopicOrder();
    const currentIdx = flatOrder.findIndex((x) => x.stageId === stage.id && x.topicId === topic.id);
    const prevItem = currentIdx > 0 ? flatOrder[currentIdx - 1] : null;
    const nextItem = currentIdx >= 0 && currentIdx < flatOrder.length - 1 ? flatOrder[currentIdx + 1] : null;

    let bodyHtml = '';

    if (topic.isMythIndex) {
      bodyHtml = renderMythIndex();
    } else {
      if (topic.myths && topic.myths.length > 0) {
        bodyHtml += `
          <section class="block">
            <h2 class="block-heading">${escapeHtml(tr('mythsHeading'))}</h2>
            <div class="myth-list">
              ${topic.myths.map((m) => `
                <div class="myth-card">
                  <div class="myth-row">
                    <span class="badge badge-myth">${escapeHtml(tr('badgeMyth'))}</span>
                    <span class="myth-text">${escapeHtml(m.myth)}</span>
                  </div>
                  <div class="myth-row">
                    <span class="badge badge-fact">${escapeHtml(tr('badgeFact'))}</span>
                    <span class="fact-text">${escapeHtml(m.fact)}</span>
                  </div>
                </div>
              `).join('')}
            </div>
          </section>
        `;
      }

      if (topic.metrics && topic.metrics.length > 0) {
        bodyHtml += `
          <section class="block">
            <h2 class="block-heading">${escapeHtml(tr('metricsHeading'))}</h2>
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

      if (topic.sections && topic.sections.length > 0) {
        bodyHtml += `
          <section class="block">
            <h2 class="block-heading">${escapeHtml(tr('guideHeading'))}</h2>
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

      if (topic.preview) {
        bodyHtml += `
          <section class="block">
            <div class="preview-box">
              <div class="preview-label">${escapeHtml(tr('previewLabel'))}</div>
              <div>${escapeHtml(topic.preview)}</div>
            </div>
          </section>
        `;
      }

      if (topic.redFlags && topic.redFlags.length > 0) {
        bodyHtml += `
          <section class="block">
            <div class="danger-box">
              <h2 class="danger-heading">${escapeHtml(tr('redFlagsHeading'))}</h2>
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
        <div class="breadcrumb">
          <button type="button" class="breadcrumb-link" data-go-home="1">${escapeHtml(tr('backToHome'))}</button>
          <span>${escapeHtml(stage.title)}</span>
        </div>
        <div class="article-actions">
          ${!topic.isMythIndex ? `
            <button type="button" id="btn-copy-summary" class="action-btn">${escapeHtml(tr('copySummary'))}</button>
          ` : ''}
          <button type="button" id="btn-copy-link" class="action-btn">${escapeHtml(tr('copyLink'))}</button>
          ${!topic.isMythIndex ? `
            <button type="button" id="btn-toggle-read" class="action-btn ${isRead ? 'is-active' : ''}">
              ${isRead ? escapeHtml(tr('markedRead')) : escapeHtml(tr('markRead'))}
            </button>
          ` : ''}
        </div>
      </div>

      <h1 class="article-title">${escapeHtml(topic.title)}</h1>

      <div class="tldr-box">
        <span class="tldr-label">${escapeHtml(tr('tldrLabel'))}</span>${escapeHtml(topic.tldr)}
      </div>

      ${(() => {
        const joyNote = window.JoyUI ? window.JoyUI.getTopicNote(stage.id, topic.id) : null;
        if (!joyNote) return '';
        const bName = window.JoyUI.getBabyName ? window.JoyUI.getBabyName() : tr('babyMobileStage');
        return `
          <div class="joy-topic-note">
            <div class="joy-topic-note-head">
              <span class="joy-topic-note-label">${escapeHtml(bName)}${escapeHtml(tr('babyTopicNoteSuffix'))}</span>
              <button type="button" class="myth-source-link" style="margin:0" data-open-joy="1">${escapeHtml(bName)}${escapeHtml(tr('babyPageBtnSuffix'))}</button>
            </div>
            <div>${escapeHtml(joyNote)}</div>
          </div>
        `;
      })()}

      ${bodyHtml}

      <nav class="article-pager" aria-label="Previous and next topic">
        ${prevItem ? `
          <button type="button" class="pager-btn prev" data-jump-stage="${escapeHtml(prevItem.stageId)}" data-jump-topic="${escapeHtml(prevItem.topicId)}">
            <span class="pager-dir">${escapeHtml(tr('prevLabel', { stage: prevItem.stageShort }))}</span>
            <span class="pager-title">${escapeHtml(prevItem.title)}</span>
          </button>
        ` : '<span></span>'}
        ${nextItem ? `
          <button type="button" class="pager-btn next" data-jump-stage="${escapeHtml(nextItem.stageId)}" data-jump-topic="${escapeHtml(nextItem.topicId)}">
            <span class="pager-dir">${escapeHtml(tr('nextLabel', { stage: nextItem.stageShort }))}</span>
            <span class="pager-title">${escapeHtml(nextItem.title)}</span>
          </button>
        ` : ''}
      </nav>

      <footer class="disclaimer">${escapeHtml(tr('disclaimer'))}</footer>
    `;

    const btnCopyLink = document.getElementById('btn-copy-link');
    if (btnCopyLink) {
      btnCopyLink.addEventListener('click', () => {
        copyText(window.location.href, tr('toastLinkCopied'));
      });
    }

    const btnCopySummary = document.getElementById('btn-copy-summary');
    if (btnCopySummary) {
      btnCopySummary.addEventListener('click', () => {
        copyText(buildShareSummary(stage, topic), tr('toastSummaryCopied'));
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

  function rerenderCurrentView() {
    renderSidebar();
    if (state.view === 'home') {
      renderHome();
    } else if (state.view === 'joy') {
      const badge = window.JoyUI ? window.JoyUI.getSidebarBadge() : { title: tr('babyNavLockedTitle') };
      els.mobileStageLabel.textContent = tr('babyMobileStage');
      els.mobileTopicLabel.textContent = badge.title;
      document.title = `${badge.title} · ${tr('brandTitle')}`;
      if (window.JoyUI) window.JoyUI.renderView(els.article);
    } else {
      const stage = findStage(state.stageId);
      const topic = findTopic(stage, state.topicId);
      if (stage && topic) renderArticle(stage, topic);
    }
    if (els.searchInput.value.trim()) {
      renderSearch(els.searchInput.value);
    }
  }

  function switchLanguage(lang) {
    if (!window.HandbookI18n) return;
    window.HandbookI18n.setLang(lang);
    rerenderCurrentView();
  }

  // Search
  function getSearchableCorpus(topic) {
    const parts = [topic.title, topic.tldr];
    if (topic.myths) {
      for (const m of topic.myths) parts.push(m.myth, m.fact);
    }
    if (topic.metrics) {
      for (const m of topic.metrics) parts.push(m.label, m.value);
    }
    if (topic.sections) {
      for (const sec of topic.sections) parts.push(sec.heading, ...sec.items);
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

    for (const stage of getStages()) {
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
      els.searchResults.innerHTML = `<div class="search-meta">${escapeHtml(tr('searchEmpty', { q: query }))}</div>`;
      return;
    }

    els.searchResults.innerHTML = `
      <div class="search-meta">${escapeHtml(tr('searchCount', { n: matches.length }))}</div>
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

  // Event Listeners
  document.querySelectorAll('[data-set-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchLanguage(btn.dataset.setLang);
    });
  });

  if (els.mobileLangBtn) {
    els.mobileLangBtn.addEventListener('click', () => {
      const nextLang = window.HandbookI18n && window.HandbookI18n.getLang() === 'ko' ? 'en' : 'ko';
      switchLanguage(nextLang);
    });
  }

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
    const homeBtn = e.target.closest('[data-go-home]');
    if (homeBtn) {
      navigateHome();
      return;
    }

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
        if ((state.view === 'home' || state.view === 'joy') && window.JoyUI.getCurrentStageId) {
          const cur = window.JoyUI.getCurrentStageId();
          if (cur) state.stageId = cur;
        }
        rerenderCurrentView();
      },
      onJumpTopic(stageId, topicId) {
        navigate(stageId, topicId);
      },
      showToast,
      copyText
    });
  }
})();
