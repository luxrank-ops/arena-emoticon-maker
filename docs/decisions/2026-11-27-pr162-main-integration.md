# PR #162 · 최신 main 충돌 통합

- 요청: 사용자가 PR #162 병합을 요청했다. 현재 작업 브랜치에서만 `origin/main`을 통합한다. 다른 브랜치로 전환하지 않는다.
- 기준: 새 main `8fe08a591e626bb41d6f77de6a5623a7c1bc20a1`은 무료 미리보기를 **계정당 최초 1회·4컷**, 최종 제공 팩은 **같은 12컷**으로 변경했다. 이 최신 정책과 폰트·펫 다이컷·SEO·지원 이메일 변경을 되돌리지 않는다.
- 판매 계약: 신규 크레딧/Pro 판매 금지, 특정 소유 팩 ID·12컷 결과물·금액·동의·결제수단 결합을 유지한다. 신규 `sampleCuts=4` 팩은 앞 4컷을 확인하고 그 팩 12컷 완성을 주문한다. 이전에 sampleCuts가 없던 팩은 기존 12컷 미리보기 계약으로 취급해 임의 확장/축소하지 않는다.
- 유료 제공: 무료 잠금 컷 제한은 결제/기존 플랜 권리가 없는 경우에만 적용한다. 구매 후에는 무료 예산 없이 12컷 모두를 컷별 strict 예약/재시도/완료 캐시로 이행한다. 새로운 4컷 경로도 기존 12컷 경로도 직접 API 우회를 허용하지 않는다.
- 소비자 안내/증빙: 가격·체크아웃·정책·가이드·재심사 자료와 테스트를 현재의 4컷 체험 → 지정 12컷 제공 흐름으로 정합화한다. 이전 12컷 체험 수량 유지라는 문구는 최초 PR 작성 시점의 기록이며 현재 설명에는 사용하지 않는다.
- 운영 게이트: 백업·CAS 메타/영속 이미지 이관·대사·법률/시행일/연락처 확인·해당 상점 재심사/간편결제 승인·실연동 QA는 여전히 별도다. 병합 요청은 결제 활성화나 이관 실행 요청이 아니므로 운영 키/바인딩/스위치를 임의 변경하지 않는다.

## 원가

최신 main이 정한 무료 시안 1장 + 체험 4컷(내부 Flash 추정 약 $0.10, 실제 청구 아님)을 유지한다. 신규 주문/수단 선택은 AI 호출 0. 유료 12컷 최초 완성은 컷별 최대 3회(최악 36회), 완료 컷 재생성 없음, 브라우저 동시 2, 사진 준비 별도 상한을 유지한다.

## 실패/검증 기록

1. 최초 mergeability 조회가 `CONFLICTING/DIRTY`였고 `git merge --no-commit --no-ff origin/main`은 13개 파일 충돌을 남겼다. main 전체 또는 PR 전체를 무조건 선택하지 않고 상품 계약/신규 4컷 정책을 각각 보존한다.
2. GitHub의 첫 `gh pr view --comments`는 폐기된 projectCards 필드 때문에 실패했다. REST issue comments/reviews 조회로 대체했다.
3. 최초 PR Workers 빌드는 실패했고 GitHub check에는 로그/annotation이 없었다. 최신 main의 Workers 빌드는 성공이었다. 로컬 빌드만으로 호스팅 성공을 단정하지 않고 통합 커밋의 원격 체크를 다시 확인한다.
4. 통합 후 typecheck/lint/전체 및 결제/체험 회귀/브라우저/Next/vinext 빌드를 재실행한다. 최종 결과는 실행 후 갱신한다.
5. 자동 merge/admin bypass/체크 무시를 사용하지 않으며, 명시한 PR 번호로 일반 병합을 시도한다. 실제 병합/원격 체크 결과는 아직 미확정이다.

6. CI smoke가 예전 신규 가입 잔액/신규 충전 성공을 가정하는 것을 통합 감사에서 발견했다. 운영 코드를 테스트용으로 열지 않고, 앱 시작 전 빈 로컬 KV 스텁에만 과거 잔액 fixture를 심는다. 신규 충전은 거부로 검사하며 잔액 제작 팩 ZIP은 재구매 없이 열린다. 실제 PG 검증은 별도 commerce 회귀가 담당한다.

