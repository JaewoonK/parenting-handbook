(function () {
  'use strict';

  const uiState = {
    subTab: 'budget', // 'budget' | 'assets' | 'notes'
    periodMode: 'annual', // 'annual' | 'monthly'
    selectedYear: '2027',
    selectedMonth: new Date().toISOString().slice(0, 7),
    selectedCategory: '', // category id clicked for Top 3 drilldown
    uploading: false,
    uploadOwner: '본인', // '본인' | '배우자' | '공동'
    analyzingBudget: false,
    autoBudgetRequested: false,
    askingBudget: false,
    qaDraft: '',
    qaHistory: [], // [{ q, a, at }]
    analyzingHome: false,
    error: '',
    lastUploadSummary: '',
    showAddAccount: false,
    editingBudgets: false,
    editingActuals: false,
    editingHome: false,
    showHomeGuide: false,
    noteTag: '생각·목표',
    noteDraft: '',
    noteQuery: ''
  };

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtUsd(val) {
    const n = Math.round(Number(val) || 0);
    const sign = n < 0 ? '-' : '';
    return `${sign}$${Math.abs(n).toLocaleString()}`;
  }

  function ensureVault(data) {
    if (!data.vault) {
      data.vault = window.JoySync.createEmptyVault();
    }
    const def = window.JoySync.createEmptyVault();
    data.vault.budgets = { ...def.budgets, ...(data.vault.budgets || {}) };
    data.vault.months = data.vault.months && typeof data.vault.months === 'object' ? data.vault.months : {};
    data.vault.yearlyTopItems = data.vault.yearlyTopItems && typeof data.vault.yearlyTopItems === 'object' ? data.vault.yearlyTopItems : {};
    data.vault.accounts = Array.isArray(data.vault.accounts) ? data.vault.accounts : [];
    data.vault.deletedAccountIds = Array.isArray(data.vault.deletedAccountIds) ? data.vault.deletedAccountIds : [];
    data.vault.notes = Array.isArray(data.vault.notes) ? data.vault.notes : [];
    data.vault.deletedNoteIds = Array.isArray(data.vault.deletedNoteIds) ? data.vault.deletedNoteIds : [];
    const hp = data.vault.homePlan || def.homePlan;
    data.vault.homePlan = {
      ...def.homePlan,
      ...hp,
      shared: { ...def.homePlan.shared, ...(hp.shared || {}) },
      optionA: { ...def.homePlan.optionA, ...(hp.optionA || {}) },
      optionB: { ...def.homePlan.optionB, ...(hp.optionB || {}) }
    };
    return data.vault;
  }

  function getAvailableYears(vault) {
    const curYear = new Date().getFullYear();
    const years = new Set([String(curYear), '2027']);
    for (const mk of Object.keys(vault.months || {})) {
      if (/^\d{4}-\d{2}$/.test(mk)) years.add(mk.slice(0, 4));
    }
    return Array.from(years).sort().reverse();
  }

  function getAvailableMonthsForYear(vault, year) {
    const keys = new Set();
    for (const mk of Object.keys(vault.months || {})) {
      if (mk.startsWith(year + '-')) keys.add(mk);
    }
    const now = new Date();
    const curY = String(now.getFullYear());
    const curM = now.getMonth() + 1;
    if (year === curY) {
      keys.add(`${curY}-${String(curM).padStart(2, '0')}`);
    } else if (Number(year) > Number(curY)) {
      for (let m = 1; m <= 12; m++) {
        keys.add(`${year}-${String(m).padStart(2, '0')}`);
      }
    }
    if (keys.size === 0) {
      keys.add(`${year}-01`);
    }
    return Array.from(keys).sort().reverse();
  }

  function getCategoryLabel(cat, isEn) {
    return isEn ? cat.en : cat.ko;
  }

  function getAccountTypeLabel(typeId, isEn) {
    const found = window.VaultAI.ACCOUNT_TYPES.find((t) => t.id === typeId);
    return found ? (isEn ? found.en : found.ko) : typeId;
  }

  function getTopItemsForCategory(vault, isAnnual, selectedMonth, selectedYear, yearMonthKeys, catId) {
    if (!isAnnual) {
      const mObj = vault.months && vault.months[selectedMonth];
      const list = mObj && mObj.topItems && Array.isArray(mObj.topItems[catId]) ? mObj.topItems[catId] : [];
      return list.slice(0, 3);
    }

    // Annual: aggregate monthly top items first; fall back to yearlyTopItems if monthly breakdown wasn't itemized
    const agg = new Map();
    for (const mk of yearMonthKeys) {
      const mObj = vault.months && vault.months[mk];
      const list = mObj && mObj.topItems && Array.isArray(mObj.topItems[catId]) ? mObj.topItems[catId] : [];
      for (const it of list) {
        if (!it || !it.name) continue;
        const key = it.name.trim().toLowerCase();
        const prev = agg.get(key);
        if (prev) {
          prev.amount += Number(it.amount) || 0;
        } else {
          agg.set(key, { name: it.name.trim(), amount: Number(it.amount) || 0 });
        }
      }
    }
    const yearlyObj = vault.yearlyTopItems && vault.yearlyTopItems[selectedYear];
    const yearlyList = yearlyObj && yearlyObj.items && Array.isArray(yearlyObj.items[catId]) ? yearlyObj.items[catId] : [];
    if (yearlyList.length > 0) {
      return yearlyList.slice(0, 3);
    }
    return Array.from(agg.values())
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 3);
  }

  function computeBudgetPeriodContext(vault) {
    const years = getAvailableYears(vault);
    if (!years.includes(uiState.selectedYear)) {
      uiState.selectedYear = years[0];
    }
    const selectedYear = uiState.selectedYear;
    const months = getAvailableMonthsForYear(vault, selectedYear);
    if (!months.includes(uiState.selectedMonth)) {
      const hasSpend = (mk) => {
        const cats = vault.months && vault.months[mk] && vault.months[mk].categories;
        return cats && Object.values(cats).some((v) => Number(v) > 0);
      };
      uiState.selectedMonth = months.find(hasSpend) || months[months.length - 1] || `${selectedYear}-01`;
    }

    const isAnnual = uiState.periodMode === 'annual';
    const yearMonthKeys = Object.keys(vault.months || {}).filter((k) => k.startsWith(selectedYear + '-')).sort();
    const curMonthObj = (vault.months && vault.months[uiState.selectedMonth]) || { categories: {}, income: 0 };

    const now = new Date();
    const curYearNum = now.getFullYear();
    const curMonthNum = now.getMonth() + 1;
    const curYm = `${curYearNum}-${String(curMonthNum).padStart(2, '0')}`;
    const selYearNum = Number(selectedYear);

    // Determine how many months have elapsed / been logged in selectedYear (for adaptive pacing & auto fixed debt)
    let elapsedMonths = 0;
    if (selYearNum < curYearNum) {
      elapsedMonths = Math.max(yearMonthKeys.length, selYearNum === 2025 ? yearMonthKeys.length : 12);
    } else if (selYearNum === curYearNum) {
      elapsedMonths = Math.max(curMonthNum, yearMonthKeys.length);
    } else {
      elapsedMonths = yearMonthKeys.length;
    }
    const remainingMonths = Math.max(1, 12 - Math.min(11, elapsedMonths));
    const autoDebtActive = Boolean(vault.autoDebtMonthly) && selYearNum >= 2027 && (Number(vault.budgets.debt) || 0) > 0;

    const cats = window.VaultAI.BUDGET_CATEGORIES;
    let totalBudget = 0;
    let totalActual = 0;

    const rows = cats.map((c) => {
      const mTarget = Number(vault.budgets[c.id]) || 0;
      const target = isAnnual ? mTarget * 12 : mTarget;
      let actual = 0;
      let isAutoFixed = false;

      if (isAnnual) {
        for (const mk of yearMonthKeys) {
          const mCats = (vault.months[mk] && vault.months[mk].categories) || {};
          actual += Number(mCats[c.id]) || 0;
        }
        if (c.id === 'debt' && autoDebtActive && elapsedMonths > 0) {
          // Count fixed monthly debt for each elapsed month that doesn't already have a manual/uploaded debt entry
          let extraMonths = 0;
          for (let m = 1; m <= elapsedMonths; m++) {
            const mk = `${selectedYear}-${String(m).padStart(2, '0')}`;
            const loggedDebt = Number(vault.months[mk] && vault.months[mk].categories && vault.months[mk].categories.debt) || 0;
            if (loggedDebt <= 0) extraMonths++;
          }
          if (extraMonths > 0) {
            actual += extraMonths * mTarget;
            isAutoFixed = true;
          }
        }
      } else {
        actual = Number((curMonthObj.categories && curMonthObj.categories[c.id]) || 0);
        if (c.id === 'debt' && autoDebtActive && actual <= 0 && uiState.selectedMonth <= curYm) {
          actual = mTarget;
          isAutoFixed = true;
        }
      }

      totalBudget += target;
      totalActual += actual;
      const diff = target - actual;
      const pct = target > 0 ? Math.min(100, Math.round((actual / target) * 100)) : (actual > 0 ? 100 : 0);
      const isOver = target > 0 && actual > target;
      const topItems = getTopItemsForCategory(vault, isAnnual, uiState.selectedMonth, selectedYear, yearMonthKeys, c.id);
      return { cat: c, target, mTarget, actual, diff, pct, isOver, isAutoFixed, sharePct: 0, topItems };
    });

    for (const r of rows) {
      r.sharePct = totalActual > 0 ? Math.round((r.actual / totalActual) * 100) : 0;
    }

    const monthlyIncome = Number(curMonthObj.income) || Number(vault.monthlyIncome) || 0;
    const periodIncome = isAnnual ? monthlyIncome * 12 : monthlyIncome;
    const remainingBudget = totalBudget - totalActual;
    const adaptiveMonthlyAllowance = isAnnual ? Math.round(Math.max(0, remainingBudget) / remainingMonths) : Math.max(0, remainingBudget);
    const projectedAnnualSavings = periodIncome > 0 ? periodIncome - Math.max(totalBudget, totalActual) : 0;
    const netSavings = periodIncome > 0 ? periodIncome - totalActual : 0;
    const savingsRate = periodIncome > 0 ? Math.round((projectedAnnualSavings / periodIncome) * 100) : null;
    const periodLabel = isAnnual ? `${selectedYear}년` : uiState.selectedMonth;

    return {
      years,
      months,
      isAnnual,
      selectedYear,
      yearMonthKeys,
      elapsedMonths,
      remainingMonths,
      rows,
      totalBudget,
      totalActual,
      remainingBudget,
      adaptiveMonthlyAllowance,
      monthlyIncome,
      periodIncome,
      netSavings,
      projectedAnnualSavings,
      savingsRate,
      periodLabel
    };
  }

  function renderDonutSection(ctx, isEn) {
    const activeRows = ctx.rows
      .filter((r) => r.actual > 0)
      .sort((a, b) => b.actual - a.actual);

    if (activeRows.length === 0) {
      return `
        <div class="joy-card vault-chart-card">
          <p class="joy-hint" style="margin:0">
            ${isEn
              ? 'No spending logged for this period yet. Upload a bank/card statement above (or click "Edit Spend") to see the spending share pie chart and Top 3 items.'
              : '이 기간에 기록된 지출이 아직 없습니다. 위에서 카드·은행 명세서 PDF/CSV를 올리거나 "지출 직접 수정"으로 입력하면 비중 파이 차트와 Top 3 내역이 표시됩니다.'}
          </p>
        </div>
      `;
    }

    const r = 56;
    const cx = 76;
    const cy = 76;
    const circ = 2 * Math.PI * r;
    let accLen = 0;

    const slicesSvg = activeRows
      .map((row) => {
        const frac = row.actual / ctx.totalActual;
        const segLen = Math.max(0.5, frac * circ);
        const offset = -accLen;
        accLen += segLen;
        const isSel = uiState.selectedCategory === row.cat.id;
        return `
          <circle
            class="vault-donut-slice ${isSel ? 'is-selected' : ''}"
            data-select-vcat="${row.cat.id}"
            cx="${cx}"
            cy="${cy}"
            r="${r}"
            fill="none"
            stroke="${row.cat.color || '#225446'}"
            stroke-width="${isSel ? 24 : 20}"
            stroke-dasharray="${segLen.toFixed(2)} ${circ.toFixed(2)}"
            stroke-dashoffset="${offset.toFixed(2)}"
          >
            <title>${escapeHtml(getCategoryLabel(row.cat, isEn))}: ${fmtUsd(row.actual)} (${row.sharePct}%)</title>
          </circle>
        `;
      })
      .join('');

    const selectedRow = uiState.selectedCategory
      ? ctx.rows.find((row) => row.cat.id === uiState.selectedCategory)
      : null;

    return `
      <div class="joy-card vault-chart-card">
        <div class="vault-chart-grid">
          <div class="vault-donut-wrap">
            <svg viewBox="0 0 152 152" class="vault-donut-svg" role="img" aria-label="${isEn ? 'Spending share chart' : '지출 비중 파이 차트'}">
              <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--surface-subtle)" stroke-width="20" />
              <g transform="rotate(-90 ${cx} ${cy})">
                ${slicesSvg}
              </g>
            </svg>
            <div class="vault-donut-center">
              <div class="vault-donut-total">${fmtUsd(ctx.totalActual)}</div>
              <div class="vault-donut-sub">${escapeHtml(ctx.periodLabel)}</div>
            </div>
          </div>

          <div class="vault-legend">
            ${activeRows.map((row) => {
              const isSel = uiState.selectedCategory === row.cat.id;
              return `
                <button type="button" class="vault-legend-item ${isSel ? 'is-selected' : ''}" data-select-vcat="${row.cat.id}">
                  <span class="vault-legend-left">
                    <span class="vault-dot" style="background:${row.cat.color || '#225446'}"></span>
                    <span class="vault-legend-name">${escapeHtml(getCategoryLabel(row.cat, isEn))}</span>
                  </span>
                  <span class="vault-legend-right">
                    <strong>${row.sharePct}%</strong>
                    <span class="joy-td-muted">${fmtUsd(row.actual)}</span>
                  </span>
                </button>
              `;
            }).join('')}
            <div class="joy-meta-foot" style="margin-top:4px">
              ${isEn ? 'Click a category or slice to see Top 3 items.' : '항목이나 차트를 클릭하면 Top 3 지출 내역이 펼쳐집니다.'}
            </div>
          </div>
        </div>

        ${selectedRow ? `
          <div class="vault-top3-box">
            <div class="joy-pattern-head" style="margin-bottom:6px">
              <div class="vault-legend-left">
                <span class="vault-dot" style="background:${selectedRow.cat.color || '#225446'}"></span>
                <strong style="font-size:13.5px">${escapeHtml(getCategoryLabel(selectedRow.cat, isEn))} · Top 3</strong>
                <span class="joy-tag">${fmtUsd(selectedRow.actual)} (${selectedRow.sharePct}%)</span>
              </div>
              <button type="button" class="joy-text-btn" data-select-vcat="${selectedRow.cat.id}">${isEn ? 'Close' : '닫기'}</button>
            </div>
            ${selectedRow.topItems.length > 0 ? `
              <div class="vault-top3-list">
                ${selectedRow.topItems.map((it, idx) => {
                  const itemPct = selectedRow.actual > 0 ? Math.min(100, Math.round((it.amount / selectedRow.actual) * 100)) : 0;
                  return `
                    <div class="vault-top3-row">
                      <span class="vault-top3-rank">${idx + 1}</span>
                      <span class="vault-top3-name">${escapeHtml(it.name)}</span>
                      <span class="vault-top3-amt">${fmtUsd(it.amount)} <span class="joy-td-muted">(${itemPct}%)</span></span>
                    </div>
                  `;
                }).join('')}
              </div>
            ` : `
              <p class="joy-hint" style="margin:0">
                ${isEn
                  ? 'Re-upload your PDF/CSV statement to automatically extract Top 3 merchants for this category.'
                  : '명세서 PDF·CSV를 업로드(또는 재업로드)하면 이 항목의 Top 3 지출 내역이 자동으로 추출됩니다.'}
              </p>
            `}
          </div>
        ` : ''}
      </div>
    `;
  }

  function renderUploadCard(isEn, modeHint) {
    return `
      <section class="block">
        <div class="joy-card joy-upload-bar">
          <div class="joy-upload-info">
            <div class="joy-focus-title" style="margin-bottom:2px">${isEn ? 'Statement Upload (PDF · CSV)' : '명세서 · 계좌 업로드 (PDF · CSV)'}</div>
            <p class="joy-hint" style="margin:0">${escapeHtml(modeHint)}</p>
          </div>
          <div class="joy-upload-actions">
            <select id="vault-upload-owner" class="vault-select" aria-label="Owner">
              <option value="본인" ${uiState.uploadOwner === '본인' ? 'selected' : ''}>${isEn ? 'Self' : '본인'}</option>
              <option value="배우자" ${uiState.uploadOwner === '배우자' ? 'selected' : ''}>${isEn ? 'Spouse' : '배우자'}</option>
              <option value="공동" ${uiState.uploadOwner === '공동' ? 'selected' : ''}>${isEn ? 'Joint' : '공동'}</option>
            </select>
            <input type="file" id="vault-doc-input" accept=".pdf,.csv,.txt,.json,application/pdf,text/csv,application/json" hidden />
            <button type="button" id="vault-doc-btn" class="joy-primary-btn" ${uiState.uploading ? 'disabled' : ''}>
              ${uiState.uploading ? (isEn ? 'Reading…' : '분석 중…') : (isEn ? 'Upload PDF / CSV / JSON' : 'PDF · CSV · JSON 업로드')}
            </button>
          </div>
        </div>
        ${uiState.lastUploadSummary ? `<div class="joy-meta-foot" style="margin-top:6px;color:var(--accent)">✓ ${escapeHtml(uiState.lastUploadSummary)}</div>` : ''}
        ${uiState.error ? `<div class="joy-error" style="margin-top:10px;margin-bottom:0">${escapeHtml(uiState.error)}</div>` : ''}
      </section>
    `;
  }

  function renderBudgetSubTab(vault, isEn) {
    const ctx = computeBudgetPeriodContext(vault);
    const {
      years,
      months,
      isAnnual,
      selectedYear,
      yearMonthKeys,
      elapsedMonths,
      remainingMonths,
      rows,
      totalBudget,
      totalActual,
      remainingBudget,
      adaptiveMonthlyAllowance,
      periodIncome,
      netSavings,
      projectedAnnualSavings,
      savingsRate
    } = ctx;
    const analysis = vault.budgetAnalysis;
    const usedPct = totalBudget > 0 ? Math.round((totalActual / totalBudget) * 100) : 0;

    return `
      ${renderUploadCard(
        isEn,
        isEn
          ? 'Upload paystubs, bank/card statements, or brokerage CSV/PDF. Auto-categorizes spending, Top 3 items, and balances.'
          : '페이롤·은행·카드 명세서나 증권사 포지션 CSV/PDF를 올리면 수입·항목별 지출·Top 3 내역·계좌 잔액을 자동 반영합니다.'
      )}

      <!-- Top 3 KPI Summary -->
      <section class="block">
        <div class="vault-kpi-3">
          <div class="joy-kpi-card">
            <div class="joy-kpi-label">${isAnnual ? `${selectedYear}${isEn ? ' Spent / Budget' : '년 사용 / 연 예산'}` : `${uiState.selectedMonth} ${isEn ? 'Spent' : '월 지출'}`}</div>
            <div class="joy-kpi-value">${fmtUsd(totalActual)} <span class="joy-td-muted" style="font-size:13px;font-weight:500">/ ${fmtUsd(totalBudget)}</span></div>
            <div class="joy-kpi-sub">${usedPct}% ${isEn ? 'used' : '소진'} · ${isEn ? 'Left' : '잔여'} <strong class="${remainingBudget < 0 ? 'vault-over' : 'vault-ok'}">${fmtUsd(remainingBudget)}</strong></div>
          </div>
          <div class="joy-kpi-card joy-kpi-primary">
            <div class="joy-kpi-label">${isAnnual ? (isEn ? 'Adaptive Monthly Pace' : '남은 기간 월 가용 예산') : (isEn ? 'Monthly Net Savings' : '월 순저축')}</div>
            <div class="joy-kpi-value">${isAnnual ? `${fmtUsd(adaptiveMonthlyAllowance)}/mo` : (periodIncome > 0 ? fmtUsd(netSavings) : '—')}</div>
            <div class="joy-kpi-sub">${isAnnual
              ? (isEn ? `Across ${remainingMonths} mo left (${elapsedMonths} mo elapsed)` : `남은 ${remainingMonths}개월 기준 (${elapsedMonths}개월 경과 · 유동 조절)`)
              : (periodIncome > 0 ? `${isEn ? 'Income' : '수입'} ${fmtUsd(periodIncome)}` : (isEn ? 'Set income to track' : '수입 입력 시 계산'))}</div>
          </div>
          <div class="joy-kpi-card">
            <div class="joy-kpi-label">${isAnnual ? (isEn ? 'Target Annual Savings' : '연 목표 현금저축') : (isEn ? 'Monthly Net Income' : '월 실수령 수입')}</div>
            <div class="joy-kpi-value">${periodIncome > 0 ? fmtUsd(isAnnual ? projectedAnnualSavings : periodIncome) : '—'}</div>
            <div class="joy-kpi-sub">
              ${isAnnual && savingsRate !== null ? `${isEn ? 'Est. rate' : '저축률'} ${savingsRate}% · ` : ''}
              <button type="button" id="vault-edit-income" class="joy-text-btn">${isEn ? 'Set income' : '월 수입 수정'}</button>
            </div>
          </div>
        </div>
      </section>

      <!-- Budget vs Actual + Pie Chart -->
      <section class="block">
        <div class="vault-toolbar">
          <div class="vault-toolbar-left">
            <div class="lang-toggle" role="group" aria-label="Year">
              ${years.map((y) => `
                <button type="button" class="lang-btn ${y === selectedYear ? 'active' : ''}" data-vault-year="${escapeHtml(y)}">${escapeHtml(y)}</button>
              `).join('')}
            </div>
            <div class="lang-toggle" role="group" aria-label="Period">
              <button type="button" class="lang-btn ${isAnnual ? 'active' : ''}" data-vault-period="annual">${isEn ? 'Annual' : '연간'}</button>
              <button type="button" class="lang-btn ${!isAnnual ? 'active' : ''}" data-vault-period="monthly">${isEn ? 'Monthly' : '월간'}</button>
            </div>
            ${!isAnnual ? `
              <select id="vault-month-select" class="vault-select">
                ${months.map((m) => `<option value="${escapeHtml(m)}" ${m === uiState.selectedMonth ? 'selected' : ''}>${escapeHtml(m)}</option>`).join('')}
              </select>
            ` : `<span class="joy-tag">${yearMonthKeys.length}${isEn ? ' mo uploaded' : '개월 업로드'}</span>`}
          </div>
          <div class="vault-toolbar-right">
            <button type="button" id="vault-toggle-budgets" class="action-btn ${uiState.editingBudgets ? 'is-active' : ''}">
              ${uiState.editingBudgets ? (isEn ? 'Cancel' : '닫기') : (isEn ? 'Edit Budget' : '예산 설정')}
            </button>
            ${!isAnnual ? `
              <button type="button" id="vault-toggle-actuals" class="action-btn ${uiState.editingActuals ? 'is-active' : ''}">
                ${uiState.editingActuals ? (isEn ? 'Cancel' : '닫기') : (isEn ? 'Edit Spend' : '지출 직접 수정')}
              </button>
            ` : ''}
          </div>
        </div>

        ${!uiState.editingBudgets && !uiState.editingActuals ? renderDonutSection(ctx, isEn) : ''}

        ${uiState.editingBudgets || uiState.editingActuals ? `
          <form id="vault-grid-form" class="joy-card" style="margin-top:10px">
            <div class="joy-focus-title" style="margin-bottom:10px">
              ${uiState.editingBudgets
                ? (isEn ? 'Monthly Budget Allocation (USD, ×12 = Annual Target)' : '항목별 월 기준 예산 ($, ×12 = 연 예산)')
                : `${uiState.selectedMonth} ${isEn ? 'Actual Spending (USD)' : '월 실제 지출 입력 ($)'}`}
            </div>
            <div class="vault-edit-grid">
              ${rows.map((r) => `
                <div class="joy-field" style="margin-bottom:0">
                  <label for="vcat-${r.cat.id}">${escapeHtml(getCategoryLabel(r.cat, isEn))}</label>
                  <input
                    id="vcat-${r.cat.id}"
                    data-vcat="${r.cat.id}"
                    type="number"
                    min="0"
                    step="10"
                    value="${uiState.editingBudgets ? r.mTarget : r.actual}"
                  />
                </div>
              `).join('')}
            </div>
            ${uiState.editingBudgets ? `
              <label class="joy-check-label" style="margin-top:10px;display:inline-flex">
                <input type="checkbox" id="vault-auto-debt" ${vault.autoDebtMonthly ? 'checked' : ''} />
                <span>${isEn ? 'Auto-count monthly Debt Repayment from 2027+ (fixed overseas/auto payment)' : '2027년부터 매달 부채 상환 예산 자동 고정 반영 (해외 계좌 자동 상환용)'}</span>
              </label>
            ` : ''}
            <div class="joy-form-actions">
              <button type="submit" class="joy-primary-btn">${isEn ? 'Save' : '저장'}</button>
            </div>
          </form>
        ` : `
          <div class="joy-table-wrap" style="margin-top:10px">
            <table class="joy-table">
              <thead>
                <tr>
                  <th>${isEn ? 'Category' : '항목'}</th>
                  <th>${isAnnual ? (isEn ? 'Annual Budget' : '연 예산') : (isEn ? 'Budget' : '예산')}</th>
                  <th>${isAnnual ? (isEn ? 'YTD Spent' : '누적 사용') : (isEn ? 'Spent' : '지출')}</th>
                  <th>${isEn ? 'Left' : '잔여'}</th>
                  <th style="width:90px">${isEn ? 'Used' : '소진율'}</th>
                </tr>
              </thead>
              <tbody>
                ${rows.map((r) => {
                  const isSel = uiState.selectedCategory === r.cat.id;
                  return `
                  <tr class="vault-cat-row ${isSel ? 'is-selected' : ''}" data-select-vcat="${r.cat.id}">
                    <td>
                      <span class="vault-dot" style="background:${r.cat.color || '#225446'};margin-right:6px"></span><strong>${escapeHtml(getCategoryLabel(r.cat, isEn))}</strong>${r.isAutoFixed ? ` <span class="joy-tag">${isEn ? 'Auto' : '자동고정'}</span>` : ''}
                    </td>
                    <td>${fmtUsd(r.target)}</td>
                    <td>${fmtUsd(r.actual)}${r.actual > 0 ? ` <span class="joy-td-muted">(${r.sharePct}%)</span>` : ''}</td>
                    <td class="${r.isOver ? 'vault-over' : 'vault-ok'}">${r.diff >= 0 ? `+${fmtUsd(r.diff)}` : fmtUsd(r.diff)}</td>
                    <td>
                      <div class="vault-bar-track">
                        <div class="vault-bar-fill ${r.isOver ? 'is-over' : ''}" style="width:${r.pct}%"></div>
                      </div>
                    </td>
                  </tr>
                `;
                }).join('')}
              </tbody>
              <tfoot>
                <tr class="vault-total-row">
                  <td><strong>${isEn ? 'Total' : '합계'}</strong></td>
                  <td><strong>${fmtUsd(totalBudget)}</strong></td>
                  <td><strong>${fmtUsd(totalActual)}</strong></td>
                  <td class="${totalActual > totalBudget ? 'vault-over' : 'vault-ok'}"><strong>${totalBudget - totalActual >= 0 ? `+${fmtUsd(totalBudget - totalActual)}` : fmtUsd(totalBudget - totalActual)}</strong></td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        `}
      </section>

      <!-- AI Spending & Tax Commentary + Quick Ask Window -->
      <section class="block">
        <div class="joy-card">
          <div class="vault-toolbar" style="margin-bottom:10px">
            <div>
              <div class="joy-focus-title" style="margin-bottom:2px">${isEn ? 'AI Spending & Tax Check' : 'AI 지출 · 절세 코멘트'}</div>
              <div class="joy-meta-foot">${isEn ? 'Balanced for time & quality of life — spots easy trims & missed US tax moves.' : '시간·체력 가치 우선 기준 · 합리적 지출 vs 줄일 여지 · 놓치기 쉬운 절세 체크'}</div>
            </div>
            <button type="button" id="vault-analyze-budget" class="joy-primary-btn" ${uiState.analyzingBudget ? 'disabled' : ''}>
              ${uiState.analyzingBudget ? (isEn ? 'Checking…' : '분석 중…') : (analysis ? (isEn ? 'Refresh' : '다시 분석') : (isEn ? 'Analyze' : '코멘트 받기'))}
            </button>
          </div>

          ${analysis ? `
            ${analysis.verdict ? `<div class="tldr-box" style="margin-bottom:12px">${escapeHtml(analysis.verdict)}</div>` : ''}
            <div class="vault-comment-grid">
              ${Array.isArray(analysis.keep) && analysis.keep.length > 0 ? `
                <div class="vault-risk-box">
                  <div class="joy-focus-title" style="margin-bottom:4px;color:var(--accent)">${isEn ? 'Worth Keeping' : '합리적 · 유지 OK'}</div>
                  <ul class="guide-list" style="margin:0">
                    ${analysis.keep.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}
                  </ul>
                </div>
              ` : ''}
              ${Array.isArray(analysis.trim) && analysis.trim.length > 0 ? `
                <div class="vault-risk-box">
                  <div class="joy-focus-title" style="margin-bottom:4px;color:var(--warn)">${isEn ? 'Easy Trims' : '줄여볼 여지'}</div>
                  <ul class="guide-list" style="margin:0">
                    ${analysis.trim.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}
                  </ul>
                </div>
              ` : ''}
            </div>
            ${Array.isArray(analysis.taxTips) && analysis.taxTips.length > 0 ? `
              <div class="vault-risk-box" style="margin-top:10px">
                <div class="joy-focus-title" style="margin-bottom:4px">${isEn ? 'Tax Optimization Check' : '놓치기 쉬운 절세 체크'}</div>
                <ul class="guide-list" style="margin:0">
                  ${analysis.taxTips.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}
                </ul>
              </div>
            ` : ''}
          ` : `
            <p class="joy-hint" style="margin:0">
              ${isEn
                ? 'Click "Analyze" for a concise check on your current spending mix and US tax-saving opportunities.'
                : '"코멘트 받기"를 누르면 현재 기간 지출과 계좌를 바탕으로 과도한 절약 없이 줄일 부분과 절세 포인트를 짧게 짚어줍니다.'}
            </p>
          `}

          <div class="nav-divider" style="margin:14px 0 12px"></div>

          <form id="vault-qa-form" class="vault-qa-bar">
            <input
              id="vault-qa-input"
              type="text"
              class="vault-qa-input"
              value="${escapeHtml(uiState.qaDraft)}"
              placeholder="${isEn ? 'Ask about spending, budget, or taxes (e.g. Any tax moves before year-end?)' : '지출·예산·절세 무엇이든 질문 (예: 외식비 적정선? 올해 챙길 절세?)'}"
              ${uiState.askingBudget ? 'disabled' : ''}
            />
            <button type="submit" class="action-btn is-active" ${uiState.askingBudget ? 'disabled' : ''}>
              ${uiState.askingBudget ? (isEn ? '…' : '답변 중…') : (isEn ? 'Ask' : '질문')}
            </button>
          </form>

          ${uiState.qaHistory.length > 0 ? `
            <div class="vault-qa-list">
              ${uiState.qaHistory.map((item) => `
                <div class="vault-qa-item">
                  <div class="vault-qa-q">Q. ${escapeHtml(item.q)}</div>
                  <div class="vault-qa-a">${escapeHtml(item.a).replace(/\n/g, '<br>')}</div>
                </div>
              `).join('')}
              <div style="text-align:right;margin-top:4px">
                <button type="button" id="vault-qa-clear" class="joy-text-btn">${isEn ? 'Clear Q&A' : '대화 지우기'}</button>
              </div>
            </div>
          ` : ''}
        </div>
      </section>
    `;
  }

  function render10YearProjectionCard(proj, isEn) {
    const series = [
      { key: 'A', data: proj.A, color: '#c27d38', short: 'A' },
      { key: 'B', data: proj.B, color: '#225446', short: 'B' },
      { key: 'C', data: proj.C, color: '#5c6f91', short: 'C' }
    ];

    const allVals = series.flatMap((s) => (s.data.monthlyPoints || s.data.points).map((p) => p.netWorth));
    const maxVal = Math.max(100000, ...allVals);
    const minVal = Math.min(0, ...allVals);
    const span = Math.max(1, maxVal - minVal);

    const W = 520;
    const H = 190;
    const padL = 52;
    const padR = 16;
    const padT = 14;
    const padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const xOf = (yr) => padL + (yr / 10) * plotW;
    const yOf = (val) => padT + plotH - ((val - minVal) / span) * plotH;

    const fmtK = (v) => {
      if (Math.abs(v) >= 1000000) return `$${(v / 1000000).toFixed(2)}M`;
      return `$${Math.round(v / 1000)}k`;
    };

    const yTicks = [0, 0.5, 1].map((f) => {
      const v = minVal + span * f;
      const y = yOf(v);
      return `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="var(--border)" stroke-dasharray="3 3" />
        <text x="${padL - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="var(--ink-muted)">${fmtK(v)}</text>
      `;
    }).join('');

    const xTicks = [0, 2, 5, 8, 10].map((yr) => `
      <text x="${xOf(yr).toFixed(1)}" y="${H - 7}" text-anchor="middle" font-size="10.5" fill="var(--ink-muted)">${yr === 0 ? (isEn ? 'Now' : '현재') : `${yr}${isEn ? 'y' : '년'}`}</text>
    `).join('');

    const linesSvg = series.map((s) => {
      const pts = s.data.monthlyPoints || s.data.points;
      const d = pts
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${xOf(p.year).toFixed(1)},${yOf(p.netWorth).toFixed(1)}`)
        .join(' ');
      const last = pts[pts.length - 1];
      return `
        <path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
        <circle cx="${xOf(last.year).toFixed(1)}" cy="${yOf(last.netWorth).toFixed(1)}" r="3.5" fill="${s.color}" />
      `;
    }).join('');

    const a = proj.assumptions;
    return `
      <div class="joy-card" style="margin-top:12px">
        <div class="joy-pattern-head" style="margin-bottom:6px">
          <div class="joy-focus-title" style="margin:0">${isEn ? '10-Year Net Worth Projection (A · B · C Rent)' : '10년 순자산 프로젝션 (A · B · C 계속 렌트)'}</div>
          <span class="joy-meta-foot" style="margin:0">
            ${isEn
              ? `Stocks ${a.stockReturnPct}% · Home ${a.homeAppreciationPct}% · Infl ${a.inflationPct}%`
              : `주식 연 ${a.stockReturnPct}% · 집값 연 ${a.homeAppreciationPct}% · 인플레 연 ${a.inflationPct}%`}
          </span>
        </div>

        <svg viewBox="0 0 ${W} ${H}" class="vault-proj-svg" role="img" aria-label="10-year net worth chart">
          ${yTicks}
          ${xTicks}
          ${linesSvg}
        </svg>

        <div class="vault-proj-legend">
          ${series.map((s) => `
            <span class="vault-legend-left">
              <span class="vault-dot" style="background:${s.color}"></span>
              <span style="font-size:12px;color:var(--ink-secondary)">${escapeHtml(s.data.label)} (<strong>${fmtK(s.data.yr10.netWorth)}</strong>)</span>
            </span>
          `).join('')}
        </div>

        <div class="joy-table-wrap" style="margin-top:10px">
          <table class="joy-table">
            <thead>
              <tr>
                <th>${isEn ? 'Scenario' : '시나리오'}</th>
                <th>${isEn ? 'Direct Cost/mo' : '직접 회수불가/월'}</th>
                <th>${isEn ? 'Opp. Cost/mo' : '기회비용/월'}</th>
                <th>${isEn ? 'Yr 5 Net Worth' : '5년 뒤 순자산'}</th>
                <th>${isEn ? 'Yr 10 Net Worth (Liquid + Home)' : '10년 뒤 순자산 (주식 + 집)'}</th>
              </tr>
            </thead>
            <tbody>
              ${series.map((s) => `
                <tr>
                  <td><span class="vault-dot" style="background:${s.color};margin-right:6px"></span><strong>${escapeHtml(s.data.label)}</strong></td>
                  <td>${fmtUsd(s.data.directMonthlyUnrec)}</td>
                  <td>${s.data.monthlyOppCost > 0 ? `+${fmtUsd(s.data.monthlyOppCost)}` : '$0'}</td>
                  <td>${fmtUsd(s.data.yr5.netWorth)}</td>
                  <td>
                    <strong>${fmtUsd(s.data.yr10.netWorth)}</strong>
                    <span class="joy-td-muted">(${fmtK(s.data.yr10.liquid)} + ${fmtK(s.data.yr10.homeEquity)})</span>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        <div class="joy-meta-foot" style="margin-top:6px">
          ${isEn
            ? `Home equity deducts ${a.sellingCostPct}% selling costs; Rent starts at ${fmtUsd(a.monthlyRent0)}/mo (+${a.inflationPct}%/yr).`
            : `집 순자산은 매도 비용 ${a.sellingCostPct}% 차감 기준 · 렌트는 월 ${fmtUsd(a.monthlyRent0)} 시작(연 ${a.inflationPct}% 상승) · 은퇴계좌 별도.`}
        </div>
      </div>
    `;
  }

  function renderAssetsAndHomeSubTab(vault, isEn) {
    const totals = window.VaultAI.computeAccountTotals(vault.accounts);
    const hp = vault.homePlan;
    const optA = window.VaultAI.calcHomeOption(hp.optionA, hp.shared, totals, vault.monthlyIncome || 0);
    const optB = window.VaultAI.calcHomeOption(hp.optionB, hp.shared, totals, vault.monthlyIncome || 0);
    const proj = window.VaultAI.calc10YearProjection(hp, totals);
    const analysis = hp.analysis;

    const renderOptionCard = (key, rawOpt, calc) => {
      const ratioClass =
        calc.incomeRatioPct === null
          ? ''
          : calc.incomeRatioPct <= 28
            ? 'joy-fb-normal'
            : calc.incomeRatioPct <= 35
              ? 'joy-fb-watch'
              : 'joy-fb-check';
      return `
        <div class="myth-card vault-opt-card">
          <div class="joy-pattern-head">
            <span class="joy-focus-title" style="margin:0">${escapeHtml(rawOpt.label || key)}</span>
            <span class="joy-fb-badge ${calc.canAffordCash ? 'joy-fb-normal' : 'joy-fb-watch'}">
              ${calc.canAffordCash ? (isEn ? 'Cash Ready' : '자금 달성') : `${isEn ? 'Short' : '부족'} ${fmtUsd(Math.abs(calc.cashGap))}`}
            </span>
          </div>
          <div class="vault-opt-meta">
            ${calc.years}${isEn ? ' yr' : '년 후'} · ${fmtUsd(calc.price)} · ${isEn ? 'Down' : '다운페이'} ${calc.downPct}% (${fmtUsd(calc.downPayment)}) · ${calc.ratePct}%
          </div>
          <div class="vault-opt-rows">
            <div class="vault-opt-row">
              <span>${isEn ? 'Projected Liquid' : '목표 시점 가용자금'}</span>
              <strong>${fmtUsd(calc.projectedLiquid)}</strong>
            </div>
            <div class="vault-opt-row">
              <span>${isEn ? 'Needed (Down+Close+Resv)' : '필요 자금 (다운+클로징+비상금)'}</span>
              <strong>${fmtUsd(calc.totalCashNeeded)}</strong>
            </div>
            <div class="vault-opt-row">
              <span>${isEn ? 'Monthly Housing (PITI+HOA)' : '월 총 주거비 (원리금+세금·보험)'}</span>
              <strong>${fmtUsd(calc.monthlyTotalHousing)}/mo</strong>
            </div>
            ${calc.monthlyPmi > 0 ? `
              <div class="vault-opt-row vault-opt-subrow">
                <span>${isEn ? 'Includes est. PMI (<20% down)' : 'PMI 추정 포함 (다운페이 20% 미만)'}</span>
                <span>~${fmtUsd(calc.monthlyPmi)}/mo</span>
              </div>
            ` : ''}
            <div class="vault-opt-row">
              <span>${isEn ? 'Post-close Cash Left' : '매수 직후 남는 유동자금'}</span>
              <strong class="${calc.postCloseLiquidLeft < calc.emergencyReserve ? 'vault-over' : 'vault-ok'}">${fmtUsd(calc.postCloseLiquidLeft)}</strong>
            </div>
            ${calc.incomeRatioPct !== null ? `
              <div class="vault-opt-row">
                <span>${isEn ? '% of Net Income' : '월 실수령 대비 주거비'}</span>
                <span class="joy-fb-badge ${ratioClass}">${calc.incomeRatioPct}%</span>
              </div>
            ` : ''}
          </div>
        </div>
      `;
    };

    return `
      ${renderUploadCard(
        isEn,
        isEn
          ? 'Upload brokerage positions CSV/PDF (401k, Roth IRA, Taxable) or bank statements to refresh account balances.'
          : '증권사 포지션 CSV/PDF(401k·Roth IRA·일반 주식계좌)나 은행 명세서를 올리면 계좌별 잔액이 자동 업데이트됩니다.'
      )}

      <!-- Net Worth 3-Card Snapshot -->
      <section class="block">
        <div class="vault-kpi-3">
          <div class="joy-kpi-card">
            <div class="joy-kpi-label">${isEn ? 'Total Net Worth' : '총 자산'}</div>
            <div class="joy-kpi-value">${fmtUsd(totals.totalNetWorth)}</div>
            <div class="joy-kpi-sub">${vault.accounts.length}${isEn ? ' accounts' : '개 계좌'}</div>
          </div>
          <div class="joy-kpi-card joy-kpi-primary">
            <div class="joy-kpi-label">${isEn ? 'Liquid (Home Eligible)' : '유동 · 주택 자금 가능'}</div>
            <div class="joy-kpi-value">${fmtUsd(totals.liquidTotal)}</div>
            <div class="joy-kpi-sub">${isEn ? 'Cash' : '예금'} ${fmtUsd(totals.liquidCash)} · ${isEn ? 'Stocks' : '주식'} ${fmtUsd(totals.liquidBrokerage)}</div>
          </div>
          <div class="joy-kpi-card">
            <div class="joy-kpi-label">${isEn ? 'Retirement (401k/IRA/HSA)' : '은퇴 계좌 (401k·IRA·HSA)'}</div>
            <div class="joy-kpi-value">${fmtUsd(totals.retirementTotal)}</div>
            <div class="joy-kpi-sub">${isEn ? 'Excluded from down payment' : '주택 자금 계산에서 제외'}</div>
          </div>
        </div>
      </section>

      <!-- Accounts Table -->
      <section class="block">
        <div class="vault-toolbar">
          <h2 class="block-heading" style="margin:0;border:none;padding:0">${isEn ? 'Accounts' : '보유 계좌 현황'}</h2>
          <button type="button" id="vault-toggle-add-acc" class="action-btn ${uiState.showAddAccount ? 'is-active' : ''}">
            ${uiState.showAddAccount ? (isEn ? 'Close' : '닫기') : (isEn ? '+ Add Account' : '+ 계좌 추가')}
          </button>
        </div>

        ${uiState.showAddAccount ? `
          <form id="vault-add-acc-form" class="joy-card" style="margin-top:10px">
            <div class="joy-grid-2">
              <div class="joy-field">
                <label for="vacc-name">${isEn ? 'Account Name' : '계좌명 (예: 공동 예금, 401k, 일반 주식)'}</label>
                <input id="vacc-name" type="text" required placeholder="${isEn ? 'e.g. Joint Checking, 401k' : '계좌명 입력'}" />
              </div>
              <div class="joy-field">
                <label for="vacc-type">${isEn ? 'Type' : '유형'}</label>
                <select id="vacc-type">
                  ${window.VaultAI.ACCOUNT_TYPES.map((t) => `<option value="${t.id}">${escapeHtml(isEn ? t.en : t.ko)}</option>`).join('')}
                </select>
              </div>
            </div>
            <div class="joy-grid-2">
              <div class="joy-field">
                <label for="vacc-owner">${isEn ? 'Owner' : '소유자'}</label>
                <select id="vacc-owner">
                  <option value="공동">${isEn ? 'Joint' : '공동'}</option>
                  <option value="본인">${isEn ? 'Self' : '본인'}</option>
                  <option value="배우자">${isEn ? 'Spouse' : '배우자'}</option>
                </select>
              </div>
              <div class="joy-field">
                <label for="vacc-balance">${isEn ? 'Balance (USD)' : '현재 잔액 ($)'}</label>
                <input id="vacc-balance" type="number" min="0" step="100" required placeholder="0" />
              </div>
            </div>
            <div class="joy-field">
              <label for="vacc-note">${isEn ? 'Note (optional, e.g. ETFs)' : '메모 (선택 · 주요 보유 종목 등)'}</label>
              <input id="vacc-note" type="text" placeholder="VOO, QQQ, HYSA..." />
            </div>
            <div class="joy-form-actions">
              <button type="submit" class="joy-primary-btn">${isEn ? 'Save Account' : '계좌 저장'}</button>
            </div>
          </form>
        ` : ''}

        ${vault.accounts.length === 0 ? `
          <p class="joy-hint">${isEn ? 'Upload a brokerage CSV/PDF or add your accounts above.' : '위에서 증권사 CSV/PDF를 올리거나 "+ 계좌 추가"로 잔액을 입력해 두세요.'}</p>
        ` : `
          <div class="joy-table-wrap" style="margin-top:10px">
            <table class="joy-table">
              <thead>
                <tr>
                  <th>${isEn ? 'Account' : '계좌'}</th>
                  <th>${isEn ? 'Type' : '유형'}</th>
                  <th>${isEn ? 'Balance' : '잔액'}</th>
                  <th>${isEn ? 'Updated' : '기준일'}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                ${vault.accounts.map((acc) => `
                  <tr>
                    <td>
                      <strong>${escapeHtml(acc.name)}</strong>
                      ${acc.owner ? `<span class="joy-tag">${escapeHtml(acc.owner)}</span>` : ''}
                      ${acc.note ? `<div class="joy-td-muted">${escapeHtml(acc.note)}</div>` : ''}
                    </td>
                    <td>${escapeHtml(getAccountTypeLabel(acc.type, isEn))}</td>
                    <td><strong>${fmtUsd(acc.balance)}</strong></td>
                    <td class="joy-td-muted">${escapeHtml(acc.asOfDate || '—')}</td>
                    <td>
                      <button type="button" class="joy-text-btn" data-edit-acc-bal="${escapeHtml(acc.id)}">${isEn ? 'Edit' : '수정'}</button>
                      <button type="button" class="joy-text-btn joy-text-danger" style="margin-left:6px" data-del-acc="${escapeHtml(acc.id)}">${isEn ? 'Del' : '삭제'}</button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `}
      </section>

      <!-- Home Purchase 3-Scenario Comparison -->
      <section class="block">
        <div class="vault-toolbar">
          <h2 class="block-heading" style="margin:0;border:none;padding:0">${isEn ? 'Home vs Rent · 10-Yr Comparison' : '내 집 마련 · 3가지 시나리오 비교'}</h2>
          <div class="vault-toolbar-right">
            <button type="button" id="vault-toggle-home-guide" class="action-btn ${uiState.showHomeGuide ? 'is-active' : ''}">
              ${uiState.showHomeGuide ? (isEn ? 'Hide Guide' : '개념 닫기') : (isEn ? 'Concepts (Cost vs Opp. Cost)' : '개념 보기 (비용·기회비용)')}
            </button>
            <button type="button" id="vault-toggle-home-edit" class="action-btn ${uiState.editingHome ? 'is-active' : ''}">
              ${uiState.editingHome ? (isEn ? 'Close' : '닫기') : (isEn ? 'Edit Assumptions' : '조건 수정')}
            </button>
            <button type="button" id="vault-analyze-home" class="joy-primary-btn" ${uiState.analyzingHome ? 'disabled' : ''}>
              ${uiState.analyzingHome ? (isEn ? 'Analyzing…' : '분석 중…') : (isEn ? 'AI Risk Check' : 'AI 리스크 비교')}
            </button>
          </div>
        </div>

        ${uiState.showHomeGuide ? `
          <div class="vault-guide-box" style="margin-top:10px">
            <div class="joy-focus-title" style="margin-bottom:6px">${isEn ? 'Core Rule: Compare True Economic Cost, Not Monthly Payment' : '핵심 결론: 표면 월세 vs 모기지가 아니라, "회수불가비용 + 기회비용"으로 비교'}</div>
            <ul class="guide-list" style="margin:0">
              <li><strong>${isEn ? 'Direct Unrecoverable Cost' : '직접 회수불가비용 (쓰면 사라지는 돈)'}</strong>: ${isEn ? 'Rent = monthly rent (0% equity, $0 transaction cost). Buying = mortgage interest + property tax + insurance/HOA + ~0.5% maintenance + ~8% round-trip closing/selling friction. (Principal repayment is forced saving, NOT a cost.)' : '렌트는 월세 전액(대신 거래·수리비 $0). 매수는 모기지 이자 + 재산세 + 보험·HOA + 유지비(연 ~0.5%) + 매매 거래비용(왕복 ~8%). 원금 상환분은 내 자산이 되므로 비용이 아닙니다.'}</li>
              <li><strong>${isEn ? 'Opportunity Cost' : '기회비용 (보이지 않는 비용)'}</strong>: ${isEn ? 'Cash locked in down payment + closing could compound in stocks instead. Cost ≈ Locked Cash × (Stock Return − Home Appreciation). E.g. $190k × (8% − 2.5%) ≈ $870/mo.' : '다운페이+클로징으로 묶인 현금이 주식에 있었을 때와 집값 상승률의 차이. 예: $190k × (주식 8% − 집값 2.5%) ≈ 매달 $870.'}</li>
              <li><strong>${isEn ? 'Why 10-Yr Net Worth Tells the Truth' : '10년 순자산 프로젝션이 답인 이유'}</strong>: ${isEn ? 'Fixed mortgage hedges 3–4% inflation while rent rises every year. The 10-yr chart combines cash flow, compounding, and inflation automatically.' : '인플레가 3–4%로 높으면 렌트는 매년 오르지만 고정 모기지는 그대로입니다. 아래 10년 차트가 매달 현금흐름·복리·인플레 헤지를 한 번에 합산해 보여줍니다.'}</li>
            </ul>
          </div>
        ` : ''}

        ${uiState.editingHome ? `
          <form id="vault-home-form" class="joy-card" style="margin-top:10px">
            <div class="joy-focus-title" style="margin-bottom:8px">${isEn ? 'Shared Macro Assumptions' : '공통 거시 가정'}</div>
            <div class="vault-edit-grid">
              <div class="joy-field" style="margin-bottom:0">
                <label for="vh-save">${isEn ? 'Monthly Savings ($)' : '월 순저축액 ($)'}</label>
                <input id="vh-save" type="number" min="0" step="100" value="${hp.shared.monthlySavings}" />
              </div>
              <div class="joy-field" style="margin-bottom:0">
                <label for="vh-rent">${isEn ? 'Current 2-Bed Rent ($/mo)' : '비교 기준 2베드 렌트 ($/월)'}</label>
                <input id="vh-rent" type="number" min="0" step="100" value="${hp.shared.monthlyRent || 4000}" />
              </div>
              <div class="joy-field" style="margin-bottom:0">
                <label for="vh-ret">${isEn ? 'Stock Return (%/yr)' : '주식 연수익률 (%)'}</label>
                <input id="vh-ret" type="number" step="0.5" value="${hp.shared.annualReturnPct}" />
              </div>
              <div class="joy-field" style="margin-bottom:0">
                <label for="vh-infl">${isEn ? 'Inflation / Rent Growth (%)' : '인플레 · 렌트 상승률 (%)'}</label>
                <input id="vh-infl" type="number" step="0.5" value="${hp.shared.inflationPct ?? 3.5}" />
              </div>
              <div class="joy-field" style="margin-bottom:0">
                <label for="vh-homeg">${isEn ? 'Home Appreciation (%/yr)' : '집값 연상승률 (%)'}</label>
                <input id="vh-homeg" type="number" step="0.5" value="${hp.shared.homeAppreciationPct ?? 2.5}" />
              </div>
              <div class="joy-field" style="margin-bottom:0">
                <label for="vh-resv">${isEn ? 'Emergency Reserve ($)' : '매수 후 비상금 ($)'}</label>
                <input id="vh-resv" type="number" min="0" step="1000" value="${hp.shared.emergencyReserve}" />
              </div>
              <div class="joy-field" style="margin-bottom:0">
                <label for="vh-close">${isEn ? 'Closing Costs (%)' : '매수 클로징 비용 (%)'}</label>
                <input id="vh-close" type="number" min="0" step="0.5" value="${hp.shared.closingCostPct}" />
              </div>
              <div class="joy-field" style="margin-bottom:0">
                <label for="vh-tax">${isEn ? 'Tax+Ins+HOA ($/mo)' : '월 재산세·보험·HOA ($)'}</label>
                <input id="vh-tax" type="number" min="0" step="50" value="${hp.shared.monthlyTaxInsHoa}" />
              </div>
            </div>

            <div class="nav-divider"></div>
            <div class="joy-grid-2">
              <div>
                <div class="joy-focus-title" style="margin-bottom:6px">${isEn ? 'Option A (Earlier)' : '옵션 A (빠른 매수)'}</div>
                <div class="joy-field"><label for="vha-label">${isEn ? 'Label' : '이름'}</label><input id="vha-label" type="text" value="${escapeHtml(hp.optionA.label)}" /></div>
                <div class="joy-field"><label for="vha-yrs">${isEn ? 'Years from now' : '몇 년 후'}</label><input id="vha-yrs" type="number" min="0" max="15" step="0.5" value="${hp.optionA.yearsFromNow}" /></div>
                <div class="joy-field"><label for="vha-price">${isEn ? 'Home Price ($)' : '집 가격 ($)'}</label><input id="vha-price" type="number" min="0" step="10000" value="${hp.optionA.price}" /></div>
                <div class="joy-field"><label for="vha-down">${isEn ? 'Down Payment (%)' : '다운페이 (%)'}</label><input id="vha-down" type="number" min="3" max="100" step="1" value="${hp.optionA.downPct}" /></div>
                <div class="joy-field"><label for="vha-rate">${isEn ? 'Mortgage Rate (%)' : '모기지 금리 (%)'}</label><input id="vha-rate" type="number" min="1" max="15" step="0.125" value="${hp.optionA.ratePct}" /></div>
              </div>
              <div>
                <div class="joy-focus-title" style="margin-bottom:6px">${isEn ? 'Option B (Later)' : '옵션 B (여유 매수)'}</div>
                <div class="joy-field"><label for="vhb-label">${isEn ? 'Label' : '이름'}</label><input id="vhb-label" type="text" value="${escapeHtml(hp.optionB.label)}" /></div>
                <div class="joy-field"><label for="vhb-yrs">${isEn ? 'Years from now' : '몇 년 후'}</label><input id="vhb-yrs" type="number" min="0" max="15" step="0.5" value="${hp.optionB.yearsFromNow}" /></div>
                <div class="joy-field"><label for="vhb-price">${isEn ? 'Home Price ($)' : '집 가격 ($)'}</label><input id="vhb-price" type="number" min="0" step="10000" value="${hp.optionB.price}" /></div>
                <div class="joy-field"><label for="vhb-down">${isEn ? 'Down Payment (%)' : '다운페이 (%)'}</label><input id="vhb-down" type="number" min="3" max="100" step="1" value="${hp.optionB.downPct}" /></div>
                <div class="joy-field"><label for="vhb-rate">${isEn ? 'Mortgage Rate (%)' : '모기지 금리 (%)'}</label><input id="vhb-rate" type="number" min="1" max="15" step="0.125" value="${hp.optionB.ratePct}" /></div>
              </div>
            </div>
            <div class="joy-form-actions">
              <button type="submit" class="joy-primary-btn">${isEn ? 'Save & Recalculate' : '저장 · 재계산'}</button>
            </div>
          </form>
        ` : ''}

        <div class="joy-grid-2" style="margin-top:10px">
          ${renderOptionCard('A', hp.optionA, optA)}
          ${renderOptionCard('B', hp.optionB, optB)}
        </div>

        ${render10YearProjectionCard(proj, isEn)}
        <div class="joy-meta-foot" style="margin-top:8px">
          ${isEn
            ? `Assumes ${fmtUsd(hp.shared.monthlySavings)}/mo savings, ${hp.shared.annualReturnPct}% return, ${hp.shared.closingCostPct}% closing, ${fmtUsd(hp.shared.emergencyReserve)} reserve, 30-yr fixed.`
            : `가정: 월 순저축 ${fmtUsd(hp.shared.monthlySavings)} · 연수익 ${hp.shared.annualReturnPct}% · 클로징 ${hp.shared.closingCostPct}% · 비상금 ${fmtUsd(hp.shared.emergencyReserve)} · 30년 고정`}
        </div>

        ${analysis ? `
          <div class="joy-card" style="margin-top:12px">
            ${analysis.headline ? `<div class="tldr-box" style="margin-bottom:12px">${escapeHtml(analysis.headline)}</div>` : ''}
            <div class="joy-grid-2" style="margin-bottom:12px">
              ${analysis.optionARisk ? `
                <div class="vault-risk-box">
                  <div class="joy-focus-title" style="margin-bottom:4px">${escapeHtml(hp.optionA.label)}</div>
                  <div class="fact-text">${escapeHtml(analysis.optionARisk)}</div>
                </div>
              ` : ''}
              ${analysis.optionBRisk ? `
                <div class="vault-risk-box">
                  <div class="joy-focus-title" style="margin-bottom:4px">${escapeHtml(hp.optionB.label)}</div>
                  <div class="fact-text">${escapeHtml(analysis.optionBRisk)}</div>
                </div>
              ` : ''}
            </div>
            ${Array.isArray(analysis.actions) && analysis.actions.length > 0 ? `
              <div class="joy-focus-title" style="margin-bottom:4px">${isEn ? 'Action Items' : '지금 할 일'}</div>
              <ul class="guide-list" style="margin:0">
                ${analysis.actions.map((a) => `<li>${escapeHtml(a)}</li>`).join('')}
              </ul>
            ` : ''}
          </div>
        ` : ''}
      </section>
    `;
  }

  function renderNotesSubTab(vault, isEn) {
    const tags = ['생각·목표', '건강', '가계', '기타'];
    const q = uiState.noteQuery.trim().toLowerCase();
    const list = (vault.notes || []).filter((n) => !q || (n.text || '').toLowerCase().includes(q) || (n.tag || '').toLowerCase().includes(q));

    return `
      <section class="block">
        <div class="joy-card">
          <div class="joy-composer-top">
            <div class="filter-row" style="margin:0">
              ${tags.map((tg) => `
                <button type="button" class="joy-pill-sm ${uiState.noteTag === tg ? 'active' : ''}" data-vnote-tag="${escapeHtml(tg)}">${escapeHtml(tg)}</button>
              `).join('')}
            </div>
          </div>
          <textarea
            id="vault-note-input"
            class="joy-textarea"
            rows="3"
            placeholder="${isEn ? 'Jot health checkup results, personal goals, worries, or unstructured notes for future AI context…' : '건강검진 결과, 각자 고민·가치관, 목표, 자유 메모 등 나중에 통합 AI에 참고할 내용을 편하게 쌓아두세요.'}"
          >${escapeHtml(uiState.noteDraft)}</textarea>
          <div class="joy-composer-bottom">
            <span class="joy-hint" style="margin:0">${isEn ? 'Stored encrypted · kept permanently.' : '암호화되어 비공개 저장소에 영구 보관됩니다.'}</span>
            <button type="button" id="vault-save-note" class="joy-primary-btn">${isEn ? 'Save Note' : '메모 저장'}</button>
          </div>
        </div>
      </section>

      <section class="block">
        <div class="joy-archive-head">
          <h2 class="block-heading" style="margin:0;border:none;padding:0">${isEn ? `Life & Misc Notes (${vault.notes.length})` : `가족 메모 (${vault.notes.length}건)`}</h2>
          <input id="vault-note-search" class="joy-mini-search" type="search" value="${escapeHtml(uiState.noteQuery)}" placeholder="${isEn ? 'Search…' : '검색…'}" />
        </div>
        <div class="nav-divider" style="margin:8px 0 12px"></div>

        ${list.length === 0 ? `
          <p class="joy-hint">${isEn ? 'No notes yet.' : '아직 기록된 메모가 없습니다.'}</p>
        ` : `
          <div class="myth-list">
            ${list.map((n) => `
              <div class="myth-card">
                <div class="joy-note-head">
                  <div class="joy-note-meta">
                    <span>${escapeHtml((n.createdAt || '').slice(0, 10))}</span>
                    <span class="joy-tag">${escapeHtml(n.tag || '기타')}</span>
                  </div>
                  <div class="joy-note-actions">
                    <button type="button" class="joy-text-btn joy-text-danger" data-del-vnote="${escapeHtml(n.id)}">${isEn ? 'Delete' : '삭제'}</button>
                  </div>
                </div>
                <div class="joy-note-body">${escapeHtml(n.text).replace(/\n/g, '<br>')}</div>
              </div>
            `).join('')}
          </div>
        `}
      </section>
    `;
  }

  function renderHtml(data) {
    const isEn = window.HandbookI18n && window.HandbookI18n.getLang() === 'en';
    const vault = ensureVault(data);
    const st = uiState.subTab;

    return `
      <div class="vault-subnav" role="tablist">
        <button type="button" class="joy-pill-sm ${st === 'budget' ? 'active' : ''}" data-vault-sub="budget">
          ${isEn ? 'Budget & Spend' : '지출 · 예산'}
        </button>
        <button type="button" class="joy-pill-sm ${st === 'assets' ? 'active' : ''}" data-vault-sub="assets">
          ${isEn ? 'Assets & Home' : '자산 · 내 집'}
        </button>
        <button type="button" class="joy-pill-sm ${st === 'notes' ? 'active' : ''}" data-vault-sub="notes">
          ${isEn ? 'Notes' : '메모 · 기타'}${vault.notes.length > 0 ? ` (${vault.notes.length})` : ''}
        </button>
      </div>

      ${st === 'budget' ? renderBudgetSubTab(vault, isEn) : ''}
      ${st === 'assets' ? renderAssetsAndHomeSubTab(vault, isEn) : ''}
      ${st === 'notes' ? renderNotesSubTab(vault, isEn) : ''}
    `;
  }

  function applyVaultSnapshot(vault, snap) {
    if (!snap || typeof snap !== 'object') {
      throw new Error('올바른 JSON 스냅샷 형식이 아닙니다.');
    }
    const now = new Date().toISOString();
    vault.updatedAt = now;

    if (Number(snap.monthlyIncome) > 0) {
      vault.monthlyIncome = Math.round(Number(snap.monthlyIncome));
      vault.monthlyIncomeUpdatedAt = now;
    }

    if (snap.budgets && typeof snap.budgets === 'object') {
      const nextBud = { ...vault.budgets };
      for (const c of window.VaultAI.BUDGET_CATEGORIES) {
        if (snap.budgets[c.id] !== undefined) {
          nextBud[c.id] = Math.max(0, Math.round(Number(snap.budgets[c.id]) || 0));
        }
      }
      vault.budgets = nextBud;
      vault.budgetsUpdatedAt = now;
    }
    if (typeof snap.autoDebtMonthly === 'boolean') {
      vault.autoDebtMonthly = snap.autoDebtMonthly;
    }

    if (snap.months && typeof snap.months === 'object') {
      const mKeys = Object.keys(snap.months).filter((k) => /^\d{4}-\d{2}$/.test(k)).sort();
      for (const mk of mKeys) {
        const inc = snap.months[mk];
        if (!inc || typeof inc !== 'object') continue;
        const prev = vault.months[mk] || { month: mk, income: 0, categories: {}, topItems: {}, updatedAt: now };
        vault.months[mk] = {
          ...prev,
          month: mk,
          income: Number(inc.income) > 0 ? Math.round(Number(inc.income)) : (prev.income || 0),
          categories: { ...(prev.categories || {}), ...(inc.categories || {}) },
          topItems: { ...(prev.topItems || {}), ...(inc.topItems || {}) },
          updatedAt: now
        };
      }
      if (mKeys.length > 0) {
        uiState.selectedMonth = mKeys[mKeys.length - 1];
      }
    }

    if (snap.yearlyTopItems && typeof snap.yearlyTopItems === 'object') {
      for (const [yk, yObj] of Object.entries(snap.yearlyTopItems)) {
        if (!/^\d{4}$/.test(yk) || !yObj || !yObj.items) continue;
        const prev = vault.yearlyTopItems[yk] || { items: {} };
        vault.yearlyTopItems[yk] = {
          updatedAt: now,
          items: { ...(prev.items || {}), ...(yObj.items || {}) }
        };
      }
    }

    if (Array.isArray(snap.accounts) && snap.accounts.length > 0) {
      for (const inc of snap.accounts) {
        if (!inc || !inc.name) continue;
        const owner = inc.owner || '공동';
        const normName = String(inc.name).toLowerCase().replace(/\s+/g, '');
        const matchIdx = vault.accounts.findIndex(
          (a) =>
            a.type === inc.type &&
            (a.owner || '공동') === owner &&
            a.name.toLowerCase().replace(/\s+/g, '') === normName
        );
        if (matchIdx >= 0) {
          vault.accounts[matchIdx] = {
            ...vault.accounts[matchIdx],
            balance: Math.round(Number(inc.balance) || 0),
            asOfDate: inc.asOfDate || now.slice(0, 10),
            note: inc.note || vault.accounts[matchIdx].note || '',
            updatedAt: now
          };
        } else {
          vault.accounts.push({
            id: `acc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: String(inc.name).slice(0, 60),
            type: inc.type || 'other',
            owner,
            balance: Math.round(Number(inc.balance) || 0),
            asOfDate: inc.asOfDate || now.slice(0, 10),
            note: String(inc.note || '').slice(0, 120),
            updatedAt: now
          });
        }
      }
    }

    if (snap.homePlan && typeof snap.homePlan === 'object') {
      vault.homePlan = {
        ...vault.homePlan,
        updatedAt: now,
        shared: { ...vault.homePlan.shared, ...(snap.homePlan.shared || {}) },
        optionA: { ...vault.homePlan.optionA, ...(snap.homePlan.optionA || {}) },
        optionB: { ...vault.homePlan.optionB, ...(snap.homePlan.optionB || {}) }
      };
    }

    if (snap.budgetAnalysis && typeof snap.budgetAnalysis === 'object') {
      vault.budgetAnalysis = {
        ...snap.budgetAnalysis,
        generatedAt: snap.budgetAnalysis.generatedAt || now
      };
    }
  }

  function applyParsedFinancial(vault, parsed, selectedOwner) {
    const now = new Date().toISOString();
    vault.updatedAt = now;

    if (parsed.monthlyNetIncome > 0) {
      vault.monthlyIncome = parsed.monthlyNetIncome;
      vault.monthlyIncomeUpdatedAt = now;
    }

    const byMonth = parsed.spendingByMonth && Object.keys(parsed.spendingByMonth).length > 0
      ? parsed.spendingByMonth
      : (parsed.hasSpending ? { [parsed.month]: parsed.spending } : {});

    const monthKeys = Object.keys(byMonth).sort();
    const topByMonth = (parsed.topItemsByMonth && typeof parsed.topItemsByMonth === 'object') ? parsed.topItemsByMonth : {};
    const reportTop = (parsed.topItems && typeof parsed.topItems === 'object') ? parsed.topItems : {};

    for (const mKey of monthKeys) {
      const existing = (vault.months && vault.months[mKey]) || { month: mKey, income: 0, categories: {}, topItems: {}, updatedAt: now };
      const incomingCats = byMonth[mKey] || {};
      // Update present categories without double-counting on re-upload, preserving other categories (e.g. rent from checking)
      const nextCats = { ...(existing.categories || {}), ...incomingCats };
      const incomingTop = topByMonth[mKey] || (monthKeys.length === 1 ? reportTop : {});
      const nextTop = { ...(existing.topItems || {}), ...incomingTop };
      vault.months[mKey] = {
        ...existing,
        month: mKey,
        income: mKey === parsed.month && parsed.monthlyNetIncome > 0 ? parsed.monthlyNetIncome : (existing.income || 0),
        categories: nextCats,
        topItems: nextTop,
        updatedAt: now
      };
    }

    if (monthKeys.length > 1 && Object.keys(reportTop).length > 0) {
      const yearKey = (parsed.month || monthKeys[monthKeys.length - 1]).slice(0, 4);
      const prevYear = (vault.yearlyTopItems && vault.yearlyTopItems[yearKey]) || { items: {} };
      vault.yearlyTopItems[yearKey] = {
        updatedAt: now,
        items: { ...(prevYear.items || {}), ...reportTop }
      };
    }
    if (monthKeys.length > 0) {
      uiState.selectedMonth = monthKeys[monthKeys.length - 1];
      uiState.selectedYear = uiState.selectedMonth.slice(0, 4);
    } else if (parsed.monthlyNetIncome > 0) {
      const mKey = parsed.month;
      const existing = (vault.months && vault.months[mKey]) || { month: mKey, income: 0, categories: {}, updatedAt: now };
      vault.months[mKey] = { ...existing, month: mKey, income: parsed.monthlyNetIncome, updatedAt: now };
      uiState.selectedMonth = mKey;
    }

    if (Array.isArray(parsed.accounts) && parsed.accounts.length > 0) {
      for (const inc of parsed.accounts) {
        const owner = selectedOwner || inc.owner || '공동';
        const normName = inc.name.toLowerCase().replace(/\s+/g, '');
        const matchIdx = vault.accounts.findIndex(
          (a) =>
            a.type === inc.type &&
            (a.owner || '공동') === owner &&
            a.name.toLowerCase().replace(/\s+/g, '') === normName
        );
        if (matchIdx >= 0) {
          vault.accounts[matchIdx] = {
            ...vault.accounts[matchIdx],
            balance: inc.balance,
            asOfDate: inc.asOfDate,
            note: inc.note || vault.accounts[matchIdx].note || '',
            updatedAt: now
          };
        } else {
          vault.accounts.push({
            id: `acc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: inc.name,
            type: inc.type,
            owner,
            balance: inc.balance,
            asOfDate: inc.asOfDate,
            note: inc.note || '',
            updatedAt: now
          });
        }
      }
    }
  }

  async function runBudgetAnalysis(vault, config, persistData, rerender) {
    if (uiState.analyzingBudget || !config || !config.apiKey) return;
    uiState.analyzingBudget = true;
    uiState.error = '';
    rerender();
    try {
      const periodCtx = computeBudgetPeriodContext(vault);
      const result = await window.VaultAI.analyzeBudget(vault, periodCtx, config);
      vault.budgetAnalysis = result;
      vault.updatedAt = new Date().toISOString();
      uiState.analyzingBudget = false;
      await persistData('지출 · 절세 코멘트를 업데이트했습니다');
    } catch (err) {
      uiState.analyzingBudget = false;
      uiState.error = (err && err.message) || 'AI 코멘트 생성에 실패했습니다.';
      rerender();
    }
  }

  function bindEvents(container, ctx) {
    const { data, config, persistData, rerender, openSettingsError, showToast } = ctx;
    const vault = ensureVault(data);

    // Auto-generate budget AI commentary once if spending data exists and no analysis yet
    if (uiState.subTab === 'budget' && !vault.budgetAnalysis && !uiState.autoBudgetRequested && !uiState.analyzingBudget && config.apiKey) {
      const periodCtx = computeBudgetPeriodContext(vault);
      if (periodCtx.totalActual > 0) {
        uiState.autoBudgetRequested = true;
        runBudgetAnalysis(vault, config, persistData, rerender);
      }
    }

    // Sub-tab switcher
    container.querySelectorAll('[data-vault-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        uiState.subTab = btn.dataset.vaultSub;
        uiState.error = '';
        rerender();
      });
    });

    // Document upload (PDF or CSV)
    const uploadOwnerSel = container.querySelector('#vault-upload-owner');
    if (uploadOwnerSel) {
      uploadOwnerSel.addEventListener('change', (e) => {
        uiState.uploadOwner = e.target.value;
      });
    }

    const docBtn = container.querySelector('#vault-doc-btn');
    const docInput = container.querySelector('#vault-doc-input');
    if (docBtn && docInput) {
      docBtn.addEventListener('click', () => {
        docInput.value = '';
        docInput.click();
      });
      docInput.addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!file) return;

        const isJson = file.name.toLowerCase().endsWith('.json') || file.type === 'application/json';
        if (isJson) {
          uiState.uploading = true;
          uiState.error = '';
          uiState.lastUploadSummary = '';
          rerender();
          try {
            const rawText = await file.text();
            const snap = JSON.parse(rawText);
            applyVaultSnapshot(vault, snap);
            uiState.lastUploadSummary = snap.summary || 'JSON 데이터를 일괄 반영하고 동기화했습니다.';
            uiState.uploading = false;
            await persistData('데이터를 반영하고 비공개 저장소에 동기화했습니다');
          } catch (err) {
            uiState.uploading = false;
            uiState.error = (err && err.message) || 'JSON 파일을 읽지 못했습니다.';
            rerender();
          }
          return;
        }

        if (!config.apiKey) {
          openSettingsError('명세서 자동 분석을 사용하려면 설정에서 AI API 키를 먼저 입력해 주세요.');
          return;
        }
        uiState.uploading = true;
        uiState.error = '';
        uiState.lastUploadSummary = '';
        rerender();
        try {
          const { parsed } = await window.VaultAI.parseFinancialDocument(file, config);
          applyParsedFinancial(vault, parsed, uiState.uploadOwner);
          uiState.lastUploadSummary = parsed.summary || '업로드 내용을 반영했습니다.';
          uiState.uploading = false;
          await persistData('명세서 내용을 반영했습니다');
          if (parsed.hasSpending && config.apiKey) {
            runBudgetAnalysis(vault, config, persistData, rerender);
          }
        } catch (err) {
          uiState.uploading = false;
          uiState.error = (err && err.message) || '파일 분석에 실패했습니다.';
          rerender();
        }
      });
    }

    // Category selection for Top 3 drilldown (pie slice, legend, or table row)
    container.querySelectorAll('[data-select-vcat]').forEach((el) => {
      el.addEventListener('click', () => {
        const catId = el.dataset.selectVcat;
        uiState.selectedCategory = uiState.selectedCategory === catId ? '' : catId;
        rerender();
      });
    });

    // AI Budget & Tax commentary
    const analyzeBudgetBtn = container.querySelector('#vault-analyze-budget');
    if (analyzeBudgetBtn) {
      analyzeBudgetBtn.addEventListener('click', async () => {
        if (!config.apiKey) {
          openSettingsError('AI 코멘트를 받으려면 설정에서 AI API 키를 먼저 입력해 주세요.');
          return;
        }
        await runBudgetAnalysis(vault, config, persistData, rerender);
      });
    }

    // Simple AI Q&A window in Budget tab
    const qaInput = container.querySelector('#vault-qa-input');
    if (qaInput) {
      qaInput.addEventListener('input', (e) => {
        uiState.qaDraft = e.target.value;
      });
    }

    const qaForm = container.querySelector('#vault-qa-form');
    if (qaForm) {
      qaForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const q = uiState.qaDraft.trim();
        if (!q) return;
        if (!config.apiKey) {
          openSettingsError('AI 질문을 사용하려면 설정에서 AI API 키를 먼저 입력해 주세요.');
          return;
        }
        uiState.askingBudget = true;
        uiState.error = '';
        rerender();
        try {
          const periodCtx = computeBudgetPeriodContext(vault);
          const { answer } = await window.VaultAI.askBudgetQuestion(vault, periodCtx, q, uiState.qaHistory, config);
          uiState.qaHistory = [{ q, a: answer, at: new Date().toISOString() }, ...uiState.qaHistory].slice(0, 5);
          uiState.qaDraft = '';
          uiState.askingBudget = false;
          rerender();
        } catch (err) {
          uiState.askingBudget = false;
          uiState.error = (err && err.message) || 'AI 질문에 답하지 못했습니다.';
          rerender();
        }
      });
    }

    const qaClearBtn = container.querySelector('#vault-qa-clear');
    if (qaClearBtn) {
      qaClearBtn.addEventListener('click', () => {
        uiState.qaHistory = [];
        rerender();
      });
    }

    // Year switcher, period mode & month selector
    container.querySelectorAll('[data-vault-year]').forEach((btn) => {
      btn.addEventListener('click', () => {
        uiState.selectedYear = btn.dataset.vaultYear;
        uiState.selectedCategory = '';
        uiState.editingActuals = false;
        rerender();
      });
    });

    container.querySelectorAll('[data-vault-period]').forEach((btn) => {
      btn.addEventListener('click', () => {
        uiState.periodMode = btn.dataset.vaultPeriod;
        uiState.editingActuals = false;
        rerender();
      });
    });

    const monthSel = container.querySelector('#vault-month-select');
    if (monthSel) {
      monthSel.addEventListener('change', (e) => {
        uiState.selectedMonth = e.target.value;
        rerender();
      });
    }

    // Quick set monthly income
    const editIncomeBtn = container.querySelector('#vault-edit-income');
    if (editIncomeBtn) {
      editIncomeBtn.addEventListener('click', async () => {
        const raw = window.prompt('월 실수령 수입 (USD, 숫자만 입력):', String(vault.monthlyIncome || ''));
        if (raw === null) return;
        const val = Math.max(0, Math.round(Number(String(raw).replace(/[,$\s]/g, '')) || 0));
        const now = new Date().toISOString();
        vault.monthlyIncome = val;
        vault.monthlyIncomeUpdatedAt = now;
        vault.updatedAt = now;
        await persistData('월 수입을 저장했습니다');
      });
    }

    // Toggle budget / actual editors
    const togBud = container.querySelector('#vault-toggle-budgets');
    if (togBud) {
      togBud.addEventListener('click', () => {
        uiState.editingBudgets = !uiState.editingBudgets;
        if (uiState.editingBudgets) uiState.editingActuals = false;
        rerender();
      });
    }

    const togAct = container.querySelector('#vault-toggle-actuals');
    if (togAct) {
      togAct.addEventListener('click', () => {
        uiState.editingActuals = !uiState.editingActuals;
        if (uiState.editingActuals) uiState.editingBudgets = false;
        rerender();
      });
    }

    const gridForm = container.querySelector('#vault-grid-form');
    if (gridForm) {
      gridForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const now = new Date().toISOString();
        const vals = {};
        gridForm.querySelectorAll('[data-vcat]').forEach((inp) => {
          vals[inp.dataset.vcat] = Math.max(0, Math.round(Number(inp.value) || 0));
        });
        if (uiState.editingBudgets) {
          vault.budgets = { ...vault.budgets, ...vals };
          const autoDebtCb = gridForm.querySelector('#vault-auto-debt');
          if (autoDebtCb) vault.autoDebtMonthly = autoDebtCb.checked;
          vault.budgetsUpdatedAt = now;
          uiState.editingBudgets = false;
        } else if (uiState.editingActuals) {
          const mk = uiState.selectedMonth;
          const prev = vault.months[mk] || { month: mk, income: 0, categories: {} };
          vault.months[mk] = { ...prev, month: mk, categories: vals, updatedAt: now };
          uiState.editingActuals = false;
        }
        vault.updatedAt = now;
        await persistData('저장했습니다');
      });
    }

    // Accounts add / edit / delete
    const togAcc = container.querySelector('#vault-toggle-add-acc');
    if (togAcc) {
      togAcc.addEventListener('click', () => {
        uiState.showAddAccount = !uiState.showAddAccount;
        rerender();
      });
    }

    const addAccForm = container.querySelector('#vault-add-acc-form');
    if (addAccForm) {
      addAccForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const now = new Date().toISOString();
        const name = container.querySelector('#vacc-name').value.trim();
        const type = container.querySelector('#vacc-type').value;
        const owner = container.querySelector('#vacc-owner').value;
        const balance = Math.max(0, Math.round(Number(container.querySelector('#vacc-balance').value) || 0));
        const note = container.querySelector('#vacc-note').value.trim();
        if (!name) return;
        vault.accounts.push({
          id: `acc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name,
          type,
          owner,
          balance,
          asOfDate: now.slice(0, 10),
          note,
          updatedAt: now
        });
        vault.updatedAt = now;
        uiState.showAddAccount = false;
        await persistData('계좌를 추가했습니다');
      });
    }

    container.querySelectorAll('[data-edit-acc-bal]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.editAccBal;
        const acc = vault.accounts.find((a) => a.id === id);
        if (!acc) return;
        const raw = window.prompt(`${acc.name} 현재 잔액 (USD):`, String(acc.balance || 0));
        if (raw === null) return;
        const bal = Math.max(0, Math.round(Number(String(raw).replace(/[,$\s]/g, '')) || 0));
        const now = new Date().toISOString();
        acc.balance = bal;
        acc.asOfDate = now.slice(0, 10);
        acc.updatedAt = now;
        vault.updatedAt = now;
        await persistData('잔액을 업데이트했습니다');
      });
    });

    container.querySelectorAll('[data-del-acc]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.delAcc;
        if (!window.confirm('이 계좌를 삭제할까요?')) return;
        vault.accounts = vault.accounts.filter((a) => a.id !== id);
        vault.deletedAccountIds = Array.from(new Set([...vault.deletedAccountIds, id]));
        vault.updatedAt = new Date().toISOString();
        await persistData('계좌를 삭제했습니다');
      });
    });

    // Home plan guide, editor & AI analysis
    const togHomeGuide = container.querySelector('#vault-toggle-home-guide');
    if (togHomeGuide) {
      togHomeGuide.addEventListener('click', () => {
        uiState.showHomeGuide = !uiState.showHomeGuide;
        rerender();
      });
    }

    const togHome = container.querySelector('#vault-toggle-home-edit');
    if (togHome) {
      togHome.addEventListener('click', () => {
        uiState.editingHome = !uiState.editingHome;
        rerender();
      });
    }

    const homeForm = container.querySelector('#vault-home-form');
    if (homeForm) {
      homeForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const num = (sel, defVal) => {
          const el = container.querySelector(sel);
          const v = el ? Number(el.value) : defVal;
          return Number.isFinite(v) ? v : defVal;
        };
        const str = (sel, defVal) => {
          const el = container.querySelector(sel);
          return el && el.value.trim() ? el.value.trim() : defVal;
        };
        const now = new Date().toISOString();
        vault.homePlan.shared = {
          monthlySavings: Math.max(0, Math.round(num('#vh-save', 3000))),
          monthlyRent: Math.max(0, Math.round(num('#vh-rent', 4000))),
          annualReturnPct: num('#vh-ret', 7.5),
          inflationPct: num('#vh-infl', 3.5),
          homeAppreciationPct: num('#vh-homeg', 2.5),
          emergencyReserve: Math.max(0, Math.round(num('#vh-resv', 30000))),
          closingCostPct: Math.max(0, num('#vh-close', 3.0)),
          sellingCostPct: vault.homePlan.shared.sellingCostPct ?? 5.0,
          monthlyTaxInsHoa: Math.max(0, Math.round(num('#vh-tax', 1100)))
        };
        vault.homePlan.optionA = {
          label: str('#vha-label', '옵션 A · 빠른 매수'),
          yearsFromNow: Math.max(0, num('#vha-yrs', 1)),
          price: Math.max(0, Math.round(num('#vha-price', 650000))),
          downPct: Math.min(100, Math.max(0, num('#vha-down', 10))),
          ratePct: Math.max(0, num('#vha-rate', 6.5))
        };
        vault.homePlan.optionB = {
          label: str('#vhb-label', '옵션 B · 여유 매수'),
          yearsFromNow: Math.max(0, num('#vhb-yrs', 3)),
          price: Math.max(0, Math.round(num('#vhb-price', 800000))),
          downPct: Math.min(100, Math.max(0, num('#vhb-down', 20))),
          ratePct: Math.max(0, num('#vhb-rate', 6.0))
        };
        vault.homePlan.updatedAt = now;
        vault.updatedAt = now;
        uiState.editingHome = false;
        await persistData('내 집 마련 조건을 저장했습니다');
      });
    }

    const analyzeHomeBtn = container.querySelector('#vault-analyze-home');
    if (analyzeHomeBtn) {
      analyzeHomeBtn.addEventListener('click', async () => {
        if (!config.apiKey) {
          openSettingsError('AI 비교 분석을 사용하려면 설정에서 AI API 키를 먼저 입력해 주세요.');
          return;
        }
        uiState.analyzingHome = true;
        uiState.error = '';
        rerender();
        try {
          const result = await window.VaultAI.analyzeHomeAndBudget(vault, config);
          vault.homePlan.analysis = result;
          vault.updatedAt = new Date().toISOString();
          uiState.analyzingHome = false;
          await persistData('옵션 비교 분석을 완료했습니다');
        } catch (err) {
          uiState.analyzingHome = false;
          uiState.error = (err && err.message) || '분석에 실패했습니다.';
          rerender();
        }
      });
    }

    // Unstructured notes
    container.querySelectorAll('[data-vnote-tag]').forEach((btn) => {
      btn.addEventListener('click', () => {
        uiState.noteTag = btn.dataset.vnoteTag;
        rerender();
      });
    });

    const noteInp = container.querySelector('#vault-note-input');
    if (noteInp) {
      noteInp.addEventListener('input', (e) => {
        uiState.noteDraft = e.target.value;
      });
    }

    const saveNoteBtn = container.querySelector('#vault-save-note');
    if (saveNoteBtn) {
      saveNoteBtn.addEventListener('click', async () => {
        const text = uiState.noteDraft.trim();
        if (!text) {
          showToast('메모 내용을 입력해 주세요');
          return;
        }
        const now = new Date().toISOString();
        vault.notes = [
          {
            id: `vn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            tag: uiState.noteTag || '기타',
            text,
            createdAt: now,
            updatedAt: now
          },
          ...vault.notes
        ];
        vault.updatedAt = now;
        uiState.noteDraft = '';
        await persistData('메모를 저장했습니다');
      });
    }

    const noteSearch = container.querySelector('#vault-note-search');
    if (noteSearch) {
      noteSearch.addEventListener('input', (e) => {
        uiState.noteQuery = e.target.value;
        rerender();
      });
    }

    container.querySelectorAll('[data-del-vnote]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.delVnote;
        if (!window.confirm('이 메모를 삭제할까요?')) return;
        vault.notes = vault.notes.filter((n) => n.id !== id);
        vault.deletedNoteIds = Array.from(new Set([...vault.deletedNoteIds, id]));
        vault.updatedAt = new Date().toISOString();
        await persistData('메모를 삭제했습니다');
      });
    });
  }

  function resetState() {
    uiState.subTab = 'budget';
    uiState.selectedCategory = '';
    uiState.uploading = false;
    uiState.analyzingBudget = false;
    uiState.autoBudgetRequested = false;
    uiState.askingBudget = false;
    uiState.qaDraft = '';
    uiState.qaHistory = [];
    uiState.analyzingHome = false;
    uiState.error = '';
    uiState.lastUploadSummary = '';
    uiState.showAddAccount = false;
    uiState.editingBudgets = false;
    uiState.editingActuals = false;
    uiState.editingHome = false;
    uiState.noteDraft = '';
    uiState.noteQuery = '';
  }

  window.VaultUI = {
    renderHtml,
    bindEvents,
    resetState
  };
})();
