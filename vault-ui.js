(function () {
  'use strict';

  const uiState = {
    subTab: 'budget', // 'budget' | 'assets' | 'notes'
    periodMode: 'monthly', // 'monthly' | 'annual'
    selectedMonth: new Date().toISOString().slice(0, 7),
    uploading: false,
    uploadOwner: '본인', // '본인' | '배우자' | '공동'
    analyzingHome: false,
    error: '',
    lastUploadSummary: '',
    showAddAccount: false,
    editingBudgets: false,
    editingActuals: false,
    editingHome: false,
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

  function getAvailableMonths(vault) {
    const cur = new Date().toISOString().slice(0, 7);
    const keys = new Set(Object.keys(vault.months || {}));
    keys.add(cur);
    return Array.from(keys).sort().reverse();
  }

  function getCategoryLabel(cat, isEn) {
    return isEn ? cat.en : cat.ko;
  }

  function getAccountTypeLabel(typeId, isEn) {
    const found = window.VaultAI.ACCOUNT_TYPES.find((t) => t.id === typeId);
    return found ? (isEn ? found.en : found.ko) : typeId;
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
            <input type="file" id="vault-doc-input" accept=".pdf,.csv,.txt,application/pdf,text/csv" hidden />
            <button type="button" id="vault-doc-btn" class="joy-primary-btn" ${uiState.uploading ? 'disabled' : ''}>
              ${uiState.uploading ? (isEn ? 'Reading…' : '분석 중…') : (isEn ? 'Upload PDF / CSV' : 'PDF · CSV 업로드')}
            </button>
          </div>
        </div>
        ${uiState.lastUploadSummary ? `<div class="joy-meta-foot" style="margin-top:6px;color:var(--accent)">✓ ${escapeHtml(uiState.lastUploadSummary)}</div>` : ''}
        ${uiState.error ? `<div class="joy-error" style="margin-top:10px;margin-bottom:0">${escapeHtml(uiState.error)}</div>` : ''}
      </section>
    `;
  }

  function renderBudgetSubTab(vault, isEn) {
    const months = getAvailableMonths(vault);
    if (!months.includes(uiState.selectedMonth)) {
      uiState.selectedMonth = months[0];
    }

    const isAnnual = uiState.periodMode === 'annual';
    const selectedYear = uiState.selectedMonth.slice(0, 4);
    const yearMonthKeys = Object.keys(vault.months || {}).filter((k) => k.startsWith(selectedYear + '-'));
    const curMonthObj = (vault.months && vault.months[uiState.selectedMonth]) || { categories: {}, income: 0 };

    // Calculate displayed actuals & targets
    const cats = window.VaultAI.BUDGET_CATEGORIES;
    let totalBudget = 0;
    let totalActual = 0;

    const rows = cats.map((c) => {
      const mTarget = Number(vault.budgets[c.id]) || 0;
      const target = isAnnual ? mTarget * 12 : mTarget;
      let actual = 0;
      if (isAnnual) {
        for (const mk of yearMonthKeys) {
          const mCats = (vault.months[mk] && vault.months[mk].categories) || {};
          actual += Number(mCats[c.id]) || 0;
        }
      } else {
        actual = Number((curMonthObj.categories && curMonthObj.categories[c.id]) || 0);
      }
      totalBudget += target;
      totalActual += actual;
      const diff = target - actual;
      const pct = target > 0 ? Math.min(100, Math.round((actual / target) * 100)) : (actual > 0 ? 100 : 0);
      const isOver = target > 0 && actual > target;
      return { cat: c, target, mTarget, actual, diff, pct, isOver };
    });

    const monthlyIncome = Number(curMonthObj.income) || Number(vault.monthlyIncome) || 0;
    const periodIncome = isAnnual ? monthlyIncome * 12 : monthlyIncome;
    const netSavings = periodIncome > 0 ? periodIncome - totalActual : 0;
    const savingsRate = periodIncome > 0 ? Math.round((netSavings / periodIncome) * 100) : null;

    return `
      ${renderUploadCard(
        isEn,
        isEn
          ? 'Upload paystubs, bank/card statements, or brokerage CSV/PDF. Auto-categorizes spending and updates balances.'
          : '페이롤·은행·카드 명세서나 증권사 포지션 CSV/PDF를 올리면 수입·카테고리별 지출·계좌 잔액을 자동 반영합니다.'
      )}

      <!-- Top 3 KPI Summary -->
      <section class="block">
        <div class="vault-kpi-3">
          <div class="joy-kpi-card">
            <div class="joy-kpi-label">${isAnnual ? (isEn ? 'Est. Annual Net Income' : '연 실수령 (추정)') : (isEn ? 'Monthly Net Income' : '월 실수령 수입')}</div>
            <div class="joy-kpi-value">${periodIncome > 0 ? fmtUsd(periodIncome) : '—'}</div>
            <div class="joy-kpi-sub">
              <button type="button" id="vault-edit-income" class="joy-text-btn">${isEn ? 'Set monthly income' : '월 수입 직접 입력'}</button>
            </div>
          </div>
          <div class="joy-kpi-card">
            <div class="joy-kpi-label">${isAnnual ? `${selectedYear}${isEn ? ' YTD Spend' : '년 누적 지출'}` : `${uiState.selectedMonth} ${isEn ? 'Spend' : '총 지출'}`}</div>
            <div class="joy-kpi-value">${fmtUsd(totalActual)}</div>
            <div class="joy-kpi-sub">${isEn ? 'Budget' : '예산'} ${fmtUsd(totalBudget)}</div>
          </div>
          <div class="joy-kpi-card joy-kpi-primary">
            <div class="joy-kpi-label">${isAnnual ? (isEn ? 'Est. Annual Margin' : '연 저축 여력') : (isEn ? 'Monthly Net Savings' : '월 순저축')}</div>
            <div class="joy-kpi-value">${periodIncome > 0 ? fmtUsd(netSavings) : '—'}</div>
            <div class="joy-kpi-sub">${savingsRate !== null ? `${isEn ? 'Savings rate' : '저축률'} ${savingsRate}%` : (isEn ? 'Set income to track' : '수입 입력 시 저축률 계산')}</div>
          </div>
        </div>
      </section>

      <!-- Budget vs Actual Table -->
      <section class="block">
        <div class="vault-toolbar">
          <div class="vault-toolbar-left">
            <div class="lang-toggle" role="group">
              <button type="button" class="lang-btn ${!isAnnual ? 'active' : ''}" data-vault-period="monthly">${isEn ? 'Monthly' : '월간'}</button>
              <button type="button" class="lang-btn ${isAnnual ? 'active' : ''}" data-vault-period="annual">${isEn ? 'Annual' : '연간'}</button>
            </div>
            ${!isAnnual ? `
              <select id="vault-month-select" class="vault-select">
                ${months.map((m) => `<option value="${escapeHtml(m)}" ${m === uiState.selectedMonth ? 'selected' : ''}>${escapeHtml(m)}</option>`).join('')}
              </select>
            ` : `<span class="joy-tag">${escapeHtml(selectedYear)} (${yearMonthKeys.length}${isEn ? ' mo logged' : '개월 기록'})</span>`}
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

        ${uiState.editingBudgets || uiState.editingActuals ? `
          <form id="vault-grid-form" class="joy-card" style="margin-top:10px">
            <div class="joy-focus-title" style="margin-bottom:10px">
              ${uiState.editingBudgets
                ? (isEn ? 'Monthly Budget Allocation (USD)' : '카테고리별 월 예산 할당 ($)')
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
                  <th>${isEn ? 'Budget' : '예산'}</th>
                  <th>${isEn ? 'Spent' : '지출'}</th>
                  <th>${isEn ? 'Left' : '잔여'}</th>
                  <th style="width:90px">${isEn ? 'Ratio' : '비율'}</th>
                </tr>
              </thead>
              <tbody>
                ${rows.map((r) => `
                  <tr>
                    <td><strong>${escapeHtml(getCategoryLabel(r.cat, isEn))}</strong></td>
                    <td>${fmtUsd(r.target)}</td>
                    <td>${fmtUsd(r.actual)}</td>
                    <td class="${r.isOver ? 'vault-over' : 'vault-ok'}">${r.diff >= 0 ? `+${fmtUsd(r.diff)}` : fmtUsd(r.diff)}</td>
                    <td>
                      <div class="vault-bar-track">
                        <div class="vault-bar-fill ${r.isOver ? 'is-over' : ''}" style="width:${r.pct}%"></div>
                      </div>
                    </td>
                  </tr>
                `).join('')}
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
    `;
  }

  function renderAssetsAndHomeSubTab(vault, isEn) {
    const totals = window.VaultAI.computeAccountTotals(vault.accounts);
    const hp = vault.homePlan;
    const optA = window.VaultAI.calcHomeOption(hp.optionA, hp.shared, totals, vault.monthlyIncome || 0);
    const optB = window.VaultAI.calcHomeOption(hp.optionB, hp.shared, totals, vault.monthlyIncome || 0);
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

      <!-- Home Purchase 2-Option Comparison -->
      <section class="block">
        <div class="vault-toolbar">
          <h2 class="block-heading" style="margin:0;border:none;padding:0">${isEn ? 'Home Purchase · 2-Option Tracker' : '내 집 마련 · 2가지 옵션 비교'}</h2>
          <div class="vault-toolbar-right">
            <button type="button" id="vault-toggle-home-edit" class="action-btn ${uiState.editingHome ? 'is-active' : ''}">
              ${uiState.editingHome ? (isEn ? 'Close' : '닫기') : (isEn ? 'Edit Assumptions' : '조건 수정')}
            </button>
            <button type="button" id="vault-analyze-home" class="joy-primary-btn" ${uiState.analyzingHome ? 'disabled' : ''}>
              ${uiState.analyzingHome ? (isEn ? 'Analyzing…' : '분석 중…') : (isEn ? 'AI Risk Check' : 'AI 리스크 비교')}
            </button>
          </div>
        </div>

        ${uiState.editingHome ? `
          <form id="vault-home-form" class="joy-card" style="margin-top:10px">
            <div class="joy-focus-title" style="margin-bottom:8px">${isEn ? 'Shared Assumptions' : '공통 가정'}</div>
            <div class="vault-edit-grid">
              <div class="joy-field" style="margin-bottom:0">
                <label for="vh-save">${isEn ? 'Monthly Savings ($)' : '월 순저축액 ($)'}</label>
                <input id="vh-save" type="number" min="0" step="100" value="${hp.shared.monthlySavings}" />
              </div>
              <div class="joy-field" style="margin-bottom:0">
                <label for="vh-ret">${isEn ? 'Est. Annual Return (%)' : '연 기대수익률 (%)'}</label>
                <input id="vh-ret" type="number" step="0.5" value="${hp.shared.annualReturnPct}" />
              </div>
              <div class="joy-field" style="margin-bottom:0">
                <label for="vh-resv">${isEn ? 'Emergency Reserve ($)' : '매수 후 비상금 ($)'}</label>
                <input id="vh-resv" type="number" min="0" step="1000" value="${hp.shared.emergencyReserve}" />
              </div>
              <div class="joy-field" style="margin-bottom:0">
                <label for="vh-close">${isEn ? 'Closing Costs (%)' : '클로징 비용 (%)'}</label>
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
    for (const mKey of monthKeys) {
      const existing = (vault.months && vault.months[mKey]) || { month: mKey, income: 0, categories: {}, updatedAt: now };
      const incomingCats = byMonth[mKey] || {};
      // Update present categories without double-counting on re-upload, preserving other categories (e.g. rent from checking)
      const nextCats = { ...(existing.categories || {}), ...incomingCats };
      vault.months[mKey] = {
        ...existing,
        month: mKey,
        income: mKey === parsed.month && parsed.monthlyNetIncome > 0 ? parsed.monthlyNetIncome : (existing.income || 0),
        categories: nextCats,
        updatedAt: now
      };
    }
    if (monthKeys.length > 0) {
      uiState.selectedMonth = monthKeys[monthKeys.length - 1];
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

  function bindEvents(container, ctx) {
    const { data, config, persistData, rerender, openSettingsError, showToast } = ctx;
    const vault = ensureVault(data);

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
        } catch (err) {
          uiState.uploading = false;
          uiState.error = (err && err.message) || '파일 분석에 실패했습니다.';
          rerender();
        }
      });
    }

    // Period mode & month selector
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

    // Home plan editor & AI analysis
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
          annualReturnPct: num('#vh-ret', 5.0),
          emergencyReserve: Math.max(0, Math.round(num('#vh-resv', 30000))),
          closingCostPct: Math.max(0, num('#vh-close', 3.0)),
          monthlyTaxInsHoa: Math.max(0, Math.round(num('#vh-tax', 900)))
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
    uiState.uploading = false;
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
