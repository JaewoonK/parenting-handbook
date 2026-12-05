(function () {
  'use strict';

  const MAX_RECORD_SEC = 300; // 5 minutes safety cap
  const NOTE_FEEDBACK_SINCE = '2026-12-04'; // Auto-feedback applies from this local date onward

  const GEMINI_FALLBACK_MODELS = [
    'gemini-3.8-flash',
    'gemini-3.5-flash-lite',
    'gemini-2.5-flash',
    'gemini-2.0-flash'
  ];

  function getLocalDateStr(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return String(isoStr).slice(0, 10);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  function isFeedbackEligible(note) {
    if (!note || !note.createdAt) return false;
    return getLocalDateStr(note.createdAt) >= NOTE_FEEDBACK_SINCE;
  }

  function calcBabyAge(birthDateStr, refDate = new Date()) {
    if (!birthDateStr) return null;
    const parts = birthDateStr.split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return null;
    const birth = new Date(parts[0], parts[1] - 1, parts[2]);
    const today = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
    const diffMs = today.getTime() - birth.getTime();
    const days = Math.floor(diffMs / 86400000);
    const isEn = window.HandbookI18n && window.HandbookI18n.getLang() === 'en';
    if (days < 0) {
      return { days, label: isEn ? `Due in ${Math.abs(days)}d` : `출산 예정 D${days}`, weeks: 0, months: 0 };
    }
    const weeks = Math.floor(days / 7);
    const remDays = days % 7;
    const months = Math.floor(days / 30.4375);
    const label = isEn
      ? days < 100
        ? `Day ${days} (${weeks}w ${remDays}d)`
        : `Day ${days} (~${months} mo)`
      : days < 100
        ? `생후 D+${days} (${weeks}주 ${remDays}일)`
        : `생후 D+${days} (약 ${months}개월)`;
    return { days, weeks, remDays, months, label };
  }

  function pickAudioMimeType() {
    if (typeof MediaRecorder === 'undefined') return '';
    const candidates = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/mp4',
      'audio/ogg;codecs=opus',
      'audio/ogg'
    ];
    for (const mime of candidates) {
      if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    }
    return '';
  }

  function normalizeMimeForApi(mimeType) {
    if (!mimeType) return 'audio/webm';
    return mimeType.split(';')[0].trim().toLowerCase() || 'audio/webm';
  }

  function extensionForMime(mimeType) {
    const clean = normalizeMimeForApi(mimeType);
    if (clean.includes('mp4') || clean.includes('m4a') || clean.includes('aac')) return 'm4a';
    if (clean.includes('ogg')) return 'ogg';
    if (clean.includes('wav')) return 'wav';
    return 'webm';
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = String(reader.result || '');
        const commaIdx = res.indexOf(',');
        resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
      };
      reader.onerror = () => reject(new Error('오디오 변환에 실패했습니다.'));
      reader.readAsDataURL(blob);
    });
  }

  async function startRecording(onTick, onAutoStop) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('이 브라우저는 마이크 녹음을 지원하지 않습니다 (HTTPS 환경 필요).');
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mimeType = pickAudioMimeType();
    const options = mimeType ? { mimeType } : undefined;
    const recorder = new MediaRecorder(stream, options);
    const chunks = [];
    let seconds = 0;

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const timer = setInterval(() => {
      seconds += 1;
      if (onTick) onTick(seconds);
      if (seconds >= MAX_RECORD_SEC) {
        if (onAutoStop) onAutoStop();
      }
    }, 1000);

    recorder.start();

    function cleanup() {
      clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
    }

    return {
      stop() {
        return new Promise((resolve, reject) => {
          recorder.onstop = () => {
            cleanup();
            const finalMime = recorder.mimeType || mimeType || 'audio/webm';
            const blob = new Blob(chunks, { type: finalMime });
            resolve({ blob, mimeType: finalMime, durationSec: seconds });
          };
          recorder.onerror = (err) => {
            cleanup();
            reject(err.error || new Error('녹음 중 오류가 발생했습니다.'));
          };
          if (recorder.state !== 'inactive') {
            recorder.stop();
          } else {
            cleanup();
            resolve({ blob: new Blob(chunks), mimeType: mimeType || 'audio/webm', durationSec: seconds });
          }
        });
      },
      cancel() {
        recorder.onstop = null;
        if (recorder.state !== 'inactive') {
          try {
            recorder.stop();
          } catch {
            // ignore
          }
        }
        cleanup();
      }
    };
  }

  async function callGeminiWithFallback(apiKey, preferredModel, bodyObj) {
    const modelsToTry = [preferredModel, ...GEMINI_FALLBACK_MODELS.filter((m) => m !== preferredModel)].filter(Boolean);
    let lastErr = null;

    for (const model of modelsToTry) {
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
        const json = await res.json();
        return { json, modelUsed: model };
      }

      const errText = await res.text().catch(() => '');
      lastErr = new Error(`Gemini API 오류 (${res.status}, ${model}): ${errText.slice(0, 180)}`);

      // Only fall back automatically if model not found (404)
      if (res.status !== 404) {
        throw lastErr;
      }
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

  function extractGeminiUsage(json) {
    const u = json && json.usageMetadata;
    if (!u) return null;
    return {
      inputTokens: u.promptTokenCount || 0,
      outputTokens: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0)
    };
  }

  async function transcribeAudio(blob, mimeType, cfg, babyName = '아기') {
    if (!cfg.apiKey) {
      throw new Error('설정에서 AI API 키를 먼저 입력해 주세요.');
    }

    const glossary = `${babyName}, 직수, 유축, 혼합수유, 분유, 수유텀, 트림, 게워냄, 분수토, 태열, 비립종, 황달, 속싸개, 모로반사, 터미타임, 배앓이, 영아산통, 깨시, 먹놀잠, DTaP, RSV, Beyfortus, Tylenol, Motrin, Desitin, Aquaphor, Well-child visit, 이유식, 치발기, 이앓이`;

    if (cfg.provider === 'openai') {
      const formData = new FormData();
      const ext = extensionForMime(mimeType);
      formData.append('file', blob, `memo.${ext}`);
      formData.append('model', cfg.sttModel || 'gpt-transcribe');
      formData.append('language', 'ko');
      formData.append('prompt', `한국어 육아 음성 메모. 자주 나오는 단어: ${glossary}`);

      const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${cfg.apiKey}` },
        body: formData
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`OpenAI 받아쓰기 오류 (${res.status}): ${errText.slice(0, 180)}`);
      }
      const json = await res.json();
      return { text: (json.text || '').trim(), modelUsed: cfg.sttModel || 'gpt-transcribe' };
    }

    // Default: Google Gemini native audio transcription
    const base64Audio = await blobToBase64(blob);
    const cleanMime = normalizeMimeForApi(mimeType);
    const prompt = [
      `다음 한국어 육아 음성 메모를 정확하고 자연스러운 한국어 문장으로 받아적어 주세요.`,
      `규칙:`,
      `1) 말한 내용·숫자(체온, 몸무게, ml, 시간, 횟수 등)·증상을 빠짐없이 충실히 기록하고, 없는 내용을 추측해 덧붙이지 마세요.`,
      `2) '음...', '어...' 같은 단순 말버릇만 깔끔하게 정리하고, 바로 기록으로 저장할 수 있는 본문 텍스트만 출력하세요(설명이나 머리말 금지).`,
      `3) 자주 등장할 수 있는 단어: ${glossary}`
    ].join('\n');

    const { json, modelUsed } = await callGeminiWithFallback(cfg.apiKey, cfg.sttModel || 'gemini-3.8-flash', {
      contents: [
        {
          parts: [
            { text: prompt },
            { inline_data: { mime_type: cleanMime, data: base64Audio } }
          ]
        }
      ],
      generationConfig: { temperature: 0.1 }
    });

    const text = extractGeminiText(json);
    if (!text) throw new Error('음성에서 인식된 내용이 없습니다. 조금 더 크게 말씀해 주세요.');
    return { text, modelUsed, usage: extractGeminiUsage(json) };
  }

  function buildTopicCatalog(stages) {
    const list = [];
    for (const stage of stages || []) {
      for (const topic of stage.topics || []) {
        if (topic.isMythIndex) continue;
        list.push(`${stage.id}/${topic.id}: [${stage.shortLabel}] ${topic.title}`);
      }
    }
    return list;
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

  async function synthesizeJoyGuide(joyData, allStages, cfg) {
    if (!cfg.apiKey) {
      throw new Error('설정에서 AI API 키를 먼저 입력해 주세요.');
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const baby = joyData.baby || { name: '우리 아기' };
    const babyLabel = baby.name || '우리 아기';
    const age = calcBabyAge(baby.birthDate);
    const allNotes = Array.isArray(joyData.notes) ? joyData.notes : [];

    // Keep token usage lean even after hundreds of notes, while preserving all context
    const recentNotes = allNotes.slice(0, 80);
    const olderCount = Math.max(0, allNotes.length - recentNotes.length);

    const formattedNotes = recentNotes
      .slice()
      .reverse()
      .map((n) => {
        const d = (n.createdAt || '').slice(0, 10);
        const noteAge = baby.birthDate && d ? calcBabyAge(baby.birthDate, new Date(d + 'T12:00:00')) : null;
        const ageTag = noteAge && noteAge.days >= 0 ? `D+${noteAge.days}` : '';
        return `- [${d}${ageTag ? ' ' + ageTag : ''} · ${n.author || '부모'}] ${n.text}`;
      })
      .join('\n');

    const catalog = buildTopicCatalog(allStages).join('\n');
    const trackerSummary = formatTrackerForPrompt(joyData.tracker);
    const isEn = window.HandbookI18n && window.HandbookI18n.getLang() === 'en';
    const langInstruction = isEn
      ? 'Write all JSON string values in concise, natural English.'
      : '모든 JSON 텍스트 값은 자연스럽고 간결한 한국어로 작성하세요.';

    const prompt = `당신은 미국소아과학회(AAP), CDC, FDA, WHO 가이드라인에 기반해 미국에서 아이를 키우는 부모에게 실용적이고 간결하게 조언하는 육아 핸드북 에이전트입니다.
