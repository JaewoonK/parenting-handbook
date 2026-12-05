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
      tracker: createEmptyTracker()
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
      tracker: mergeTracker(localData.tracker, remoteData.tracker)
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
    mergeTracker,
    mergeJoyData,
    fetchRemoteEncrypted,
    pushEncryptedToGithub,
    downloadBackupJson
  };
})();
