# 검토·실행 기록 — 결제 저장소 Cloudflare KV → Firestore 이관 (2026-12-02)

## 1. 확인한 실제 상태

- **서비스 위치**: `emotihak.com` 은 Vercel 이 아니라 **Cloudflare Worker `arena-emoticon-maker`** 가 커스텀 도메인으로 서비스한다(`cloudflare.config.ts`, `worker/index.ts`, 배포 스크립트 `vinext-cloudflare deploy`).
  - `GET https://emotihak.com/api/health` → `{"store":{"mode":"remote","backend":"kv","dir":"cloudflare-kv:emotime-store"}}`
  - 최근 배포: `2026-12-02T12:02:59Z` (Author `luxrank@gmail.com`)
- **저장 경로**: `STORE_BACKEND=auto` + `STORE_KV` 바인딩 → `cfKvDriver`(샤드 KV)가 선택돼 **CAS 없음**. `hasAtomicPaymentStore()===false` → `/api/checkout/*`·`withPaymentDB` 가 `STORE_BUSY` 로 차단된다.
- **코드는 이미 Firestore 준비됨**: `src/lib/firestore.ts`(REST v1 + gzip + 해시 청크 + `updateTime` 선행조건 CAS), `src/lib/store.ts`(`STORE_BACKEND=firestore`, Redis→Firestore 1회 승계). 빠진 것은 **CF KV 샤드 → 새 DB 이관 경로**였다(docs/PAYMENT_OPERATIONS.md §3 "CF 샤드 → 새 DB 자동 이관은 구현하지 않았다").
- **운영 KV 데이터(읽기 전용 스캔, 2026-12-02)**: 총 299키 · users 1,888 · sheets 32 · packs 7 · orders 0 · credits 273 · faces 0 · prep 2 · 이미지 `img:*` 152 · 바인딩 `emotime:var:*` 40 / `emotime:frm:*` 100. 메타 스냅샷 합계 ≈ 505KB(압축 시 ≈ 60KB → 청크 1개).
- **Worker 시크릿**: `ADMIN_PASSCODE`, `CRON_SECRET`, `GEMINI_API_KEY`, `PORTONE_API_SECRET`, `PORTONE_CHANNEL_KEY` — `FIREBASE_*` 없음.
- **런타임 호환성 확인**(로컬 workerd, `nodejs_compat`, compatibility_date 2026-11-04): `node:crypto` `createSign`/`createHash`, `node:zlib` `gzipSync`/`gunzipSync`, `Buffer` 모두 동작 → Firestore REST 어댑터가 Worker 에서 그대로 실행 가능.

## 2. 이번에 구현한 것

| 파일 | 내용 |
|---|---|
| `src/lib/store-migrate.ts` | **CF KV 샤드 → Firestore 이관 엔진**. 운영 읽기 경로와 같은 병합 코드로 평평한 스냅샷을 만들어 `exists:false` 선행조건 CAS 1회로 쓴다. `dry-run`/`already-migrated`/`target-has-different-data`/`migrated`/`verify-failed` 상태를 돌려주고, 쓴 뒤 다시 읽어 **SHA-256·건수**를 대조한다. 대상이 비어 있지 않으면 절대 덮어쓰지 않는다. 원본 CF KV 는 쓰지 않는다(롤백 경로 보존). |
| `src/lib/store.ts` | ① `readCloudflareSnapshotRaw()` — 쓰기 없는 스냅샷(이벤트 로그 제외). ② `countStoreEntries()` — 대사용 건수. ③ `cloudflareStorePresence()` — KV 에 데이터가 남았는지. ④ **빈 DB 시작 금지 가드**: `STORE_BACKEND=firestore` 인데 Firestore 가 비었고 CF KV 에 데이터가 있으면 첫 쓰기를 만들지 않고 `StoreBusyError`. ⑤ `withCloudflareKV(..., { persist:false })` — 진단·스냅샷용 읽기 전용 모드. |
| `scripts/migrate-cf-kv-to-firestore.ts` | 운영자 CLI. `--sa <서비스계정.json>` + `--apply`. Cloudflare API 로 샤드를 읽고(put 호출 시 즉시 예외) Firestore 에 쓴다. |
| `scripts/test-store-migrate.ts` | 실제 `store.ts`·`firestore.ts` 를 로컬 Firestore 스텁으로 돌리는 통합 테스트 **13/13 통과**. |
| `package.json` | `store:migrate`, `test:store-migrate` 추가, `test` 체인에 통합. |

