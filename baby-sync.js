(function () {
  'use strict';

  const DEFAULT_REPO = '';
  const DATA_PATH = 'data/baby.enc.json';
  const PUBLIC_REPO_BLOCKLIST = ['parenting-handbook'];
  const CONFIG_KEY = 'joy_device_config_v1';
  const ENC_CACHE_KEY = 'joy_enc_cache_v1';

  function isBlockedPublicRepo(repo) {
    const lower = String(repo || '').trim().toLowerCase();
    return PUBLIC_REPO_BLOCKLIST.some((name) => lower === name || lower.endsWith('/' + name));
  }

  function loadDeviceConfig() {
    try {
      const raw = localStorage.getItem(CONFIG_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      const savedRepo = isBlockedPublicRepo(parsed.githubRepo) ? '' : (parsed.githubRepo || '');
      return {
        passphrase: parsed.passphrase || '',
        provider: parsed.provider || 'gemini',
        apiKey: parsed.apiKey || '',
        sttModel: parsed.sttModel || 'gemini-3.8-flash',
        agentModel: parsed.agentModel || 'gemini-3.8-flash',
        githubToken: parsed.githubToken || '',
        githubRepo: savedRepo,
        author: parsed.author || '아빠'
      };
    } catch {
      return {
        passphrase: '',
        provider: 'gemini',
        apiKey: '',
        sttModel: 'gemini-3.8-flash',
        agentModel: 'gemini-3.8-flash',
        githubToken: '',
        githubRepo: DEFAULT_REPO,
        author: '아빠'
      };
    }
  }

  function saveDeviceConfig(cfg) {
    try {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg));
    } catch {
      // ignore
    }
  }

  function clearPassphrase() {
    const cfg = loadDeviceConfig();
    cfg.passphrase = '';
    saveDeviceConfig(cfg);
  }

  function loadLocalEncCache() {
    try {
      const raw = localStorage.getItem(ENC_CACHE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveLocalEncCache(encPayload) {
    try {
      localStorage.setItem(ENC_CACHE_KEY, JSON.stringify(encPayload));
    } catch {
      // ignore
    }
  }

  function createEmptyTracker() {
    return {
      days: {},
      uploads: [],
      analysis: null
    };
  }

  function createEmptyVault() {
    return {
      updatedAt: '',
      monthlyIncome: 0,
      monthlyIncomeUpdatedAt: '',
      budgets: {
        groceries: 800,
        dining: 500,
        shopping: 400,
        housing: 2500,
        transport: 400,
        childcare_edu: 500,
        travel: 400,
        health_ins: 300,
        debt: 0,
        other: 300
      },
      budgetsUpdatedAt: '',
      autoDebtMonthly: false,
      months: {}, // 'YYYY-MM': { month, income, categories: {...}, topItems: { catId: [{name, amount}] }, updatedAt }
      yearlyTopItems: {}, // 'YYYY': { updatedAt, items: { catId: [{name, amount}] } }
      budgetAnalysis: null, // { generatedAt, periodLabel, modelUsed, verdict, keep: [], trim: [], taxTips: [] }
      accounts: [], // { id, name, type, owner, balance, asOfDate, note, updatedAt }
      deletedAccountIds: [],
      homePlan: {
        updatedAt: '',
        shared: {
          monthlySavings: 3000,
          monthlyRent: 4000,
          annualReturnPct: 7.5,
          inflationPct: 3.5,
          homeAppreciationPct: 2.5,
          emergencyReserve: 30000,
          closingCostPct: 3.0,
          sellingCostPct: 5.0,
          monthlyTaxInsHoa: 1100
        },
        optionA: {
          label: '옵션 A · 빠른 매수',
          yearsFromNow: 1,
          price: 650000,
          downPct: 10,
          ratePct: 6.5
        },
        optionB: {
          label: '옵션 B · 여유 매수',
          yearsFromNow: 3,
          price: 800000,
          downPct: 20,
          ratePct: 6.0
        },
        analysis: null
      },
      notes: [], // { id, tag, text, createdAt, updatedAt }
      deletedNoteIds: []
    };
  }

  function mergeVault(localVault, remoteVault) {
    if (!localVault && !remoteVault) return createEmptyVault();
    const def = createEmptyVault();
    const lv = localVault ? { ...def, ...localVault } : def;
    const rv = remoteVault ? { ...def, ...remoteVault } : def;

    const lIncTs = new Date(lv.monthlyIncomeUpdatedAt || 0).getTime();
    const rIncTs = new Date(rv.monthlyIncomeUpdatedAt || 0).getTime();
    const monthlyIncome = lIncTs >= rIncTs ? (lv.monthlyIncome || 0) : (rv.monthlyIncome || 0);
    const monthlyIncomeUpdatedAt = lIncTs >= rIncTs ? lv.monthlyIncomeUpdatedAt : rv.monthlyIncomeUpdatedAt;

    const lBudTs = new Date(lv.budgetsUpdatedAt || 0).getTime();
    const rBudTs = new Date(rv.budgetsUpdatedAt || 0).getTime();
    const budgets = lBudTs >= rBudTs ? { ...def.budgets, ...(lv.budgets || {}) } : { ...def.budgets, ...(rv.budgets || {}) };
    const budgetsUpdatedAt = lBudTs >= rBudTs ? lv.budgetsUpdatedAt : rv.budgetsUpdatedAt;
    const autoDebtMonthly = lBudTs >= rBudTs ? Boolean(lv.autoDebtMonthly) : Boolean(rv.autoDebtMonthly);

    // Merge months by YYYY-MM (prefer newer updatedAt)
    const months = {};
    const allMonthKeys = new Set([
      ...Object.keys((rv.months && typeof rv.months === 'object') ? rv.months : {}),
      ...Object.keys((lv.months && typeof lv.months === 'object') ? lv.months : {})
    ]);
    for (const mk of allMonthKeys) {
      const lm = lv.months && lv.months[mk];
      const rm = rv.months && rv.months[mk];
      if (lm && !rm) months[mk] = lm;
      else if (!lm && rm) months[mk] = rm;
      else if (lm && rm) {
        const lTs = new Date(lm.updatedAt || 0).getTime();
        const rTs = new Date(rm.updatedAt || 0).getTime();
        months[mk] = lTs >= rTs ? lm : rm;
      }
    }

    // Merge yearlyTopItems by YYYY (prefer newer updatedAt)
    const yearlyTopItems = {};
    const allYearKeys = new Set([
      ...Object.keys((rv.yearlyTopItems && typeof rv.yearlyTopItems === 'object') ? rv.yearlyTopItems : {}),
      ...Object.keys((lv.yearlyTopItems && typeof lv.yearlyTopItems === 'object') ? lv.yearlyTopItems : {})
    ]);
    for (const yk of allYearKeys) {
      const ly = lv.yearlyTopItems && lv.yearlyTopItems[yk];
      const ry = rv.yearlyTopItems && rv.yearlyTopItems[yk];
      if (ly && !ry) yearlyTopItems[yk] = ly;
      else if (!ly && ry) yearlyTopItems[yk] = ry;
      else if (ly && ry) {
        const lTs = new Date(ly.updatedAt || 0).getTime();
        const rTs = new Date(ry.updatedAt || 0).getTime();
        yearlyTopItems[yk] = lTs >= rTs ? ly : ry;
      }
    }

    const lBaTs = lv.budgetAnalysis ? new Date(lv.budgetAnalysis.generatedAt || 0).getTime() : 0;
    const rBaTs = rv.budgetAnalysis ? new Date(rv.budgetAnalysis.generatedAt || 0).getTime() : 0;
    const budgetAnalysis = (lBaTs >= rBaTs ? lv.budgetAnalysis : rv.budgetAnalysis) || null;

    // Merge accounts with tombstones
    const delAcc = new Set([
      ...(Array.isArray(lv.deletedAccountIds) ? lv.deletedAccountIds : []),
      ...(Array.isArray(rv.deletedAccountIds) ? rv.deletedAccountIds : [])
    ]);
    const accMap = new Map();
    for (const acc of [...(Array.isArray(rv.accounts) ? rv.accounts : []), ...(Array.isArray(lv.accounts) ? lv.accounts : [])]) {
      if (!acc || !acc.id || delAcc.has(acc.id)) continue;
      const prev = accMap.get(acc.id);
      if (!prev || new Date(acc.updatedAt || 0).getTime() >= new Date(prev.updatedAt || 0).getTime()) {
        accMap.set(acc.id, acc);
      }
    }
    const accounts = Array.from(accMap.values());

    // Merge homePlan
    const lHp = lv.homePlan || def.homePlan;
    const rHp = rv.homePlan || def.homePlan;
    const lHpTs = new Date(lHp.updatedAt || 0).getTime();
    const rHpTs = new Date(rHp.updatedAt || 0).getTime();
    const hpBase = lHpTs >= rHpTs ? lHp : rHp;
    const lAnTs = lHp.analysis ? new Date(lHp.analysis.generatedAt || 0).getTime() : 0;
    const rAnTs = rHp.analysis ? new Date(rHp.analysis.generatedAt || 0).getTime() : 0;
    const homeAnalysis = lAnTs >= rAnTs ? lHp.analysis : rHp.analysis;
    const homePlan = {
      updatedAt: hpBase.updatedAt || '',
      shared: { ...def.homePlan.shared, ...(hpBase.shared || {}) },
      optionA: { ...def.homePlan.optionA, ...(hpBase.optionA || {}) },
      optionB: { ...def.homePlan.optionB, ...(hpBase.optionB || {}) },
      analysis: homeAnalysis || null
    };

    // Merge vault notes with tombstones
    const delNotes = new Set([
      ...(Array.isArray(lv.deletedNoteIds) ? lv.deletedNoteIds : []),
      ...(Array.isArray(rv.deletedNoteIds) ? rv.deletedNoteIds : [])
    ]);
    const vNoteMap = new Map();
    for (const n of [...(Array.isArray(rv.notes) ? rv.notes : []), ...(Array.isArray(lv.notes) ? lv.notes : [])]) {
      if (!n || !n.id || delNotes.has(n.id)) continue;
      const prev = vNoteMap.get(n.id);
      if (!prev || new Date(n.updatedAt || n.createdAt || 0).getTime() >= new Date(prev.updatedAt || prev.createdAt || 0).getTime()) {
        vNoteMap.set(n.id, n);
      }
    }
    const notes = Array.from(vNoteMap.values()).sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );

    const lTs = new Date(lv.updatedAt || 0).getTime();
    const rTs = new Date(rv.updatedAt || 0).getTime();

    return {
      updatedAt: new Date(Math.max(lTs, rTs, 0) || Date.now()).toISOString(),
      monthlyIncome,
      monthlyIncomeUpdatedAt,
      budgets,
      budgetsUpdatedAt,
      autoDebtMonthly,
      months,
      yearlyTopItems,
      budgetAnalysis,
      accounts,
      deletedAccountIds: Array.from(delAcc),
      homePlan,
      notes,
      deletedNoteIds: Array.from(delNotes)
    };
  }

  function mergeTracker(localTracker, remoteTracker) {
    if (!localTracker && !remoteTracker) return createEmptyTracker();
    const lt = localTracker || createEmptyTracker();
    const rt = remoteTracker || createEmptyTracker();

    const days = {};
    const allDates = new Set([
      ...Object.keys((rt.days && typeof rt.days === 'object') ? rt.days : {}),
      ...Object.keys((lt.days && typeof lt.days === 'object') ? lt.days : {})
    ]);

    for (const date of allDates) {
      const ld = lt.days && lt.days[date];
      const rd = rt.days && rt.days[date];
      if (ld && !rd) {
        days[date] = ld;
      } else if (!ld && rd) {
        days[date] = rd;
      } else if (ld && rd) {
        // Prefer complete day over partial day; otherwise prefer newer updatedAt
        if (!ld.isPartial && rd.isPartial) {
          days[date] = ld;
        } else if (ld.isPartial && !rd.isPartial) {
          days[date] = rd;
        } else {
          const lTs = new Date(ld.updatedAt || 0).getTime();
          const rTs = new Date(rd.updatedAt || 0).getTime();
          days[date] = lTs >= rTs ? ld : rd;
        }
      }
    }

    const uploadMap = new Map();
    for (const u of [...(Array.isArray(rt.uploads) ? rt.uploads : []), ...(Array.isArray(lt.uploads) ? lt.uploads : [])]) {
      if (!u) continue;
      const key = u.rangeStart && u.rangeEnd ? `${u.rangeStart}_${u.rangeEnd}` : u.id;
      if (!key) continue;
      const prev = uploadMap.get(key);
      if (!prev || new Date(u.uploadedAt || 0).getTime() >= new Date(prev.uploadedAt || 0).getTime()) {
        uploadMap.set(key, u);
      }
    }
    const uploads = Array.from(uploadMap.values()).sort(
      (a, b) => new Date(b.uploadedAt || 0).getTime() - new Date(a.uploadedAt || 0).getTime()
    );

    const lAnTs = lt.analysis ? new Date(lt.analysis.generatedAt || 0).getTime() : 0;
    const rAnTs = rt.analysis ? new Date(rt.analysis.generatedAt || 0).getTime() : 0;
    const analysis = lAnTs >= rAnTs ? lt.analysis : rt.analysis;

    return {
      days,
      uploads,
      analysis: analysis || null
    };
  }

  function createEmptyJoyData(babyBasics) {
    return {
      version: 1,
      updatedAt: new Date().toISOString(),
      baby: {
        name: (babyBasics && babyBasics.name) || '우리 아기',
        birthDate: (babyBasics && babyBasics.birthDate) || '',
        feedingType: (babyBasics && babyBasics.feedingType) || '',
        basics: (babyBasics && babyBasics.basics) || ''
      },
      notes: [],
      deletedIds: [],
      synthesis: null,
      tracker: createEmptyTracker(),
      vault: createEmptyVault()
    };
  }

  function mergeJoyData(localData, remoteData) {
    if (!remoteData) return localData;
    if (!localData) return remoteData;

    const deletedSet = new Set([
      ...(Array.isArray(localData.deletedIds) ? localData.deletedIds : []),
      ...(Array.isArray(remoteData.deletedIds) ? remoteData.deletedIds : [])
    ]);

    const noteMap = new Map();
    const allNotes = [
      ...(Array.isArray(remoteData.notes) ? remoteData.notes : []),
      ...(Array.isArray(localData.notes) ? localData.notes : [])
    ];

    for (const note of allNotes) {
      if (!note || !note.id || deletedSet.has(note.id)) continue;
      const existing = noteMap.get(note.id);
      if (!existing) {
        noteMap.set(note.id, note);
      } else {
        const existingTs = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
        const incomingTs = new Date(note.updatedAt || note.createdAt || 0).getTime();
        const winner = incomingTs >= existingTs ? note : existing;
        const other = winner === note ? existing : note;
        const winnerTs = Math.max(existingTs, incomingTs);

        // Preserve newer feedback unless the winning note text was edited after that feedback was created
        const winFb = winner.feedback || null;
        const othFb = other.feedback || null;
        const winFbTs = winFb ? new Date(winFb.generatedAt || 0).getTime() : 0;
        const othFbTs = othFb ? new Date(othFb.generatedAt || 0).getTime() : 0;

        let mergedFb = winFb;
        if (othFb && othFbTs > winFbTs && othFbTs >= winnerTs) {
          mergedFb = othFb;
        }
        noteMap.set(note.id, mergedFb ? { ...winner, feedback: mergedFb } : winner);
      }
    }

    const mergedNotes = Array.from(noteMap.values()).sort((a, b) => {
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });

    const localTs = new Date(localData.updatedAt || 0).getTime();
    const remoteTs = new Date(remoteData.updatedAt || 0).getTime();
    const newer = localTs >= remoteTs ? localData : remoteData;

    const localSynTs = localData.synthesis ? new Date(localData.synthesis.generatedAt || 0).getTime() : 0;
    const remoteSynTs = remoteData.synthesis ? new Date(remoteData.synthesis.generatedAt || 0).getTime() : 0;
    const latestSynthesis = localSynTs >= remoteSynTs ? localData.synthesis : remoteData.synthesis;

    return {
      version: 1,
      updatedAt: new Date().toISOString(),
      baby: newer.baby || localData.baby || remoteData.baby,
      notes: mergedNotes,
      deletedIds: Array.from(deletedSet),
      synthesis: latestSynthesis || null,
      tracker: mergeTracker(localData.tracker, remoteData.tracker),
      vault: mergeVault(localData.vault, remoteData.vault)
    };
  }

  function decodeGithubBase64(b64) {
    const clean = String(b64 || '').replace(/\s+/g, '');
    const bytes = window.JoyCrypto.fromBase64(clean);
    return new TextDecoder().decode(bytes);
  }

  function encodeGithubBase64(str) {
    const bytes = new TextEncoder().encode(str);
    return window.JoyCrypto.toBase64(bytes);
  }

  async function fetchRemoteEncrypted(cfg) {
    const repo = (cfg && cfg.githubRepo) || DEFAULT_REPO;
    const token = cfg && cfg.githubToken;

    // 1) If GitHub token and private repo are configured, read directly via GitHub API
    if (token && repo && !isBlockedPublicRepo(repo)) {
      const url = `https://api.github.com/repos/${repo}/contents/${DATA_PATH}`;
      try {
        const res = await fetch(url, {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json'
          },
          cache: 'no-store'
        });

        if (res.ok) {
          const json = await res.json();
          const decoded = decodeGithubBase64(json.content);
          const payload = JSON.parse(decoded);
          saveLocalEncCache(payload);
          return {
            exists: true,
            payload,
            sha: json.sha,
            source: 'github-api'
          };
        }

        const cachedOnErr = loadLocalEncCache();
        if (cachedOnErr) {
          return {
            exists: true,
            payload: cachedOnErr,
            sha: null,
            source: 'local-cache',
            remoteWarning: `원격 저장소(${repo}) 접근 실패 (${res.status}) — 로컬 캐시로 열었습니다. 설정에서 비공개 저장소와 GitHub 토큰을 확인해 주세요.`
          };
        }

        if (res.status === 404) {
          return { exists: false, payload: null, sha: null, source: 'github-api', remoteStatus: 404 };
        }
        const errText = await res.text().catch(() => '');
        throw new Error(`GitHub 불러오기 실패 (${res.status}): ${errText.slice(0, 120)}`);
      } catch (err) {
        const cachedOnCatch = loadLocalEncCache();
        if (cachedOnCatch) {
          return {
            exists: true,
            payload: cachedOnCatch,
            sha: null,
            source: 'local-cache',
            remoteWarning: err.message
          };
        }
        throw err;
      }
    }

    // 2) No GitHub token/repo: fallback only to this device's local encrypted cache
    const cached = loadLocalEncCache();
    if (cached) {
      return { exists: true, payload: cached, sha: null, source: 'local-cache' };
    }
    return { exists: false, payload: null, sha: null, source: 'none' };
  }

  async function pushEncryptedToGithub(data, passphrase, cfg, attempt = 0) {
    const repo = (cfg && cfg.githubRepo) || DEFAULT_REPO;
    const token = cfg && cfg.githubToken;

    if (repo && isBlockedPublicRepo(repo)) {
      throw new Error('보안 보호: 퍼블릭 저장소에는 개인 데이터를 저장할 수 없습니다. 설정에서 비공개 저장소(예: owner/private-repo)를 입력해 주세요.');
    }

    let finalData = { ...data, updatedAt: new Date().toISOString() };
    let encPayload = await window.JoyCrypto.encryptJson(finalData, passphrase);
    saveLocalEncCache(encPayload);

    if (!token || !repo) {
      return { synced: false, data: finalData, reason: 'no-token-or-repo' };
    }

    const url = `https://api.github.com/repos/${repo}/contents/${DATA_PATH}`;

    // Check current remote version to get SHA and safely merge concurrent edits
    const getRes = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json'
      },
      cache: 'no-store'
    });

    let sha = undefined;
    if (getRes.ok) {
      const remoteMeta = await getRes.json();
      sha = remoteMeta.sha;
      try {
        const remoteEnc = JSON.parse(decodeGithubBase64(remoteMeta.content));
        const remoteDec = await window.JoyCrypto.decryptJson(remoteEnc, passphrase);
        finalData = mergeJoyData(finalData, remoteDec);
        encPayload = await window.JoyCrypto.encryptJson(finalData, passphrase);
        saveLocalEncCache(encPayload);
      } catch {
        // If passphrase changed intentionally, overwrite with new encrypted payload
      }
    } else if (getRes.status !== 404) {
      const errText = await getRes.text().catch(() => '');
      throw new Error(`GitHub 상태 확인 실패 (${getRes.status}): ${errText.slice(0, 120)}`);
    }

    const contentStr = JSON.stringify(encPayload, null, 2) + '\n';
    const putBody = {
      message: `Update encrypted handbook data (${new Date().toISOString().slice(0, 16)})`,
      content: encodeGithubBase64(contentStr)
    };
    if (sha) putBody.sha = sha;

    const putRes = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(putBody)
    });

    if (putRes.status === 409 && attempt < 2) {
      return pushEncryptedToGithub(finalData, passphrase, cfg, attempt + 1);
    }

    if (!putRes.ok) {
      const errText = await putRes.text().catch(() => '');
      throw new Error(`GitHub 저장 실패 (${putRes.status}): ${errText.slice(0, 140)}`);
    }

    return { synced: true, data: finalData };
  }

  function downloadBackupJson(data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `baby-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  window.JoySync = {
    DEFAULT_REPO,
    DATA_PATH,
    loadDeviceConfig,
    saveDeviceConfig,
    clearPassphrase,
    loadLocalEncCache,
    saveLocalEncCache,
    createEmptyJoyData,
    createEmptyTracker,
    createEmptyVault,
    mergeTracker,
    mergeVault,
    mergeJoyData,
    fetchRemoteEncrypted,
    pushEncryptedToGithub,
    downloadBackupJson
  };
})();