아래 아기 기본 정보와 부모가 누적 작성한 기록을 바탕으로, **현재 시점의 맞춤형 육아 정리**를 JSON으로 작성해 주세요. ${langInstruction} (예방접종·정기검진(Well-child visit)·응급번호(911, Poison Control)·일반의약품(Infant Tylenol/Motrin 등)은 미국 기준을 따르며, 한국 전용 제도·BCG·일본뇌염 등은 언급하지 마세요.)

[오늘 날짜]
${todayStr}

[아기 기본 정보]
- 이름: ${babyLabel}
- 생년월일: ${baby.birthDate || '미입력'} (${age ? age.label : '월령 미입력'})
- 수유 방식: ${baby.feedingType || '미입력'}
- 기본 메모: ${baby.basics || '없음'}
${trackerSummary ? `\n[Baby Tracker 최근 수유·기저귀·성장 집계]\n${trackerSummary}\n` : ''}
${olderCount > 0 && joyData.synthesis && joyData.synthesis.profileSummary ? `[이전 누적 요약 (${olderCount}건의 오래된 기록 포함)]\n${joyData.synthesis.profileSummary}\n` : ''}

[부모 누적 기록 (총 ${allNotes.length}건 중 최근 ${recentNotes.length}건, 오래된 순)]
${formattedNotes || '(아직 작성된 기록 없음 — 현재 월령 기준으로 지금 시기에 가장 중요한 포인트를 정리해 주세요.)'}

[일반 핸드북 주제 키 목록]
${catalog}

