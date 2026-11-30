# 이모티미 · EmotiMe

> **내 얼굴로 만드는 3초 이모티콘, 오늘 쓸 답장까지.**
> 셀카 1장 → 캐릭터 시트 → 12/24컷 팩 → 매일 아침 오늘의 답장 추천 → 실물 굿즈

유료 미니앱(앱인토스 · PWA)을 목표로 하는 **개인 사진 기반 이모티콘 제작 서비스**입니다.
레거시 코드(v0.1.0)는 전면 초기화했고, 현재 저장소는 **v0.2.0 동작하는 제품**입니다.

---

## 2026-11-27 결제 개편 상태

신규 웹 판매는 **본인 소유의 지정 12컷 완성팩 3종(일반 5,900원·반려동물 6,900원·2인 7,900원)**뿐입니다. 크레딧 충전/크레딧 포함 Pro 신규 주문과 신규 무료 크레딧 적립은 종료하고, 기존 잔액·구매 계약·승인 복구는 보존합니다. 최신 main의 **계정당 최초 1회·무료 4컷 워터마크 미리보기 → 지정한 그 팩의 12컷 완성** 흐름을 유지합니다. sampleCuts가 없는 기존 팩은 종전 12컷 미리보기로 취급합니다.

**코드·로컬 모의 QA 단계이며 운영 배포/PG 재심사/간편결제 승인은 미완료입니다.** CF KV 단독 메타 저장은 비원자적이어서 결제·유료 이행이 안전 차단됩니다. 운영 데이터 백업/이관/권리 대사 없이 `STORE_BACKEND`만 바꾸지 마세요.

- 현재 계약/설정: [PortOne V2 → KG이니시스 설정](docs/TOSS_PAYMENTS_SETUP.md) (기존 파일명 유지)
- [재심사 설명·미발송 전달안](docs/PG_REVIEW_FIXED_PACK.md) · [로컬 QA와 한계](docs/FIXED_PACK_QA.md) · [이관·운영 절차](docs/PAYMENT_OPERATIONS.md)

## 지금 바로 되는 것

