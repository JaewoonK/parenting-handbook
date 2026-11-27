# Parenting Handbook (0–12m)

0–12개월 육아 가이드 및 가족용 맞춤 기록 웹앱 (정적 HTML/CSS/JS, 빌드 도구 없음).

- 개발·디자인 원칙: [DESIGN_PRINCIPLES.md](./DESIGN_PRINCIPLES.md)
- 에이전트 지침: [AGENTS.md](./AGENTS.md)

## 구조
- `index.html`, `styles.css`, `app.js`, `i18n.js` — 메인 목차/핸드북 UI, 한/영 전환 및 라우팅
- `data/stage-*.js`, `data/en/stage-*.js` — 시기별 일반 육아 가이드 데이터 (한국어 / English)
- `baby-crypto.js`, `baby-sync.js`, `baby-ai.js`, `baby-ui.js` — 맞춤 기록·음성 받아쓰기·AI 정리 모듈

## 로컬 실행
```bash
open index.html
```
