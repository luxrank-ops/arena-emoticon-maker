import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "arena-emoticon-maker",
    // 대시보드 설정과 맞춘다 (workers.dev 끔, 프리뷰 URL 끔, 커스텀 도메인 emotihak.com)
    workersDev: false,
    previewUrls: false,
    domains: ["emotihak.com"],
    entrypoint: "./worker/index.ts",
    compatibilityDate: "2026-11-04",
    compatibilityFlags: ["nodejs_compat"],
    // Cron Trigger — 매일 18:00 UTC = 03:00 KST 에 worker/index.ts 의 scheduled 가
    // /api/cron/purge 를 호출한다 (얼굴 파생 정보 24시간 내 파기 약속의 실제 실행 경로).
    // 기존 vercel.json 의 크론은 제거해 스케줄을 이곳 한 곳으로 모았다.
    triggers: [triggers.scheduled({ schedule: "0 18 * * *" })],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      // 비밀이 아닌 운영 설정 (API 키는 여기에 넣지 않고 Secret 으로 관리)
      DEMO_MODE: bindings.text("0"),
      // 유료 등급 정비 기간에는 관리자만 AI 생성(이미지·특정 재확인). 전체 공개로 전환하려면 "0".
      GENERATION_ADMIN_ONLY: bindings.text("1"),
      // 무료 미리보기(일반 방문자 4컷 워터마크 팩) — 배포만으로 열린다. 닫으려면 "0".
      //  · 상한은 free-trial.ts 가 이 값으로 강제한다(계정당 생애 1팩 + IP·전체 하루/월).
      //  · 원가: 미리보기는 Flash 모델 ≈ $0.02/장 → 무료 4컷 ≈ $0.08, 하루 45장 ≈ $0.9 (월 900장 ≈ $18).
      TRIAL_FREE_ENABLED: bindings.text("1"),
      TRIAL_IMAGES_PER_USER_DAY: bindings.text("18"),
      TRIAL_IMAGES_PER_IP_DAY: bindings.text("24"),
      TRIAL_IMAGES_PER_DAY: bindings.text("45"),
      TRIAL_IMAGES_PER_MONTH: bindings.text("900"),
      TRIAL_CUTS_PER_USER_DAY: bindings.text("4"),
      // 계정당 최초 1팩(평생 1회) — 날짜로 초기화되지 않는 생애 키(pack:life).
      TRIAL_PREVIEW_PACKS_PER_USER: bindings.text("1"),
      TRIAL_PREVIEW_PACKS_PER_IP_DAY: bindings.text("2"),
      // 사진 특징 재확인(텍스트 모델) 전역 하루·월 상한 — 12/24~25 토큰 폭증 대응.
      //  · 월 9,300 = 하루 300 × 31일 — 하루 상한을 다 쓴 날이 있어도 그 달 남은 기간이 통째로 막히지 않게 정합(부이 1148).
      TRIAL_PREPS_PER_DAY: bindings.text("300"),
      TRIAL_PREPS_PER_MONTH: bindings.text("9300"),
      // 체험 밖(관리자·플레이 구매·완성권 이행) 사진 재확인 예산 — 무료 트래픽과 분리
      TRIAL_PREPS_PAID_PER_DAY: bindings.text("600"),
      TRIAL_PREPS_PAID_PER_MONTH: bindings.text("6000"),
      GEMINI_PHOTO_MODEL: bindings.text("gemini-3-pro-image-preview"),
      GEMINI_STYLE_MODEL: bindings.text("gemini-3.1-flash-image-preview"),
      GEMINI_TEXT_MODEL: bindings.text("gemini-flash-latest"),
      // 운영은 포트원(PortOne) V2 → KG이니시스 결제창.
      // 스토어 ID는 공개 값이라 코드에 두고, 채널키(PORTONE_CHANNEL_KEY)·API 시크릿(PORTONE_API_SECRET)은
      // 대시보드 Variable/Secret 에서 관리한다(값이 없으면 paymentsUnavailable() 이 503 으로 안전하게 차단한다).
      // 간편결제 3종은 2026-12-18 KG이니시스 상점관리자에서 모두 사용 중임을 확인해 아래 허용 목록으로 연다.
      // (배포 시점에 적용되며, 문제가 생기면 이 값을 비워 카드만 남긴다.)
      // 주의: 아래 STORE_KV 단독/auto 경로는 CAS가 없어 운영 결제가 차단된다. 기존 샤드 데이터를
      // 백업·이관·대사한 뒤 STORE_BACKEND=firestore 또는 kv(REST Redis)를 명시해야 한다.
      PAYMENT_PROVIDER: bindings.text("portone"),
      PORTONE_STORE_ID: bindings.text("store-f9fe74e1-f7f8-4678-b4a7-7bf143b15b16"),
      PORTONE_APPROVED_EASY_PAY_PROVIDERS: bindings.text("KAKAOPAY,NAVERPAY,TOSSPAY"),
      // 새 주문만 중단하는 비상 스위치 (기존 승인·복구는 계속 허용)
      PAYMENT_CHECKOUT_DISABLED: bindings.text("0"),
      // 2026-12-03: CF KV 샤드 → Firestore 이관 완료(체크섬·건수 일치, scripts/migrate-cf-kv-to-firestore.ts --apply).
      // CAS 가 필요한 결제·유료 이행 경로를 열기 위해 firestore 로 고정한다. 원본 KV 는 그대로 보존(롤백: auto).
      STORE_BACKEND: bindings.text("firestore"),
      RATE_LIMIT_DISABLED: bindings.text("0"),
      // 구글 플레이 인앱결제 — 상품 등록·서비스 계정 준비 전에는 결제 UI 를 노출하지 않는다.
      // (구매 검증에 쓰는 GOOGLE_PLAY_SERVICE_ACCOUNT_JSON 은 Secret 으로만 둔다.)
      PLAY_PACKAGE_NAME: bindings.text("com.emotihak.app"),
      PLAY_BILLING_ENABLED: bindings.text("0"),
      // 2026-12-31: Play Console 에 초대한 Firebase 서비스 계정(emotihak-firestore@…)에
      // 재무 데이터 보기·주문 및 구독 관리 권한을 부여 → 전용 GOOGLE_PLAY_SERVICE_ACCOUNT_JSON 없이
      // 기존 FIREBASE_CLIENT_EMAIL/FIREBASE_PRIVATE_KEY 로 구매 검증(androidpublisher)을 호출한다.
      // PLAY_BILLING_ENABLED 는 "0" 유지 — 요금제 화면의 구매 버튼은 열지 않는다.
      PLAY_VERIFY_WITH_FIREBASE_SA: bindings.text("1"),
      ASSETS: bindings.assets(),
      IMAGES: bindings.images(),
      STORE_KV: bindings.kv({ id: "cf10a2fa249a4c80b1163ea04948162e" }),
    },
  }),
});