[작성 원칙 — 매우 중요]
1. **자세하되 최대한 짧고 간결하고 밀도 있게** 작성하세요. 부모가 이미 아는 현재 상태의 단순 반복, 미사여구, 긴 서론·위로 금지.
2. **내용 중복 절대 금지**: \`upcoming\`(앞으로 다가올 변화)과 \`actionPoints\`(지금 ${babyLabel} 특징 기반 실행 포인트)에 같은 내용을 중복해 쓰지 마세요.
3. **\`upcoming\`이 최우선**입니다: 오늘 월령(${age ? age.label : '미입력'}) 기준 앞으로 1~3주 안에 다가올 구체적 변화·예방접종·검진·발달 신호를 미리 대비할 수 있게 핵심만 정리하세요.
4. **\`actionPoints\`**: ${babyLabel}의 관찰된 특징(수유, 수면, 체온, 목욕, 증상 등)과 지금 실행할 구체적 팁을 하나로 합쳐 3~5개만 간결하게 쓰세요(각 1~2문장).
5. 의학적으로 안전을 최우선으로 하며, 주의가 필요한 증상(예: 3개월 미만 38℃ 발열, 흰 변, 분수토, 탈수, 호흡곤란 등)이 기록에 보이면 병원 진료 권고를 명확히 넣으세요.
6. \`topicNotes\`에는 위 [일반 핸드북 주제 키 목록]에 **정확히 존재하는 키**만 사용하세요. 기록과 직접 연관된 주제 3~7개에만 1문장짜리 ${babyLabel} 맞춤 메모를 붙이고 억지로 채우지 마세요.
7. \`relatedTopic\`도 위 키 목록 중 정확히 일치하는 키(없으면 null)를 넣으세요.

[출력 JSON 스키마 (반드시 순수 JSON만 출력)]
{
  "upcoming": [
    {
      "timing": "예: D+28 전후 / 다음 주 / 생후 2개월",
      "title": "미리 알아둘 변화·일정 제목 (15자 내외)",
      "detail": "사전에 준비·인지할 구체적 기준 1~2문장",
      "relatedTopic": "1-3m/vaccines-fever 또는 null"
    }
  ],
  "actionPoints": [
    {
      "title": "아기 특징 + 실행 포인트 제목 (15자 내외)",
      "detail": "관찰된 특징에 맞춘 구체적 행동 1~2문장 (중복·서론 금지)",
      "relatedTopic": "0-1m/feeding 또는 null"
    }
  ],
  "topicNotes": {
    "stageId/topicId": "해당 일반 주제 상단에 보여줄 맞춤 1문장 메모"
  },
  "profileSummary": "내부 장기 기억용 1~2문장 압축 메모 (화면 미표시)"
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
          temperature: 0.3,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: '당신은 미국 소아과(AAP/CDC/WHO) 가이드라인 기반의 간결한 한국어 육아 핸드북 정리 에이전트입니다. 반드시 유효한 JSON만 반환합니다.' },
            { role: 'user', content: prompt }
          ]
        })
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`OpenAI 정리 오류 (${res.status}): ${errText.slice(0, 180)}`);
      }
      const json = await res.json();
      const content = json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content;
      const parsed = parseJsonSafely(content);
      const usage = json.usage
        ? { inputTokens: json.usage.prompt_tokens || 0, outputTokens: json.usage.completion_tokens || 0 }
        : null;
      return {
        synthesis: normalizeSynthesis(parsed, allNotes.length, model, usage),
        usage,
        modelUsed: model
      };
    }

    // Default: Google Gemini
    const { json, modelUsed } = await callGeminiWithFallback(cfg.apiKey, cfg.agentModel || 'gemini-3.8-flash', {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.3,
        responseMimeType: 'application/json'
      }
    });

    const rawText = extractGeminiText(json);
    const parsed = parseJsonSafely(rawText);
    const usage = extractGeminiUsage(json);

    return {
      synthesis: normalizeSynthesis(parsed, allNotes.length, modelUsed, usage),
      usage,
      modelUsed
    };
  }

  function normalizeSynthesis(parsed, noteCount, modelUsed, usage) {
    const actionPoints = Array.isArray(parsed.actionPoints)
      ? parsed.actionPoints
      : Array.isArray(parsed.weeklyFocus)
        ? parsed.weeklyFocus
        : [];
    return {
      generatedAt: new Date().toISOString(),
      noteCountAtGeneration: noteCount,
      modelUsed: modelUsed || '',
      usage: usage || null,
      profileSummary: typeof parsed.profileSummary === 'string' ? parsed.profileSummary : '',
      upcoming: Array.isArray(parsed.upcoming) ? parsed.upcoming : [],
      actionPoints,
      topicNotes: parsed.topicNotes && typeof parsed.topicNotes === 'object' ? parsed.topicNotes : {}
    };
  }

  function extractGroundingSources(json) {
    const meta = json && json.candidates && json.candidates[0] && json.candidates[0].groundingMetadata;
    const chunks = meta && Array.isArray(meta.groundingChunks) ? meta.groundingChunks : [];
    const seen = new Set();
    const sources = [];
    for (const ch of chunks) {
      const web = ch && ch.web;
      if (!web || !web.uri) continue;
      if (seen.has(web.uri)) continue;
      seen.add(web.uri);
      let label = web.title || '';
      if (!label) {
        try {
          label = new URL(web.uri).hostname.replace(/^www\./, '');
        } catch {
          label = web.uri;
        }
      }
      sources.push({ title: label, uri: web.uri });
      if (sources.length >= 5) break;
    }
    return sources;
  }

  async function askBabyQuestion(question, joyData, cfg, opts = {}) {
    if (!cfg.apiKey) {
      throw new Error('설정에서 AI API 키를 먼저 입력해 주세요.');
    }
    const q = String(question || '').trim();
    if (!q) {
      throw new Error('질문을 입력해 주세요.');
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const baby = (joyData && joyData.baby) || { name: '우리 아기' };
    const babyLabel = baby.name || '우리 아기';
    const age = calcBabyAge(baby.birthDate);
    const allNotes = (joyData && Array.isArray(joyData.notes)) ? joyData.notes : [];
    const recentNotes = allNotes.slice(0, 50);

    const formattedNotes = recentNotes
      .slice()
      .reverse()
      .map((n) => {
        const d = (n.createdAt || '').slice(0, 10);
        const noteAge = baby.birthDate && d ? calcBabyAge(baby.birthDate, new Date(d + 'T12:00:00')) : null;
        const ageTag = noteAge && noteAge.days >= 0 ? `D+${noteAge.days}` : '';
        return `- [${d}${ageTag ? ' ' + ageTag : ''} · ${n.author || '부모'}] ${n.text}`;
      })
      .join('\n');

    const trackerSummary = formatTrackerForPrompt(joyData && joyData.tracker);
    const isEn = window.HandbookI18n && window.HandbookI18n.getLang() === 'en';
    const langRule = isEn
      ? 'Write the answer in concise, natural English.'
      : '답변은 간결하고 자연스러운 한국어로 작성하세요.';

    const prompt = `당신은 미국소아과학회(AAP), CDC, FDA, WHO 가이드라인을 최우선으로 참고해 미국에서 아이를 키우는 부모의 실전 질문에 답하는 육아 핸드북 AI입니다.
의학적 지침이 명확한 내용은 미국 소아과 기준(AAP/CDC/HealthyChildren.org)을 최우선으로 하고, 공식 지침이 따로 없는 일상적인 달래기·수면·육아 요령은 실제 부모 경험과 실전 합의도 균형 있게 참고하세요.

[오늘 날짜] ${todayStr}
[아기 정보]
- 이름: ${babyLabel}
- 생년월일: ${baby.birthDate || '미입력'} (${age ? age.label : '월령 미입력'})
- 수유 방식: ${baby.feedingType || '미입력'}
- 기본 메모: ${baby.basics || '없음'}
${trackerSummary ? `\n[Baby Tracker 최근 수유·기저귀·성장 집계]\n${trackerSummary}\n` : ''}
[부모 누적 기록 (최근 ${recentNotes.length}건, 오래된 순)]
${formattedNotes || '(기록 없음)'}

[부모 질문]
${q}

