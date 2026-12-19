# 결제 운영 · 대사 · 비상 대응

> 기준: 2026-11-27, 지정 12컷 완성팩 전환. **코드 변경·로컬 모의 검증이며 운영 배포·PG 재승인·간편결제 활성화는 미완료다.** 현재 계약 경로는 PortOne V2 → KG이니시스다. 과거 토스 어댑터를 새 KG 계약 대신 활성화하지 않는다.

## 1. 판매·기존 구매 계약

| 신규 판매 SKU | 대상 | 부가세 포함 금액 | 제공 |
|---|---|---:|---|
| `pack-unlock-single` | 무료 4컷으로 확인한 본인 소유 일반 12컷 완성팩 1개 | 5,900원 | 나머지 8컷 생성 + 그 팩 12컷 최초 고화질 완성·워터마크 제거·투명 PNG/ZIP |
| `pack-unlock-pet` | 무료 4컷으로 확인한 본인 소유 반려동물 12컷 완성팩 1개 | 6,900원 | 동일 |
| `pack-unlock-duo` | 무료 4컷으로 확인한 본인 소유 2인 12컷 완성팩 1개 | 7,900원 | 동일, 사진 2장 필요 |
| 위 3개 SKU, 팩 ID 없이 주문 (2026-12-04~) | 요금제 카드 바로구매 — 그 유형 12컷 팩 1개 완성권 | 5,900 / 6,900 / 7,900원 | 계정(주문)에 1회용 권리 기록 → 1년 내 같은 유형 미리보기 팩 1개에 적용(`/api/packs/[id]/apply-pass`) → 위와 동일 이행. 미사용 시 청약철회·환불 |
| `ready-pack-original` (2026-12-04~) | 이모티학 오리지널 12컷 이모티콘 팩(기성) | 3,900원 | 미리 정한 절차적 캐릭터 12컷 투명 PNG·ZIP 즉시 다운로드(`/shop/original`), 결제일 + 1년 |

- 크레딧·충전 잔액·포인트·기간제 플랜을 결제 대가로 지급하지 않는다. 바로구매 완성권은 구매한 유형의 12컷 팩 1개에만 1회 쓰는 상품 자체이며(다른 유형·다른 팩·현금 교환·양도 불가, 1년 기한), 여러 상품에 나눠 쓰는 잔액이 아니다. 정기결제·빌링키·자동 갱신은 없다.
- 완성권 운영: 주문 `kind=unlock`·`packId` 없음이 완성권이다. `passExpiresAt`(결제+365일), 적용 시 `passPackId`·`passUsedAt` 기록. 미사용 환불은 PG 취소 후 주문 상태를 CANCELLED로 바꿔 적용을 막는다(자동 환불 기능 없음). 결제된 완성권 1개마다 무료 미리보기 '계정당 생애' 한도가 1 늘어난다(IP·이미지 일일 상한은 그대로).
- 기성 상품 운영: 주문 `kind=ready`, `downloadExpiresAt`(결제+365일), 첫 다운로드 시 `firstDownloadAt` 기록(청약철회 시 제공 개시 확인).
- 신규 크레딧 팩/크레딧 포함 Pro와 신규 가입·무료 월간·초대 크레딧 지급은 종료했다. 최신 main의 무료 4컷 워터마크 미리보기(계정당 최초 1회), 사용자/IP/전체 이미지 예산을 유지한다. 신규 sampleCuts=4 팩은 앞 4컷 완료 후 12컷 완성을 주문한다. sampleCuts가 없는 기존 팩은 앞 12컷 미리보기를 모두 확인한 후 같은 12컷 고화질 완성을 주문한다.
- 기존 잔액·유효 플랜·라이선스·구매 콘텐츠와 기존에 기록된 초대 보상 약속은 삭제하거나 소급 만료시키지 않는다. 기존 잔액으로 팩을 만들면 컷 수만큼 차감하고, 다시 그리기는 1 차감한다. 잔액 사용은 신규 PG 결제가 아니다.
- 과거 상품은 주문/준비 API에서 차단하지만 실제로 이미 승인된 결제는 소유자 확인 및 결제사 조회 후 복구한다. 판매 종료 상품의 Toss 복구는 GET 조회만 하며 새 승인 요청은 하지 않는다.