검증(로컬): `npm run typecheck` 통과 · `npm run lint` 0 errors(기존 경고 6) · `npm test` 전체 통과(신규 13 포함) · `npm run test:payments` 12/12 · `npm run build:vinext` 성공.

## 3. 남은 단계 (자격증명 필요)

1. **대상 Firestore 준비**(사용자): Firebase 콘솔 → 프로젝트(가능하면 `gen-lang-client-0593440339`) → Firestore Database 생성(프로덕션 모드, `asia-northeast3`) → 프로젝트 설정 → 서비스 계정 → 새 비공개 키 JSON.
   - 서버(서비스 계정)만 접근하므로 규칙은 전면 차단으로 둔다(docs/FIREBASE.md §2-3).
2. **Worker 시크릿 등록**: `wrangler secret put FIREBASE_PROJECT_ID|FIREBASE_CLIENT_EMAIL|FIREBASE_PRIVATE_KEY --name arena-emoticon-maker`.
3. **미리보기 → 이관**: `npm run store:migrate -- --sa <json>` (dry-run) → `-- --apply`.
   - 이관 전 `PAYMENT_CHECKOUT_DISABLED=1` 로 신규 주문을 멈추고(현재 orders 0), 이관 후 검증이 끝나면 해제한다.
4. **전환**: `cloudflare.config.ts` 의 `STORE_BACKEND: bindings.text("firestore")` → 커밋/배포.
5. **검증**: `/api/health` 의 `store.backend=firestore`, `mode=remote` · `/api/checkout/status` 가 `STORE_BUSY` 가 아닌지 · 관리자 대사 화면.

## 4. 비용

- 메타만 Firestore(압축 청크 1~4문서): 요청당 읽기 2문서·쓰기 2~4문서. 무료 한도(Spark: 일 20,000 쓰기 / 50,000 읽기 / 1GiB) 안에서 사실상 0원.
- **이미지 152장은 기존 CF KV 에 그대로 둔다**(`src/lib/images.ts` 는 `STORE_KV` 가 있으면 그 바인딩을 우선). 이관 대상은 메타뿐이다.
- 주의: 현행 Firebase 는 새 프로젝트에 Blaze(종량제) 연결을 요구할 수 있다. 한도 안에서는 청구 0이지만, 결제 계정이 연결된 프로젝트(`gen-lang-client-0593440339`, Tier 2)에 만들 경우 월 예산 알림(5만원) 범위에서 관찰한다.

## 5. 대안(자격증명을 새로 만들지 않으려면)

- **Upstash Redis 무료**: 기존 `kv(REST)+EVAL CAS` 경로를 코드 변경 없이 쓴다. REST URL/TOKEN 만 시크릿으로 넣으면 된다. 무료 10K 명령/일은 트래픽 증가 시 빠듯하다.
- **Cloudflare D1**: 새 계정이 필요 없고(이미 있는 Cloudflare 토큰) 무료 한도가 크지만(일 5M 읽기/100K 쓰기), 원자 저장 드라이버를 새로 작성해야 한다.

## 6. 롤백

- 원본 CF KV 는 이관 중에도 그대로 남는다. `STORE_BACKEND` 를 `auto`로 되돌려 배포하면 즉시 기존 KV 로 복귀한다.
- 이관 후 Firestore 에 새로 쌓인 주문/원장은 KV 에 없다 → 롤백은 "이관 직후"에만 안전하다. 전환 후에는 구 사본 단순 롤백 대신 역대사가 필요하다(docs/PAYMENT_OPERATIONS.md §3-10).