## 통합 구현 및 로컬 재검증 완료

- 13개 충돌을 해소했다. 새 sampleCuts=4 팩은 4컷 완료 후 **동일 팩 12컷**을 구매하고, sampleCuts가 없던 팩은 이전 12컷 샘플 조건을 유지한다. 잘못된 샘플 수/중복 index/숨긴 컷은 판매하지 않는다.
- main의 frames.hiResAt와 PR의 finalizedAt를 동등한 컷 완료로 읽고, 새 완료에는 두 값을 기록한다. 최초 고화질은 하나의 strict lease 경로만 쓰고 완료 컷을 다시 생성하지 않는다. 기존 유료 플랜/잔액 권리는 무료 잠금 컷 제한에 막히지 않는다.
- typecheck, lint(0오류/기존6경고), 전체 npm test(106 commerce 포함), payments(저장소12), checkout106/중단3/quotes, Play42/정적20, 텍스트/i18n/공유 검사를 통과했다.
- Chromium 27개 검사/런타임 오류0, 새 4컷 구매/나머지8 완성/부분 재시도/hiResAt 캐시/기존 잔액/2인 복원/모바일 복구를 확인했다. 캡처 5개와 가이드 관련 6개를 갱신했다. SDK 승인·AI/이미지는 모의다.
- Next/vinext 프로덕션 빌드를 순차 통과했고 Next typegen/typecheck를 다시 실행했다. 새 fixture를 쓰는 실제 production Next smoke는 62 passed / 0 failed다. 별도 QA 프로세스/스텁은 중지했다.
- 통합 첫 전체 테스트는 main의 소스 문자열 검사(paidUnlock/hiResAt)와 PR의 strict 이행 경로(paidFrame/finalizedAt)가 달라 실패했다. 동일한 비용 통제를 검사하도록 정합화하고, 실제 route와 브라우저 동작 회귀를 추가해 재검증했다.
- GitHub branch protection 상세 조회는 integration 권한의 HTTP403으로 읽지 못했다. 인증을 우회하거나 설정을 바꾸지 않고 일반 `gh pr merge 162 --merge`에 서버 정책 적용을 맡긴다. 통합 커밋 원격 체크와 실제 PR 병합 여부는 push 후 확인한다.

## 원격 통합 체크 및 Workers 진단 (6052123)

- GitHub Actions의 CI(타입·lint·전체 테스트·빌드/문서/감사), Payment readiness, Smoke는 모두 성공했고 호스팅 Next 프리뷰도 성공했다. 충돌은 해소되어 MERGEABLE이며 리뷰 차단 표시는 없다.
- Workers 체크 `141702533521`, build `2ac2c9b9-03f5-4bc1-9554-df03d37418a4`는 다시 실패했다. GitHub output은 대시보드 링크뿐이고 annotations는 0개여서 원인을 확정하지 못했다. 실패를 성공으로 바꾸거나 체크를 비활성화하지 않는다.
- PR #154~#161의 최근 8개 병합 PR도 모두 동일한 Workers **브랜치 프리뷰** 실패였고, 최신 main `8fe08a5`의 Workers build `5177592c-47bb-4b95-a46c-0eb49d300031`는 성공이다. 이번 코드만의 회귀라고 단정할 수 없는 기존 패턴이나, 정확한 원인·이번 main 배포 성공을 증명하지는 않는다.
- 추가로 프리뷰 모드 Vite 컴파일, vinext deploy 설정 dry-run, production build의 `cf deploy --prebuilt --dry-run --no-provision` 검사를 통과했다(190 assets, gzip 약 1,611 KiB). **실제 업로드/배포/리소스 생성 없이** 검증했다. 처음 production dry-run에 preview 산출물을 넣었을 때는 도구가 올바르게 거부했고 production 산출물로 다시 검사했다.
- 가맹점/운영 데이터/Cloudflare 인증값은 접근·변경하지 않았다. 실패 상세는 권한 있는 운영자가 위 build 로그에서 확인해야 한다. PR에 이 한계를 명시하고 **일반** `gh pr merge 162 --merge`만 허용한다. 서버가 필수 체크/리뷰로 거부하면 중지하며 admin·auto·체크 변경으로 우회하지 않는다. 실제 병합 여부/커밋은 PR 타임라인에서 최종 확인한다.