## 2. 출시 전 go / no-go

아래 항목이 모두 확인되기 전에는 운영 재개 또는 간편결제 승인 완료로 공지하지 않는다.

- [ ] [저장소 이관 절차](#3-저장소-이관--최우선-차단-요인) 완료, 백업/대사/복원 연습 기록
- [ ] `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:payments`, `npm run test:checkout:suspended`, `npm run build`, `npm run build:vinext` 결과 확인
- [ ] 실제 배포 환경에서 `npm run preflight:payments` 실행 후 수동 체크도 완료
- [ ] KG 담당자에게 변경 상품·기존 잔액 처리 방식을 서면 확인하고 재심사/업종 재분류 완료
- [ ] 해당 MID·PortOne 채널의 LIVE/TEST 구분, 카드/각 간편결제 계약 및 직접호출 지원 확인
- [ ] 사업자·통신판매·고객센터·약관 시행일/공지 기간·환불 정책·국외이전 등 법무/운영 확인
- [ ] 승인된 테스트/운영 환경에서 PC·모바일 결제창/인증/취소/실패/복귀/영수증/복구 검증
- [ ] 승인 성공 후 저장소 장애, 탭 종료, 재업로드, 부분 생성 실패 및 재이행/환불 훈련

preflight와 `hasAtomicPaymentStore()`는 설정 검사이며 실제 연결·내구성·데이터 이관·상점 승인·법률 준수를 증명하지 않는다. API의 PG 응답 `channel.key`는 SDK에서 optional이다. 실제 응답에서 store/channel/method/customData가 어떻게 반환되는지 확인해야 하며, 누락을 무조건 허용하도록 검증을 풀지 않는다.

## 3. 저장소 이관 — 최우선 차단 요인

**CF KV 샤드 저장은 CAS가 아니며 기존 일반 저장 경로는 쓰기 오류를 숨길 수 있다.** 결제/유료 이행/기존 잔액 차감은 이 경로에서 `STORE_BUSY`로 차단된다. 운영 준비 검사도 실패한다. `STORE_BACKEND` 값만 바꾸면 기존 고객 데이터가 없는 DB를 보게 될 수 있으므로 절대 단순 전환하지 않는다.

안전한 이관 순서(운영자가 승인된 접근으로 수행):

1. 새 결제를 `PAYMENT_CHECKOUT_DISABLED=1`로 중단한다. 기존 승인 복구에 필요한 provider/Secret은 보존한다. 일관된 스냅샷 확보를 위해 사용자 쓰기·백그라운드 작업·기존 승인 복구도 점검 창 동안 별도로 일시 정지한다. 이 스위치만으로 전체 쓰기가 멈추는 것은 아니다.
2. 롤백용 구 배포/환경 설정과 전체 KV 키 목록을 기록한다. 비밀값/백업/개인정보를 Git·채팅에 올리지 않는다. 암호화·접근 통제된 저장소에 백업과 SHA-256 체크섬을 남긴다.
3. `emotime:store`만 복사하지 않는다. `emotime:shard:{users,prep,faces,sheets,packs}`, `emotime:var:*`, `emotime:frm:*`의 이미지 결합과 `img:*` 원본 바이트, 공유/삭제·신고·Play·세션·원장·주문·이벤트 데이터를 포함한다. KV 전파 지연을 고려해 쓰기 정지 후 안정된 사본인지 재확인한다.
4. 사용자/계정/주문/원장/팩을 ID 기준으로 재구성한다. 샤드의 `{updatedAt,data}`를 통째로 새 DB 모델에 넣지 않는다. 보존기간이 지난 얼굴/사진 준비 데이터는 개인정보 보유정책에 맞춰 처리하고 파기 결과를 기록한다. 삭제/신고로 숨긴 콘텐츠를 되살리지 않는다.
5. **검증용 별도 Firestore 또는 Redis EVAL CAS**에 복원한다. 사용자별 잔액, 원장 행 수·중복키·합계, 주문별 상태/금액/결제키 결합, 플랜 종료일, 팩 소유권/잠금/컷 수/고화질 완료/참조 이미지, 기존 대사 구매·초대 보상·Play 권리를 전후 비교한다. 미리보기의 sampleCuts 부재는 기존 12컷 의미이므로 임의로 4를 채우지 않는다. 기존 frames.hiResAt도 완료 이력으로 보존하고 pack:life 계정 미리보기 카운터를 유실하지 않는다. 이전 배포에서 플랜으로만 열리고 팩별 해제 기록이 없던 권리는 실제 계약 기간/제공 이력과 별도 대사한다. 이 코드 이후 유효 플랜으로 제작/최초 완성한 팩은 해제 기록을 남겨 만료 후에도 보존한다. 이전부터 있던 원장 불일치는 임의로 0원 처리하거나 신규 지급하지 말고 별도 대사한다.
6. 이미지 저장은 메타 DB와 다르다. `src/lib/images.ts`는 CF `STORE_KV`가 있으면 계속 그 바인딩을 우선하고, 없으면 Firestore, 그 밖에는 메모리다. Redis로 메타를 옮길 때 KV 이미지 바인딩을 유지하거나 별도 영속 이미지 이관을 검증한다. Redis 메타 + 메모리 이미지는 운영 구성으로 사용하지 않는다.
7. 두 인스턴스에서 실제 백엔드 CAS·동시 승인·중복 렌더 예약·읽기/쓰기 장애를 검사한다. 로컬 파일/메모리 폴백으로 잔액·유료 제공이 성공한 것처럼 응답하지 않는지 확인한다.
8. 사전 입력한 대상 DB에 `STORE_BACKEND=firestore` 또는 `kv`(Redis REST)를 **명시**해 전환한다. `STORE_KV`가 남아 있어도 명시한 CAS 선택이 우선한다. CF 샤드 → 새 DB 자동 이관은 구현하지 않았다. 대신 **2026-12-02 에 수동 이관 도구를 추가**했다: `npm run store:migrate -- --sa <서비스계정.json>`(미리보기) → `-- --apply`(`src/lib/store-migrate.ts`, `readCloudflareSnapshotRaw()` 로 운영과 같은 병합을 쓰고 `exists:false` CAS 1회, 쓰기 후 SHA-256·건수 재대조, 대상이 비어 있지 않으면 덮어쓰지 않음). 같은 날 `store.ts` 에 **미이관 전환 가드**를 넣어, Firestore 가 비었는데 CF KV 에 데이터가 남아 있으면 빈 스냅샷을 만들지 않고 `STORE_BUSY` 로 멈춘다. 기존 Redis → 빈 Firestore 승계 코드가 별도로 있으므로 빈 대상·남은 Redis 자격증명으로 의도치 않은 승계를 하지 않도록 계획한다.
9. 읽기 전용 검증 후 PG 거래와 주문/팩 제공 상태를 대사한다. 사용자가 사진을 다시 올려 동일 팩을 마칠 수 있는지 확인한다. 승인 후 전환 도중 결제된 건이 빠지지 않았는지 재확인한다.
10. 쓰기를 재개한 뒤에는 구 사본으로 단순 롤백하지 않는다. 새 원장/승인/팩을 역대사하는 복구 계획이 필요하다. 안정화·보존정책 확인 전 구 백업을 삭제하지 않는다.

이 작업에서는 운영 데이터 조회·백업·이관·대사를 실행하지 않았다. 이관 완료 전에는 기존 권리도 안전 차단될 수 있으므로 고객 공지/지원 창구와 일정이 필요하다.

> 2026-12-02 추가: **이관 도구·테스트·미전환 가드 구현 완료**(`docs/decisions/2026-12-02-firestore-migration.md`, `scripts/migrate-cf-kv-to-firestore.ts`, `scripts/test-store-migrate.ts` 13/13). 도구는 원본 CF KV 를 쓰지 않고(롤백 경로 보존) 대상이 비어 있을 때만 쓰며, 쓴 뒤 체크섬·건수를 대조한다.
>
> **2026-12-03 이관·전환 실행 완료.** GCP `gen-lang-client-0593440339` / Firestore `(default)` · `asia-northeast3`(서울) 를 대상으로, 서비스 계정 `emotihak-firestore@…`(`roles/datastore.user`) 키를 Worker 시크릿 `FIREBASE_PROJECT_ID` / `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY` 로 등록했다. `store:migrate --apply` 결과 `migrated`, `differences: {}`, 원본=대상 bytes 551,263 · sha256 `1e689b35…b478faa`, users 1,980 · sheets 32 · packs 7 · credits 273 · briefs 1 · orders 0(원본 KV put 0회). 같은 커밋에서 `cloudflare.config.ts` 의 `STORE_BACKEND` 를 `auto` → `firestore` 로 바꾸고 PR #171(0bcb524)로 머지·배포했다(Worker 버전 `be9656d6-3516-4efe-8dc4-44011b3da309`, 배포 `aedf22f6-ab0a-4f0c-9a0e-055beb839dd5`). 실서버 확인: `/api/health` → `store.backend=firestore`·`mode=remote`, `/api/checkout/confirm`·`/api/checkout/recover` 가 `503 PAYMENT_UNAVAILABLE` 대신 정상 분기 `404 ORDER_NOT_FOUND`, `/api/checkout` 는 `422 INVALID_INPUT`. 이미지(`img:*`)는 종전대로 `STORE_KV` 바인딩을 직접 읽고 쓴다. 원본 CF KV 는 그대로 보존 — 롤백은 `STORE_BACKEND=auto` 재배포(새 주문이 쌓인 뒤에는 §10 역대사 필요). 남은 판단은 **무료 등급(일 읽기 5만/쓰기 2만) 소모 감시**와 PG(KG이니시스) 심사·간편결제 승인이다.

## 4. 결제 설정

```dotenv
PAYMENT_PROVIDER=portone
PORTONE_STORE_ID=        # 해당 상점 실제 공개 ID
PORTONE_CHANNEL_KEY=    # 해당 MID에 연결한 실제 채널
PORTONE_API_SECRET=     # 서버 Secret에만 등록
PORTONE_WEBHOOK_SECRET= # 포트원 웹훅 시크릿(whsec_...). 있으면 서명 검증, 없으면 조회 검증만
PORTONE_APPROVED_EASY_PAY_PROVIDERS=  # 기본은 비워 둠 → 카드만
PAYMENT_CHECKOUT_DISABLED=1          # 출시 승인 뒤 해제
STORE_BACKEND=firestore              # 또는 kv, 데이터 이관 완료 후
```

- NAVERPAY/TOSSPAY는 **그 상점에서 서면 승인·채널 직접 호출 지원을 확인한 수단만** 쉼표 목록으로 설정한다. 미승인 수단은 비활성 안내만 표시하고 준비 API에서도 거부한다. 카드 호출에는 PC `noeasypay`, 모바일 `noeasypay=Y` 우회 옵션을 전달하나 PG 관리자 설정과 실제 결제창 노출도 확인해야 한다.
- 별도 PG(Naver Pay/Toss Pay 직접 채널)가 필요하다는 답변을 받으면 동일 이니시스 채널로 된다고 가정하지 않는다. 추가 어댑터/계약을 별도로 검토한다.
- SDK는 고정 서버 발급 결제 ID, `DIGITAL`, 구매자 연락처, 주문 customData, 모바일 redirect URL을 사용한다. 결제 전 기본 미선택 동의와 버전/시각/팩·SKU·12컷·금액·약관 버전을 서버에 보관한다.
- 카드 정보/전화번호/이메일 결제 입력은 SDK로 전달한다. 결제 연락처를 앱 주문 DB에 추가 저장하지 않으며 이미 가입한 계정 정보와는 구별한다.

## 5. 일상 대사

1. `/admin`의 결제 대사 점검을 확인한다. **`PENDING + paymentKey`는 결제 식별자를 준비했다는 뜻이며, 승인 증거가 아니다.** 정상 미결제/취소/진행 중 창도 포함될 수 있다.
2. PortOne·KG 관리자에서 주문번호/customData, 서버에 결합된 결제 ID, 소유자, 금액, 원화, 채널, 수단, PAID/LIVE 여부를 대조한다. 결제키/Secret을 고객 응대에 복사하지 않는다.
3. 승인 확인된 주문만 같은 사용자/관리자 복구 API로 멱등 이행한다. 모르는 상태를 강제로 PAID 처리하지 않는다.
4. 고정 팩은 `orders.PAID → pack.unlockedAt → frames.finalizedAt(12개) → pack.hiResAt` (main의 기존 `frames.hiResAt`도 같은 완료로 읽고 신규 완료 시 두 필드를 기록)를 별도로 점검한다. 잠금 해제가 12컷 제공 완료를 뜻하지 않는다. 관리자 자동 목록은 현재 PENDING 키/과거 크레딧 원장 불일치만 검출하므로 **PAID 팩 미완성은 별도 수동 점검이 필요하다.**
5. 과거 크레딧 주문의 원장 불일치·Pro 기간·원장 귀속은 자동 덮어쓰기하지 않는다. 일별 승인 금액·팩 제공·원장 변경을 대사하고 담당자/시각/근거/조치를 남긴다.

## 6. 고객 복구 · 부분 생성 실패

- 모바일 복귀 URL의 성공/금액/결제 ID는 지급 근거가 아니다. 서버에 저장한 주문 ID로 조회한다. 성공 페이지의 **승인 결과 다시 확인** 또는 `/billing`의 **승인 결과 확인**을 사용한다.
- 브라우저를 닫거나 세션이 바뀌면 자동 소유권 복구를 약속하지 않는다. 고객센터가 주문/결제/계정을 확인한 뒤 관리자 복구를 사용한다. 비밀번호·카드 전체 번호·인증번호를 받지 않는다.
- 사진은 탭의 sessionStorage에 있고 서버 원본 저장이 아니다. 같은 원본을 재업로드해야 할 수 있다. 2인 팩은 사진 두 장이 필요하다.
- 최초 고화질 완성은 무료 예산과 별도이며 컷별 최대 3회 시도, 동시 예약 120초, 클라이언트 동시성 2다. 완료 컷은 같은 결과를 반환한다. 실패도 원가가 발생할 수 있어 시도로 센다.
- 저장 예약이 실패하면 AI 호출 전에 차단한다. 결과 저장이 실패하면 완료로 응답하지 않는다. lease 정리가 실패하면 만료를 기다리고 다시 확인한다. 불명확한 저장 응답의 이미지 바이트를 임의 삭제하면 실제로 결합된 결과를 지울 수 있으므로 고아 이미지 정리는 대사 후 처리한다.
- 컷당 3회 소진 시 추가 구매를 요구하지 말고 재이행/미제공분·전부 환불 가능 여부를 확인한다. 지원 재시도 한도 조정 UI는 아직 없다. 승인을 받은 작업자가 변경 전후 값과 주문번호를 기록하는 통제된 운영 조치가 필요하다.
- 기존 잔액 신규 팩은 컷 수 차감과 팩 기록을 한 트랜잭션으로 저장한다. 잔액 보유만으로 단건/배치 생성 API가 무제한 열리지는 않는다. 기존 잔액 신규 팩 준비는 사용자별 KST 하루 12회, 팩 사진 준비는 팩별 하루 12회다.

## 7. 장애와 비상 스위치

`PAYMENT_CHECKOUT_DISABLED=1`은 **신규 주문·결제 준비만** 중단하고, 기존 승인 조회/복구는 유지한다. provider/Secret을 삭제하거나 mock으로 바꾸지 않는다. 단, atomic 저장소 자체 장애/CF KV 단독이면 복구도 안전 차단된다. 저장소를 복구한 뒤 같은 주문으로 재시도한다.

| 상황 | 처리 |
|---|---|
| 승인 응답 손실 / 창 닫힘 | 재결제 대신 기존 주문 조회·복구 |
| PG PAID / 앱 PENDING | 거래와 소유자 확인 후 동일 주문 복구 |
| 앱 PAID / 고화질 일부 미완성 | 미완료 컷 재개·고객지원, 크레딧 임의 지급 금지 |
| 금액·store/channel·customData·수단 불일치 | `PAYMENT_REVIEW`, 제공하지 말고 수동 대사 |
| STORE_BUSY | 로컬 폴백으로 우회하지 말고 백엔드 복구 |
| 중복 결제 주장 | 두 승인과 두 주문/팩을 대조, 취소 절차 적용 |
| 동의·PG 응답 스키마 누락 | 검증을 느슨하게 바꾸지 말고 승인된 응답/계약 확인 |

## 8. 환불 · PG 취소 동기화 (2026-12-19~)

**PG에서 전액 취소된 결제가 앱에 남지 않도록 취소 웹훅과 운영자 동기화를 추가했다.** 실제 PG 취소(환불) 요청 자체는 여전히 운영자가 포트원·PG 관리자에서 수행한다(앱이 취소 API를 대행 호출하지 않는다). 확정된 `/refund`와 법령에 따라 운영자가 PG에서 취소한 뒤, 아래 경로가 앱 주문을 `CANCELLED`로 옮기고 지급 권리를 회수한다.

### 8-1. 경로

| 경로 | 누가·언제 | 동작 |
|---|---|---|
| `POST /api/webhooks/portone` | 포트원 V2 웹훅 (`Transaction.Cancelled`, `Transaction.PartialCancelled`) | 본문은 트리거로만 쓰고 **포트원 결제 단건 조회**로 취소·금액·상점을 확인한 뒤 `PAID → CANCELLED` 전이 + 권리 회수(멱등) |
| `POST /api/admin/payments/sync {orderId}` | 운영자가 웹훅 누락·수동 취소 뒤 실행 (`/admin`의 「환불 동기화 (PAID 주문)」 버튼) | 같은 단건 조회·동기화. 포트원이 아직 `PAID`면 아무것도 바꾸지 않고 `ORDER_ALREADY_PAID`(409) |
| `POST /api/admin/payments/cancel {orderId}` | 운영자 | `PENDING`이면 기존 미결제 해제(§9, 그대로). `PAID`이면 위 동기화와 동일하게 PG 취소가 확인된 경우에만 전이·회수 |
| `POST /api/checkout/recover` · `POST /api/checkout/confirm` | 고객이 「승인 결과 확인」·결제 복귀 시 | PG 조회에서 `CANCELLED`가 보이면 주문을 `CANCELLED`로 정리(권리 회수 포함)하고 `ORDER_CANCELLED`를 돌려준다. `PAID`면 기존처럼 `alreadyPaid` |

- 웹훅 서명: `PORTONE_WEBHOOK_SECRET`(Worker Secret, `whsec_...`)이 설정돼 있으면 Standard Webhooks(`webhook-id`/`webhook-timestamp`/`webhook-signature`, 5분 허용 오차) 서명을 먼저 검증하고 불일치는 401로 거부한다. 미설정이어도 상태 변경은 항상 포트원 단건 조회 결과(결제 ID·상점·금액·통화, v2 주문은 `customData.orderId`까지)와 일치할 때만 일어나므로 위조 본문으로 권한이 바뀌지 않는다. 시크릿을 설정하면 이중 방어가 된다.
- 웹훅 응답: 상태를 바꿨거나 무시해도 되는 요청(모르는 이벤트·이미 취소·주문 없음·부분 취소)은 2xx로 끝내 재전송을 멈춘다. **단건 조회 실패(503 `PAYMENT_RETRY`)·저장소 경합(503 `STORE_BUSY`)만** 포트원 재시도를 유도한다.
- 부분 취소(`PARTIAL_CANCELLED`)는 자동 회수하지 않는다. 주문은 `PAID`로 두고 `refund_review_required` 감사 이벤트만 남기므로 운영자가 제공 범위를 확인해 대사한다.
- 금액·상점·`customData` 불일치도 전이하지 않고 `refund_review_required` 이벤트를 남긴 뒤 409/무시 응답. 강제로 `CANCELLED` 처리하지 않는다.

### 8-2. 상품 유형별 권리 회수

| 주문 `kind` | 회수·반영 |
|---|---|
| `ready` (기성 12컷) | 주문 `CANCELLED` → `readyDownloadActive`/`findActiveReadyOrder`가 즉시 거짓 → `/shop/original`·`/billing` 다운로드 닫힘 (`downloadExpiresAt`·`firstDownloadAt` 기록은 보존) |
| `unlock` + `packId` (지정 팩 완성) | 그 주문이 연 팩의 `unlockedAt`·`unlockSku`를 지워 다시 잠금(`packExportState` paywall·워터마크). 같은 팩을 여는 다른 `PAID` 주문이 있으면 유지, 다른 SKU 권리로 열린 팩이면 자동 회수하지 않고 `PACK_NOT_RELOCKED` 표시 |
| `unlock`, `packId` 없음 (유형별 완성권) | 미사용이면 상태 전이만으로 적용 불가(`findUsablePass`·`paidPassCount` 제외). 이미 적용(`passPackId`)했으면 그 팩을 위와 같은 규칙으로 다시 잠금 |
| `credits` (레거시 크레딧 충전) | 미사용 잔액 범위에서만 회수: `min(보유 잔액, 지급량)`을 차감하고 `REFUND` 원장 기록. 이미 써 버린 부분(`creditsUnrecovered`)은 음수 잔액을 만들지 않고 `CREDITS_ALREADY_USED` 표시 |
| `subscription` (레거시 플랜) | 더 최신 `PAID` 구독 주문이 없으면 `plan=FREE`·`planExpiresAt` 제거, `SUBSCRIPTION_GRANT` 크레딧은 위와 같이 회수. 더 최신 구독이 있으면 `PLAN_FROM_NEWER_ORDER` 표시. 지급 크레딧 회수는 `credits`와 동일 |
| `goods` (실물) | `SHIPPED`/`DELIVERED` 전이면 상태를 건드리지 않고 `GOODS_ALREADY_SHIPPED` 표시. 그 전이면 `goodsStatus=CANCELLED` |

- 전이는 `withPaymentDB`(CAS) 한 번으로 `order.status='CANCELLED'`, `cancelledAt`, `cancelReason='pg_cancelled'`, `refundedAt`, `refundSource(webhook|admin|recover)`와 권리 회수를 함께 저장한다. 이미 `CANCELLED`인 주문은 멱등하게 `alreadyCancelled:true`로 끝나고 원장을 다시 건드리지 않는다. `PENDING` 주문이 PG에서 이미 취소된 경우에는 지급된 권리가 없으므로 `CANCELLED`로만 정리한다(`cancelledWithoutGrant:true`).
- 감사 이벤트: `order_refunded`(주문·금액·사유·source·actorId·취소 거래번호·회수 요약), `refund_review_required`(수동 대사 필요), `PENDING` 정리는 `order_cancelled(reason=pg_cancelled)`.

### 8-3. 남은 한계

- **부분 환불 자동화·원장 역분개·유상/무상 크레딧 소비 귀속·자동 PG 취소 호출은 아직 없다.** 부분 취소는 대사 이벤트만 남긴다.
- 이미 고화질로 완성된 팩 컷의 이미지 자체를 삭제하지는 않는다(다시 잠금·워터마크·내보내기 차단으로 접근을 닫는다). 이미 다운로드한 파일은 회수할 수 없다.
- `goods` 배송 후 환불·구독 기간 일할 계산은 자동화하지 않는다.
- 실제 PG 취소와 앱 상태가 다르면 위 동기화를 실행해 대조한다. 단순 DB 삭제로 환불을 대신하지 않는다.

## 9. 미결제 주문 해제 (관리자 취소 · 24시간 만료)

- 결제 준비까지 갔지만 승인되지 않은 `PENDING` 주문은 같은 상품의 새 주문 생성을 막는다. 운영자는 관리자 API `POST /api/admin/payments/cancel {orderId}` 로 해제할 수 있다.
- 취소는 결제사(포트원/토스) 단건 조회로 미승인을 확인한 뒤에만 `PENDING→CANCELLED` 로 전이하고 `order_cancelled` 감사 이벤트(사유·실행자)를 남긴다. 승인된(`PAID`) 주문은 이 경로로 지우지 않으며, PG에서 취소가 확인된 경우에만 §8 동기화(같은 `POST /api/admin/payments/cancel` 또는 `/api/admin/payments/sync`)가 `CANCELLED` 전이·권리 회수를 수행한다. 조회가 불확실하면 취소하지 않는다.
- 생성 후 24시간 지난 `PENDING` 주문은 같은 미승인 확인을 거쳐 자동 만료된다. 실행 지점은 매일 크론(`/api/cron/order-expiry`)과 주문 생성 시점의 기회적 스윕이다.
- 취소된 주문은 삭제하지 않고 `cancelledAt`·`cancelReason(admin|expired)`·결제키를 보존한다.

## 10. 취소 웹훅 · 환불 동기화 운영 절차

1. **포트원 콘솔 등록(최초 1회):** 포트원 관리자콘솔 → 결제연동 → 웹훅에 `https://emotihak.com/api/webhooks/portone` 을 등록한다(웹훅 버전 `2024-04-25`). 결제 관련 이벤트 중 `Transaction.Cancelled`(전액 취소)·`Transaction.PartialCancelled`(부분 취소)를 사용한다. 등록 전에 취소가 일어나도 운영자 동기화(아래 3)로 회수할 수 있다.
2. **시크릿(선택·권장):** 포트원 웹훅 시크릿을 Worker Secret `PORTONE_WEBHOOK_SECRET` 으로 등록하면 서명을 검증한다(미등록이면 서명 검증을 건너뛰고 조회 결과만으로 판정). Cloudflare 대시보드 Variables/Secrets에서 설정한다.
3. **웹훅을 놓쳤거나 콘솔에서 수동 취소한 뒤:** `/admin` → 「환불 동기화 (PAID 주문)」에서 해당 주문의 「결제사 취소 확인·동기화」를 누르거나
   `curl -X POST https://emotihak.com/api/admin/payments/sync -H 'content-type: application/json' -b <관리자 세션> -d '{"orderId":"ord_..."}'`
   를 실행한다. 결과가 `ORDER_ALREADY_PAID`면 포트원에서 아직 취소되지 않은 것이므로 포트원·PG에서 취소를 먼저 완료한다. `PAYMENT_REVIEW`/`REFUND_PARTIAL_REVIEW`면 결제 상세를 수동 대사한다.
4. **모니터링:** 이벤트 `refund_review_required` 와 `order_refunded` 를 `/admin`·DB 이벤트에서 확인한다. `/billing`·`/shop/original`·팩 화면에서 취소 후 권한이 닫혔는지 확인한다.
5. **배포 전 점검:** `npm run test:payments`(포함 `scripts/test-refund-sync.cjs`), `npm run test:checkout`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`. `preflight:payments` 간편결제 허용 코드는 `KAKAOPAY,NAVERPAY,TOSSPAY` 다.