[답변 형식 — 반드시 짧고 밀도 있게]
${langRule}
1. **결론 먼저 (1~2문장)**: 지금 상황이 정상 범위인지, 현재 부모가 하고 있는 대응이 맞는지 바로 답하세요.
2. **핵심 이유 & 해볼 것 (짧은 불릿 3~4개)**: 아기의 현재 월령과 누적 기록을 반영해 구체적인 수치·동작 중심으로 쓰세요.
3. **병원 확인 기준 (해당 시 1문장)**: 주의해야 할 경고 신호가 있을 때만 짧게 덧붙이세요.
- 인사말, 과한 위로 서론, 장황한 반복 금지. 전체 10~15줄 이내로 간결하게 작성하세요.`;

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
          temperature: 0.3,
          max_tokens: 900,
          messages: [
            { role: 'system', content: 'You are a concise, medically grounded US pediatric parenting assistant (AAP/CDC/WHO).' },
            { role: 'user', content: prompt }
          ]
        })
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`OpenAI 질문 오류 (${res.status}): ${errText.slice(0, 180)}`);
      }
      const json = await res.json();
      const text = (json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content || '').trim();
      const usage = json.usage
        ? { inputTokens: json.usage.prompt_tokens || 0, outputTokens: json.usage.completion_tokens || 0 }
        : null;
      return { text, sources: [], usedSearch: false, modelUsed: model, usage };
    }

    // Default: Google Gemini — prefer gemini-4-hydrogen, fallback cleanly to configured agentModel / Flash
    const useSearch = opts.useSearch !== false;
    const preferredOrder = Array.from(
      new Set(['gemini-4-hydrogen', cfg.agentModel, ...GEMINI_FALLBACK_MODELS].filter(Boolean))
    );

    async function callWithOrder(withSearchTool) {
      let lastErr = null;
      for (const model of preferredOrder) {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
        const body = {
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.3,
            maxOutputTokens: 8192
          }
        };
        if (withSearchTool) {
          body.tools = [{ google_search: {} }];
        }
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': cfg.apiKey
          },
          body: JSON.stringify(body)
        });

        if (res.ok) {
          const json = await res.json();
          return { json, modelUsed: model, usedSearch: withSearchTool };
        }

        const errText = await res.text().catch(() => '');
        lastErr = new Error(`Gemini 질문 오류 (${res.status}, ${model}): ${errText.slice(0, 180)}`);
        lastErr.status = res.status;

        // Try next model on 404; bubble up 429/400 so search fallback can catch it
        if (res.status !== 404) {
          throw lastErr;
        }
      }
      throw lastErr || new Error('사용 가능한 Gemini 모델을 찾지 못했습니다.');
    }

    let result;
    let searchFallbackNote = '';
    if (useSearch) {
      try {
        result = await callWithOrder(true);
      } catch (err) {
        // Free-tier keys or unsupported grounding configs return 429/400 — gracefully retry without search tool
        if (err && (err.status === 429 || err.status === 400 || err.status === 403)) {
          result = await callWithOrder(false);
          searchFallbackNote = isEn
            ? 'Web search unavailable on current API tier — answered with model knowledge.'
            : '현재 API 티어에서 웹 검색 미지원으로 모델 기본 지식으로 답변했습니다.';
        } else {
          throw err;
        }
      }
    } else {
      result = await callWithOrder(false);
    }

    let text = extractGeminiText(result.json);
    if (!text && result.usedSearch) {
      // Retry once without search tool if search-grounded response returned empty text
      result = await callWithOrder(false);
      text = extractGeminiText(result.json);
    }
    if (!text) {
      const cand = result.json && result.json.candidates && result.json.candidates[0];
      const reason = (cand && cand.finishReason) || (result.json && result.json.promptFeedback && result.json.promptFeedback.blockReason) || 'EMPTY';
      throw new Error(`답변을 생성하지 못했습니다 (${result.modelUsed}, ${reason}). 다시 시도해 주세요.`);
    }
    const sources = result.usedSearch ? extractGroundingSources(result.json) : [];
    const usage = extractGeminiUsage(result.json);

    return {
      text,
      sources,
      usedSearch: result.usedSearch,
      searchFallbackNote,
      modelUsed: result.modelUsed,
      usage
    };
  }

  async function fetchAvailableModels(cfg) {
    if (!cfg.apiKey) throw new Error('먼저 API 키를 입력해 주세요.');

    if (cfg.provider === 'openai') {
      const res = await fetch('https://api.openai.com/v1/models', {
        headers: { Authorization: `Bearer ${cfg.apiKey}` }
      });
      if (!res.ok) throw new Error(`OpenAI 모델 조회 실패 (${res.status})`);
      const json = await res.json();
      const ids = (json.data || [])
        .map((m) => m.id)
        .filter((id) => /gpt|transcribe|whisper|o3|o4/i.test(id))
        .sort();
      return ids.slice(0, 25);
    }

    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      headers: { 'x-goog-api-key': cfg.apiKey }
    });
    if (!res.ok) throw new Error(`Gemini 모델 조회 실패 (${res.status})`);
    const json = await res.json();
    return (json.models || [])
      .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
      .map((m) => String(m.name || '').replace(/^models\//, ''))
      .filter((id) => /gemini/i.test(id))
      .slice(0, 25);
  }

  function normalizeNoteFeedback(parsed, modelUsed) {
    const rawStatus = String((parsed && parsed.status) || '').trim().toLowerCase();
    const status = rawStatus === 'check' || rawStatus === 'watch' || rawStatus === 'normal' ? rawStatus : 'normal';
    const clean = (v) => (typeof v === 'string' ? v.trim() : '');
    return {
      status,
      verdict: clean(parsed && parsed.verdict),
      manage: clean(parsed && parsed.manage),
      next: clean(parsed && parsed.next),
      redFlag: clean(parsed && parsed.redFlag),
      generatedAt: new Date().toISOString(),
      modelUsed: modelUsed || ''
    };
  }

  async function generateNoteFeedback(targetNote, joyData, cfg) {
    if (!cfg || !cfg.apiKey) {
      throw new Error('설정에서 AI API 키를 먼저 입력해 주세요.');
    }
    if (!targetNote || !String(targetNote.text || '').trim()) {
      throw new Error('피드백할 기록 내용이 없습니다.');
    }

    const baby = (joyData && joyData.baby) || { name: '우리 아기' };
    const babyLabel = baby.name || '우리 아기';
    const noteDateStr = getLocalDateStr(targetNote.createdAt) || new Date().toISOString().slice(0, 10);
    const noteAge = baby.birthDate
      ? calcBabyAge(baby.birthDate, new Date(noteDateStr + 'T12:00:00'))
      : null;
    const allNotes = (joyData && Array.isArray(joyData.notes)) ? joyData.notes : [];

    // Include up to 12 nearby prior notes for continuity without inflating tokens
    const targetTs = new Date(targetNote.createdAt || 0).getTime();
    const contextNotes = allNotes
      .filter((n) => n && n.id !== targetNote.id && new Date(n.createdAt || 0).getTime() <= targetTs)
      .slice(0, 12)
      .reverse()
      .map((n) => {
        const d = getLocalDateStr(n.createdAt);
        const a = baby.birthDate && d ? calcBabyAge(baby.birthDate, new Date(d + 'T12:00:00')) : null;
        const tag = a && a.days >= 0 ? ` D+${a.days}` : '';
        return `- [${d}${tag}] ${n.text}`;
      })
      .join('\n');

    const trackerSummary = formatTrackerForPrompt(joyData && joyData.tracker);
    const isEn = window.HandbookI18n && window.HandbookI18n.getLang() === 'en';
    const langInstruction = isEn
      ? 'Write all JSON string values in ultra-concise, natural English.'
      : '모든 JSON 텍스트 값은 아주 간결하고 자연스러운 한국어로 작성하세요.';

    const prompt = `당신은 미국소아과학회(AAP), CDC, FDA, WHO 기준에 근거해 부모의 개별 육아 기록 바로 옆에 짧은 피드백을 달아주는 소아과 육아 도우미입니다.
${langInstruction} (미국 육아 기준만 사용하며 한국 전용 제도·접종은 언급하지 마세요.)

[아기 정보]
- 이름: ${babyLabel}
- 기록 시점 월령: ${noteAge ? noteAge.label : '미입력'} (생년월일: ${baby.birthDate || '미입력'})
- 수유 방식: ${baby.feedingType || '미입력'}
- 기본 메모: ${baby.basics || '없음'}
${trackerSummary ? `\n[Baby Tracker 최근 수유·기저귀·성장 집계]\n${trackerSummary}\n` : ''}
[직전 참고 기록 (최대 12건)]
${contextNotes || '(없음)'}

[이번 부모 기록 (${noteDateStr}${noteAge && noteAge.days >= 0 ? ` · D+${noteAge.days}` : ''})]
${targetNote.text}

