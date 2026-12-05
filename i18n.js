(function () {
  'use strict';

  const LANG_KEY = 'handbook_lang_v1';

  const DICT = {
    ko: {
      brandTitle: '육아 핸드북',
      brandSub: '0–12개월 · 미리 공부하는 실전 요약',
      menu: '목차',
      close: '닫기',
      search: '검색',
      searchPlaceholder: '키워드 검색 (예: 과열, 카시트, 꿀)',
      searchCount: '검색 결과 {n}건',
      searchEmpty: '"{q}"에 대한 검색 결과가 없습니다.',
      stageLabel: '시기 선택',
      readProgress: '{r}/{t} 읽음',
      shortcutHint: '단축키: <kbd>/</kbd> 검색 · <kbd>←</kbd><kbd>→</kbd> 이전/다음',
      homeTitle: '목차',
      homeBreadcrumb: '육아 핸드북 · 전체 목차',
      homeSubtitle: '필요한 주제를 눌러 한 화면씩 집중해서 보세요.',
      currentStageBadge: '현재 시기',
      backToHome: '← 목차',
      openBabySpace: '맞춤 페이지 열기 →',
      setupBabyHint: '우리 아기 맞춤 기록·일정 연결하기 →',
      nextUpcomingLabel: '다가오는 일정',
      copySummary: '요약 복사',
      copyLink: '링크 복사',
      markRead: '읽음 표시',
      markedRead: '✓ 읽음',
      tldrLabel: '핵심',
      mythsHeading: '당연한 줄 알았던 오해 vs 팩트',
      badgeMyth: '오해',
      badgeFact: '팩트',
      metricsHeading: '핵심 수치 · 기준',
      guideHeading: '실전 가이드',
      previewLabel: '미리 알아둘 다음 변화',
      redFlagsHeading: '바로 병원 · 응급실 갈 신호',
      prevLabel: '← 이전 ({stage})',
      nextLabel: '다음 ({stage}) →',
      viewDetail: '자세히 보기 →',
      filterAll: '전체 ({n})',
      disclaimer: '미국소아과학회(AAP) · CDC · FDA · WHO 기준을 바탕으로 정리한 가족 학습용 요약입니다. 아기별 특이사항이나 응급 증상은 반드시 소아과 전문의(Pediatrician / ER)의 진료를 우선합니다.',
      toastLinkCopied: '현재 주제 링크를 복사했습니다',
      toastSummaryCopied: '공유용 핵심 요약을 복사했습니다',
      toastCopyFail: '복사에 실패했습니다. 직접 선택해 복사해 주세요.',
      babyNavLockedTitle: '우리 아기 맞춤',
      babyNavLockedSub: '잠김 🔒',
      babyNavUnlockedSuffix: ' 맞춤',
      babyTopicNoteSuffix: ' 맞춤 메모',
      babyPageBtnSuffix: ' 페이지 →',
      babyMobileStage: '우리 아기',
      // #baby view strings
      babyLockedCrumb: '우리 아기 맞춤 공간 · 비공개 암호화',
      babyLockedTitle: '우리 아기 맞춤 핸드북',
      babyLockedProt: '보호',
      babyLockedTldr: '생년월일·체중·관찰 메모는 가족 비밀번호로 암호화되어 별도 비공개 저장소에만 보관됩니다.',
      tabUnlock: '비밀번호로 열기',
      tabSetup: '처음 시작하기',
      tabPair: '가족 기기 연결',
      familyPw: '가족 비밀번호',
      familyPwPh: '가족이 정한 비밀번호 입력',
      privateRepoOpt: '비공개 저장소 (선택 · 새 기기일 때)',
      ghTokenOpt: 'GitHub 토큰 (선택 · 교체 시 입력)',
      ghTokenOptPh: 'github_pat_... (저장돼 있으면 비워두세요)',
      opening: '여는 중…',
      openBtn: '열기',
      unlockHint: '이미 저장된 기록을 불러올 때는 여기서 여시면 됩니다. 다른 기기나 배우자 기기는 <strong>가족 기기 연결</strong>을 사용하세요.',
      pairHint: '먼저 설정한 기기의 <strong>설정 → 가족 기기 연결 코드 복사</strong>에서 받은 코드를 붙여넣으면, 내 다른 기기(폰·데스크톱)나 배우자 기기에서도 API 키·비공개 저장소·토큰이 한 번에 연결됩니다.',
      pairCodeLabel: '가족 기기 연결 코드',
      pairAuthorLabel: '이 기기 작성자 표시',
      authorDad: '아빠',
      authorMom: '엄마',
      connecting: '연결 중…',
      connectOpen: '연결하고 열기',
      updateGuide: '맞춤 정리 업데이트',
      updatingGuide: '정리 중…',
      refresh: '새로고침',
      settings: '설정',
      lock: '잠금',
      localModeTag: ' · (로컬 모드)',
      bannerUpdateBtn: '지금 업데이트',
      composerHeading: '빠른 기록 남기기 (음성 · 텍스트)',
      voiceStart: '● 말해서 받아쓰기',
      voiceStop: '■ 녹음 종료',
      voiceTranscribing: '음성 받아쓰는 중…',
      cancel: '취소',
      draftPh: '말로 받아쓰거나 한두 줄로 편하게 적으세요. (예: 오늘 체중 3.8kg. 밤 9시 수유 후 트림 안 돼서 게워냄.)',
      archiveNoteHint: '기록은 자동 삭제되지 않고 영구 누적됩니다.',
      saveNote: '기록 저장',
      saving: '저장 중…',
      upcomingHeading: '곧 다가올 변화 · 미리 볼 일정',
      studyAhead: '미리 공부하기',
      relatedGuide: '관련 가이드',
      pointsHeadingSuffix: ' 맞춤 포인트',
      lastUpdated: '마지막 정리',
      tokensLabel: '토큰',
      emptySynthHint: '아직 맞춤 정리가 없습니다. 기록을 남긴 뒤 상단의 <strong>맞춤 정리 업데이트</strong>를 누르면 다가올 변화와 맞춤 포인트가 채워집니다.',
      archiveHeading: '누적 기록 ({n}건 · 영구 보관)',
      archiveSearchPh: '과거 기록 검색…',
      archiveNoMatch: '검색과 일치하는 기록이 없습니다.',
      archiveEmpty: '아직 작성된 기록이 없습니다. 위에서 첫 기록을 남겨보세요.',
      voiceBadge: '음성',
      editedBadge: '수정됨',
      editBtn: '수정',
      deleteBtn: '삭제',
      saveEditBtn: '수정 저장',
      loadMoreNotes: '이전 기록 더 보기 ({n}건 남음)',
      settingsTitle: '설정 · 기기 연결 · 백업',
      saveSettings: '설정 저장',
      copyPairCode: '가족 기기 연결 코드 복사',
      exportBackup: '원본 JSON 백업',
      confirmDelete: '이 기록을 삭제할까요?',
      askHeading: 'AI에게 짧게 물어보기',
      askPh: '아기 월령과 누적 기록을 참고해 짧게 답해드립니다. (예: 깨자마자 심하게 울고 5분쯤 안아야 진정되는데 원래 그런가요?)',
      askVoiceBtn: '● 말하기',
      askSearchToggle: '웹 검색',
      askSubmit: '물어보기',
      askLoading: '답변 찾는 중…',
      askSources: '참고 출처',
      askSaveAsNote: '질문을 기록에 저장',
      askClear: '닫기',
      askSearchUsed: '웹 검색 ✓',
      askSavedToast: '질문 내용을 누적 기록에 저장했습니다',
      fbLabel: 'AI 피드백',
      fbStatusNormal: '정상 범위',
      fbStatusWatch: '관찰·관리',
      fbStatusCheck: '소아과 확인',
      fbVerdict: '해석',
      fbManage: '관리',
      fbNext: '다음 변화',
      fbRedFlag: '병원 확인',
      fbLoading: '피드백 정리 중…',
      fbRetry: '피드백 받기',
      fbRegen: '다시',
      fbNoKey: 'AI 키 설정 후 자동 피드백'
    },
    en: {
      brandTitle: 'Parenting Handbook',
      brandSub: '0–12 mo · Proactive Concise Guide',
      menu: 'Menu',
      close: 'Close',
      search: 'Search',
      searchPlaceholder: 'Search (e.g. fever, car seat, honey)',
      searchCount: '{n} results',
      searchEmpty: 'No results for "{q}".',
      stageLabel: 'Stages',
      readProgress: '{r}/{t} read',
      shortcutHint: 'Keys: <kbd>/</kbd> search · <kbd>←</kbd><kbd>→</kbd> prev/next',
      homeTitle: 'Contents',
      homeBreadcrumb: 'Parenting Handbook · Contents',
      homeSubtitle: 'Pick a topic to study one focused screen at a time.',
      currentStageBadge: 'Current',
      backToHome: '← Contents',
      openBabySpace: 'Open personal page →',
      setupBabyHint: 'Connect baby profile & personalized notes →',
      nextUpcomingLabel: 'Coming up',
      copySummary: 'Copy summary',
      copyLink: 'Copy link',
      markRead: 'Mark read',
      markedRead: '✓ Read',
      tldrLabel: 'TL;DR',
      mythsHeading: 'Common Myths vs. Facts',
      badgeMyth: 'Myth',
      badgeFact: 'Fact',
      metricsHeading: 'Key Numbers & Thresholds',
      guideHeading: 'Practical Guide',
      previewLabel: 'What’s Coming Next',
      redFlagsHeading: 'Call Pediatrician / ER Red Flags',
      prevLabel: '← Prev ({stage})',
      nextLabel: 'Next ({stage}) →',
      viewDetail: 'Read full topic →',
      filterAll: 'All ({n})',
      disclaimer: 'Based on AAP, CDC, FDA, and WHO guidelines for quick family reference. Always prioritize your pediatrician or ER for urgent or individual medical concerns.',
      toastLinkCopied: 'Topic link copied',
      toastSummaryCopied: 'Summary copied to clipboard',
      toastCopyFail: 'Copy failed. Please copy manually.',
      babyNavLockedTitle: 'My Baby',
      babyNavLockedSub: 'Locked 🔒',
      babyNavUnlockedSuffix: '',
      babyTopicNoteSuffix: '’s Note',
      babyPageBtnSuffix: '’s page →',
      babyMobileStage: 'Personal',
      // #baby view strings
      babyLockedCrumb: 'Personal Space · Private Encrypted',
      babyLockedTitle: 'My Baby Handbook',
      babyLockedProt: 'Private',
      babyLockedTldr: 'Birth date, weight, and notes are encrypted with your family passphrase and stored only in your separate private repository.',
      tabUnlock: 'Unlock',
      tabSetup: 'First-time Setup',
      tabPair: 'Pair Device',
      familyPw: 'Family Passphrase',
      familyPwPh: 'Enter family passphrase',
      privateRepoOpt: 'Private Repo (optional · new device)',
      ghTokenOpt: 'GitHub Token (optional · if updating)',
      ghTokenOptPh: 'github_pat_... (leave blank if saved)',
      opening: 'Unlocking…',
      openBtn: 'Unlock',
      unlockHint: 'Use this if your records are already saved. On a second device or partner’s phone, use <strong>Pair Device</strong>.',
      pairHint: 'Paste the code from <strong>Settings → Copy Device Pairing Code</strong> on your first device to sync API key, private repo, and token in one step.',
      pairCodeLabel: 'Device Pairing Code',
      pairAuthorLabel: 'Author on this device',
      authorDad: 'Dad',
      authorMom: 'Mom',
      connecting: 'Connecting…',
      connectOpen: 'Connect & Unlock',
      updateGuide: 'Update Guide',
      updatingGuide: 'Updating…',
      refresh: 'Refresh',
      settings: 'Settings',
      lock: 'Lock',
      localModeTag: ' · (Local)',
      bannerUpdateBtn: 'Update now',
      composerHeading: 'Quick Note (Voice · Text)',
      voiceStart: '● Record Voice',
      voiceStop: '■ Stop',
      voiceTranscribing: 'Transcribing…',
      cancel: 'Cancel',
      draftPh: 'Dictate or jot 1–2 lines (e.g. 8.4 lb today, spit up after 9 PM feed, loved 99°F bath).',
      archiveNoteHint: 'Notes are never auto-deleted — kept permanently.',
      saveNote: 'Save Note',
      saving: 'Saving…',
      upcomingHeading: 'Coming Up · Prepare Ahead',
      studyAhead: 'Study ahead',
      relatedGuide: 'Related guide',
      pointsHeadingSuffix: '’s Key Points',
      lastUpdated: 'Last updated',
      tokensLabel: 'tokens',
      emptySynthHint: 'No personalized guide yet. Add a note above and click <strong>Update Guide</strong> to generate upcoming milestones and tailored tips.',
      archiveHeading: 'All Notes ({n} · Permanent)',
      archiveSearchPh: 'Search notes…',
      archiveNoMatch: 'No matching notes found.',
      archiveEmpty: 'No notes yet. Add your first note above.',
      voiceBadge: 'Voice',
      editedBadge: 'Edited',
      editBtn: 'Edit',
      deleteBtn: 'Delete',
      saveEditBtn: 'Save',
      loadMoreNotes: 'Load more ({n} older)',
      settingsTitle: 'Settings · Pairing · Backup',
      saveSettings: 'Save Settings',
      copyPairCode: 'Copy Device Pairing Code',
      exportBackup: 'Download JSON Backup',
      confirmDelete: 'Delete this note?',
      askHeading: 'Ask AI (Uses Baby’s Notes)',
      askPh: 'Ask a quick question — uses baby’s age and saved notes for a concise answer.',
      askVoiceBtn: '● Dictate',
      askSearchToggle: 'Web search',
      askSubmit: 'Ask',
      askLoading: 'Thinking…',
      askSources: 'Sources',
      askSaveAsNote: 'Save question to notes',
      askClear: 'Clear',
      askSearchUsed: 'Web search ✓',
      askSavedToast: 'Saved question to notes',
      fbLabel: 'AI Note',
      fbStatusNormal: 'Normal',
      fbStatusWatch: 'Watch',
      fbStatusCheck: 'Check Ped.',
      fbVerdict: 'Status',
      fbManage: 'Care',
      fbNext: 'Next',
      fbRedFlag: 'Call Ped.',
      fbLoading: 'Adding feedback…',
      fbRetry: 'Get feedback',
      fbRegen: 'Retry',
      fbNoKey: 'Add AI key for auto-feedback'
    }
  };

  let currentLang = loadLang();

  function loadLang() {
    try {
      const saved = localStorage.getItem(LANG_KEY);
      if (saved === 'en' || saved === 'ko') return saved;
    } catch {
      // ignore
    }
    return 'ko';
  }

  function getLang() {
    return currentLang;
  }

  function setLang(lang) {
    currentLang = lang === 'en' ? 'en' : 'ko';
    try {
      localStorage.setItem(LANG_KEY, currentLang);
    } catch {
      // ignore
    }
    document.documentElement.lang = currentLang;
  }

  function t(key, vars) {
    const pack = DICT[currentLang] || DICT.ko;
    let str = pack[key] !== undefined ? pack[key] : (DICT.ko[key] || key);
    if (vars) {
      for (const k of Object.keys(vars)) {
        str = str.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      }
    }
    return str;
  }

  function getStages() {
    if (currentLang === 'en' && Array.isArray(window.PARENTING_STAGES_EN) && window.PARENTING_STAGES_EN.length > 0) {
      return window.PARENTING_STAGES_EN;
    }
    return window.PARENTING_STAGES || [];
  }

  document.documentElement.lang = currentLang;

  window.HandbookI18n = {
    getLang,
    setLang,
    t,
    getStages
  };
})();