| 기능 | 경로 | 설명 |
| --- | --- | --- |
| 랜딩 | `/` | 시장 근거 · 킬러 기능 4종 · 가격 |
| 만들기 | `/studio/upload` → `/studio/sheet/[id]` → `/studio/pack/[id]` | 온디바이스 얼굴 분석 → 캐릭터 3안 선택 → 기본 고빈도 24컷 또는 12/24/32컷 팩 생성(SSE 진행률) |
| 표준 큐레이션 팩 | `/presets` | 큐레이션 12종: 고빈도 기본 24컷(ㅋㅋ·ㅇㅋ·ㄴㄴ 등 12슬롯) · 시즌 6종 · 커플/친구/팀·부서 관계팩 · 별도 펫/2인 12컷 팩. [카탈로그·대사 데이터](docs/PACK-CATALOG.md) |
| 편집 | `/editor/[packId]/[frameId]` | 대사 · 감정선 · 표정 · 소품 · 배경 + PNG/GIF 내보내기 — 누끼는 **단색 배경이면 색상 기반 고속, 복잡한 실사 배경이면 기기 안 AI 피사체 누끼**(`docs/UPGRADE-2026-11-23-ai-matte.md`) |
| 톡 답장 | `/reply` | 대화 붙여넣기 → 감정/의도 판독 → 내 얼굴 답장 3장 (평균 응답 < 2s, 생성 호출 0) |
| 오늘의 브리핑 | `/brief` | 요일·시간대 기반 8컷 자동 큐레이션 (원가 0) |
| 굿즈 | `/goods` | 아크릴·포토카드·머그 주문 (POD 시뮬레이션) |
| 표현 형태 5종 | `/studio/upload` | 상황·행동 · 짤/뉴스 자막 · 2인 케미(사진 2장) · 글자 주인공 · 이펙트/2단 콤보 팩 |
| 움직이는 이모티콘 | `/studio/pack/[id]` | 8가지 모션(바운스·깜빡임·흔들림·반짝이·두근거림·둥실·끄덕·스윙) 미리보기 + GIF/APNG(360×360, 투명) |
| 한글 레이어 | 팩 컷 관리 · `/editor` | 대사 글자체 **4종 선택** — ① 동글 손글씨(주아 · 기본) ② 세련된 캘리그라피(독도) ③ 예능·밈 굵은체(검은고딕) ④ 단정 감성 명조(고운바탕). 팩을 만들 때 고르고, 컷마다 편집 화면에서 바로 바꿀 수 있다. 말풍선 박스 없이 흰 스티커 외곽선 한 겹 + 얕은 그림자만 (톤 링·이중 테두리 없음), 줄마다 같은 크기. 이펙트 13종 + 상황별 데코(한 컷 **2~3점**, 모티프별 **한 계열 톤온톤**, 문양 34종 × 모티프 18종)가 문구·감정을 읽어 머리 주변 한쪽에만 절제해 배치 — 글자 영역과 얼굴(눈·코·입)은 비운다. 화면 미리보기와 다운로드 결과가 동일 |
| 카카오 패키저 | `/studio/pack/[id]` | 32종 · 360×360 · 개당 150KB 자동 압축 · 흰색 외곽선 · ZIP (Studio) |
| 요금제/결제 | `/pricing` → `/checkout/[orderId]` | 지정 12컷 팩 3종 · 기본 미선택 디지털 제공 동의 · 서버 승인/대상 검증 · 해당 팩만 이행 |
| 마이페이지 | `/billing` | 크레딧 원장 · 결제 내역 · 승인 결과 복구 · 내 팩 |
| 운영 콘솔 | `/admin` | 매출 · 결제 대사/미지급 복구 · 플랜 분포 · 최다 사용 컷 · 얼굴 파기 현황/실행 |
| 정책 | `/terms` `/privacy` `/refund` `/support` | PG 심사 대응 문서 |
| 관측 | Sentry · PostHog | 에러 추적 + 퍼널 분석(사진·대사 미전송, 키 없으면 no-op) |
| 점검 | `docs/QA-REPORT.md` | 기능별 실작동 점검 결과 · 수정 이력 · 남은 리스크 |

## 빠른 시작

```bash
npm install
cp .env.example .env.local     # 값이 없으면 DEMO_MODE 로 동작 (API 키 불필요)
npm run dev                    # http://localhost:3000
npm run build && npm run start # 프로덕션 빌드
npm run test:checkout          # 외부 결제 없이 지정 팩/기존 잔액 회귀
# 62개 전체 서버 smoke는 docs/FIXED_PACK_QA.md §4의 새 로컬 fixture/환경을 먼저 준비
node scripts/ops-report.mjs    # KPI 리포트 → reports/ops-YYYY-MM-DD.md
```

- **관측/분석은 키를 넣는 순간 켜집니다.** `SENTRY_DSN`·`NEXT_PUBLIC_POSTHOG_KEY` 가 없으면 SDK 는 no-op 이고,
  기존 구조화 로그 + `/admin` 에러 카드만으로 동작합니다. 연동 지점·개인정보 설계는 [docs/OBSERVABILITY.md](docs/OBSERVABILITY.md).

- **얼굴 파기는 실제로 동작합니다.** `/api/cron/purge`(`CRON_SECRET` 필요, Vercel Hobby 제한으로 일 1회) +
  요청 중 5분 1회 기회적 스윕(`FACE_PURGE_SWEEP_MS`). Hobby 플랜에서도 24h 이내 파기가 유지됩니다.
  파기해도 이미 만든 팩은 `Pack.identity` 스냅샷으로 계속 렌더됩니다. 운영 콘솔에서 수동 파기·통계 확인 가능.

- **API 키 없이 전 플로우가 동작합니다.** 이미지 생성은 절차적 SVG 렌더러가 담당하고, 결제는 Mock Provider가
  실제와 동일한 주문→승인→원장 지급 파이프라인을 수행합니다.
- 실제 생성은 `GEMINI_API_KEY` 설정과 생성 예산 검토가 필요합니다. 현재 상점 결제는 `PAYMENT_PROVIDER=portone`이며, 키 입력만으로 운영 결제/간편결제가 승인되는 것은 아닙니다. 위 설정·이관·재심사 절차를 먼저 따르세요.

