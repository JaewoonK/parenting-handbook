(function () {
  'use strict';

  const GEMINI_FALLBACK_MODELS = [
    'gemini-3.8-flash',
    'gemini-3.5-flash-lite',
    'gemini-2.5-flash',
    'gemini-2.0-flash'
  ];

  const BUDGET_CATEGORIES = [
    { id: 'groceries', ko: '그로서리', en: 'Groceries', color: '#225446' },
    { id: 'dining', ko: '외식 · 식비', en: 'Dining', color: '#c27d38' },
    { id: 'shopping', ko: '쇼핑 · 생활', en: 'Shopping', color: '#5c6f91' },
    { id: 'housing', ko: '주거 · 공과금', en: 'Housing & Utils', color: '#3b7a68' },
    { id: 'transport', ko: '교통 · 차량', en: 'Transport', color: '#7b6b94' },
    { id: 'childcare_edu', ko: '육아 · 교육', en: 'Childcare & Edu', color: '#4f8a70' },
    { id: 'travel', ko: '여행 · 여가', en: 'Travel & Leisure', color: '#b55d4c' },
    { id: 'health_ins', ko: '의료 · 보험', en: 'Health & Ins.', color: '#9e8c6c' },
    { id: 'debt', ko: '부채 상환', en: 'Debt Repayment', color: '#8f4f4f' },
    { id: 'other', ko: '기타 · 비상금', en: 'Other / Buffer', color: '#8a939e' }
  ];

  const ACCOUNT_TYPES = [
    { id: 'checking_savings', ko: '예금 (Checking/Savings)', en: 'Bank Cash', liquid: true },
    { id: 'brokerage', ko: '일반 주식계좌 (Taxable)', en: 'Taxable Brokerage', liquid: true },
    { id: '401k', ko: '401(k)', en: '401(k)', liquid: false },
    { id: 'roth_ira', ko: 'Roth IRA', en: 'Roth IRA', liquid: false },
    { id: 'hsa', ko: 'HSA', en: 'HSA', liquid: false },
    { id: '529', ko: '529 교육계좌', en: '529 Plan', liquid: false },
    { id: 'other', ko: '기타 자산', en: 'Other', liquid: false }
  ];

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = String(reader.result || '');
        const idx = res.indexOf(',');
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = () => reject(new Error('파일을 읽지 못했습니다.'));
      reader.readAsDataURL(file);
    });
  }

  function fileToText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('텍스트/CSV 파일을 읽지 못했습니다.'));
      reader.readAsText(file);
    });
  }

  async function callGemini(apiKey, preferredModel, bodyObj) {
    const models = [preferredModel, ...GEMINI_FALLBACK_MODELS.filter((m) => m !== preferredModel)].filter(Boolean);
    let lastErr = null;
    for (const model of models) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify(bodyObj)
      });
      if (res.ok) {
        return { json: await res.json(), modelUsed: model };
      }
      const errText = await res.text().catch(() => '');
      lastErr = new Error(`Gemini 오류 (${res.status}, ${model}): ${errText.slice(0, 160)}`);
      if (res.status !== 404) throw lastErr;
    }
    throw lastErr || new Error('사용 가능한 Gemini 모델을 찾지 못했습니다.');
  }

  function extractGeminiText(json) {
    const parts = json && json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts;
    if (!Array.isArray(parts)) return '';
    return parts
      .filter((p) => !p.thought && typeof p.text === 'string')
      .map((p) => p.text)
      .join('')
      .trim();
  }

  function parseJsonSafely(rawText) {
    let cleaned = String(rawText || '').trim();
    if (cleaned.startsWith('```')) {
      cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    }
    try {
      return JSON.parse(cleaned);
    } catch {
      const start = cleaned.indexOf('{');
      const end = cleaned.lastIndexOf('}');
      if (start >= 0 && end > start) {
        return JSON.parse(cleaned.slice(start, end + 1));
      }
      throw new Error('AI 응답을 JSON으로 해석하지 못했습니다. 다시 시도해 주세요.');
    }
  }

  function computeAccountTotals(accounts) {
    const list = Array.isArray(accounts) ? accounts : [];
    let liquidCash = 0;
    let liquidBrokerage = 0;
    let retirementTotal = 0;
    let otherTotal = 0;

    for (const acc of list) {
      const bal = Number(acc && acc.balance) || 0;
      const t = (acc && acc.type) || 'other';
      if (t === 'checking_savings') liquidCash += bal;
      else if (t === 'brokerage') liquidBrokerage += bal;
      else if (t === '401k' || t === 'roth_ira' || t === 'hsa') retirementTotal += bal;
      else otherTotal += bal;
    }

    const liquidTotal = liquidCash + liquidBrokerage;
    const totalNetWorth = liquidTotal + retirementTotal + otherTotal;
    return {
      totalNetWorth,
      liquidCash,
      liquidBrokerage,
      liquidTotal,
      retirementTotal,
      otherTotal
    };
  }

  function calcHomeOption(opt, shared, totals, monthlyIncome) {
    const years = Math.max(0, Number(opt && opt.yearsFromNow) || 0);
    const price = Math.max(0, Number(opt && opt.price) || 0);
    const downPct = Math.min(100, Math.max(0, Number(opt && opt.downPct) || 0));
    const ratePct = Math.max(0, Number(opt && opt.ratePct) || 0);

    const monthlySavings = Math.max(0, Number(shared && shared.monthlySavings) || 0);
    const annualReturnPct = Number(shared && shared.annualReturnPct) || 0;
    const emergencyReserve = Math.max(0, Number(shared && shared.emergencyReserve) || 0);
    const closingCostPct = Math.max(0, Number(shared && shared.closingCostPct) || 0);
    const monthlyTaxInsHoa = Math.max(0, Number(shared && shared.monthlyTaxInsHoa) || 0);

    const startLiquid = (totals && totals.liquidTotal) || 0;
    const months = Math.round(years * 12);
    const rMonthly = annualReturnPct / 100 / 12;

    let projectedLiquid = startLiquid;
    if (months > 0) {
      if (Math.abs(rMonthly) < 1e-9) {
        projectedLiquid = startLiquid + monthlySavings * months;
      } else {
        const growth = Math.pow(1 + rMonthly, months);
        projectedLiquid = startLiquid * growth + monthlySavings * ((growth - 1) / rMonthly);
      }
    }

    const downPayment = price * (downPct / 100);
    const closingCosts = price * (closingCostPct / 100);
    const totalCashNeeded = downPayment + closingCosts + emergencyReserve;
    const cashGap = Math.round(projectedLiquid - totalCashNeeded); // >=0 surplus, <0 shortfall

    const loanAmount = Math.max(0, price - downPayment);
    const mRate = ratePct / 100 / 12;
    const nPayments = 360; // 30-yr fixed
    let monthlyPI = 0;
    if (loanAmount > 0) {
      if (mRate <= 0) {
        monthlyPI = loanAmount / nPayments;
      } else {
        const factor = Math.pow(1 + mRate, nPayments);
        monthlyPI = (loanAmount * (mRate * factor)) / (factor - 1);
      }
    }

    // Standard PMI estimate (~0.6%/yr of loan) when down payment < 20%
    const monthlyPmi = downPct < 20 && loanAmount > 0 ? (loanAmount * 0.006) / 12 : 0;
    const monthlyTotalHousing = Math.round(monthlyPI + monthlyPmi + monthlyTaxInsHoa);
    const incomeRatioPct = monthlyIncome > 0 ? Math.round((monthlyTotalHousing / monthlyIncome) * 100) : null;

    return {
      years,
      price,
      downPct,
      ratePct,
      downPayment: Math.round(downPayment),
      closingCosts: Math.round(closingCosts),
      emergencyReserve: Math.round(emergencyReserve),
      totalCashNeeded: Math.round(totalCashNeeded),
      projectedLiquid: Math.round(projectedLiquid),
      cashGap,
      canAffordCash: cashGap >= 0,
      loanAmount: Math.round(loanAmount),
      monthlyPI: Math.round(monthlyPI),
      monthlyPmi: Math.round(monthlyPmi),
      monthlyTaxInsHoa: Math.round(monthlyTaxInsHoa),
      monthlyTotalHousing,
      incomeRatioPct,
      postCloseLiquidLeft: Math.round(projectedLiquid - downPayment - closingCosts)
    };
  }

  function calc10YearProjection(hp, totals) {
    const shared = (hp && hp.shared) || {};
    const startLiquid = (totals && totals.liquidTotal) || 0;
    const monthlyRent0 = Math.max(0, Number(shared.monthlyRent) || 4000);
    const baseMonthlySavings = Math.max(0, Number(shared.monthlySavings) || 3000);
    const stockR = (Number(shared.annualReturnPct) || 7.5) / 100;
    const inflR = (Number(shared.inflationPct) || 3.5) / 100;
    const homeG = (Number(shared.homeAppreciationPct) || 2.5) / 100;
    const closePct = Math.max(0, Number(shared.closingCostPct) || 3.0) / 100;
    const sellPct = Math.max(0, Number(shared.sellingCostPct) || 5.0) / 100;
    const taxInsHoa0 = Math.max(0, Number(shared.monthlyTaxInsHoa) || 1100);
    const maintPct = 0.005; // 0.5%/yr condo/home maintenance
    const wageG = 0.03; // conservative 3%/yr income growth

    function simulateScenario(label, opt) {
      const isRentOnly = !opt;
      const buyMonth = isRentOnly ? -1 : Math.max(1, Math.round((Number(opt.yearsFromNow) || 0) * 12));
      const price = isRentOnly ? 0 : Math.max(0, Number(opt.price) || 0);
      const downPct = isRentOnly ? 0 : Math.min(100, Math.max(0, Number(opt.downPct) || 20));
      const rateR = isRentOnly ? 0 : Math.max(0, Number(opt.ratePct) || 6.0) / 100;

      let liquid = startLiquid;
      let homeVal = 0;
      let loan = 0;
      let bought = false;
      let pi = 0;
      let rent = monthlyRent0;
      let taxHoa = taxInsHoa0;
      let preHousingSurplus = baseMonthlySavings + monthlyRent0;

      const mStock = stockR / 12;
      const mHome = homeG / 12;
      const mInfl = inflR / 12;
      const mWage = wageG / 12;
      const mRate = rateR / 12;

      const points = [{ year: 0, liquid: Math.round(liquid), homeEquity: 0, netWorth: Math.round(liquid) }];
      const monthlyPoints = [{ month: 0, year: 0, netWorth: Math.round(liquid) }];

      for (let m = 1; m <= 120; m++) {
        if (m > 1) {
          rent *= 1 + mInfl;
          taxHoa *= 1 + mInfl;
          preHousingSurplus *= 1 + mWage;
        }
        liquid *= 1 + mStock;
        if (bought) homeVal *= 1 + mHome;

        if (!isRentOnly && !bought && m === buyMonth) {
          const down = price * (downPct / 100);
          const close = price * closePct;
          liquid -= down + close;
          homeVal = price;
          loan = Math.max(0, price - down);
          if (loan > 0) {
            if (mRate <= 0) {
              pi = loan / 360;
            } else {
              const f = Math.pow(1 + mRate, 360);
              pi = (loan * (mRate * f)) / (f - 1);
            }
          }
          bought = true;
        }

        let housingOut = rent;
        if (bought) {
          const interest = loan * mRate;
          const principal = Math.min(loan, Math.max(0, pi - interest));
          loan = Math.max(0, loan - principal);
          const pmi = downPct < 20 && homeVal > 0 && loan / homeVal > 0.8 ? (loan * 0.006) / 12 : 0;
          const maint = (homeVal * maintPct) / 12;
          housingOut = pi + pmi + taxHoa + maint;
        }

        liquid += preHousingSurplus - housingOut;

        const netEqNow = bought ? Math.max(0, homeVal * (1 - sellPct) - loan) : 0;
        const netWorthNow = Math.round(liquid + netEqNow);
        monthlyPoints.push({ month: m, year: m / 12, netWorth: netWorthNow });

        if (m % 12 === 0) {
          const yr = m / 12;
          points.push({
            year: yr,
            liquid: Math.round(liquid),
            homeEquity: Math.round(netEqNow),
            netWorth: netWorthNow
          });
        }
      }

      // Summary direct monthly unrecoverable & opportunity cost at purchase (or yr 1 for rent)
      let directMonthlyUnrec = Math.round(monthlyRent0);
      let monthlyOppCost = 0;
      if (!isRentOnly && price > 0) {
        const down = price * (downPct / 100);
        const close = price * closePct;
        const initLoan = Math.max(0, price - down);
        const initInt = (initLoan * rateR) / 12;
        const initPmi = downPct < 20 ? (initLoan * 0.006) / 12 : 0;
        const initMaint = (price * maintPct) / 12;
        directMonthlyUnrec = Math.round(initInt + initPmi + taxInsHoa0 + initMaint);
        const spread = Math.max(0, stockR - homeG);
        monthlyOppCost = Math.round(((down + close) * spread) / 12);
      }

      return {
        label,
        isRentOnly,
        directMonthlyUnrec,
        monthlyOppCost,
        totalEconomicMonthly: directMonthlyUnrec + monthlyOppCost,
        yr5: points[5],
        yr10: points[10],
        points,
        monthlyPoints
      };
    }

    const optA = (hp && hp.optionA) || {};
    const optB = (hp && hp.optionB) || {};
    return {
      assumptions: {
        monthlyRent0,
        stockReturnPct: Number(shared.annualReturnPct) || 7.5,
        inflationPct: Number(shared.inflationPct) || 3.5,
        homeAppreciationPct: Number(shared.homeAppreciationPct) || 2.5,
        sellingCostPct: Number(shared.sellingCostPct) || 5.0
      },
      A: simulateScenario(optA.label || '옵션 A', optA),
      B: simulateScenario(optB.label || '옵션 B', optB),
      C: simulateScenario('옵션 C · 계속 렌트 + 주식', null)
    };
  }

  function normalizeParsedFinancial(parsed) {
    const cleanStr = (v) => (typeof v === 'string' ? v.trim() : '');
    const num = (v) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
    };

    const rawMonth = cleanStr(parsed && parsed.month);
    const month = /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : new Date().toISOString().slice(0, 7);

    const catIds = BUDGET_CATEGORIES.map((c) => c.id);
    const parseCatMap = (obj) => {
      const out = {};
      let any = false;
      if (!obj || typeof obj !== 'object') return { map: out, any };
      for (const id of catIds) {
        const val = num(obj[id]);
        if (val > 0) {
          out[id] = val;
          any = true;
        }
      }
      return { map: out, any };
    };

    const singleSpend = parseCatMap(parsed && parsed.spending);
    const spendingByMonth = {};
    if (parsed && parsed.spendingByMonth && typeof parsed.spendingByMonth === 'object') {
      for (const [mk, catsObj] of Object.entries(parsed.spendingByMonth)) {
        if (!/^\d{4}-\d{2}$/.test(mk)) continue;
        const parsedCats = parseCatMap(catsObj);
        if (parsedCats.any) spendingByMonth[mk] = parsedCats.map;
      }
    }
    if (Object.keys(spendingByMonth).length === 0 && singleSpend.any) {
      spendingByMonth[month] = singleSpend.map;
    }

    const parseTopItemsCatMap = (obj) => {
      const out = {};
      if (!obj || typeof obj !== 'object') return out;
      for (const id of catIds) {
        const arr = obj[id];
        if (!Array.isArray(arr)) continue;
        const cleaned = arr
          .filter((item) => item && cleanStr(item.name) && num(item.amount) > 0)
          .map((item) => ({
            name: cleanStr(item.name).slice(0, 48),
            amount: num(item.amount)
          }))
          .sort((a, b) => b.amount - a.amount)
          .slice(0, 3);
        if (cleaned.length > 0) out[id] = cleaned;
      }
      return out;
    };

    const topItemsByMonth = {};
    if (parsed && parsed.topItemsByMonth && typeof parsed.topItemsByMonth === 'object') {
      for (const [mk, catObj] of Object.entries(parsed.topItemsByMonth)) {
        if (!/^\d{4}-\d{2}$/.test(mk)) continue;
        const cleaned = parseTopItemsCatMap(catObj);
        if (Object.keys(cleaned).length > 0) topItemsByMonth[mk] = cleaned;
      }
    }
    const topItems = parseTopItemsCatMap(parsed && parsed.topItems);

    const validTypes = new Set(ACCOUNT_TYPES.map((t) => t.id));
    const accounts = Array.isArray(parsed && parsed.accounts)
      ? parsed.accounts
          .filter((a) => a && cleanStr(a.name) && Number(a.balance) >= 0)
          .map((a) => {
            const rawType = cleanStr(a.type).toLowerCase();
            const type = validTypes.has(rawType) ? rawType : 'other';
            const rawDate = cleanStr(a.asOfDate);
            return {
              name: cleanStr(a.name).slice(0, 60),
              type,
              owner: cleanStr(a.owner).slice(0, 20) || '공동',
              balance: Math.round(Number(a.balance) || 0),
              asOfDate: /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : new Date().toISOString().slice(0, 10),
              note: cleanStr(a.note).slice(0, 80)
            };
          })
      : [];

    const monthlyNetIncome = num(parsed && parsed.monthlyNetIncome);
    const periodNetIncome = num(parsed && parsed.periodNetIncome);

    return {
      docType: cleanStr(parsed && parsed.docType) || 'mixed',
      summary: cleanStr(parsed && parsed.summary),
      month,
      hasSpending: Object.keys(spendingByMonth).length > 0,
      spending: singleSpend.map,
      spendingByMonth,
      topItems,
      topItemsByMonth,
      monthlyNetIncome,
      periodNetIncome,
      accounts
    };
  }

  async function parseFinancialDocument(file, cfg) {
    if (!cfg || !cfg.apiKey) {
      throw new Error('설정에서 AI API 키를 먼저 입력해 주세요.');
    }
    if (!file) throw new Error('업로드할 파일을 선택해 주세요.');
    if (file.size > 15 * 1024 * 1024) {
      throw new Error('파일 크기는 15MB 이하만 지원합니다.');
    }

    const nameLower = String(file.name || '').toLowerCase();
    const isPdf = file.type === 'application/pdf' || nameLower.endsWith('.pdf');
    const isTextLike = !isPdf && (nameLower.endsWith('.csv') || nameLower.endsWith('.txt') || nameLower.endsWith('.tsv') || file.type.startsWith('text/'));

    if (!isPdf && !isTextLike) {
      throw new Error('PDF 또는 CSV/TXT 파일만 업로드할 수 있습니다.');
    }
    if (isPdf && cfg.provider === 'openai') {
      throw new Error('PDF 자동 분석은 현재 Google Gemini API 키에서 지원합니다 (CSV는 모두 지원).');
    }

    const prompt = `Extract structured US household financial data from this uploaded document (bank statement, credit card statement, paystub/payroll, or brokerage positions/statement CSV or PDF).

Rules:
1. Identify \`docType\`: "payroll", "spending", "accounts", or "mixed".
2. NEVER count internal transfers between own/spouse accounts, credit card autopay payments, or brokerage/investment transfers (401k, IRA, brokerage accounts) as spending. DO count external transfers to third parties (Zelle/Venmo to merchants, food/catering, babysitters, friends, or international remittances/wires to outside accounts) as real spending (map clearly identifiable ones to groceries/childcare_edu/debt, otherwise "other").
3. Map spending transactions (in USD, rounded integers) into these exact 10 categories:
   - "groceries": supermarkets, grocery stores, wholesale clubs food
   - "dining": restaurants, cafes, takeout, delivery
   - "shopping": retail, online shopping, apparel, home goods, subscriptions
   - "housing": rent, mortgage, HOA, electricity/gas/water/internet utilities
   - "transport": gas, EV charging, auto insurance, parking, rideshare, transit
   - "childcare_edu": daycare, baby gear/supplies, tuition, books, classes
   - "travel": flights, hotels, vacation, entertainment
   - "health_ins": medical bills, pharmacy, dental, health/life insurance
   - "debt": student/personal/family loan repayments (NEVER credit card autopays)
   - "other": uncategorized real spending or emergency buffer
4. For \`month\`: use the latest statement month "YYYY-MM". If the file is a multi-month or full-year spending report/CSV, populate \`spendingByMonth\` keyed by each "YYYY-MM" present (with each month's 9 category totals); if it only covers a single month, put that month in \`spendingByMonth\`.
4b. Also extract the **Top 3 largest merchants/items per category** (aggregated by merchant name, USD rounded integer, no card/account numbers):
   - Populate \`topItems\` with the overall top 3 items per category for the entire uploaded document.
   - If the document has itemized transactions across specific months, also populate \`topItemsByMonth\` keyed by "YYYY-MM" with top 3 items per category for each month.
5. If it is a paystub/payroll: set \`periodNetIncome\` to take-home pay for that pay period AND estimate \`monthlyNetIncome\` (e.g. biweekly × 2.167, semimonthly × 2, monthly × 1). Also if it is a bank statement with payroll direct deposits, sum the month's net payroll deposits into \`monthlyNetIncome\`. Otherwise 0.
6. If the document shows account balances (checking/savings ending balance, or brokerage/retirement CSV/PDF with multiple accounts like 401k, Roth IRA, Individual Taxable, HSA, 529): list each distinct account in \`accounts\` with:
   - \`name\`: concise account label (e.g. "Checking", "401k", "Roth IRA", "Individual Brokerage", "529") — DO NOT include account numbers!
   - \`type\`: one of "checking_savings", "brokerage", "401k", "roth_ira", "hsa", "529", "other"
   - \`owner\`: "본인", "배우자", or "공동" (if unclear, "공동")
   - \`balance\`: integer USD balance (sum all positions + money market cash + pending activity within that same account!)
   - \`asOfDate\`: "YYYY-MM-DD"
   - \`note\`: very brief note (e.g. top holdings & % cash if brokerage, else "")
7. \`summary\`: 1 concise Korean sentence describing what was extracted (no account numbers or sensitive IDs).
8. Return strictly valid JSON only.

JSON schema:
{
  "docType": "payroll | spending | accounts | mixed",
  "summary": "1줄 요약",
  "month": "YYYY-MM",
  "monthlyNetIncome": 0,
  "periodNetIncome": 0,
  "spendingByMonth": {
    "YYYY-MM": {
      "groceries": 0,
      "dining": 0,
      "shopping": 0,
      "housing": 0,
      "transport": 0,
      "childcare_edu": 0,
      "travel": 0,
      "health_ins": 0,
      "debt": 0,
      "other": 0
    }
  },
  "topItems": {
    "groceries": [{ "name": "Costco", "amount": 420 }],
    "dining": [{ "name": "Local Cafe", "amount": 110 }]
  },
  "topItemsByMonth": {
    "YYYY-MM": {
      "groceries": [{ "name": "Costco", "amount": 420 }]
    }
  },
  "accounts": [
    { "name": "Individual Brokerage", "type": "brokerage", "owner": "공동", "balance": 50000, "asOfDate": "2026-12-01", "note": "Index ETFs + MMF" }
  ]
}`;

    if (isTextLike) {
      const rawText = (await fileToText(file)).slice(0, 120000);
      if (!rawText.trim()) throw new Error('파일 내용이 비어 있습니다.');

      if (cfg.provider === 'openai') {
        const model = cfg.agentModel || 'gpt-4.1-mini';
        const res = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${cfg.apiKey}`
          },
          body: JSON.stringify({
            model,
            temperature: 0.1,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: 'Extract structured household finance JSON accurately. Return valid JSON only.' },
              { role: 'user', content: `${prompt}\n\n[Uploaded CSV/Text]\n${rawText}` }
            ]
          })
        });
        if (!res.ok) throw new Error(`OpenAI 분석 오류 (${res.status})`);
        const json = await res.json();
        const content = json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content;
        return { parsed: normalizeParsedFinancial(parseJsonSafely(content)), modelUsed: model };
      }

      const { json, modelUsed } = await callGemini(cfg.apiKey, cfg.agentModel || 'gemini-3.8-flash', {
        contents: [{ parts: [{ text: `${prompt}\n\n[Uploaded CSV/Text]\n${rawText}` }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json'
        }
      });
      return { parsed: normalizeParsedFinancial(parseJsonSafely(extractGeminiText(json))), modelUsed };
    }

    // PDF via Gemini native multimodal
    const base64Pdf = await fileToBase64(file);
    const { json, modelUsed } = await callGemini(cfg.apiKey, cfg.agentModel || 'gemini-3.8-flash', {
      contents: [
        {
          parts: [
            { text: prompt },
            { inline_data: { mime_type: 'application/pdf', data: base64Pdf } }
          ]
        }
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json'
      }
    });
    return { parsed: normalizeParsedFinancial(parseJsonSafely(extractGeminiText(json))), modelUsed };
  }

  async function analyzeHomeAndBudget(vault, cfg) {
    if (!cfg || !cfg.apiKey) {
      throw new Error('설정에서 AI API 키를 먼저 입력해 주세요.');
    }

    const totals = computeAccountTotals(vault.accounts);
    const hp = vault.homePlan || {};
    const shared = hp.shared || {};
    const optA = calcHomeOption(hp.optionA || {}, shared, totals, vault.monthlyIncome || 0);
    const optB = calcHomeOption(hp.optionB || {}, shared, totals, vault.monthlyIncome || 0);

    const monthKeys = Object.keys(vault.months || {}).sort();
    const latestMonthKey = monthKeys[monthKeys.length - 1] || '';
    const latestMonth = latestMonthKey ? vault.months[latestMonthKey] : null;
    const latestSpendTotal = latestMonth && latestMonth.categories
      ? Object.values(latestMonth.categories).reduce((a, b) => a + (Number(b) || 0), 0)
      : 0;
    const budgetTotal = Object.values(vault.budgets || {}).reduce((a, b) => a + (Number(b) || 0), 0);

    const isEn = window.HandbookI18n && window.HandbookI18n.getLang() === 'en';
    const langRule = isEn
      ? 'Write all JSON string values in ultra-concise, practical English.'
      : '모든 JSON 텍스트 값은 미사여구 없이 아주 간결하고 실용적인 한국어로 작성하세요.';

    const prompt = `You are a concise, objective US personal finance & home-buying advisor (no fluff, concrete numbers and trade-offs only).
${langRule}

[Current Household Snapshot (USD)]
- Estimated monthly net income: $${(vault.monthlyIncome || 0).toLocaleString()}
- Monthly budget target total: $${budgetTotal.toLocaleString()}
- Latest tracked month (${latestMonthKey || 'none'}) spend total: $${latestSpendTotal.toLocaleString()}
- Liquid cash (Checking/Savings): $${totals.liquidCash.toLocaleString()}
- Liquid taxable stocks (Brokerage): $${totals.liquidBrokerage.toLocaleString()}
- Total liquid funds available for home + emergency: $${totals.liquidTotal.toLocaleString()}
- Retirement accounts (401k/Roth IRA/HSA, kept untouched): $${totals.retirementTotal.toLocaleString()}
- Assumed monthly savings: $${(shared.monthlySavings || 0).toLocaleString()}, return: ${shared.annualReturnPct || 0}%/yr, emergency reserve kept post-close: $${(shared.emergencyReserve || 0).toLocaleString()}

[Option A: ${(hp.optionA && hp.optionA.label) || 'Earlier Buy'}]
- Target: in ${optA.years} yr(s), price $${optA.price.toLocaleString()}, down ${optA.downPct}% ($${optA.downPayment.toLocaleString()}), rate ${optA.ratePct}%
- Cash needed (down + closing + reserve): $${optA.totalCashNeeded.toLocaleString()} vs projected liquid $${optA.projectedLiquid.toLocaleString()} (gap: ${optA.cashGap >= 0 ? '+' : ''}$${optA.cashGap.toLocaleString()})
- Monthly housing (P&I $${optA.monthlyPI.toLocaleString()} + PMI $${optA.monthlyPmi.toLocaleString()} + Tax/Ins/HOA $${optA.monthlyTaxInsHoa.toLocaleString()}) = $${optA.monthlyTotalHousing.toLocaleString()}/mo (${optA.incomeRatioPct !== null ? optA.incomeRatioPct + '% of net income' : 'income not set'})

[Option B: ${(hp.optionB && hp.optionB.label) || 'Later Buy'}]
- Target: in ${optB.years} yr(s), price $${optB.price.toLocaleString()}, down ${optB.downPct}% ($${optB.downPayment.toLocaleString()}), rate ${optB.ratePct}%
- Cash needed (down + closing + reserve): $${optB.totalCashNeeded.toLocaleString()} vs projected liquid $${optB.projectedLiquid.toLocaleString()} (gap: ${optB.cashGap >= 0 ? '+' : ''}$${optB.cashGap.toLocaleString()})
- Monthly housing (P&I $${optB.monthlyPI.toLocaleString()} + PMI $${optB.monthlyPmi.toLocaleString()} + Tax/Ins/HOA $${optB.monthlyTaxInsHoa.toLocaleString()}) = $${optB.monthlyTotalHousing.toLocaleString()}/mo (${optB.incomeRatioPct !== null ? optB.incomeRatioPct + '% of net income' : 'income not set'})

[Output rules — ultra-concise]
1. \`headline\`: 1–2 sentences summarizing which option is more realistic right now and the single biggest bottleneck (cash gap, DTI ratio, or stock market volatility).
2. \`optionARisk\`: 2 short bullet-style sentences covering Option A's main upside and biggest concrete risk (e.g. PMI, cash crunch, sequence-of-returns risk if down payment is in stocks for <3 yrs).
3. \`optionBRisk\`: 2 short bullet-style sentences covering Option B's main upside and biggest concrete risk (e.g. home price appreciation, rent opportunity cost, rate uncertainty).
4. \`actions\`: 3 crisp, concrete action items right now (e.g. exact monthly savings needed, cash/HYSA vs equity split for down-payment horizon, budget trim or capital-gains tax note if selling taxable brokerage).

Return strictly valid JSON only:
{
  "headline": "...",
  "optionARisk": "...",
  "optionBRisk": "...",
  "actions": ["...", "...", "..."]
}`;

    if (cfg.provider === 'openai') {
      const model = cfg.agentModel || 'gpt-4.1-mini';
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.apiKey}`
        },
        body: JSON.stringify({
          model,
          temperature: 0.25,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: 'Concise US personal finance & home-buying analyst. Return valid JSON only.' },
            { role: 'user', content: prompt }
          ]
        })
      });
      if (!res.ok) throw new Error(`OpenAI 분석 오류 (${res.status})`);
      const json = await res.json();
      const content = json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content;
      const p = parseJsonSafely(content);
      return {
        generatedAt: new Date().toISOString(),
        modelUsed: model,
        headline: String(p.headline || '').trim(),
        optionARisk: String(p.optionARisk || '').trim(),
        optionBRisk: String(p.optionBRisk || '').trim(),
        actions: Array.isArray(p.actions) ? p.actions.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 4) : []
      };
    }

    const { json, modelUsed } = await callGemini(cfg.apiKey, cfg.agentModel || 'gemini-3.8-flash', {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.25,
        responseMimeType: 'application/json'
      }
    });
    const p = parseJsonSafely(extractGeminiText(json));
    return {
      generatedAt: new Date().toISOString(),
      modelUsed,
      headline: String(p.headline || '').trim(),
      optionARisk: String(p.optionARisk || '').trim(),
      optionBRisk: String(p.optionBRisk || '').trim(),
      actions: Array.isArray(p.actions) ? p.actions.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 4) : []
    };
  }

  function buildBudgetContextText(vault, periodCtx) {
    const totals = computeAccountTotals(vault.accounts);
    const rows = (periodCtx && Array.isArray(periodCtx.rows)) ? periodCtx.rows : [];
    const lines = rows
      .filter((r) => r.actual > 0 || r.target > 0)
      .map((r) => {
        const top = Array.isArray(r.topItems) && r.topItems.length > 0
          ? ` | Top: ${r.topItems.map((it) => `${it.name} $${it.amount.toLocaleString()}`).join(', ')}`
          : '';
        return `- ${r.cat.ko} (${r.cat.id}): spent $${r.actual.toLocaleString()} (share ${r.sharePct}%, budget $${r.target.toLocaleString()})${top}`;
      })
      .join('\n');

    const accLines = (vault.accounts || [])
      .map((a) => `- ${a.name} (${a.type}, ${a.owner || '공동'}): $${(Number(a.balance) || 0).toLocaleString()}${a.note ? ` [${a.note}]` : ''}`)
      .join('\n');

    return `[Period: ${(periodCtx && periodCtx.periodLabel) || 'Current'} (${periodCtx && periodCtx.isAnnual ? 'Annual' : 'Monthly'})]
- Net income (period): $${((periodCtx && periodCtx.periodIncome) || 0).toLocaleString()} (monthly base: $${(vault.monthlyIncome || 0).toLocaleString()})
- Total spent: $${((periodCtx && periodCtx.totalActual) || 0).toLocaleString()} vs budget $${((periodCtx && periodCtx.totalBudget) || 0).toLocaleString()}
- Category breakdown:
${lines || '- (No spending logged yet)'}

[Accounts Snapshot]
- Liquid cash: $${totals.liquidCash.toLocaleString()} | Liquid taxable brokerage: $${totals.liquidBrokerage.toLocaleString()} | Retirement (401k/IRA/HSA): $${totals.retirementTotal.toLocaleString()} | Other/529: $${totals.otherTotal.toLocaleString()}
${accLines || '- (No accounts logged yet)'}`;
  }

  async function analyzeBudget(vault, periodCtx, cfg) {
    if (!cfg || !cfg.apiKey) {
      throw new Error('설정에서 AI API 키를 먼저 입력해 주세요.');
    }

    const isEn = window.HandbookI18n && window.HandbookI18n.getLang() === 'en';
    const langRule = isEn
      ? 'Write all JSON string values in ultra-concise, practical English.'
      : '모든 JSON 텍스트 값은 미사여구 없이 아주 간결하고 실용적인 한국어로 작성하세요.';

    const ctxText = buildBudgetContextText(vault, periodCtx);
    const prompt = `You are a sharp, practical US household finance & tax advisor.
${langRule}

[Household Philosophy — IMPORTANT]
- Young couple in their 30s raising a baby in the US.
- They do NOT want extreme frugality that hurts quality of life.
- Spending money to buy back time, sleep, and physical/mental energy is generally rational given their value of time.
- Focus on: (1) high-ROI spending that is reasonable to keep, (2) genuinely low-ROI leaks or easy trims that don't hurt quality of life, and (3) concrete US tax-saving opportunities they might be missing (e.g., Dependent Care FSA, 401k/Backdoor Roth, HSA, 529 state deduction, Treasury MMF state-tax exemption, Tax-Loss Harvesting, Child Tax Credit — pick ONLY what is most relevant to their actual accounts/numbers!).

${ctxText}

[Output Rules — Ultra-concise, concrete numbers]
- \`verdict\`: 1–2 short sentences giving an honest overall assessment of this period's spending.
- \`keep\`: 2 short bullet strings (spending that looks reasonable / worth keeping for time & QoL).
- \`trim\`: 2 short bullet strings (specific low-QoL-impact leaks or categories to watch, citing numbers/top items if available).
- \`taxTips\`: 2–3 short bullet strings (concrete, high-impact US tax moves tailored to a young family with baby & their logged accounts).

Return strictly valid JSON only:
{
  "verdict": "...",
  "keep": ["...", "..."],
  "trim": ["...", "..."],
  "taxTips": ["...", "..."]
}`;

    const normalize = (p, modelUsed) => ({
      generatedAt: new Date().toISOString(),
      periodLabel: (periodCtx && periodCtx.periodLabel) || '',
      modelUsed,
      verdict: String((p && p.verdict) || '').trim(),
      keep: Array.isArray(p && p.keep) ? p.keep.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 3) : [],
      trim: Array.isArray(p && p.trim) ? p.trim.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 3) : [],
      taxTips: Array.isArray(p && p.taxTips) ? p.taxTips.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 4) : []
    });

    if (cfg.provider === 'openai') {
      const model = cfg.agentModel || 'gpt-4.1-mini';
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.apiKey}`
        },
        body: JSON.stringify({
          model,
          temperature: 0.25,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: 'Concise US personal finance & tax advisor. Return valid JSON only.' },
            { role: 'user', content: prompt }
          ]
        })
      });
      if (!res.ok) throw new Error(`OpenAI 분석 오류 (${res.status})`);
      const json = await res.json();
      const content = json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content;
      return normalize(parseJsonSafely(content), model);
    }

    const { json, modelUsed } = await callGemini(cfg.apiKey, cfg.agentModel || 'gemini-3.8-flash', {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.25,
        responseMimeType: 'application/json'
      }
    });
    return normalize(parseJsonSafely(extractGeminiText(json)), modelUsed);
  }

  async function askBudgetQuestion(vault, periodCtx, question, history, cfg) {
    if (!cfg || !cfg.apiKey) {
      throw new Error('설정에서 AI API 키를 먼저 입력해 주세요.');
    }
    const q = String(question || '').trim();
    if (!q) throw new Error('질문을 입력해 주세요.');

    const isEn = window.HandbookI18n && window.HandbookI18n.getLang() === 'en';
    const langRule = isEn
      ? 'Answer in concise, practical English (max 5 short lines/bullets, concrete numbers, zero fluff).'
      : '미사여구 없이 간결하고 실용적인 한국어로 답하세요 (핵심 수치 포함, 최대 5줄 이내).';

    const ctxText = buildBudgetContextText(vault, periodCtx);
    const recentHist = Array.isArray(history)
      ? history
          .slice(0, 3)
          .reverse()
          .map((h) => `Q: ${h.q}\nA: ${h.a}`)
          .join('\n\n')
      : '';

    const prompt = `You are a concise US household finance, budget & tax advisor for a 30s couple with a baby who value time/energy over extreme frugality.
${langRule}

${ctxText}
${recentHist ? `\n[Recent Q&A]\n${recentHist}\n` : ''}
[User Question]
${q}`;

    if (cfg.provider === 'openai') {
      const model = cfg.agentModel || 'gpt-4.1-mini';
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.apiKey}`
        },
        body: JSON.stringify({
          model,
          temperature: 0.25,
          messages: [
            { role: 'system', content: 'Ultra-concise US household finance & tax advisor.' },
            { role: 'user', content: prompt }
          ]
        })
      });
      if (!res.ok) throw new Error(`OpenAI 응답 오류 (${res.status})`);
      const json = await res.json();
      const content = json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content;
      return { answer: String(content || '').trim(), modelUsed: model };
    }

    const { json, modelUsed } = await callGemini(cfg.apiKey, cfg.agentModel || 'gemini-3.8-flash', {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.25 }
    });
    return { answer: extractGeminiText(json), modelUsed };
  }

  window.VaultAI = {
    BUDGET_CATEGORIES,
    ACCOUNT_TYPES,
    computeAccountTotals,
    calcHomeOption,
    calc10YearProjection,
    parseFinancialDocument,
    analyzeHomeAndBudget,
    analyzeBudget,
    askBudgetQuestion
  };
})();