[작성 원칙 — 매우 중요]
1. 부모가 방금 적은 내용을 그대로 반복하거나 인사·위로·미사여구를 쓰지 마세요.
2. 각 필드는 **핵심만 1문장 (최대 60~85자)**으로 고밀도로 쓰세요. 수치·기간·구체적 행동 위주.
3. \`status\`:
   - \`"normal"\`: 현재 월령에서 흔하고 정상적인 변화·기록
   - \`"watch"\`: 일시적일 수 있으나 경과 관찰·관리가 필요한 상태
   - \`"check"\`: 소아과 진료·문의가 권장되는 증상(예: 3개월 미만 38℃ 이상 발열, 호흡곤란, 흰 변, 탈수, 반복 분수토 등)
4. \`verdict\`: 이 변화/상태가 현재 월령에서 정상 범위인지 핵심 해석 1문장.
5. \`manage\`: 지금 부모가 해줄 구체적 관리·대응 1문장 (특별한 조치가 불필요한 단순 기록이면 빈 문자열 \`""\`).
6. \`next\`: 앞으로 며칠~몇 주 사이 어떻게 변할지/지나갈지 1문장 (예측할 변화가 없으면 빈 문자열 \`""\`).
7. \`redFlag\`: 증상·우려 관련 기록일 때만 병원 확인이 필요한 경고 신호 1문장 (해당 없으면 반드시 빈 문자열 \`""\`).

[출력 JSON 스키마 (반드시 순수 JSON만 출력)]
{
  "status": "normal | watch | check",
  "verdict": "정상 여부 및 해석 1문장",
  "manage": "지금 관리·대응 1문장 또는 빈 문자열",
  "next": "앞으로의 변화 흐름 1문장 또는 빈 문자열",
  "redFlag": "병원 확인 기준 1문장 또는 빈 문자열"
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
            { role: 'system', content: 'You are an ultra-concise US pediatric (AAP/CDC/WHO) note-feedback assistant. Return strictly valid JSON.' },
            { role: 'user', content: prompt }
          ]
        })
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`OpenAI 피드백 오류 (${res.status}): ${errText.slice(0, 160)}`);
      }
      const json = await res.json();
      const content = json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content;
      const parsed = parseJsonSafely(content);
      return { feedback: normalizeNoteFeedback(parsed, model), modelUsed: model };
    }

    // Default: Google Gemini
    const { json, modelUsed } = await callGeminiWithFallback(cfg.apiKey, cfg.agentModel || 'gemini-3.8-flash', {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.25,
        responseMimeType: 'application/json'
      }
    });

    const rawText = extractGeminiText(json);
    const parsed = parseJsonSafely(rawText);
    return { feedback: normalizeNoteFeedback(parsed, modelUsed), modelUsed };
  }

  function formatHm(totalMin, isEn) {
    const m = Math.round(Number(totalMin) || 0);
    if (m <= 0) return isEn ? '0m' : '0분';
    const h = Math.floor(m / 60);
    const rem = m % 60;
    if (h === 0) return isEn ? `${rem}m` : `${rem}분`;
    if (rem === 0) return isEn ? `${h}h` : `${h}시간`;
    return isEn ? `${h}h ${rem}m` : `${h}시간 ${rem}분`;
  }

  function computeTrackerStats(tracker) {
    const daysObj = (tracker && tracker.days && typeof tracker.days === 'object') ? tracker.days : {};
    const allDays = Object.values(daysObj)
      .filter((d) => d && d.date)
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));

    if (allDays.length === 0) return null;

    const recentDays = allDays.slice(-7);
    const completeDays = recentDays.filter((d) => !d.isPartial);
    const baseDays = completeDays.length > 0 ? completeDays : recentDays;
    const n = baseDays.length;

    const sum = (arr, fn) => arr.reduce((acc, x) => acc + (Number(fn(x)) || 0), 0);

    const totalFeeds = sum(baseDays, (d) => d.feedingCount);
    const totalNursingMin = sum(baseDays, (d) => d.nursingMin);
    const totalLeftMin = sum(baseDays, (d) => d.leftMin);
    const totalRightMin = sum(baseDays, (d) => d.rightMin);
    const totalBottleOz = sum(baseDays, (d) => d.bottleOz);
    const totalBottleMl = sum(baseDays, (d) => d.bottleMl);
    const feedCounts = baseDays.map((d) => Number(d.feedingCount) || 0);

    const totalDiapers = sum(baseDays, (d) => d.diaperTotal);
    const totalWet = sum(baseDays, (d) => (Number(d.diaperWet) || 0) + (Number(d.diaperMixed) || 0));
    const totalDirty = sum(baseDays, (d) => (Number(d.diaperDirty) || 0) + (Number(d.diaperMixed) || 0));

    const totalSleepMin = sum(baseDays, (d) => d.sleepMin);
    const totalPumpingCount = sum(baseDays, (d) => d.pumpingCount);
    const totalPumpingOz = sum(baseDays, (d) => d.pumpingOz);
    const vitDDays = baseDays.filter((d) => d.vitaminD).length;

    // Exact feeding intervals from feedTimes across recentDays (including partial day)
    const feedTimestamps = [];
    for (const d of recentDays) {
      const times = Array.isArray(d.feedTimes) ? d.feedTimes : [];
      for (const t of times) {
        const m = String(t || '').trim().match(/^(\d{1,2}):(\d{2})$/);
        if (!m) continue;
        const hh = String(Number(m[1])).padStart(2, '0');
        const mm = m[2];
        const ts = new Date(`${d.date}T${hh}:${mm}:00`).getTime();
        if (!isNaN(ts)) feedTimestamps.push({ ts, hour: Number(m[1]) });
      }
    }
    feedTimestamps.sort((a, b) => a.ts - b.ts);

    const gapsMin = [];
    const dayGapsMin = [];
    const nightGapsMin = [];
    for (let i = 1; i < feedTimestamps.length; i++) {
      const diffMin = Math.round((feedTimestamps[i].ts - feedTimestamps[i - 1].ts) / 60000);
      if (diffMin >= 30 && diffMin <= 720) {
        gapsMin.push(diffMin);
        const prevH = feedTimestamps[i - 1].hour;
        if (prevH >= 21 || prevH < 6) {
          nightGapsMin.push(diffMin);
        } else {
          dayGapsMin.push(diffMin);
        }
      }
    }

    const avgIntervalMin = gapsMin.length > 0 ? Math.round(sum(gapsMin, (x) => x) / gapsMin.length) : null;
    const avgDayGapMin = dayGapsMin.length > 0 ? Math.round(sum(dayGapsMin, (x) => x) / dayGapsMin.length) : null;
    const avgNightGapMin = nightGapsMin.length > 0 ? Math.round(sum(nightGapsMin, (x) => x) / nightGapsMin.length) : null;
    const longestStretchMin = gapsMin.length > 0 ? Math.max(...gapsMin) : null;
    const longestNightStretchMin = nightGapsMin.length > 0 ? Math.max(...nightGapsMin) : null;

    // Growth across all stored days
    const weightRecords = allDays
      .filter((d) => d.growth && Number(d.growth.weightKg) > 0)
      .map((d) => ({ date: d.date, kg: Number(d.growth.weightKg), note: d.growth.note || '' }));
    const lengthRecords = allDays
      .filter((d) => d.growth && Number(d.growth.lengthCm) > 0)
      .map((d) => ({ date: d.date, cm: Number(d.growth.lengthCm) }));
    const headRecords = allDays
      .filter((d) => d.growth && Number(d.growth.headCm) > 0)
      .map((d) => ({ date: d.date, cm: Number(d.growth.headCm) }));

    const latestWeight = weightRecords.length > 0 ? weightRecords[weightRecords.length - 1] : null;
    const latestLength = lengthRecords.length > 0 ? lengthRecords[lengthRecords.length - 1] : null;
    const latestHead = headRecords.length > 0 ? headRecords[headRecords.length - 1] : null;

    let weightGainGPerDay = null;
    let weightGainSpanDays = 0;
    if (weightRecords.length >= 2) {
      const last = weightRecords[weightRecords.length - 1];
      // Prefer a comparison point 3–30 days earlier if available, else earliest record
      const lastMs = new Date(`${last.date}T12:00:00`).getTime();
      let ref = weightRecords[0];
      for (let i = weightRecords.length - 2; i >= 0; i--) {
        const diffD = Math.round((lastMs - new Date(`${weightRecords[i].date}T12:00:00`).getTime()) / 86400000);
        if (diffD >= 3) {
          ref = weightRecords[i];
          break;
        }
      }
      const span = Math.round((lastMs - new Date(`${ref.date}T12:00:00`).getTime()) / 86400000);
      if (span >= 1) {
        weightGainGPerDay = Math.round(((last.kg - ref.kg) * 1000) / span);
        weightGainSpanDays = span;
      }
    }

    const lrTotal = totalLeftMin + totalRightMin;

    return {
      totalDaysStored: allDays.length,
      rangeStart: allDays[0].date,
      rangeEnd: allDays[allDays.length - 1].date,
      recentRangeStart: recentDays[0].date,
      recentRangeEnd: recentDays[recentDays.length - 1].date,
      completeDayCount: completeDays.length,
      recentDays,
      avgFeedsPerDay: Number((totalFeeds / n).toFixed(1)),
      minFeeds: Math.min(...feedCounts),
      maxFeeds: Math.max(...feedCounts),
      avgNursingMinPerDay: Math.round(totalNursingMin / n),
      avgMinPerFeed: totalFeeds > 0 && totalNursingMin > 0 ? Math.round(totalNursingMin / totalFeeds) : null,
      leftPct: lrTotal > 0 ? Math.round((totalLeftMin / lrTotal) * 100) : null,
      rightPct: lrTotal > 0 ? Math.round((totalRightMin / lrTotal) * 100) : null,
      avgBottleOzPerDay: Number((totalBottleOz / n).toFixed(1)),
      avgBottleMlPerDay: Math.round(totalBottleMl / n),
      avgIntervalMin,
      avgDayGapMin,
      avgNightGapMin,
      longestStretchMin,
      longestNightStretchMin,
      avgDiapersPerDay: Number((totalDiapers / n).toFixed(1)),
      avgWetPerDay: Number((totalWet / n).toFixed(1)),
      avgDirtyPerDay: Number((totalDirty / n).toFixed(1)),
      avgSleepMinPerDay: Math.round(totalSleepMin / n),
      avgPumpingPerDay: Number((totalPumpingCount / n).toFixed(1)),
      avgPumpingOzPerDay: Number((totalPumpingOz / n).toFixed(1)),
      vitDDays,
      baseDayCount: n,
      latestWeight,
      latestLength,
      latestHead,
      weightGainGPerDay,
      weightGainSpanDays
    };
  }

  function formatTrackerForPrompt(tracker) {
    const stats = computeTrackerStats(tracker);
    if (!stats) return '';
    const lines = [
      `- 기간: ${stats.recentRangeStart} ~ ${stats.recentRangeEnd} (전체 누적 ${stats.totalDaysStored}일, 최근 완료일 ${stats.baseDayCount}일 평균)`
    ];
    const feedParts = [`일 평균 ${stats.avgFeedsPerDay}회 (최소 ${stats.minFeeds}~최대 ${stats.maxFeeds}회)`];
    if (stats.avgNursingMinPerDay > 0) {
      feedParts.push(`직수 일 ${formatHm(stats.avgNursingMinPerDay, false)}`);
      if (stats.avgMinPerFeed) feedParts.push(`1회 평균 ${stats.avgMinPerFeed}분`);
      if (stats.leftPct !== null) feedParts.push(`좌 ${stats.leftPct}% / 우 ${stats.rightPct}%`);
    }
    if (stats.avgBottleOzPerDay > 0) feedParts.push(`젖병 일 ${stats.avgBottleOzPerDay}oz`);
    if (stats.avgBottleMlPerDay > 0) feedParts.push(`젖병 일 ${stats.avgBottleMlPerDay}ml`);
    if (stats.avgIntervalMin) feedParts.push(`전체 평균 수유텀 ${formatHm(stats.avgIntervalMin, false)}`);
    if (stats.avgDayGapMin) feedParts.push(`낮 평균 ${formatHm(stats.avgDayGapMin, false)}`);
    if (stats.avgNightGapMin) feedParts.push(`밤 평균 ${formatHm(stats.avgNightGapMin, false)}`);
    if (stats.longestNightStretchMin || stats.longestStretchMin) {
      feedParts.push(`최장 수유텀 ${formatHm(stats.longestNightStretchMin || stats.longestStretchMin, false)}`);
    }
    lines.push(`- 수유: ${feedParts.join(', ')}`);

    lines.push(
      `- 기저귀: 일 평균 ${stats.avgDiapersPerDay}회 (소변 포함 ${stats.avgWetPerDay}회/일, 대변 포함 ${stats.avgDirtyPerDay}회/일)`
    );

    if (stats.avgSleepMinPerDay > 0) {
      lines.push(`- 수면 기록: 일 평균 ${formatHm(stats.avgSleepMinPerDay, false)}`);
    }
    if (stats.avgPumpingPerDay > 0) {
      lines.push(`- 유축: 일 평균 ${stats.avgPumpingPerDay}회${stats.avgPumpingOzPerDay > 0 ? ` (${stats.avgPumpingOzPerDay}oz)` : ''}`);
    }
    if (stats.vitDDays > 0) {
      lines.push(`- 비타민D 기록: 최근 ${stats.baseDayCount}일 중 ${stats.vitDDays}일`);
    }

    const growthParts = [];
    if (stats.latestWeight) {
      growthParts.push(
        `체중 ${stats.latestWeight.kg}kg (${stats.latestWeight.date}${stats.latestWeight.note ? ', ' + stats.latestWeight.note : ''})`
      );
    }
    if (stats.weightGainGPerDay !== null) {
      growthParts.push(`최근 ${stats.weightGainSpanDays}일간 일평균 ${stats.weightGainGPerDay > 0 ? '+' : ''}${stats.weightGainGPerDay}g/일`);
    }
    if (stats.latestLength) growthParts.push(`키 ${stats.latestLength.cm}cm (${stats.latestLength.date})`);
    if (stats.latestHead) growthParts.push(`두위 ${stats.latestHead.cm}cm (${stats.latestHead.date})`);
    if (growthParts.length > 0) {
      lines.push(`- 성장 측정: ${growthParts.join(' · ')}`);
    }
    return lines.join('\n');
  }

  function normalizeParsedDay(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const dateStr = String(raw.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
    const num = (v) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    };
    const feedTimes = Array.isArray(raw.feedTimes)
      ? raw.feedTimes
          .map((t) => String(t || '').trim())
          .filter((t) => /^\d{1,2}:\d{2}$/.test(t))
          .map((t) => {
            const [h, m] = t.split(':');
            return `${String(Number(h)).padStart(2, '0')}:${m}`;
          })
          .sort()
      : [];
    const g = raw.growth && typeof raw.growth === 'object' ? raw.growth : {};
    const weightKg = Number(g.weightKg) > 0 ? Number(Number(g.weightKg).toFixed(3)) : null;
    const lengthCm = Number(g.lengthCm) > 0 ? Number(Number(g.lengthCm).toFixed(1)) : null;
    const headCm = Number(g.headCm) > 0 ? Number(Number(g.headCm).toFixed(1)) : null;
    const growthNote = typeof g.note === 'string' ? g.note.trim().slice(0, 80) : '';
    const notableNotes = Array.isArray(raw.notableNotes)
      ? raw.notableNotes.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 6)
      : [];

    return {
      date: dateStr,
      isPartial: Boolean(raw.isPartial),
      feedingCount: Math.round(num(raw.feedingCount)),
      nursingMin: Math.round(num(raw.nursingMin)),
      leftMin: Math.round(num(raw.leftMin)),
      rightMin: Math.round(num(raw.rightMin)),
      bottleOz: Number(num(raw.bottleOz).toFixed(2)),
      bottleMl: Math.round(num(raw.bottleMl)),
      feedTimes,
      diaperTotal: Math.round(num(raw.diaperTotal)),
      diaperWet: Math.round(num(raw.diaperWet)),
      diaperDirty: Math.round(num(raw.diaperDirty)),
      diaperMixed: Math.round(num(raw.diaperMixed)),
      diaperDry: Math.round(num(raw.diaperDry)),
      sleepMin: Math.round(num(raw.sleepMin)),
      sleepCount: Math.round(num(raw.sleepCount)),
      pumpingCount: Math.round(num(raw.pumpingCount)),
      pumpingOz: Number(num(raw.pumpingOz).toFixed(2)),
      vitaminD: Boolean(raw.vitaminD),
      growth: weightKg || lengthCm || headCm ? { weightKg, lengthCm, headCm, note: growthNote } : null,
      notableNotes,
      updatedAt: new Date().toISOString()
    };
  }

  async function parseBabyTrackerPdf(file, cfg) {
    if (!cfg || !cfg.apiKey) {
      throw new Error('설정에서 AI API 키를 먼저 입력해 주세요.');
    }
    if (cfg.provider === 'openai') {
      throw new Error('PDF 자동 분석은 현재 Google Gemini API 키에서 지원합니다.');
    }
    if (!file) {
      throw new Error('PDF 파일을 선택해 주세요.');
    }
    if (file.size > 15 * 1024 * 1024) {
      throw new Error('PDF 파일 크기는 15MB 이하만 업로드할 수 있습니다.');
    }

    const base64Pdf = await blobToBase64(file);
    const prompt = `Extract daily baby tracking records from this Baby Tracker PDF report into strict JSON.
