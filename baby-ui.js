(function () {
  'use strict';

  const els = {};
  let joyState = {
    unlocked: false,
    loading: false,
    remoteExists: null,
    data: null, // decrypted Joy object
    config: window.JoySync.loadDeviceConfig(),
    lockedMode: 'unlock', // 'unlock' | 'setup' | 'pair'
    activeTab: 'guide', // 'guide' | 'pattern' | 'notes'
    showSettings: false,
    notesQuery: '',
    notesLimit: 10,
    editingNoteId: null,
    draftText: '',
    draftSource: 'text',
    recording: false,
    recordingTarget: 'note', // 'note' | 'ask'
    recordingSec: 0,
    recorderHandle: null,
    transcribing: false,
    synthesizing: false,
    saving: false,
    askDraft: '',
    askUseSearch: true,
    asking: false,
    askResult: null,
    askError: '',
    availableModels: [],
    statusError: '',
    lastAutoSyncAt: 0,
    feedbackLoadingIds: new Set(),
    feedbackErrors: {},
    feedbackAttemptedIds: new Set(),
    backfillRunning: false,
    pdfUploading: false,
    pdfAnalyzing: false,
    pdfError: ''
  };

  let hooks = {
    onStateChange: () => {},
    onJumpTopic: () => {},
    showToast: () => {},
    copyText: () => {}
  };

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDuration(sec) {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  function formatDateTime(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return isoStr;
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${mm}/${dd} ${hh}:${min}`;
  }

  function tr(key, vars) {
    return window.HandbookI18n ? window.HandbookI18n.t(key, vars) : key;
  }

  function findTopicTitle(topicKey) {
    if (!topicKey || !topicKey.includes('/')) return null;
    const [stageId, topicId] = topicKey.split('/');
    const stages = window.HandbookI18n ? window.HandbookI18n.getStages() : (window.PARENTING_STAGES || []);
    const stage = stages.find((s) => s.id === stageId);
    if (!stage) return null;
    const topic = stage.topics.find((t) => t.id === topicId);
    if (!topic) return null;
    return { stageId, topicId, label: `${stage.shortLabel} · ${topic.title}` };
  }

  function getBabyName() {
    const fallback = window.HandbookI18n && window.HandbookI18n.getLang() === 'en' ? 'My Baby' : '우리 아기';
    return (joyState.data && joyState.data.baby && joyState.data.baby.name) || fallback;
  }

  function getCurrentStageId() {
    if (!joyState.unlocked || !joyState.data || !joyState.data.baby || !joyState.data.baby.birthDate) {
      return null;
    }
    const age = window.JoyAI.calcBabyAge(joyState.data.baby.birthDate);
    if (!age || age.days < 0) return '0-1m';
    if (age.days < 30) return '0-1m';
    if (age.days < 120) return '1-3m';
    if (age.days < 210) return '4-6m';
    return '7-12m';
  }

  function getHomeSummary() {
    if (!joyState.unlocked || !joyState.data) {
      return { unlocked: false, stageId: null };
    }
    const baby = joyState.data.baby || {};
    const age = window.JoyAI.calcBabyAge(baby.birthDate);
    const syn = joyState.data.synthesis;
    const firstUpcoming = syn && Array.isArray(syn.upcoming) && syn.upcoming[0] ? syn.upcoming[0] : null;
    return {
      unlocked: true,
      name: getBabyName(),
      ageLabel: age ? age.label : '',
      days: age ? age.days : null,
      stageId: getCurrentStageId(),
      nextUpcoming: firstUpcoming ? `${firstUpcoming.timing ? firstUpcoming.timing + ' · ' : ''}${firstUpcoming.title}` : ''
    };
  }

  function getSidebarBadge() {
    if (!joyState.unlocked || !joyState.data) {
      return { title: tr('babyNavLockedTitle'), sub: tr('babyNavLockedSub'), unlocked: false };
    }
    const name = getBabyName();
    const age = window.JoyAI.calcBabyAge(joyState.data.baby && joyState.data.baby.birthDate);
    const isEn = window.HandbookI18n && window.HandbookI18n.getLang() === 'en';
    return {
      title: `${name}${tr('babyNavUnlockedSuffix')}`,
      sub: age ? (age.days >= 0 ? (isEn ? `D+${age.days}` : `D+${age.days}`) : `D${age.days}`) : (isEn ? 'Open' : '열림'),
      unlocked: true
    };
  }

  function getTopicNote(stageId, topicId) {
    if (!joyState.unlocked || !joyState.data || !joyState.data.synthesis) return null;
    const map = joyState.data.synthesis.topicNotes;
    if (!map || typeof map !== 'object') return null;
    const key = `${stageId}/${topicId}`;
    return map[key] || null;
  }

  function needsSynthesisUpdate() {
    if (!joyState.data) return null;
    const notes = joyState.data.notes || [];
    const syn = joyState.data.synthesis;
    if (!syn) {
      return notes.length > 0
        ? `기록 ${notes.length}건이 있습니다. 첫 맞춤 정리를 만들어 보세요.`
        : '아기 월령에 맞춰 첫 맞춤 가이드를 생성해 보세요.';
    }
    const synTs = new Date(syn.generatedAt || 0).getTime();
    const changedNotes = notes.filter((n) => new Date(n.updatedAt || n.createdAt || 0).getTime() > synTs);
    if (changedNotes.length > 0) {
      return `마지막 정리 이후 새·수정 기록 ${changedNotes.length}건이 있습니다.`;
    }
    const daysSince = Math.floor((Date.now() - synTs) / 86400000);
    if (daysSince >= 7) {
      return `마지막 정리 후 ${daysSince}일이 지났습니다. 이번 주 맞춤 내용을 업데이트할 시기입니다.`;
    }
    return null;
  }

  async function init(options) {
    hooks = { ...hooks, ...(options || {}) };
    joyState.config = window.JoySync.loadDeviceConfig();

    // Try silent auto-unlock if passphrase is saved on this device
    try {
      const remote = await window.JoySync.fetchRemoteEncrypted(joyState.config);
      joyState.remoteExists = remote.exists;
      if (!remote.exists) {
        joyState.lockedMode = 'setup';
      }
      if (remote.exists && joyState.config.passphrase) {
        const decrypted = await window.JoyCrypto.decryptJson(remote.payload, joyState.config.passphrase);
        joyState.data = decrypted;
        joyState.unlocked = true;
        joyState.lastAutoSyncAt = Date.now();
        if (remote.remoteWarning) {
          joyState.statusError = remote.remoteWarning;
        }
        hooks.onStateChange();
        backfillEligibleFeedback();
      }
    } catch {
      // Wait for manual unlock
    }

    // Silent background refresh when returning to an already-open tab on any device
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      if (!joyState.unlocked || !joyState.config.githubToken || !joyState.config.githubRepo) return;
      if (joyState.saving || joyState.synthesizing || joyState.asking || joyState.recording || joyState.editingNoteId || joyState.showSettings || joyState.draftText.trim() || joyState.askDraft.trim() || joyState.feedbackLoadingIds.size > 0 || joyState.pdfUploading || joyState.pdfAnalyzing) return;
      if (Date.now() - joyState.lastAutoSyncAt < 30000) return;
      silentRefreshFromRemote();
    });
  }

  async function silentRefreshFromRemote() {
    joyState.lastAutoSyncAt = Date.now();
    try {
      const remote = await window.JoySync.fetchRemoteEncrypted(joyState.config);
      if (remote.exists && remote.payload && remote.source === 'github-api') {
        const decrypted = await window.JoyCrypto.decryptJson(remote.payload, joyState.config.passphrase);
        const curTs = new Date((joyState.data && joyState.data.updatedAt) || 0).getTime();
        const remTs = new Date(decrypted.updatedAt || 0).getTime();
        if (remTs > curTs) {
          joyState.data = window.JoySync.mergeJoyData(joyState.data, decrypted);
          hooks.onStateChange();
          rerenderIfActive();
          backfillEligibleFeedback();
        }
      }
    } catch {
      // Silent background refresh ignores transient network errors
    }
  }

  async function unlockWithPassphrase(passphrase, optionalToken, optionalRepo) {
    joyState.statusError = '';
    joyState.loading = true;
    rerenderIfActive();
    try {
      let cfgChanged = false;
      if (optionalToken && optionalToken.trim()) {
        joyState.config.githubToken = optionalToken.trim();
        cfgChanged = true;
      }
      if (optionalRepo && optionalRepo.trim()) {
        joyState.config.githubRepo = optionalRepo.trim();
        cfgChanged = true;
      }
      if (cfgChanged) {
        window.JoySync.saveDeviceConfig(joyState.config);
      }
      const remote = await window.JoySync.fetchRemoteEncrypted(joyState.config);
      joyState.remoteExists = remote.exists;
      if (!remote.exists || !remote.payload) {
        throw new Error(
          '저장된 데이터를 찾지 못했습니다. 비공개 저장소와 GitHub 토큰을 함께 입력하시거나, 처음이라면 "처음 시작하기"를 선택해 주세요.'
        );
      }
      const decrypted = await window.JoyCrypto.decryptJson(remote.payload, passphrase);
      joyState.config.passphrase = passphrase;
      window.JoySync.saveDeviceConfig(joyState.config);
      joyState.data = decrypted;
      joyState.unlocked = true;
      joyState.loading = false;
      if (remote.remoteWarning) {
        joyState.statusError = remote.remoteWarning;
      }
      hooks.onStateChange();
      rerenderIfActive();
      hooks.showToast('맞춤 공간을 열었습니다');
      backfillEligibleFeedback();
    } catch (err) {
      joyState.loading = false;
      joyState.statusError = err.message || '잠금 해제에 실패했습니다.';
      rerenderIfActive();
    }
  }

  async function refreshFromRemote() {
    if (!joyState.unlocked || !joyState.config.passphrase) return;
    joyState.statusError = '';
    joyState.loading = true;
    rerenderIfActive();
    try {
      const remote = await window.JoySync.fetchRemoteEncrypted(joyState.config);
      if (remote.exists && remote.payload) {
        const decrypted = await window.JoyCrypto.decryptJson(remote.payload, joyState.config.passphrase);
        joyState.data = window.JoySync.mergeJoyData(joyState.data, decrypted);
        hooks.showToast('최신 기록을 불러왔습니다');
      } else {
        hooks.showToast('원격 저장소에 아직 파일이 없습니다');
      }
    } catch (err) {
      joyState.statusError = err.message || '새로고침 실패';
    } finally {
      joyState.loading = false;
      hooks.onStateChange();
      rerenderIfActive();
      backfillEligibleFeedback();
    }
  }

  async function syncQuietly() {
    if (!joyState.unlocked || !joyState.data || !joyState.config.passphrase) return;
    try {
      const result = await window.JoySync.pushEncryptedToGithub(
        joyState.data,
        joyState.config.passphrase,
        joyState.config
      );
      joyState.data = result.data;
      joyState.remoteExists = true;
      hooks.onStateChange();
      rerenderIfActive();
    } catch {
      // Local cache is already updated inside pushEncryptedToGithub; keep UI calm
    }
  }

  async function generateFeedbackForNote(noteId, opts = {}) {
    if (!joyState.unlocked || !joyState.data || !joyState.config.apiKey) return false;
    const notes = Array.isArray(joyState.data.notes) ? joyState.data.notes : [];
    const target = notes.find((n) => n && n.id === noteId);
    if (!target || !String(target.text || '').trim()) return false;
    if (joyState.feedbackLoadingIds.has(noteId)) return false;

    const snapshotText = target.text;
    joyState.feedbackLoadingIds.add(noteId);
    joyState.feedbackAttemptedIds.add(noteId);
    delete joyState.feedbackErrors[noteId];
    rerenderIfActive();

    try {
      const { feedback } = await window.JoyAI.generateNoteFeedback(target, joyState.data, joyState.config);
      if (!joyState.unlocked || !joyState.data) return false;
      let attached = false;
      joyState.data.notes = (joyState.data.notes || []).map((n) => {
        if (n.id === noteId && n.text === snapshotText) {
          attached = true;
          return { ...n, feedback };
        }
        return n;
      });
      joyState.feedbackLoadingIds.delete(noteId);
      rerenderIfActive();
      if (attached && !opts.skipPersist) {
        await syncQuietly();
      }
      return attached;
    } catch (err) {
      joyState.feedbackLoadingIds.delete(noteId);
      joyState.feedbackErrors[noteId] = (err && err.message) || '피드백 생성 실패';
      rerenderIfActive();
      return false;
    }
  }

  async function backfillEligibleFeedback() {
    if (joyState.backfillRunning) return;
    if (!joyState.unlocked || !joyState.data || !joyState.config.apiKey) return;
    const notes = Array.isArray(joyState.data.notes) ? joyState.data.notes : [];
    const queue = notes.filter(
      (n) =>
        window.JoyAI.isFeedbackEligible(n) &&
        !n.feedback &&
        !joyState.feedbackAttemptedIds.has(n.id) &&
        !joyState.feedbackLoadingIds.has(n.id)
    );
    if (queue.length === 0) return;

    joyState.backfillRunning = true;
    let updatedAny = false;
    try {
      for (const note of queue) {
        if (!joyState.unlocked || !joyState.data) break;
        const ok = await generateFeedbackForNote(note.id, { skipPersist: true });
        if (ok) updatedAny = true;
      }
      if (updatedAny && joyState.unlocked && joyState.data) {
        await syncQuietly();
      }
    } finally {
      joyState.backfillRunning = false;
    }
  }

  async function runTrackerAnalysis() {
    if (!joyState.unlocked || !joyState.data) return;
    if (!joyState.config.apiKey) {
      joyState.showSettings = true;
      joyState.statusError = '패턴 분석을 실행하려면 설정에서 AI API 키를 먼저 입력해 주세요.';
      rerenderIfActive();
      return;
    }
    joyState.pdfAnalyzing = true;
    joyState.pdfError = '';
    rerenderIfActive();
    try {
      const { analysis } = await window.JoyAI.analyzeTrackerPatterns(joyState.data, joyState.config);
      if (!joyState.data.tracker) {
        joyState.data.tracker = window.JoySync.createEmptyTracker();
      }
      joyState.data.tracker.analysis = analysis;
      await persistData('패턴 분석을 업데이트했습니다');
    } catch (err) {
      joyState.pdfError = (err && err.message) || '패턴 분석에 실패했습니다.';
    } finally {
      joyState.pdfAnalyzing = false;
      rerenderIfActive();
    }
  }

  async function handlePdfUpload(file) {
    if (!file || !joyState.unlocked || !joyState.data) return;
    if (!joyState.config.apiKey) {
      joyState.showSettings = true;
      joyState.statusError = 'PDF 분석을 사용하려면 설정에서 Gemini AI API 키를 먼저 입력해 주세요.';
      rerenderIfActive();
      return;
    }

    joyState.pdfUploading = true;
    joyState.pdfAnalyzing = false;
    joyState.pdfError = '';
    rerenderIfActive();

    try {
      const parsed = await window.JoyAI.parseBabyTrackerPdf(file, joyState.config);
      const rangeKey = `${parsed.rangeStart}_${parsed.rangeEnd}`;
      const incomingTracker = {
        days: {},
        uploads: [
          {
            id: `u_${rangeKey}`,
            fileName: `tracker_${rangeKey}.pdf`,
            rangeStart: parsed.rangeStart,
            rangeEnd: parsed.rangeEnd,
            dayCount: parsed.days.length,
            uploadedAt: new Date().toISOString()
          }
        ],
        analysis: null
      };
      for (const d of parsed.days) {
        incomingTracker.days[d.date] = d;
      }

      joyState.data.tracker = window.JoySync.mergeTracker(incomingTracker, joyState.data.tracker);
      joyState.pdfUploading = false;
      joyState.pdfAnalyzing = true;
      rerenderIfActive();

      try {
        const { analysis } = await window.JoyAI.analyzeTrackerPatterns(joyState.data, joyState.config);
        joyState.data.tracker.analysis = analysis;
      } catch (anErr) {
        joyState.pdfError = `PDF 데이터(${parsed.days.length}일)는 저장했지만 AI 분석에 실패했습니다: ${(anErr && anErr.message) || ''}`;
      }

      await persistData(`${parsed.days.length}일 기록을 반영했습니다 (${parsed.rangeStart.slice(5)} ~ ${parsed.rangeEnd.slice(5)})`);
    } catch (err) {
      joyState.pdfError = (err && err.message) || 'PDF 읽기에 실패했습니다.';
    } finally {
      joyState.pdfUploading = false;
      joyState.pdfAnalyzing = false;
      rerenderIfActive();
    }
  }

  async function persistData(toastMsg) {
    joyState.saving = true;
    joyState.statusError = '';
    rerenderIfActive();
    try {
      const result = await window.JoySync.pushEncryptedToGithub(
        joyState.data,
        joyState.config.passphrase,
        joyState.config
      );
      joyState.data = result.data;
      joyState.remoteExists = true;
      hooks.onStateChange();
      if (toastMsg) {
        hooks.showToast(result.synced ? `${toastMsg} (암호화 동기화 완료)` : `${toastMsg} (이 기기에 저장됨)`);
      }
    } catch (err) {
      joyState.statusError = err.message || '저장 중 오류가 발생했습니다.';
    } finally {
      joyState.saving = false;
      rerenderIfActive();
    }
  }

  async function runSynthesis() {
    if (!joyState.unlocked || !joyState.data) return;
    if (!joyState.config.apiKey) {
      joyState.showSettings = true;
      joyState.statusError = '맞춤 정리를 실행하려면 설정에서 AI API 키를 먼저 입력해 주세요.';
      rerenderIfActive();
      return;
    }

    joyState.synthesizing = true;
    joyState.statusError = '';
    rerenderIfActive();

    try {
      const { synthesis, usage } = await window.JoyAI.synthesizeJoyGuide(
        joyState.data,
        window.HandbookI18n ? window.HandbookI18n.getStages() : (window.PARENTING_STAGES || []),
        joyState.config
      );
      joyState.data.synthesis = synthesis;
      await persistData();
      const tokenNote = usage ? ` (토큰 ${usage.inputTokens + usage.outputTokens})` : '';
      hooks.showToast(`맞춤 정리를 업데이트했습니다${tokenNote}`);
    } catch (err) {
      joyState.statusError = err.message || '맞춤 정리 생성에 실패했습니다.';
    } finally {
      joyState.synthesizing = false;
      hooks.onStateChange();
      rerenderIfActive();
    }
  }

  function formatAnswerHtml(rawText) {
    const lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');
    const html = [];
    let inList = false;

    const inlineFormat = (s) =>
      escapeHtml(s).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        if (inList) {
          html.push('</ul>');
          inList = false;
        }
        continue;
      }
      const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
      if (bulletMatch) {
        if (!inList) {
          html.push('<ul class="guide-list joy-ask-list">');
          inList = true;
        }
        html.push(`<li>${inlineFormat(bulletMatch[1])}</li>`);
      } else {
        if (inList) {
          html.push('</ul>');
          inList = false;
        }
        html.push(`<p class="joy-ask-p">${inlineFormat(line)}</p>`);
      }
    }
    if (inList) html.push('</ul>');
    return html.join('');
  }

  async function runAskQuestion() {
    if (!joyState.unlocked || !joyState.data) return;
    const q = joyState.askDraft.trim();
    if (!q) {
      hooks.showToast('질문을 먼저 입력하거나 말씀해 주세요');
      return;
    }
    if (!joyState.config.apiKey) {
      joyState.showSettings = true;
      joyState.statusError = 'AI 질문을 사용하려면 설정에서 AI API 키를 먼저 입력해 주세요.';
      rerenderIfActive();
      return;
    }

    joyState.asking = true;
    joyState.askError = '';
    rerenderIfActive();

    try {
      const res = await window.JoyAI.askBabyQuestion(q, joyState.data, joyState.config, {
        useSearch: joyState.askUseSearch
      });
      joyState.askResult = {
        question: q,
        ...res
      };
    } catch (err) {
      joyState.askError = err.message || '답변을 가져오지 못했습니다.';
    } finally {
      joyState.asking = false;
      rerenderIfActive();
    }
  }

  async function toggleVoiceRecording(target = 'note') {
    if (!joyState.config.apiKey) {
      joyState.showSettings = true;
      joyState.statusError = '음성 받아쓰기를 사용하려면 설정에서 AI API 키를 먼저 입력해 주세요.';
      rerenderIfActive();
      return;
    }

    if (joyState.recording && joyState.recorderHandle) {
      // Stop and transcribe
      const activeTarget = joyState.recordingTarget || 'note';
      const handle = joyState.recorderHandle;
      joyState.recording = false;
      joyState.recorderHandle = null;
      joyState.transcribing = true;
      joyState.statusError = '';
      joyState.askError = '';
      rerenderIfActive();

      try {
        const { blob, mimeType } = await handle.stop();
        if (!blob || blob.size < 200) {
          throw new Error('녹음된 음성이 너무 짧습니다.');
        }
        const babyName = getBabyName();
        const { text, modelUsed } = await window.JoyAI.transcribeAudio(blob, mimeType, joyState.config, babyName);
        const modelTag = modelUsed ? ` (${modelUsed})` : '';
        if (activeTarget === 'ask') {
          joyState.askDraft = joyState.askDraft ? `${joyState.askDraft}\n${text}` : text;
          hooks.showToast(`질문을 텍스트로 변환했습니다${modelTag}`);
        } else {
          joyState.draftText = joyState.draftText ? `${joyState.draftText}\n${text}` : text;
          joyState.draftSource = 'voice';
          hooks.showToast(`음성을 텍스트로 변환했습니다${modelTag}`);
        }
      } catch (err) {
        if (activeTarget === 'ask') {
          joyState.askError = err.message || '음성 변환에 실패했습니다.';
        } else {
          joyState.statusError = err.message || '음성 변환에 실패했습니다.';
        }
      } finally {
        joyState.transcribing = false;
        rerenderIfActive();
      }
      return;
    }

    // Start recording
    joyState.statusError = '';
    joyState.askError = '';
    joyState.recordingTarget = target;
    try {
      joyState.recordingSec = 0;
      joyState.recorderHandle = await window.JoyAI.startRecording(
        (sec) => {
          joyState.recordingSec = sec;
          const timerEl = document.getElementById(target === 'ask' ? 'joy-ask-rec-timer' : 'joy-rec-timer');
          if (timerEl) timerEl.textContent = formatDuration(sec);
        },
        () => {
          if (joyState.recording) toggleVoiceRecording(joyState.recordingTarget);
        }
      );
      joyState.recording = true;
      rerenderIfActive();
    } catch (err) {
      if (target === 'ask') {
        joyState.askError = err.message || '마이크 접근 권한을 확인해 주세요.';
      } else {
        joyState.statusError = err.message || '마이크 접근 권한을 확인해 주세요.';
      }
      rerenderIfActive();
    }
  }

  function cancelVoiceRecording() {
    if (joyState.recorderHandle) {
      joyState.recorderHandle.cancel();
      joyState.recorderHandle = null;
    }
    joyState.recording = false;
    joyState.recordingSec = 0;
    rerenderIfActive();
  }

  function renderLockedHtml() {
    const mode = joyState.lockedMode;
    const cfg = joyState.config;

    return `
      <div class="article-meta-bar">
        <div class="breadcrumb">
          <button type="button" class="breadcrumb-link" data-go-home="1">${escapeHtml(tr('backToHome'))}</button>
          <span>${escapeHtml(tr('babyLockedCrumb'))}</span>
        </div>
      </div>

      <h1 class="article-title">${escapeHtml(tr('babyLockedTitle'))}</h1>
      <div class="tldr-box">
        <span class="tldr-label">${escapeHtml(tr('babyLockedProt'))}</span>${escapeHtml(tr('babyLockedTldr'))}
      </div>

      <div class="filter-row" role="tablist">
        <button type="button" class="filter-pill ${mode === 'unlock' ? 'active' : ''}" data-joy-mode="unlock">${escapeHtml(tr('tabUnlock'))}</button>
        <button type="button" class="filter-pill ${mode === 'setup' ? 'active' : ''}" data-joy-mode="setup">${escapeHtml(tr('tabSetup'))}</button>
        <button type="button" class="filter-pill ${mode === 'pair' ? 'active' : ''}" data-joy-mode="pair">${escapeHtml(tr('tabPair'))}</button>
      </div>

      ${joyState.statusError ? `<div class="joy-error">${escapeHtml(joyState.statusError)}</div>` : ''}

      ${mode === 'unlock' ? `
        <form id="joy-unlock-form" class="joy-card">
          <div class="joy-field">
            <label for="joy-unlock-pw">${escapeHtml(tr('familyPw'))}</label>
            <input id="joy-unlock-pw" type="password" autocomplete="current-password" placeholder="${escapeHtml(tr('familyPwPh'))}" required />
          </div>
          <div class="joy-grid-2">
            <div class="joy-field">
              <label for="joy-unlock-repo">${escapeHtml(tr('privateRepoOpt'))}</label>
              <input id="joy-unlock-repo" type="text" autocomplete="off" spellcheck="false" value="${escapeHtml(cfg.githubRepo)}" placeholder="owner/private-repo" />
            </div>
            <div class="joy-field">
              <label for="joy-unlock-token">${escapeHtml(tr('ghTokenOpt'))}</label>
              <input id="joy-unlock-token" type="text" autocomplete="off" spellcheck="false" value="" placeholder="${escapeHtml(tr('ghTokenOptPh'))}" />
            </div>
          </div>
          <div class="joy-form-actions">
            <button type="submit" class="joy-primary-btn" ${joyState.loading ? 'disabled' : ''}>
              ${joyState.loading ? escapeHtml(tr('opening')) : escapeHtml(tr('openBtn'))}
            </button>
          </div>
          <p class="joy-hint">${tr('unlockHint')}</p>
        </form>
      ` : ''}

      ${mode === 'setup' ? `
        <form id="joy-setup-form" class="joy-card">
          <h2 class="guide-subheading">1. 아기 기본 정보</h2>
          <div class="joy-grid-2">
            <div class="joy-field">
              <label for="setup-name">아기 이름(태명)</label>
              <input id="setup-name" type="text" placeholder="예: 아기 이름" required />
            </div>
            <div class="joy-field">
              <label for="setup-birth">생년월일</label>
              <input id="setup-birth" type="date" required />
            </div>
          </div>
          <div class="joy-field">
            <label for="setup-feeding">수유 방식</label>
            <input id="setup-feeding" type="text" placeholder="예: 혼합수유 (직수 + 분유 보충), 완모, 완분" />
          </div>
          <div class="joy-field">
            <label for="setup-basics">기본 메모 (출생 체중·특이사항 등)</label>
            <textarea id="setup-basics" rows="2" placeholder="예: 출생 체중 3.2kg, 황달 정상, 비타민D 시작 예정"></textarea>
          </div>

          <div class="nav-divider"></div>
          <h2 class="guide-subheading">2. 가족 비밀번호 (암호화 키)</h2>
          <div class="joy-field">
            <label for="setup-pw">가족 비밀번호 (10자 이상 권장 · 가족과 공유)</label>
            <input id="setup-pw" type="password" autocomplete="new-password" minlength="4" placeholder="데이터를 암호화할 비밀번호" required />
          </div>

          <div class="nav-divider"></div>
          <h2 class="guide-subheading">3. 음성 받아쓰기 · 맞춤 정리 AI (선택 · 나중에 설정 가능)</h2>
          <div class="joy-grid-2">
            <div class="joy-field">
              <label for="setup-provider">AI 제공자</label>
              <select id="setup-provider">
                <option value="gemini" ${cfg.provider === 'gemini' ? 'selected' : ''}>Google Gemini (추천 · 키 1개로 음성+정리)</option>
                <option value="openai" ${cfg.provider === 'openai' ? 'selected' : ''}>OpenAI (gpt-transcribe + GPT)</option>
              </select>
            </div>
            <div class="joy-field">
              <label for="setup-apikey">API 키 (이 기기에만 저장)</label>
              <input id="setup-apikey" type="text" class="secret-input" autocomplete="off" spellcheck="false" value="${escapeHtml(cfg.apiKey)}" placeholder="AIza... 또는 sk-..." />
            </div>
          </div>

          <div class="nav-divider"></div>
          <h2 class="guide-subheading">4. 가족 기기 자동 동기화 (비공개 GitHub 저장소 · 선택)</h2>
          <div class="joy-grid-2">
            <div class="joy-field">
              <label for="setup-gh-repo">비공개 저장소 (owner/repo)</label>
              <input id="setup-gh-repo" type="text" autocomplete="off" spellcheck="false" value="${escapeHtml(cfg.githubRepo)}" placeholder="owner/private-repo" />
            </div>
            <div class="joy-field">
              <label for="setup-gh-token">GitHub Fine-grained PAT (Contents 쓰기 권한)</label>
              <input id="setup-gh-token" type="text" class="secret-input" autocomplete="off" spellcheck="false" value="${escapeHtml(cfg.githubToken)}" placeholder="github_pat_..." />
            </div>
          </div>

          <div class="joy-form-actions">
            <button type="submit" class="joy-primary-btn" ${joyState.saving ? 'disabled' : ''}>
              ${joyState.saving ? '생성 중…' : '맞춤 공간 시작하기'}
            </button>
          </div>
        </form>
      ` : ''}

      ${mode === 'pair' ? `
        <form id="joy-pair-form" class="joy-card">
          <p class="joy-hint" style="margin-top:0">먼저 설정한 기기의 <strong>설정 → 가족 기기 연결 코드 복사</strong>에서 받은 코드를 붙여넣으면, 내 다른 기기(폰·데스크톱)나 배우자 기기에서도 API 키·비공개 저장소·토큰이 한 번에 연결됩니다.</p>
          <div class="joy-field">
            <label for="pair-code">가족 기기 연결 코드</label>
            <textarea id="pair-code" rows="3" placeholder="BABYCFG:..." required></textarea>
          </div>
          <div class="joy-grid-2">
            <div class="joy-field">
              <label for="pair-pw">가족 비밀번호</label>
              <input id="pair-pw" type="password" placeholder="가족 비밀번호 입력" required />
            </div>
            <div class="joy-field">
              <label for="pair-author">이 기기 작성자 표시</label>
              <select id="pair-author">
                <option value="엄마">엄마</option>
                <option value="아빠">아빠</option>
              </select>
            </div>
          </div>
          <div class="joy-form-actions">
            <button type="submit" class="joy-primary-btn" ${joyState.loading ? 'disabled' : ''}>
              ${joyState.loading ? '연결 중…' : '연결하고 열기'}
            </button>
          </div>
        </form>
      ` : ''}
    `;
  }

  function renderSettingsPanel() {
    const cfg = joyState.config;
    const baby = joyState.data.baby || {};
    return `
      <section class="block joy-settings-panel">
        <div class="joy-panel-head">
          <h2 class="block-heading" style="margin:0;border:none;padding:0">설정 · 기기 연결 · 백업</h2>
          <button type="button" id="joy-close-settings" class="action-btn">닫기</button>
        </div>

        <form id="joy-settings-form" class="joy-settings-body">
          <div class="joy-grid-2">
            <div class="joy-field">
              <label for="cfg-name">아기 이름</label>
              <input id="cfg-name" type="text" value="${escapeHtml(baby.name || '')}" />
            </div>
            <div class="joy-field">
              <label for="cfg-birth">생년월일</label>
              <input id="cfg-birth" type="date" value="${escapeHtml(baby.birthDate || '')}" />
            </div>
          </div>
          <div class="joy-grid-2">
            <div class="joy-field">
              <label for="cfg-feeding">수유 방식</label>
              <input id="cfg-feeding" type="text" value="${escapeHtml(baby.feedingType || '')}" placeholder="예: 혼합수유" />
            </div>
            <div class="joy-field">
              <label for="cfg-author">이 기기 기본 작성자</label>
              <select id="cfg-author">
                <option value="아빠" ${cfg.author === '아빠' ? 'selected' : ''}>아빠</option>
                <option value="엄마" ${cfg.author === '엄마' ? 'selected' : ''}>엄마</option>
              </select>
            </div>
          </div>
          <div class="joy-field">
            <label for="cfg-basics">기본 메모 (출생 체중·알레르기 가족력 등)</label>
            <textarea id="cfg-basics" rows="2">${escapeHtml(baby.basics || '')}</textarea>
          </div>

          <div class="nav-divider"></div>

          <div class="joy-grid-2">
            <div class="joy-field">
              <label for="cfg-provider">AI 제공자</label>
              <select id="cfg-provider">
                <option value="gemini" ${cfg.provider === 'gemini' ? 'selected' : ''}>Google Gemini (추천)</option>
                <option value="openai" ${cfg.provider === 'openai' ? 'selected' : ''}>OpenAI</option>
              </select>
            </div>
            <div class="joy-field">
              <label for="cfg-apikey">AI API 키 (이 기기 localStorage 전용)</label>
              <input id="cfg-apikey" type="text" class="secret-input" autocomplete="off" spellcheck="false" value="${escapeHtml(cfg.apiKey)}" placeholder="AIza... 또는 sk-..." />
            </div>
          </div>
          <div class="joy-grid-2">
            <div class="joy-field">
              <label for="cfg-stt-model">음성 받아쓰기 모델</label>
              <input id="cfg-stt-model" type="text" value="${escapeHtml(cfg.sttModel)}" placeholder="gemini-3.8-flash 또는 gpt-transcribe" />
            </div>
            <div class="joy-field">
              <label for="cfg-agent-model">맞춤 정리 모델</label>
              <input id="cfg-agent-model" type="text" value="${escapeHtml(cfg.agentModel)}" placeholder="gemini-3.8-flash 또는 gpt-4.1-mini" />
            </div>
          </div>
          <div style="margin-bottom:10px">
            <button type="button" id="joy-list-models" class="action-btn">내 API 키로 사용 가능한 모델 확인</button>
            ${joyState.availableModels.length > 0 ? `
              <div class="joy-model-chips">
                ${joyState.availableModels.map((m) => `<code class="joy-chip">${escapeHtml(m)}</code>`).join('')}
              </div>
            ` : ''}
          </div>

          <div class="nav-divider"></div>

          <div class="joy-grid-2">
            <div class="joy-field">
              <label for="cfg-gh-token">GitHub 동기화 토큰 (Fine-grained PAT)</label>
              <input id="cfg-gh-token" type="text" class="secret-input" autocomplete="off" spellcheck="false" value="${escapeHtml(cfg.githubToken)}" placeholder="github_pat_..." />
            </div>
            <div class="joy-field">
              <label for="cfg-gh-repo">비공개 저장소 (owner/repo)</label>
              <input id="cfg-gh-repo" type="text" value="${escapeHtml(cfg.githubRepo)}" placeholder="owner/private-repo" />
            </div>
          </div>
          <p class="joy-hint">GitHub Fine-grained tokens에서 별도 <strong>비공개 저장소 1개만</strong> 선택하고 <strong>Contents: Read and write</strong> 권한만 부여하세요.</p>

          <div class="joy-form-actions">
            <button type="submit" class="joy-primary-btn" ${joyState.saving ? 'disabled' : ''}>설정 저장</button>
            <button type="button" id="joy-copy-pairing" class="action-btn">가족 기기 연결 코드 복사</button>
            <button type="button" id="joy-export-backup" class="action-btn">원본 JSON 백업</button>
          </div>
        </form>
      </section>
    `;
  }

  function renderNoteFeedbackHtml(note) {
    const isLoading = joyState.feedbackLoadingIds.has(note.id);
    const errMsg = joyState.feedbackErrors[note.id];
    const fb = note.feedback;

    if (isLoading) {
      return `
        <aside class="joy-note-fb joy-note-fb-loading">
          <div class="joy-note-fb-head">
            <span class="joy-fb-badge joy-fb-normal">${escapeHtml(tr('fbLabel'))}</span>
          </div>
          <p class="joy-fb-muted">${escapeHtml(tr('fbLoading'))}</p>
        </aside>
      `;
    }

    if (fb && (fb.verdict || fb.manage || fb.next || fb.redFlag)) {
      const status = fb.status === 'check' || fb.status === 'watch' ? fb.status : 'normal';
      const statusLabel =
        status === 'check'
          ? tr('fbStatusCheck')
          : status === 'watch'
            ? tr('fbStatusWatch')
            : tr('fbStatusNormal');
      return `
        <aside class="joy-note-fb joy-note-fb-${status}">
          <div class="joy-note-fb-head">
            <span class="joy-fb-badge joy-fb-${status}">${escapeHtml(statusLabel)}</span>
            ${joyState.config.apiKey ? `<button type="button" class="joy-text-btn joy-fb-regen" data-regen-fb="${escapeHtml(note.id)}">${escapeHtml(tr('fbRegen'))}</button>` : ''}
          </div>
          ${fb.verdict ? `<p class="joy-fb-verdict">${escapeHtml(fb.verdict)}</p>` : ''}
          ${fb.manage ? `<div class="joy-fb-row"><span class="joy-fb-k">${escapeHtml(tr('fbManage'))}</span><span>${escapeHtml(fb.manage)}</span></div>` : ''}
          ${fb.next ? `<div class="joy-fb-row"><span class="joy-fb-k">${escapeHtml(tr('fbNext'))}</span><span>${escapeHtml(fb.next)}</span></div>` : ''}
          ${fb.redFlag ? `<div class="joy-fb-row joy-fb-red"><span class="joy-fb-k">${escapeHtml(tr('fbRedFlag'))}</span><span>${escapeHtml(fb.redFlag)}</span></div>` : ''}
        </aside>
      `;
    }

    if (!joyState.config.apiKey) {
      return `
        <aside class="joy-note-fb joy-note-fb-empty">
          <p class="joy-fb-muted">${escapeHtml(tr('fbNoKey'))}</p>
        </aside>
      `;
    }

    return `
      <aside class="joy-note-fb joy-note-fb-empty">
        <div class="joy-note-fb-head">
          <span class="joy-fb-muted">${escapeHtml(errMsg ? errMsg.slice(0, 80) : tr('fbLabel'))}</span>
          <button type="button" class="joy-text-btn" data-regen-fb="${escapeHtml(note.id)}">${escapeHtml(tr('fbRetry'))}</button>
        </div>
      </aside>
    `;
  }

  function renderPatternTabHtml(data) {
    const isEn = window.HandbookI18n && window.HandbookI18n.getLang() === 'en';
    const tracker = data.tracker || window.JoySync.createEmptyTracker();
    const stats = window.JoyAI.computeTrackerStats(tracker);
    const analysis = tracker.analysis;
    const busy = joyState.pdfUploading || joyState.pdfAnalyzing;
    const uploadCount = Array.isArray(tracker.uploads) ? tracker.uploads.length : 0;

    const uploadCard = `
      <section class="block">
        <div class="joy-card joy-upload-bar">
          <div class="joy-upload-info">
            <div class="joy-focus-title" style="margin-bottom:2px">${escapeHtml(tr('trkUploadTitle'))}</div>
            <p class="joy-hint" style="margin:0">${escapeHtml(tr('trkUploadHint'))}</p>
          </div>
          <div class="joy-upload-actions">
            <input type="file" id="joy-pdf-input" accept="application/pdf,.pdf" hidden />
            <button type="button" id="joy-pdf-btn" class="joy-primary-btn" ${busy ? 'disabled' : ''}>
              ${joyState.pdfUploading ? escapeHtml(tr('trkUploading')) : joyState.pdfAnalyzing ? escapeHtml(tr('trkAnalyzing')) : escapeHtml(tr('trkUploadBtn'))}
            </button>
            ${stats ? `
              <button type="button" id="joy-reanalyze-tracker" class="action-btn" ${busy ? 'disabled' : ''}>
                ${escapeHtml(tr('trkReanalyze'))}
              </button>
            ` : ''}
          </div>
        </div>
        ${joyState.pdfError ? `<div class="joy-error" style="margin-top:10px;margin-bottom:0">${escapeHtml(joyState.pdfError)}</div>` : ''}
      </section>
    `;

    if (!stats) {
      return `
        ${uploadCard}
        <section class="block">
          <div class="joy-card">
            <p class="joy-hint" style="margin:0">${escapeHtml(tr('trkEmptyHint'))}</p>
          </div>
        </section>
      `;
    }

    const fmtHm = (m) => window.JoyAI.formatHm(m, isEn);
    const fmtShortDate = (dStr) => {
      const p = String(dStr || '').split('-');
      return p.length === 3 ? `${Number(p[1])}/${Number(p[2])}` : dStr;
    };

    const intervalSubParts = [];
    if (stats.avgDayGapMin && stats.avgNightGapMin) {
      intervalSubParts.push(tr('trkDayNightGap', { d: fmtHm(stats.avgDayGapMin), n: fmtHm(stats.avgNightGapMin) }));
    }
    if (stats.longestNightStretchMin || stats.longestStretchMin) {
      intervalSubParts.push(tr('trkMaxGap', { m: fmtHm(stats.longestNightStretchMin || stats.longestStretchMin) }));
    }

    const feedSubParts = [];
    if (stats.avgNursingMinPerDay > 0) feedSubParts.push(fmtHm(stats.avgNursingMinPerDay));
    if (stats.avgMinPerFeed && stats.leftPct !== null) {
      feedSubParts.push(tr('trkFeedSub', { m: stats.avgMinPerFeed, l: stats.leftPct, r: stats.rightPct }));
    } else if (stats.avgMinPerFeed) {
      feedSubParts.push(`${stats.avgMinPerFeed}${isEn ? 'm/feed' : '분/회'}`);
    }
    if (stats.avgBottleOzPerDay > 0) feedSubParts.push(`Bottle ${stats.avgBottleOzPerDay}oz`);

    const growthSubParts = [];
    if (stats.weightGainGPerDay !== null) {
      const sign = stats.weightGainGPerDay > 0 ? '+' : '';
      growthSubParts.push(tr('trkGrowthGain', { d: stats.weightGainSpanDays, g: `${sign}${stats.weightGainGPerDay}` }));
    }
    if (stats.latestLength) growthSubParts.push(`${isEn ? 'L' : '키'} ${stats.latestLength.cm}cm`);
    if (stats.latestHead) growthSubParts.push(`${isEn ? 'HC' : '두위'} ${stats.latestHead.cm}cm`);

    const recentDesc = stats.recentDays.slice().reverse();

    return `
      ${uploadCard}

      <!-- KPI Snapshot (4 focused cards) -->
      <section class="block">
        <div class="joy-kpi-grid">
          <div class="joy-kpi-card joy-kpi-primary">
            <div class="joy-kpi-label">${escapeHtml(tr('trkKpiInterval'))}</div>
            <div class="joy-kpi-value">${stats.avgIntervalMin ? escapeHtml(fmtHm(stats.avgIntervalMin)) : '—'}</div>
            <div class="joy-kpi-sub">${escapeHtml(intervalSubParts.join(' · ') || '—')}</div>
          </div>
          <div class="joy-kpi-card">
            <div class="joy-kpi-label">${escapeHtml(tr('trkKpiFeed'))}</div>
            <div class="joy-kpi-value">${escapeHtml(String(stats.avgFeedsPerDay))}${isEn ? '×' : '회'}</div>
            <div class="joy-kpi-sub">${escapeHtml(feedSubParts.join(' · ') || '—')}</div>
          </div>
          <div class="joy-kpi-card">
            <div class="joy-kpi-label">${escapeHtml(tr('trkKpiDiaper'))}</div>
            <div class="joy-kpi-value">${escapeHtml(String(stats.avgDiapersPerDay))}${isEn ? '×' : '회'}</div>
            <div class="joy-kpi-sub">${escapeHtml(tr('trkDiaperSub', { w: stats.avgWetPerDay, d: stats.avgDirtyPerDay }))}</div>
          </div>
          <div class="joy-kpi-card">
            <div class="joy-kpi-label">${escapeHtml(tr('trkKpiGrowth'))}</div>
            <div class="joy-kpi-value">${stats.latestWeight ? `${escapeHtml(String(stats.latestWeight.kg))} kg` : '—'}</div>
            <div class="joy-kpi-sub">${escapeHtml(growthSubParts.join(' · ') || (stats.latestWeight ? fmtShortDate(stats.latestWeight.date) : '—'))}</div>
          </div>
        </div>
        <div class="joy-meta-foot" style="margin-top:8px">${escapeHtml(tr('trkCompleteNote', { n: stats.baseDayCount }))}</div>
      </section>

      <!-- Concise AI Pattern Analysis -->
      ${analysis ? `
        <section class="block">
          <h2 class="block-heading">${escapeHtml(tr('trkAiHeading'))}</h2>
          ${analysis.summary ? `<div class="tldr-box" style="margin-bottom:14px">${escapeHtml(analysis.summary)}</div>` : ''}
          ${Array.isArray(analysis.patterns) && analysis.patterns.length > 0 ? `
            <div class="myth-list" style="margin-bottom:14px">
              ${analysis.patterns.map((p) => {
                const st = p.status === 'check' || p.status === 'watch' ? p.status : 'normal';
                const badge = st === 'check' ? tr('fbStatusCheck') : st === 'watch' ? tr('fbStatusWatch') : tr('fbStatusNormal');
                return `
                  <div class="myth-card">
                    <div class="joy-pattern-head">
                      <span class="joy-focus-title" style="margin:0">${escapeHtml(p.label)}</span>
                      <span class="joy-fb-badge joy-fb-${st}">${escapeHtml(badge)}</span>
                    </div>
                    <div class="fact-text">${escapeHtml(p.detail)}</div>
                  </div>
                `;
              }).join('')}
            </div>
          ` : ''}
          ${analysis.nextShift ? `
            <div class="preview-box" style="margin-bottom:14px">
              <div class="preview-label">${escapeHtml(tr('trkNextShift'))}</div>
              <div>${escapeHtml(analysis.nextShift)}</div>
            </div>
          ` : ''}
          ${Array.isArray(analysis.tips) && analysis.tips.length > 0 ? `
            <div class="joy-card">
              <div class="joy-focus-title" style="margin-bottom:6px">${escapeHtml(tr('trkTipsHeading'))}</div>
              <ul class="guide-list" style="margin:0">
                ${analysis.tips.map((tip) => `<li>${escapeHtml(tip)}</li>`).join('')}
              </ul>
            </div>
          ` : ''}
        </section>
      ` : ''}

      <!-- Compact Recent Daily Table -->
      <section class="block">
        <h2 class="block-heading">${escapeHtml(tr('trkDailyHeading'))}</h2>
        <div class="joy-table-wrap">
          <table class="joy-table">
            <thead>
              <tr>
                <th>${escapeHtml(tr('trkColDate'))}</th>
                <th>${escapeHtml(tr('trkColFeed'))}</th>
                <th>${escapeHtml(tr('trkColInterval'))}</th>
                <th>${escapeHtml(tr('trkColDiaper'))}</th>
                <th>${escapeHtml(tr('trkColGrowth'))}</th>
              </tr>
            </thead>
            <tbody>
              ${recentDesc.map((d) => {
                const wetCnt = (Number(d.diaperWet) || 0) + (Number(d.diaperMixed) || 0);
                const dirtyCnt = (Number(d.diaperDirty) || 0) + (Number(d.diaperMixed) || 0);
                const gParts = [];
                if (d.growth && d.growth.weightKg) gParts.push(`${d.growth.weightKg}kg`);
                if (d.growth && d.growth.lengthCm) gParts.push(`${d.growth.lengthCm}cm`);
                if (d.growth && d.growth.headCm) gParts.push(`HC ${d.growth.headCm}`);
                return `
                  <tr class="${d.isPartial ? 'is-partial' : ''}">
                    <td>
                      <strong>${escapeHtml(fmtShortDate(d.date))}</strong>
                      ${d.isPartial ? `<span class="joy-tag">${escapeHtml(tr('trkPartialTag'))}</span>` : ''}
                    </td>
                    <td>${escapeHtml(String(d.feedingCount || 0))}${isEn ? '×' : '회'}</td>
                    <td>${d.nursingMin > 0 ? escapeHtml(fmtHm(d.nursingMin)) : (d.bottleOz > 0 ? `${escapeHtml(String(d.bottleOz))}oz` : '—')}</td>
                    <td>${escapeHtml(String(d.diaperTotal || 0))} <span class="joy-td-muted">(${wetCnt}/${dirtyCnt})</span></td>
                    <td>${gParts.length > 0 ? escapeHtml(gParts.join(' · ')) : '<span class="joy-td-muted">—</span>'}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
        <div class="joy-meta-foot">
          ${escapeHtml(tr('trkUploadsFoot', {
            days: stats.totalDaysStored,
            count: uploadCount || 1,
            start: fmtShortDate(stats.rangeStart),
            end: fmtShortDate(stats.rangeEnd)
          }))}
          ${analysis && analysis.generatedAt ? ` · ${escapeHtml(tr('lastUpdated'))}: ${escapeHtml(formatDateTime(analysis.generatedAt))}` : ''}
        </div>
      </section>
    `;
  }

  function renderUnlockedHtml() {
    const data = joyState.data;
    const baby = data.baby || { name: '우리 아기' };
    const babyName = baby.name || '우리 아기';
    const age = window.JoyAI.calcBabyAge(baby.birthDate);
    const syn = data.synthesis;
    const updatePrompt = needsSynthesisUpdate();
    const allNotes = Array.isArray(data.notes) ? data.notes : [];
    const trackerDaysCount = data.tracker && data.tracker.days ? Object.keys(data.tracker.days).length : 0;
    const tab = joyState.activeTab || 'guide';

    const q = joyState.notesQuery.trim().toLowerCase();
    const filteredNotes = q
      ? allNotes.filter((n) => (n.text || '').toLowerCase().includes(q) || (n.author || '').toLowerCase().includes(q))
      : allNotes;
    const visibleNotes = filteredNotes.slice(0, joyState.notesLimit);
    const remainingCount = Math.max(0, filteredNotes.length - visibleNotes.length);

    return `
      <div class="article-meta-bar">
        <div class="breadcrumb">
          <button type="button" class="breadcrumb-link" data-go-home="1">${escapeHtml(tr('backToHome'))}</button>
          <span>${escapeHtml(babyName)}${age ? ` · ${escapeHtml(age.label)}` : ''}${joyState.config.githubToken && joyState.config.githubRepo ? '' : escapeHtml(tr('localModeTag'))}</span>
        </div>
        <div class="article-actions">
          <button type="button" id="joy-run-synthesis" class="action-btn is-active" ${joyState.synthesizing ? 'disabled' : ''}>
            ${joyState.synthesizing ? escapeHtml(tr('updatingGuide')) : escapeHtml(tr('updateGuide'))}
          </button>
          <button type="button" id="joy-refresh" class="action-btn" ${joyState.loading ? 'disabled' : ''}>${escapeHtml(tr('refresh'))}</button>
          <button type="button" id="joy-toggle-settings" class="action-btn ${joyState.showSettings ? 'is-active' : ''}">${escapeHtml(tr('settings'))}</button>
          <button type="button" id="joy-lock" class="action-btn">${escapeHtml(tr('lock'))}</button>
        </div>
      </div>

      <h1 class="article-title">${escapeHtml(babyName)}${age ? ` · ${escapeHtml(age.label)}` : ''}</h1>

      <div class="filter-row joy-subtabs" role="tablist">
        <button type="button" class="filter-pill ${tab === 'guide' ? 'active' : ''}" data-baby-tab="guide">
          ${escapeHtml(tr('babyTabGuide'))}
        </button>
        <button type="button" class="filter-pill ${tab === 'pattern' ? 'active' : ''}" data-baby-tab="pattern">
          ${escapeHtml(tr('babyTabPattern'))}${trackerDaysCount > 0 ? ` (${trackerDaysCount})` : ''}
        </button>
        <button type="button" class="filter-pill ${tab === 'notes' ? 'active' : ''}" data-baby-tab="notes">
          ${escapeHtml(tr('babyTabNotes'))}${allNotes.length > 0 ? ` (${allNotes.length})` : ''}
        </button>
        ${window.VaultUI ? `
          <button type="button" class="filter-pill ${tab === 'vault' ? 'active' : ''}" data-baby-tab="vault">
            ${escapeHtml(tr('babyTabVault'))}
          </button>
        ` : ''}
      </div>

      ${joyState.statusError ? `<div class="joy-error">${escapeHtml(joyState.statusError)}</div>` : ''}

      ${joyState.showSettings ? renderSettingsPanel() : ''}

      ${tab === 'guide' ? `
        ${updatePrompt && !joyState.synthesizing ? `
          <div class="joy-banner">
            <span>${escapeHtml(updatePrompt)}</span>
            <button type="button" id="joy-banner-sync" class="joy-banner-btn">${escapeHtml(tr('bannerUpdateBtn'))}</button>
          </div>
        ` : ''}

        <!-- Upcoming Changes & Schedule (Highest Priority) -->
        ${syn ? `
          ${syn.upcoming && syn.upcoming.length > 0 ? `
            <section class="block">
              <h2 class="block-heading">${escapeHtml(tr('upcomingHeading'))}</h2>
              <div class="myth-list">
                ${syn.upcoming.map((item) => {
                  const ref = findTopicTitle(item.relatedTopic);
                  return `
                    <div class="preview-box">
                      <div class="preview-label">${escapeHtml(item.timing || '')}${item.timing ? ' · ' : ''}${escapeHtml(item.title)}</div>
                      <div>${escapeHtml(item.detail)}</div>
                      ${ref ? `
                        <button type="button" class="myth-source-link" data-joy-jump="${escapeHtml(ref.stageId)}/${escapeHtml(ref.topicId)}">
                          ${escapeHtml(tr('studyAhead'))}: ${escapeHtml(ref.label)} →
                        </button>
                      ` : ''}
                    </div>
                  `;
                }).join('')}
              </div>
            </section>
          ` : ''}

          <!-- Merged Personalized Action Points -->
          ${(() => {
            const points = Array.isArray(syn.actionPoints) && syn.actionPoints.length > 0
              ? syn.actionPoints
              : Array.isArray(syn.weeklyFocus)
                ? syn.weeklyFocus
                : [];
            if (points.length === 0) return '';
            return `
              <section class="block">
                <h2 class="block-heading">${escapeHtml(babyName)}${escapeHtml(tr('pointsHeadingSuffix'))}</h2>
                <div class="myth-list">
                  ${points.map((item) => {
                    const ref = findTopicTitle(item.relatedTopic);
                    return `
                      <div class="myth-card">
                        <div class="joy-focus-title">${escapeHtml(item.title)}</div>
                        <div class="fact-text">${escapeHtml(item.detail)}</div>
                        ${ref ? `
                          <button type="button" class="myth-source-link" data-joy-jump="${escapeHtml(ref.stageId)}/${escapeHtml(ref.topicId)}">
                            ${escapeHtml(tr('relatedGuide'))}: ${escapeHtml(ref.label)} →
                          </button>
                        ` : ''}
                      </div>
                    `;
                  }).join('')}
                </div>
                <div class="joy-meta-foot">
                  ${escapeHtml(tr('lastUpdated'))}: ${escapeHtml(formatDateTime(syn.generatedAt))}
                  ${syn.modelUsed ? ` · ${escapeHtml(syn.modelUsed)}` : ''}
                  ${syn.usage ? ` · ${escapeHtml(tr('tokensLabel'))} ${syn.usage.inputTokens.toLocaleString()}/${syn.usage.outputTokens.toLocaleString()}` : ''}
                </div>
              </section>
            `;
          })()}
        ` : `
          <section class="block">
            <div class="joy-card">
              <p class="joy-hint" style="margin:0">${tr('emptySynthHint')}</p>
            </div>
          </section>
        `}

        <!-- Quick 1-Turn Ask AI -->
        <section class="block">
          <h2 class="block-heading">${escapeHtml(tr('askHeading'))}</h2>
          <div class="joy-card">
            ${joyState.askError ? `<div class="joy-error" style="margin-bottom:10px">${escapeHtml(joyState.askError)}</div>` : ''}
            <textarea
              id="joy-ask-input"
              class="joy-textarea"
              rows="2"
              placeholder="${escapeHtml(tr('askPh'))}"
            >${escapeHtml(joyState.askDraft)}</textarea>

            <div class="joy-ask-bar">
              <div class="joy-ask-left">
                <button
                  type="button"
                  id="joy-ask-voice-btn"
                  class="action-btn ${joyState.recording && joyState.recordingTarget === 'ask' ? 'is-recording-sm' : ''}"
                  ${joyState.transcribing || joyState.asking || (joyState.recording && joyState.recordingTarget !== 'ask') ? 'disabled' : ''}
                >
                  ${joyState.recording && joyState.recordingTarget === 'ask'
                    ? `${escapeHtml(tr('voiceStop'))} (<span id="joy-ask-rec-timer">${formatDuration(joyState.recordingSec)}</span>)`
                    : joyState.transcribing && joyState.recordingTarget === 'ask'
                      ? escapeHtml(tr('voiceTranscribing'))
                      : escapeHtml(tr('askVoiceBtn'))}
                </button>
                ${joyState.recording && joyState.recordingTarget === 'ask' ? `<button type="button" id="joy-ask-voice-cancel" class="action-btn">${escapeHtml(tr('cancel'))}</button>` : ''}
                ${joyState.config.provider !== 'openai' ? `
                  <label class="joy-check-label">
                    <input type="checkbox" id="joy-ask-search" ${joyState.askUseSearch ? 'checked' : ''} />
                    <span>${escapeHtml(tr('askSearchToggle'))}</span>
                  </label>
                ` : ''}
              </div>
              <button type="button" id="joy-ask-submit" class="joy-primary-btn" ${joyState.asking || joyState.transcribing || joyState.recording ? 'disabled' : ''}>
                ${joyState.asking ? escapeHtml(tr('askLoading')) : escapeHtml(tr('askSubmit'))}
              </button>
            </div>

            ${joyState.askResult ? `
              <div class="joy-ask-answer">
                <div class="joy-ask-answer-body">${formatAnswerHtml(joyState.askResult.text)}</div>
                ${joyState.askResult.sources && joyState.askResult.sources.length > 0 ? `
                  <div class="joy-ask-sources">
                    <span class="joy-ask-sources-label">${escapeHtml(tr('askSources'))}:</span>
                    ${joyState.askResult.sources.map((s) => `
                      <a href="${escapeHtml(s.uri)}" target="_blank" rel="noopener noreferrer" class="joy-source-pill">${escapeHtml(s.title)}</a>
                    `).join('')}
                  </div>
                ` : ''}
                ${joyState.askResult.searchFallbackNote ? `
                  <div class="joy-hint" style="margin-top:6px">${escapeHtml(joyState.askResult.searchFallbackNote)}</div>
                ` : ''}
                <div class="joy-ask-foot">
                  <span class="joy-meta-foot" style="margin:0">
                    ${escapeHtml(joyState.askResult.modelUsed || '')}
                    ${joyState.askResult.usedSearch ? ` · ${escapeHtml(tr('askSearchUsed'))}` : ''}
                    ${joyState.askResult.usage ? ` · ${escapeHtml(tr('tokensLabel'))} ${joyState.askResult.usage.inputTokens.toLocaleString()}/${joyState.askResult.usage.outputTokens.toLocaleString()}` : ''}
                  </span>
                  <div class="joy-note-actions">
                    <button type="button" id="joy-ask-save-note" class="joy-text-btn">${escapeHtml(tr('askSaveAsNote'))}</button>
                    <button type="button" id="joy-ask-clear" class="joy-text-btn">${escapeHtml(tr('askClear'))}</button>
                  </div>
                </div>
              </div>
            ` : ''}
          </div>
        </section>
      ` : ''}

      ${tab === 'pattern' ? renderPatternTabHtml(data) : ''}

      ${tab === 'vault' && window.VaultUI ? window.VaultUI.renderHtml(data) : ''}

      ${tab === 'notes' ? `
        <!-- Quick Note Composer -->
        <section class="block">
          <h2 class="block-heading">${escapeHtml(tr('composerHeading'))}</h2>
          <div class="joy-card">
            <div class="joy-composer-top">
              <button
                type="button"
                id="joy-voice-btn"
                class="joy-voice-btn ${joyState.recording && joyState.recordingTarget === 'note' ? 'is-recording' : ''}"
                ${joyState.transcribing || (joyState.recording && joyState.recordingTarget !== 'note') ? 'disabled' : ''}
              >
                ${joyState.recording && joyState.recordingTarget === 'note'
                  ? `${escapeHtml(tr('voiceStop'))} (<span id="joy-rec-timer">${formatDuration(joyState.recordingSec)}</span>)`
                  : joyState.transcribing && joyState.recordingTarget === 'note'
                    ? escapeHtml(tr('voiceTranscribing'))
                    : escapeHtml(tr('voiceStart'))}
              </button>
              ${joyState.recording && joyState.recordingTarget === 'note' ? `<button type="button" id="joy-voice-cancel" class="action-btn">${escapeHtml(tr('cancel'))}</button>` : ''}

              <div class="joy-author-switch" role="group" aria-label="Author">
                <button type="button" class="joy-pill-sm ${joyState.config.author === '아빠' ? 'active' : ''}" data-set-author="아빠">${escapeHtml(tr('authorDad'))}</button>
                <button type="button" class="joy-pill-sm ${joyState.config.author === '엄마' ? 'active' : ''}" data-set-author="엄마">${escapeHtml(tr('authorMom'))}</button>
              </div>
            </div>

            <textarea
              id="joy-draft-input"
              class="joy-textarea"
              rows="3"
              placeholder="${escapeHtml(tr('draftPh'))}"
            >${escapeHtml(joyState.draftText)}</textarea>

            <div class="joy-composer-bottom">
              <span class="joy-hint" style="margin:0">${escapeHtml(tr('archiveNoteHint'))}</span>
              <button type="button" id="joy-save-note" class="joy-primary-btn" ${joyState.saving || joyState.transcribing ? 'disabled' : ''}>
                ${joyState.saving ? escapeHtml(tr('saving')) : escapeHtml(tr('saveNote'))}
              </button>
            </div>
          </div>
        </section>

        <!-- Permanent Cumulative Notes Archive -->
        <section class="block">
          <div class="joy-archive-head">
            <h2 class="block-heading" style="margin:0;border:none;padding:0">${escapeHtml(tr('archiveHeading', { n: allNotes.length }))}</h2>
            <input
              id="joy-notes-search"
              class="joy-mini-search"
              type="search"
              value="${escapeHtml(joyState.notesQuery)}"
              placeholder="${escapeHtml(tr('archiveSearchPh'))}"
            />
          </div>
          <div class="nav-divider" style="margin:8px 0 12px"></div>

          ${visibleNotes.length === 0 ? `
            <p class="joy-hint">${escapeHtml(q ? tr('archiveNoMatch') : tr('archiveEmpty'))}</p>
          ` : `
            <div class="myth-list">
              ${visibleNotes.map((note) => {
                const noteDateStr = window.JoyAI.getLocalDateStr(note.createdAt);
                const noteAge = baby.birthDate && noteDateStr ? window.JoyAI.calcBabyAge(baby.birthDate, new Date(noteDateStr + 'T12:00:00')) : null;
                const isEditing = joyState.editingNoteId === note.id;
                const showFeedback = Boolean(note.feedback) || window.JoyAI.isFeedbackEligible(note) || joyState.feedbackLoadingIds.has(note.id);

                if (isEditing) {
                  return `
                    <div class="myth-card">
                      <textarea id="joy-edit-textarea" class="joy-textarea" rows="3">${escapeHtml(note.text)}</textarea>
                      <div class="joy-form-actions" style="margin-top:8px">
                        <button type="button" class="joy-primary-btn" data-save-edit="${escapeHtml(note.id)}">${escapeHtml(tr('saveEditBtn'))}</button>
                        <button type="button" class="action-btn" data-cancel-edit="1">${escapeHtml(tr('cancel'))}</button>
                      </div>
                    </div>
                  `;
                }

                const noteMainHtml = `
                  <div class="joy-note-main">
                    <div class="joy-note-head">
                      <div class="joy-note-meta">
                        <span>${escapeHtml(formatDateTime(note.createdAt))}</span>
                        ${noteAge && noteAge.days >= 0 ? `<span class="joy-tag">D+${noteAge.days}</span>` : ''}
                        <span class="joy-tag">${escapeHtml(note.author || '')}</span>
                        ${note.source === 'voice' ? `<span class="joy-tag joy-tag-voice">${escapeHtml(tr('voiceBadge'))}</span>` : ''}
                        ${note.updatedAt && note.updatedAt !== note.createdAt ? `<span class="joy-edited">${escapeHtml(tr('editedBadge'))}</span>` : ''}
                      </div>
                      <div class="joy-note-actions">
                        <button type="button" class="joy-text-btn" data-edit-note="${escapeHtml(note.id)}">${escapeHtml(tr('editBtn'))}</button>
                        <button type="button" class="joy-text-btn joy-text-danger" data-delete-note="${escapeHtml(note.id)}">${escapeHtml(tr('deleteBtn'))}</button>
                      </div>
                    </div>
                    <div class="joy-note-body">${escapeHtml(note.text).replace(/\n/g, '<br>')}</div>
                  </div>
                `;

                if (!showFeedback) {
                  return `<div class="myth-card">${noteMainHtml}</div>`;
                }

                return `
                  <div class="myth-card joy-note-with-fb">
                    ${noteMainHtml}
                    ${renderNoteFeedbackHtml(note)}
                  </div>
                `;
              }).join('')}
            </div>

            ${remainingCount > 0 ? `
              <div style="margin-top:12px;text-align:center">
                <button type="button" id="joy-load-more" class="action-btn">${escapeHtml(tr('loadMoreNotes', { n: remainingCount }))}</button>
              </div>
            ` : ''}
          `}
        </section>
      ` : ''}
    `;
  }

  let activeContainer = null;

  function rerenderIfActive() {
    if (activeContainer && window.location.hash === '#baby') {
      renderView(activeContainer);
    }
  }

  function renderView(container) {
    activeContainer = container;
    let focusState = null;
    const activeEl = document.activeElement;
    if (activeEl && container.contains(activeEl) && activeEl.id && (activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'INPUT')) {
      focusState = {
        id: activeEl.id,
        start: typeof activeEl.selectionStart === 'number' ? activeEl.selectionStart : null,
        end: typeof activeEl.selectionEnd === 'number' ? activeEl.selectionEnd : null
      };
    }
    container.innerHTML = joyState.unlocked ? renderUnlockedHtml() : renderLockedHtml();
    bindViewEvents(container);
    if (focusState) {
      const restored = container.querySelector(`#${focusState.id}`);
      if (restored) {
        restored.focus({ preventScroll: true });
        if (focusState.start !== null && typeof restored.setSelectionRange === 'function') {
          try {
            restored.setSelectionRange(focusState.start, focusState.end);
          } catch {
            // ignore unsupported input types
          }
        }
      }
    }
  }

  function bindViewEvents(container) {
    // Mode switch when locked
    container.querySelectorAll('[data-joy-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        joyState.lockedMode = btn.dataset.joyMode;
        joyState.statusError = '';
        renderView(container);
      });
    });

    // Unlock form
    const unlockForm = container.querySelector('#joy-unlock-form');
    if (unlockForm) {
      unlockForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const pw = container.querySelector('#joy-unlock-pw').value;
        const tokInput = container.querySelector('#joy-unlock-token');
        const repoInput = container.querySelector('#joy-unlock-repo');
        const tok = tokInput ? tokInput.value.trim() : '';
        const repo = repoInput ? repoInput.value.trim() : '';
        unlockWithPassphrase(pw, tok, repo);
      });
    }

    // Initial setup form
    const setupForm = container.querySelector('#joy-setup-form');
    if (setupForm) {
      setupForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = container.querySelector('#setup-name').value.trim() || '우리 아기';
        const birthDate = container.querySelector('#setup-birth').value;
        const feedingType = container.querySelector('#setup-feeding').value.trim();
        const basics = container.querySelector('#setup-basics').value.trim();
        const passphrase = container.querySelector('#setup-pw').value;
        const provider = container.querySelector('#setup-provider').value;
        const apiKey = container.querySelector('#setup-apikey').value.trim();
        const githubRepo = container.querySelector('#setup-gh-repo').value.trim();
        const githubToken = container.querySelector('#setup-gh-token').value.trim();

        joyState.config = {
          ...joyState.config,
          passphrase,
          provider,
          apiKey,
          sttModel: provider === 'openai' ? 'gpt-transcribe' : 'gemini-3.8-flash',
          agentModel: provider === 'openai' ? 'gpt-4.1-mini' : 'gemini-3.8-flash',
          githubRepo,
          githubToken
        };
        window.JoySync.saveDeviceConfig(joyState.config);

        joyState.data = window.JoySync.createEmptyJoyData({ name, birthDate, feedingType, basics });
        joyState.unlocked = true;
        await persistData('맞춤 공간을 생성했습니다');
      });
    }

    // Pair device form
    const pairForm = container.querySelector('#joy-pair-form');
    if (pairForm) {
      pairForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const code = container.querySelector('#pair-code').value.trim();
        const pw = container.querySelector('#pair-pw').value;
        const author = container.querySelector('#pair-author').value;
        joyState.statusError = '';
        joyState.loading = true;
        renderView(container);
        try {
          const decoded = await window.JoyCrypto.decodePairingCode(code, pw);
          joyState.config = {
            ...joyState.config,
            ...decoded,
            passphrase: pw,
            author
          };
          window.JoySync.saveDeviceConfig(joyState.config);
          await unlockWithPassphrase(pw);
          if (joyState.unlocked) {
            const aiStatus = joyState.config.apiKey ? 'AI 키 ✓' : 'AI 키 없음';
            const ghStatus = joyState.config.githubToken && joyState.config.githubRepo ? '동기화 ✓' : '로컬 전용';
            hooks.showToast(`기기 연결 완료 (${ghStatus} · ${aiStatus})`);
          }
        } catch (err) {
          joyState.loading = false;
          joyState.statusError = err.message || '연결 코드 복호화에 실패했습니다.';
          renderView(container);
        }
      });
    }

    // Unlocked sub-tabs
    container.querySelectorAll('[data-baby-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.babyTab;
        if (nextTab && nextTab !== joyState.activeTab) {
          joyState.activeTab = nextTab;
          renderView(container);
        }
      });
    });

    // Pattern tab: Baby Tracker PDF upload & re-analyze
    const pdfBtn = container.querySelector('#joy-pdf-btn');
    const pdfInput = container.querySelector('#joy-pdf-input');
    if (pdfBtn && pdfInput) {
      pdfBtn.addEventListener('click', () => {
        pdfInput.value = '';
        pdfInput.click();
      });
      pdfInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (file) handlePdfUpload(file);
      });
    }

    const reanalyzeBtn = container.querySelector('#joy-reanalyze-tracker');
    if (reanalyzeBtn) {
      reanalyzeBtn.addEventListener('click', runTrackerAnalysis);
    }

    // Vault tab events (only when unlocked & active)
    if (joyState.unlocked && joyState.activeTab === 'vault' && window.VaultUI && joyState.data) {
      window.VaultUI.bindEvents(container, {
        data: joyState.data,
        config: joyState.config,
        persistData,
        rerender: () => renderView(container),
        openSettingsError(msg) {
          joyState.showSettings = true;
          joyState.statusError = msg;
          renderView(container);
        },
        showToast: hooks.showToast
      });
    }

    // Unlocked controls
    const runBtn = container.querySelector('#joy-run-synthesis');
    if (runBtn) runBtn.addEventListener('click', runSynthesis);

    const bannerBtn = container.querySelector('#joy-banner-sync');
    if (bannerBtn) bannerBtn.addEventListener('click', runSynthesis);

    const refreshBtn = container.querySelector('#joy-refresh');
    if (refreshBtn) refreshBtn.addEventListener('click', refreshFromRemote);

    const settingsBtn = container.querySelector('#joy-toggle-settings');
    if (settingsBtn) {
      settingsBtn.addEventListener('click', () => {
        joyState.showSettings = !joyState.showSettings;
        renderView(container);
      });
    }

    const closeSettingsBtn = container.querySelector('#joy-close-settings');
    if (closeSettingsBtn) {
      closeSettingsBtn.addEventListener('click', () => {
        joyState.showSettings = false;
        renderView(container);
      });
    }

    const lockBtn = container.querySelector('#joy-lock');
    if (lockBtn) {
      lockBtn.addEventListener('click', () => {
        cancelVoiceRecording();
        window.JoySync.clearPassphrase();
        joyState.config.passphrase = '';
        joyState.unlocked = false;
        joyState.data = null;
        joyState.showSettings = false;
        joyState.askResult = null;
        joyState.askDraft = '';
        joyState.askError = '';
        joyState.feedbackLoadingIds = new Set();
        joyState.feedbackErrors = {};
        joyState.feedbackAttemptedIds = new Set();
        joyState.backfillRunning = false;
        joyState.pdfUploading = false;
        joyState.pdfAnalyzing = false;
        joyState.pdfError = '';
        joyState.activeTab = 'guide';
        if (window.VaultUI && window.VaultUI.resetState) window.VaultUI.resetState();
        joyState.lockedMode = 'unlock';
        hooks.onStateChange();
        renderView(container);
        hooks.showToast('맞춤 공간을 잠갔습니다');
      });
    }

    // Voice & Composer
    const voiceBtn = container.querySelector('#joy-voice-btn');
    if (voiceBtn) voiceBtn.addEventListener('click', () => toggleVoiceRecording('note'));

    const voiceCancel = container.querySelector('#joy-voice-cancel');
    if (voiceCancel) voiceCancel.addEventListener('click', cancelVoiceRecording);

    // Quick Ask AI bindings
    const askInput = container.querySelector('#joy-ask-input');
    if (askInput) {
      askInput.addEventListener('input', (e) => {
        joyState.askDraft = e.target.value;
      });
      askInput.addEventListener('keydown', (e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
          e.preventDefault();
          runAskQuestion();
        }
      });
    }

    const askVoiceBtn = container.querySelector('#joy-ask-voice-btn');
    if (askVoiceBtn) askVoiceBtn.addEventListener('click', () => toggleVoiceRecording('ask'));

    const askVoiceCancel = container.querySelector('#joy-ask-voice-cancel');
    if (askVoiceCancel) askVoiceCancel.addEventListener('click', cancelVoiceRecording);

    const askSearchCheck = container.querySelector('#joy-ask-search');
    if (askSearchCheck) {
      askSearchCheck.addEventListener('change', (e) => {
        joyState.askUseSearch = e.target.checked;
      });
    }

    const askSubmitBtn = container.querySelector('#joy-ask-submit');
    if (askSubmitBtn) askSubmitBtn.addEventListener('click', runAskQuestion);

    const askClearBtn = container.querySelector('#joy-ask-clear');
    if (askClearBtn) {
      askClearBtn.addEventListener('click', () => {
        joyState.askResult = null;
        joyState.askError = '';
        renderView(container);
      });
    }

    const askSaveNoteBtn = container.querySelector('#joy-ask-save-note');
    if (askSaveNoteBtn) {
      askSaveNoteBtn.addEventListener('click', async () => {
        if (!joyState.askResult || !joyState.askResult.question) return;
        const now = new Date().toISOString();
        const note = {
          id: `n_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          createdAt: now,
          updatedAt: now,
          author: joyState.config.author || '아빠',
          source: 'text',
          text: joyState.askResult.question
        };
        joyState.data.notes = [note, ...(joyState.data.notes || [])];
        await persistData(tr('askSavedToast'));
        if (joyState.config.apiKey && window.JoyAI.isFeedbackEligible(note)) {
          generateFeedbackForNote(note.id);
        }
      });
    }

    const draftInput = container.querySelector('#joy-draft-input');
    if (draftInput) {
      draftInput.addEventListener('input', (e) => {
        joyState.draftText = e.target.value;
        if (!joyState.draftText.trim()) joyState.draftSource = 'text';
      });
    }

    container.querySelectorAll('[data-set-author]').forEach((btn) => {
      btn.addEventListener('click', () => {
        joyState.config.author = btn.dataset.setAuthor;
        window.JoySync.saveDeviceConfig(joyState.config);
        renderView(container);
      });
    });

    const saveNoteBtn = container.querySelector('#joy-save-note');
    if (saveNoteBtn) {
      saveNoteBtn.addEventListener('click', async () => {
        const text = joyState.draftText.trim();
        if (!text) {
          hooks.showToast('기록할 내용을 먼저 입력하거나 말씀해 주세요');
          return;
        }
        const now = new Date().toISOString();
        const note = {
          id: `n_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          createdAt: now,
          updatedAt: now,
          author: joyState.config.author || '아빠',
          source: joyState.draftSource || 'text',
          text
        };
        joyState.data.notes = [note, ...(joyState.data.notes || [])];
        joyState.draftText = '';
        joyState.draftSource = 'text';
        await persistData('기록을 저장했습니다');
        if (joyState.config.apiKey && window.JoyAI.isFeedbackEligible(note)) {
          generateFeedbackForNote(note.id);
        }
      });
    }

    // Settings form
    const settingsForm = container.querySelector('#joy-settings-form');
    if (settingsForm) {
      const providerSel = container.querySelector('#cfg-provider');
      providerSel.addEventListener('change', () => {
        const sttInput = container.querySelector('#cfg-stt-model');
        const agentInput = container.querySelector('#cfg-agent-model');
        if (providerSel.value === 'openai') {
          if (sttInput.value.startsWith('gemini')) sttInput.value = 'gpt-transcribe';
          if (agentInput.value.startsWith('gemini')) agentInput.value = 'gpt-4.1-mini';
        } else {
          if (!sttInput.value.startsWith('gemini')) sttInput.value = 'gemini-3.8-flash';
          if (!agentInput.value.startsWith('gemini')) agentInput.value = 'gemini-3.8-flash';
        }
      });

      settingsForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        joyState.data.baby = {
          name: container.querySelector('#cfg-name').value.trim() || '우리 아기',
          birthDate: container.querySelector('#cfg-birth').value,
          feedingType: container.querySelector('#cfg-feeding').value.trim(),
          basics: container.querySelector('#cfg-basics').value.trim()
        };
        const newGhToken = container.querySelector('#cfg-gh-token').value.trim();
        if (newGhToken && !newGhToken.startsWith('github_pat_') && !newGhToken.startsWith('ghp_')) {
          joyState.statusError = 'GitHub 토큰 형식이 올바르지 않습니다 (github_pat_... 로 시작해야 합니다. 브라우저 자동완성이 비밀번호를 넣었는지 확인해 주세요).';
          renderView(container);
          return;
        }
        joyState.config = {
          ...joyState.config,
          author: container.querySelector('#cfg-author').value,
          provider: container.querySelector('#cfg-provider').value,
          apiKey: container.querySelector('#cfg-apikey').value.trim(),
          sttModel: container.querySelector('#cfg-stt-model').value.trim() || 'gemini-3.8-flash',
          agentModel: container.querySelector('#cfg-agent-model').value.trim() || 'gemini-3.8-flash',
          githubToken: newGhToken,
          githubRepo: container.querySelector('#cfg-gh-repo').value.trim() || window.JoySync.DEFAULT_REPO
        };
        window.JoySync.saveDeviceConfig(joyState.config);
        joyState.showSettings = false;
        await persistData('설정을 저장했습니다');
        if (joyState.config.apiKey) {
          backfillEligibleFeedback();
        }
      });
    }

    const listModelsBtn = container.querySelector('#joy-list-models');
    if (listModelsBtn) {
      listModelsBtn.addEventListener('click', async () => {
        const tempCfg = {
          provider: container.querySelector('#cfg-provider').value,
          apiKey: container.querySelector('#cfg-apikey').value.trim()
        };
        listModelsBtn.disabled = true;
        listModelsBtn.textContent = '조회 중…';
        try {
          joyState.availableModels = await window.JoyAI.fetchAvailableModels(tempCfg);
          joyState.statusError = '';
        } catch (err) {
          joyState.statusError = err.message || '모델 조회 실패';
        } finally {
          renderView(container);
        }
      });
    }

    const copyPairingBtn = container.querySelector('#joy-copy-pairing');
    if (copyPairingBtn) {
      copyPairingBtn.addEventListener('click', async () => {
        try {
          const readVal = (sel, fallback) => {
            const el = container.querySelector(sel);
            return el ? el.value.trim() : (fallback || '');
          };
          const payload = {
            provider: readVal('#cfg-provider', joyState.config.provider) || 'gemini',
            apiKey: readVal('#cfg-apikey', joyState.config.apiKey),
            sttModel: readVal('#cfg-stt-model', joyState.config.sttModel) || 'gemini-3.8-flash',
            agentModel: readVal('#cfg-agent-model', joyState.config.agentModel) || 'gemini-3.8-flash',
            githubToken: readVal('#cfg-gh-token', joyState.config.githubToken),
            githubRepo: readVal('#cfg-gh-repo', joyState.config.githubRepo)
          };

          if (payload.githubToken && !payload.githubToken.startsWith('github_pat_') && !payload.githubToken.startsWith('ghp_')) {
            joyState.statusError = 'GitHub 토큰 형식이 올바르지 않아 연결 코드를 만들 수 없습니다 (github_pat_... 로 시작해야 합니다).';
            renderView(container);
            return;
          }

          // Live-verify the GitHub token before copying so a broken 401 token is never shared
          if (payload.githubToken && payload.githubRepo) {
            copyPairingBtn.disabled = true;
            copyPairingBtn.textContent = '토큰 확인 중…';
            const checkRes = await fetch(`https://api.github.com/repos/${payload.githubRepo}`, {
              headers: {
                Authorization: `Bearer ${payload.githubToken}`,
                Accept: 'application/vnd.github+json'
              },
              cache: 'no-store'
            });
            copyPairingBtn.disabled = false;
            copyPairingBtn.textContent = tr('copyPairCode');
            if (!checkRes.ok) {
              joyState.statusError = `현재 입력된 GitHub 토큰이 유효하지 않습니다 (${checkRes.status}). 유효한 토큰으로 바꾼 뒤 다시 복사해 주세요.`;
              renderView(container);
              return;
            }
          }

          joyState.statusError = '';
          const code = await window.JoyCrypto.encodePairingCode(payload, joyState.config.passphrase);
          if (!payload.apiKey) {
            hooks.copyText(code, '코드 복사됨 (주의: AI API 키가 비어 있어 음성·AI 정리는 미포함)');
          } else if (!payload.githubToken || !payload.githubRepo) {
            hooks.copyText(code, '코드 복사됨 (주의: GitHub 저장소/토큰이 비어 있음)');
          } else {
            hooks.copyText(code, '연결 코드 복사 완료 (토큰 검증 ✓ · AI 키 ✓)');
          }
        } catch (err) {
          copyPairingBtn.disabled = false;
          copyPairingBtn.textContent = tr('copyPairCode');
          joyState.statusError = err.message || '연결 코드 생성 실패';
          renderView(container);
        }
      });
    }

    const exportBtn = container.querySelector('#joy-export-backup');
    if (exportBtn) {
      exportBtn.addEventListener('click', () => {
        window.JoySync.downloadBackupJson(joyState.data);
        hooks.showToast('기록 JSON 백업 파일을 다운로드했습니다');
      });
    }

    // Topic jump links inside synthesis
    container.querySelectorAll('[data-joy-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [stageId, topicId] = btn.dataset.joyJump.split('/');
        hooks.onJumpTopic(stageId, topicId);
      });
    });

    // Notes search & edit & delete & load more
    const notesSearch = container.querySelector('#joy-notes-search');
    if (notesSearch) {
      notesSearch.addEventListener('input', (e) => {
        const pos = e.target.selectionStart;
        joyState.notesQuery = e.target.value;
        joyState.notesLimit = 5;
        renderView(container);
        const reInput = container.querySelector('#joy-notes-search');
        if (reInput) {
          reInput.focus();
          reInput.setSelectionRange(pos, pos);
        }
      });
    }

    container.querySelectorAll('[data-edit-note]').forEach((btn) => {
      btn.addEventListener('click', () => {
        joyState.editingNoteId = btn.dataset.editNote;
        renderView(container);
      });
    });

    container.querySelectorAll('[data-cancel-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        joyState.editingNoteId = null;
        renderView(container);
      });
    });

    container.querySelectorAll('[data-save-edit]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const noteId = btn.dataset.saveEdit;
        const ta = container.querySelector('#joy-edit-textarea');
        const newText = ta ? ta.value.trim() : '';
        if (!newText) {
          hooks.showToast('내용이 비어 있습니다');
          return;
        }
        let editedEligible = false;
        joyState.data.notes = (joyState.data.notes || []).map((n) => {
          if (n.id !== noteId) return n;
          editedEligible = Boolean(n.feedback) || window.JoyAI.isFeedbackEligible(n);
          return {
            ...n,
            text: newText,
            updatedAt: new Date().toISOString(),
            feedback: editedEligible ? null : n.feedback
          };
        });
        joyState.editingNoteId = null;
        await persistData('기록을 수정했습니다');
        if (editedEligible && joyState.config.apiKey) {
          generateFeedbackForNote(noteId);
        }
      });
    });

    container.querySelectorAll('[data-regen-fb]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const noteId = btn.dataset.regenFb;
        if (!joyState.config.apiKey) {
          joyState.showSettings = true;
          joyState.statusError = '피드백을 생성하려면 설정에서 AI API 키를 먼저 입력해 주세요.';
          renderView(container);
          return;
        }
        generateFeedbackForNote(noteId);
      });
    });

    container.querySelectorAll('[data-delete-note]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const noteId = btn.dataset.deleteNote;
        if (!window.confirm('이 기록을 삭제할까요?')) return;
        joyState.data.notes = (joyState.data.notes || []).filter((n) => n.id !== noteId);
        joyState.data.deletedIds = Array.from(new Set([...(joyState.data.deletedIds || []), noteId]));
        await persistData('기록을 삭제했습니다');
      });
    });

    const loadMoreBtn = container.querySelector('#joy-load-more');
    if (loadMoreBtn) {
      loadMoreBtn.addEventListener('click', () => {
        joyState.notesLimit += 20;
        renderView(container);
      });
    }
  }

  window.JoyUI = {
    init,
    renderView,
    getBabyName,
    getCurrentStageId,
    getHomeSummary,
    getSidebarBadge,
    getTopicNote
  };
})();