## 기술 스택

Next.js 16 (App Router) / vinext(Cloudflare) · React 19 · TypeScript strict · Tailwind CSS · Zod · Zustand
이미지: **절차적 SVG 렌더러**(서버/클라이언트 공용, 0.1초) · 내보내기: Canvas + gifenc + 자체 APNG 조립기 + JSZip
데이터: 파일 저장소(`.data/store.json`) 또는 **원격 저장소** — **Firebase Firestore**(`FIREBASE_*`) 또는 **KV**(`KV_REST_API_URL`·`KV_REST_API_TOKEN`).
`STORE_BACKEND=firestore` 또는 `kv`(Redis REST EVAL CAS)를 명시하면 해당 백엔드를 사용합니다. `auto`는 바인딩된 CF KV를 먼저 선택하므로 운영 결제에는 사용하지 않습니다. 일반 데이터 저장의 로컬 폴백과 달리, 결제/잔액/유료 이행은 원격 CAS 장애 시 **로컬 성공으로 폴백하지 않습니다**. 이미지 바이트는 별도이며 CF KV → Firestore → 개발 메모리 순서입니다. Redis 메타만으로 운영 이미지를 보관할 수 없습니다.
운영에서는 영속 CAS 메타와 영속 이미지 저장을 함께 구성하고 기존 데이터를 이관·대사해야 합니다. `/api/health`의 저장소 표시는 거래/이미지 내구성의 증명이 아닙니다.
Firebase 연동 절차는 [`docs/FIREBASE.md`](docs/FIREBASE.md) 참고.

## 문서

| 문서 | 내용 |
| --- | --- |
| [docs/STEP1-REPORT.md](docs/STEP1-REPORT.md) | 시장 분석 · 4대 킬러 기능 · BM · 아키텍처 · 로드맵 |
| [docs/MARKETING-PLAN.md](docs/MARKETING-PLAN.md) | **출시 홍보 전략** — 0원·4주 캘린더 · 바이럴 엔진 · 채널 · 콘텐츠 24종 · 런칭 플레이북 |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Identity Lock 파이프라인 · 데이터 모델 · API 계약 · ADR |
| [docs/COMPLIANCE.md](docs/COMPLIANCE.md) | KG 재심사 · 고정 팩 계약 · 청약철회 · 개인정보 · 미완료 출시 게이트 |
| [docs/TOSS_PAYMENTS_SETUP.md](docs/TOSS_PAYMENTS_SETUP.md) | PortOne V2/KG이니시스 설정 · 결제 preflight · 수단별 승인 조건 |
| [docs/PAYMENT_OPERATIONS.md](docs/PAYMENT_OPERATIONS.md) | 결제 대사 · 미지급 복구 · 비상 중단 · 환불 접수 |
| [docs/STEP2-BUILD-NOTES.md](docs/STEP2-BUILD-NOTES.md) | **구현 결과 · 설계 대비 변경 로그 · 보안 현황** |
| [docs/OBSERVABILITY.md](docs/OBSERVABILITY.md) | **Sentry · PostHog 실연동** — 붙은 지점 · 개인정보 설계 · 무료 쿼터 가드레일 |
| [AGENTS.md](AGENTS.md) | 5개 서브 에이전트 조직 · 스프린트 보드 |

## 핵심 설계 3원칙

1. **원본 얼굴은 저장하지 않는다** — 분석은 브라우저, 서버에는 팔레트·지표만 (파기 예약 기록).
2. **생성은 비싸고, 조합은 공짜다** — 팩은 1회 생성, 사용(답장·브리핑)은 표정 뱅크 재조합 → 원가 0.
3. **결제 수단은 갈아끼운다** — `PaymentProvider`로 mock / 토스 / IAP 교체, 금액은 항상 서버 산정.

## 면책

생성 결과물은 AI가 만들었습니다. 본인 사진에 한해 사용 가능하며, 타인 합성·비방 목적 사용은 약관으로 금지됩니다.