Read EVERY daily table section (e.g., "Sun, November 29, 2026" ... through the final day) and its summary lines.

Rules:
1. Convert every day header into "YYYY-MM-DD".
2. Use the daily summary lines (Nursing total min, Left/Right min, feeding count, Bottle oz/ml, Diaper wet/dirty/mixed/dry, Sleep, Pumping) AND the individual event rows.
3. For \`feedTimes\`, list every Feeding start time on that day in 24-hour "HH:MM" format (e.g. "2:15 AM" -> "02:15", "1:30 PM" -> "13:30", "12:10 AM" -> "00:10").
4. Set \`isPartial: true\` ONLY for the very last day of the report if the report was exported mid-day (e.g., last logged event is before 18:00 / 6:00 PM AND count is clearly much lower than other days); otherwise \`false\`.
5. For \`growth\`, extract any Weight (convert lb/oz to kg if needed, or keep kg), Length (cm), Head size (cm), and short condition note (e.g. "naked", "clothed") on that day. Omit or set null if no growth entry on that day.
6. Set \`vitaminD: true\` if Vitamin D / Medication vitamin D is logged on that day.
7. In \`notableNotes\`, include up to 4 short notable notes from the right column (e.g. bath, unusually large stool, spit-up, medication); ignore routine wash/bidet notes.
8. Do NOT invent any data not present in the PDF. Return strictly valid JSON only.

Output JSON schema:
{
  "rangeStart": "YYYY-MM-DD",
  "rangeEnd": "YYYY-MM-DD",
  "days": [
    {
      "date": "YYYY-MM-DD",
      "isPartial": false,
      "feedingCount": 8,
      "nursingMin": 240,
      "leftMin": 120,
      "rightMin": 120,
      "bottleOz": 0,
      "bottleMl": 0,
      "feedTimes": ["02:00", "05:00"],
      "diaperTotal": 9,
      "diaperWet": 4,
      "diaperDirty": 3,
      "diaperMixed": 2,
      "diaperDry": 0,
      "sleepMin": 0,
      "sleepCount": 0,
      "pumpingCount": 0,
      "pumpingOz": 0,
      "vitaminD": true,
      "growth": { "weightKg": 3.8, "lengthCm": 52, "headCm": 36, "note": "naked" },
      "notableNotes": ["bath"]
    }
  ]
}`;

    const { json, modelUsed } = await callGeminiWithFallback(cfg.apiKey, cfg.agentModel || 'gemini-3.8-flash', {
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

    const rawText = extractGeminiText(json);
    const parsed = parseJsonSafely(rawText);
    const days = Array.isArray(parsed && parsed.days)
      ? parsed.days.map(normalizeParsedDay).filter(Boolean)
      : [];

    if (days.length === 0) {
      throw new Error('PDF에서 일별 기록을 찾지 못했습니다. Baby Tracker 리포트 PDF인지 확인해 주세요.');
    }

    days.sort((a, b) => a.date.localeCompare(b.date));
    return {
      rangeStart: days[0].date,
      rangeEnd: days[days.length - 1].date,
      days,
      modelUsed,
      usage: extractGeminiUsage(json)
    };
  }

  function normalizeTrackerAnalysis(parsed, stats, modelUsed, usage) {
    const clean = (v) => (typeof v === 'string' ? v.trim() : '');
    const patterns = Array.isArray(parsed && parsed.patterns)
      ? parsed.patterns
          .filter((p) => p && (p.label || p.detail))
          .slice(0, 4)
          .map((p) => {
            const st = String(p.status || '').trim().toLowerCase();
            return {
              label: clean(p.label),
              status: st === 'check' || st === 'watch' || st === 'normal' ? st : 'normal',
              detail: clean(p.detail)
            };
          })
      : [];
    const tips = Array.isArray(parsed && parsed.tips)
      ? parsed.tips.map((t) => clean(t)).filter(Boolean).slice(0, 3)
      : [];

    return {
      generatedAt: new Date().toISOString(),
      rangeStart: stats ? stats.recentRangeStart : '',
      rangeEnd: stats ? stats.recentRangeEnd : '',
      modelUsed: modelUsed || '',
      usage: usage || null,
      summary: clean(parsed && parsed.summary),
      patterns,
      nextShift: clean(parsed && parsed.nextShift),
      tips
    };
  }

  async function analyzeTrackerPatterns(joyData, cfg) {
    if (!cfg || !cfg.apiKey) {
      throw new Error('설정에서 AI API 키를 먼저 입력해 주세요.');
    }
    const stats = computeTrackerStats(joyData && joyData.tracker);
    if (!stats) {
      throw new Error('분석할 트래커 기록이 없습니다.');
    }

    const baby = (joyData && joyData.baby) || { name: '우리 아기' };
    const babyLabel = baby.name || '우리 아기';
    const age = calcBabyAge(baby.birthDate);
    const trackerSummary = formatTrackerForPrompt(joyData.tracker);

    const dailyLines = stats.recentDays
      .map((d) => {
        const g = d.growth
          ? ` | 성장: ${[
              d.growth.weightKg ? `${d.growth.weightKg}kg` : '',
              d.growth.lengthCm ? `키 ${d.growth.lengthCm}cm` : '',
              d.growth.headCm ? `두위 ${d.growth.headCm}cm` : ''
            ]
              .filter(Boolean)
              .join(', ')}${d.growth.note ? `(${d.growth.note})` : ''}`
          : '';
        const notes = Array.isArray(d.notableNotes) && d.notableNotes.length > 0 ? ` | 메모: ${d.notableNotes.join(', ')}` : '';
        return `- ${d.date}${d.isPartial ? ' (부분기록)' : ''}: 수유 ${d.feedingCount}회 (${formatHm(d.nursingMin, false)}, L ${d.leftMin}m / R ${d.rightMin}m, 시각: ${(d.feedTimes || []).join(', ')}) | 기저귀 ${d.diaperTotal}회 (소변${d.diaperWet}/대변${d.diaperDirty}/혼합${d.diaperMixed})${g}${notes}`;
      })
      .join('\n');

    const recentNotes = (Array.isArray(joyData.notes) ? joyData.notes : [])
      .slice(0, 10)
      .reverse()
      .map((n) => `- [${getLocalDateStr(n.createdAt)}] ${n.text}`)
      .join('\n');

    const isEn = window.HandbookI18n && window.HandbookI18n.getLang() === 'en';
    const langInstruction = isEn
      ? 'Write all JSON string values in ultra-concise, natural English.'
      : '모든 JSON 텍스트 값은 아주 간결하고 밀도 높은 한국어로 작성하세요.';

    const prompt = `당신은 미국소아과학회(AAP), CDC, WHO 기준에 근거해 Baby Tracker 일별 수유·기저귀·성장 데이터를 분석하는 소아과 육아 도우미입니다.
${langInstruction} (미국 육아 기준만 사용. 미사여구·위로·단순 수치 반복 금지.)

[아기 정보]
- 이름: ${babyLabel}
- 현재 월령: ${age ? age.label : '미입력'} (생년월일: ${baby.birthDate || '미입력'})
- 수유 방식: ${baby.feedingType || '미입력'}
- 기본 메모: ${baby.basics || '없음'}

[트래커 집계 요약]
${trackerSummary}

[최근 일별 상세]
${dailyLines}

[최근 부모 메모 (참고용)]
${recentNotes || '(없음)'}

[작성 원칙 — 매우 중요]
1. **초간결·고밀도**: 부모가 위 카드에서 이미 보는 숫자를 장황하게 다시 읊지 말고, **현재 월령 기준 정상 여부와 의미(해석)**만 짧게 쓰세요.
2. **데이터 신뢰도 기준**:
   - **수유 기록은 빠짐없이 100% 정확하게 기록**되어 있습니다. **수유텀(낮 평균 vs 밤 평균, 야간 최장 텀), 1회 수유시간, 일 횟수, 좌우 균형, 시간대 규칙성** 분석을 항상 최우선으로 포함하세요.
   - 기저귀 기록은 약 95% 정확하며 연속 배변을 하나로 합치거나 간혹 누락될 수 있으므로, 소변/대변 횟수는 보수적 하한으로 참고하세요.
   - 부분 기록일(\`(부분기록)\`)은 하루가 덜 끝난 날이므로 횟수 감소로 오해하지 마세요. 체중 비교 시 옷/기저귀 착용 메모가 있으면 감안해 해석하세요.
3. \`summary\`: 전체 패턴 핵심 요약 1~2문장(수유텀·수유 리듬 중심).
4. \`patterns\`: 3개 항목만 (\`수유텀 · 수유 패턴\`, \`배변 · 소변\`, \`성장 · 체중\` — 수면 기록이 있으면 최대 4개). 첫 번째 항목(\`수유텀 · 수유 패턴\`)은 낮/밤 수유텀, 1회 수유시간, 일 횟수·좌우 균형이 현재 월령에서 적절한지 명확히 2문장으로 쓰세요. 각 \`status\`는 \`normal\` / \`watch\` / \`check\`.
5. \`nextShift\`: 현재 월령(${age ? age.label : '미입력'}) 기준 앞으로 1~3주 사이 **수유텀·수유시간·야간 통잠/수유 간격·배변 횟수**가 어떻게 바뀔지 1~2문장.
6. \`tips\`: 지금 당장 참고할 구체적 관리 포인트 2~3개 (각 1문장).

[출력 JSON 스키마 (반드시 순수 JSON만 출력)]
{
  "summary": "수유텀·전체 패턴 핵심 요약 1~2문장",
  "patterns": [
    { "label": "수유텀 · 수유 패턴", "status": "normal", "detail": "낮/밤 수유텀·1회 수유시간·일 횟수·좌우 균형 해석 2문장" },
    { "label": "배변 · 소변", "status": "normal", "detail": "소변/대변 횟수·수분 충족 해석 1~2문장" },
    { "label": "성장 · 체중", "status": "normal", "detail": "체중·키·두위 증가 추이 해석 1~2문장" }
  ],
  "nextShift": "앞으로 1~3주 예상되는 수유텀·패턴 변화 1~2문장",
  "tips": ["실전 팁 1", "실전 팁 2"]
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
            { role: 'system', content: 'You are a concise US pediatric (AAP/WHO) pattern analyst. Return strictly valid JSON.' },
            { role: 'user', content: prompt }
          ]
        })
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`OpenAI 패턴 분석 오류 (${res.status}): ${errText.slice(0, 160)}`);
      }
      const json = await res.json();
      const content = json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content;
      const parsed = parseJsonSafely(content);
      const usage = json.usage
        ? { inputTokens: json.usage.prompt_tokens || 0, outputTokens: json.usage.completion_tokens || 0 }
        : null;
      return { analysis: normalizeTrackerAnalysis(parsed, stats, model, usage), modelUsed: model, usage };
    }

    const { json, modelUsed } = await callGeminiWithFallback(cfg.apiKey, cfg.agentModel || 'gemini-3.8-flash', {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.25,
        responseMimeType: 'application/json'
      }
    });

    const rawText = extractGeminiText(json);
    const parsed = parseJsonSafely(rawText);
    const usage = extractGeminiUsage(json);
    return { analysis: normalizeTrackerAnalysis(parsed, stats, modelUsed, usage), modelUsed, usage };
  }

  window.JoyAI = {
    NOTE_FEEDBACK_SINCE,
    getLocalDateStr,
    isFeedbackEligible,
    formatHm,
    calcBabyAge,
    startRecording,
    transcribeAudio,
    synthesizeJoyGuide,
    askBabyQuestion,
    generateNoteFeedback,
    computeTrackerStats,
    formatTrackerForPrompt,
    parseBabyTrackerPdf,
    analyzeTrackerPatterns,
    fetchAvailableModels
  };
})();
