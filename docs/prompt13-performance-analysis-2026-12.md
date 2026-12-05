# Prompt 13 성능 심화 분석 (2026-12)

## TF-13A: 지도 지연 로딩 원본 독립 재계산

기존 측정 JSON의 반복별 `javaScriptResourcesWithinCollectionWindow` 및 `mapChunks`를 다시 합산했다. 결과는 `performance/results/prompt13-map-lazy-loading-recomputed.json`이고, 재현 도구는 `performance/scripts/recompute-map-lazy-loading.mjs`다. 원본 JSON은 수정하지 않았다.

| 보기 | 조건 | 전체 JS bytes 중앙값 (min–max) | LCP까지 JS bytes 중앙값 (min–max) | 지도 청크 관측 |
|---|---|---:|---:|---|
| 카드 | eager preload | 233,465 (동일) | 184,726 (76,788–184,726) | 주 청크 5/5, 45,535 bytes/run |
| 카드 | lazy | 187,864 (동일) | 184,660 (112,461–184,660) | 0/5 |
| 지도 | eager preload | 233,914 (동일) | 184,726 (112,527–184,726) | 주 청크 5/5, 45,535 bytes/run; 보조 청크 449 bytes 추가 |
| 지도 | lazy | 233,415 (동일) | 112,461 (112,461–184,660) | 주 청크 5/5, 45,551 bytes/run |

카드 보기 전체 JS 중앙값 감소는 45,601 bytes, 19.532%다. LCP 이전 JS 중앙값 차이는 66 bytes(0.036%)에 그친다. 기존 보고서의 19.5%는 전체 수집 스냅샷의 카드 보기 비교로 재확인됐으며, LCP 개선의 증거로 해석할 수 없다. 지도 청크 파일은 build마다 hash가 달라 파일 경로가 아니라 측정 harness가 만든 manifest 경로와 각 자원 크기로 식별했다. eager 지도 보기의 `mapChunks`에는 주 청크 외 449-byte helper도 잡혀 전체 manifest 일치 자원 합은 45,984 bytes/run이다. 종전 보고서의 45,535 bytes는 큰 지도 코드 청크만의 값이다.

**수집 경계:** Playwright는 `page.goto(..., waitUntil: "load")`가 반환된 뒤 `waitForTimeout(4_000)`하고 Performance API를 읽는다. 원본에는 load 이벤트 시각과 개별 요청의 실제 측정 종료 시각이 따로 저장되지 않아, 요청 시작 또는 응답 완료를 기준으로 정확히 4초 안에 든 항목을 사후 필터링할 수 없다. 그래서 재계산은 원래 harness가 보존한 자원 목록을 그대로 합산한다. “load 후 4초 내 전송” 대신 “load 후 4초 대기 뒤 수집한 Resource Timing 스냅샷”으로 표현한다.

LCP 합은 `responseEnd <= lcpMs`인 보존 자원의 `transferSize` 합이다. 완료된 전송량만 잘라 합하는 방식이며, LCP 전에 시작했지만 뒤에 끝난 요청의 바이트를 LCP 전송량으로 세지 않는다. 기존 파생 합계와 모든 실행에서 정확히 일치했다. 이는 과거 자료의 독립 재계산이지 새 브라우저 측정은 아니다.

## TF-13B: production Next.js Data Cache 검증

### 적용되는 캐시 모델

저장소는 Next.js `16.4.5`이며 `next.config.ts`에서 `cacheComponents`를 설정하지 않았다. 따라서 설치된 버전 문서의 **Caching without Cache Components / Previous Model**이 맞는 기준이다. 이 모델에서 기본 `fetch`는 자동 영구 캐시되지 않지만 TourAPI wrapper는 endpoint별 `next.revalidate`를 명시한다. 지역·분류 코드는 86,400초, 검색·목록은 600초, 상세 정보는 3,600초다.

`/explore`는 `searchParams`로 요청 조건을 읽어 production build에서 dynamic route (`ƒ`)로 분류된다. 그래서 Full Route Cache에 HTML을 고정 보관하는 페이지는 아니어도, 개별 TourAPI `fetch` 응답은 Data Cache를 사용할 수 있다. Data Cache key에는 URL과 요청 속성이 반영되므로 서로 다른 검색어는 별도 항목이 된다. `fetch` GET의 Request Memoization은 한 React render pass 동안의 중복을 처리하는 별도 계층이다. 현재 wrapper는 각 호출에 `AbortSignal.timeout`을 넘겨 기본 Request Memoization에는 참여하지 않는다. 브라우저 Router Cache는 서버 HTTP 요청으로 검증하지 않았다. 설치 버전의 [캐시 가이드](https://nextjs.org/docs/app/guides/caching-without-cache-components)와 [fetch API](https://nextjs.org/docs/app/api-reference/functions/fetch)를 참고했다.

### 격리된 production 실험

`TOUR_API_BASE_URL`은 기본적으로 TourAPI 호스트를 사용하며, 실험용 override는 localhost/loopback HTTP만 허용한다. 이를 통해 앱의 실제 `fetch(..., { next: { revalidate } })`를 거치면서 mock upstream에서 요청 수와 본문 버전을 계수했다. mock server 및 원본은 `scripts/prompt13/mock-tour-api.mjs`, `performance/results/prompt13-next-cache-initial.json`, `prompt13-next-cache-timing.json`, `prompt13-next-cache-after-ttl.json`, `prompt13-next-cache-after-fix.json`에 있다. API key 값은 dummy string만 사용했다. production build 및 `next start`에서 실행했으며, E2E fixture shortcut은 비활성화했다.

| 검증 | 관측 | 판정 |
|---|---|---|
| 같은 검색어를 순차 재조회 | `/explore?keyword=cachealpha` 2회 접근에 upstream `searchKeyword2` 1회 | 검색 응답이 실제 Next Data Cache에서 재사용됨 |
| 다른 검색 조건 | `cachealpha`와 `cachebeta` 각각 upstream 1회 | query URL이 달라 별도 cache entry |
| process 재시작 | upstream을 v2로 바꾼 후 Next server를 재시작했지만 `cachealpha` 응답은 v1, upstream 추가 호출 0회 | 로컬 production Data Cache가 server process보다 오래 유지됨 |
| cold miss 동시성, 수정 전 | 같은 검색어 페이지 요청 3개 동시 발행 → upstream 3회 | cold cache fill race에서 단일 process 안에서도 중복 요청 재현 |
| cold miss 동시성, 수정 후 | 동일 실험에서 upstream 1회, 응답 세 개 모두 200 | process 내부 cacheable GET in-flight 병합 확인 |
| 600초 TTL | `ttl-probe` v1 저장. 10분 지난 뒤 첫 접근은 stale v1을 반환하며 upstream v2 fetch, 뒤이은 접근은 v2 반환 | time-based revalidation과 stale-while-revalidate 동작 관측 |
| 오류 후 회복 | 같은 URL 첫 upstream 응답 503, 후속 요청은 다시 upstream을 호출해 성공; 총 upstream 2회 | 오류 응답이 cache hit로 굳지 않고 다음 요청이 복구 데이터를 가져옴 |

첫 실험에서 재현한 동시 cache miss 중복을 줄이기 위해 `client.ts`에 process-local in-flight Map을 추가했다. URL과 cache 정책이 같은 cacheable 요청만 응답을 clone해 공유한다. 명시적 `no-store`와 호출자가 직접 전달한 AbortSignal은 병합하지 않는다. 실패 Promise는 즉시 Map에서 제거돼 다음 호출이 재시도할 수 있다. 회귀 테스트는 동시 cacheable GET 1회, 서로 다른 query 분리, `no-store` 비병합, 실패 뒤 복구를 확인한다. 이 Map은 한 Node process 범위이므로 여러 서버 인스턴스 간 중복까지 막지는 않는다.

### 보안 캐시 경계

계정별 여행 목록 route는 `force-dynamic`, `revalidate = 0`, `Cache-Control: private, no-store`를 사용하고 브라우저 client fetch도 `cache: "no-store"`다. 저장·조회는 인증된 owner ID로 범위를 제한한다. 따라서 개인 목록을 공용 TourAPI Data Cache와 공유하는 코드 경로는 없다. 전체 단위 테스트에서 기존 ownership 및 no-store 계약도 포함해 검증했다. 별도의 production 다중 사용자 테스트 계정은 사용하지 않았다.

## TF-13C: LCP 병목과 후보 판정

기존 Lighthouse 5회 원본을 재확인했다. 중앙 LCP는 home 2,911ms (2,796–2,927), Explore 3,204ms (2,951–3,340), detail 3,226ms (3,186–3,365)였고 CLS 중앙값은 모두 0이다. Explore의 기존 단일 browser trace는 TTFB 219ms, LCP resource load delay 15ms, load duration 73ms, element render delay 485ms였다. 카드 화면의 LCP는 첫 여행지 이미지, detail 화면은 대표 이미지였고 둘 다 eager/high priority로 발견된다.

이 증거에서는 이미지 발견 지연이나 다운로드가 지배적이지 않았다. 한 trace의 element render delay와 기존 Lighthouse CSS/script 진단만으로 코드를 바꾸면 인과관계를 입증할 수 없다. 폰트 네트워크 요청은 기존 trace에서 막혔고, 동일 조건의 변경 전후 browser trace가 없다. 그래서 별도 LCP 최적화 후보를 선택하지 않았고 제품 UI 변경은 하지 않았다. 이는 “분석 완료, 변경 불필요” 판정이지 LCP 개선 성과가 아니다. MVP 공통 fixture 비교와 browser React Profiler도 계속 후속 항목이다.

## Prompt 14 최종 검수 (2026-12-05)

### In-flight 요청 합치기 및 Data Cache 분리 계측

`requestTourApi`는 TourAPI wrapper의 공개 GET 요청에만 쓰인다. 사용자별 여행 목록/auth route는 이 client를 호출하지 않고 서버 세션과 owner ID로 처리하며 `force-dynamic`/`revalidate = 0`/`private, no-store`를 적용한다. in-flight 키는 최종 URL과 `cache` 또는 `next.revalidate` 설정이다. URL에는 service key가 포함되지만 이 API client가 account/session 데이터를 요청하지는 않는다. Promise<Map> entry는 fetch가 resolve/reject하면 삭제되고 성공 Response는 caller마다 clone한다. Timeout은 native fetch가 받는 10초 signal이다. 진행 중 요청만 Map에 있으므로 여러 Node process·인스턴스·serverless invocation 간 dedupe를 보장하지 않는다.

production build 및 `next start`에서 upstream mock 응답을 120ms 지연시켜 요청 간 실제 겹침을 만들었다. 매 cold concurrency 조건은 서로 다른 새 keyword를 사용해 이전 Data Cache entry의 영향을 배제했다. 순차 cache 실험은 별도의 고유 keyword를 사용했다.

| 조건 | 앱 응답 | upstream `searchKeyword2` | 해석 |
|---|---:|---:|---|
| 새 keyword 순차 동일 URL 2회 | 두 응답 200 | 1회 | Next Data Cache 재사용 |
| cold same-key 동시 호출자 2명 | 2/2 응답 200 | 1회 | process-local in-flight 공유 |
| cold same-key 동시 호출자 5명 | 5/5 응답 200 | 1회 | process-local in-flight 공유 |
| cold same-key 동시 호출자 10명 | 10/10 응답 200 | 1회 | process-local in-flight 공유 |
| cold distinct-key 2개 동시 | 2/2 응답 200 | keyword별 1회씩 | 요청 key 분리 |

이전 P13 production 실험에서는 구현 전 동일한 cold keyword의 3 concurrent route 요청이 upstream 3회였다. P14의 2·5·10 실험은 합치기 적용 뒤 결과다. 단, 같은 조건의 이전 구현 2·5·10 control은 만들지 않았다. 따라서 `N→1`은 적용 후 mock 관측 결과이지 일반 부하 감소율 또는 운영 비용 감소율이 아니다. Data Cache는 순차 요청에서 따로 관측했으며 동시 호출 결과와 합산하지 않는다. 상세 raw는 `performance/results/prompt14-request-coalescing.json`, 재현 harness는 `scripts/prompt14/measure-request-coalescing.mjs`와 `scripts/prompt13/mock-tour-api.mjs`다.

회귀 테스트는 동일 URL·동일 TTL 동시 2/5/10, query parameter가 다른 URL, 동일 URL의 revalidate 600/3600 분리, `no-store` 비병합, 5 caller의 HTTP 503·network error·TimeoutError 공유와 각 실패 뒤 재요청 성공을 확인한다. 오류 경로는 Vitest의 fetch mock 주입 테스트다. 실제 10초 대기나 production upstream 네트워크 단절·timeout을 유도한 검증은 하지 않았다. Map은 제한 시간 내 native fetch가 settle하는 요청만 붙잡는다. 이 구현을 여러 process 간 합치기나 사용자 데이터 캐시로 설명하지 않는다.

### Windows Prettier와 CI 줄바꿈 차이

Windows 환경은 Node `22.20.0`, npm `10.9.3`, lockfile로 설치된 Prettier `3.9.8`이다. package script 및 `.prettierrc`는 양쪽 모두 동일하고, script가 검사하는 glob도 같다. `.prettierignore`는 `.next`, `node_modules`, `coverage`, `playwright-report`다. `.gitattributes`는 없고 Git global `core.autocrlf=true`; index line ending은 LF다.

동일 Prettier 실행(`--check`와 package script의 같은 glob)에서 Windows 현재 tree는 51개, Windows에서 새로 checkout한 baseline HEAD `fe53c15`는 170개 파일을 경고했다. baseline checkout 파일은 239개 CRLF, 기존 current tree는 112개 CRLF·127개 LF로 달랐다. 두 tree 모두 `--end-of-line auto`에서는 통과했고 변경 범위의 TS/MJS/JSON 개별 검사도 통과한다. 따라서 경고 수 차이는 Prompt 13 변경이나 기존 코드 포맷 결함 수가 아니라 Windows worktree line-ending materialization 차이다. `.github/workflows/ci.yml`의 필수 명령은 Ubuntu runner에서 plain `npm run format:check`; PR #26 CI #125는 baseline HEAD에서 통과했다. CI는 checkout의 LF tree를 검사한다.

Windows에서는 `npm run format:check -- --end-of-line auto`를 사용하면 같은 파일 내용의 줄바꿈 스타일을 보존하면서 검사 가능하다. Repository config, 검사 범위, 기존 파일은 일괄 수정하지 않았다. 재현 수치와 명령은 통합 진행 문서의 Prompt 14 절에 기록한다.

### 변경·검증 판정

- 변경 제품 코드는 `src/lib/tour-api/client.ts`의 process-local Map과 localhost mock base override다. override는 `http:` + loopback만 허용하며 기본 TourAPI host는 그대로 둔다.
- 테스트 변경은 `src/lib/tour-api/client.test.ts`; 측정 harness는 `performance/scripts/recompute-map-lazy-loading.mjs`, `scripts/prompt13/mock-tour-api.mjs`, `scripts/prompt14/measure-request-coalescing.mjs`다. prompt14/P13 JSON 및 이 보고서는 증거 파일이다.
- 전체 Vitest 48 files/236 tests, ESLint, TypeScript, Playwright 22/22, production build 통과. Package `format:check`는 Windows 기본 EOL에서 경고가 발생하지만 Windows auto-EOL 검사와 변경 파일 검사는 통과한다.
- PR #26 CI #125는 같은 원격 HEAD의 기존 성공 결과이며 신규 local diff를 검증하지 않는다. PostgreSQL integration은 이번에도 미실행이다.
- 채용 자료에는 새 요청 합치기를 운영 성과 수치로 추가하지 않는다. 로컬 same-process/mock 실험으로만 기술 면접에서 구현 및 한계 사례로 설명할 수 있으며, Prompt 14 변경은 미커밋·원격 CI 미검증이다. 지도 lazy-load 기존 정량 성과는 동일 production fixture 카드 JS 19.532% 감소와 지도 chunk `5/5→0/5`만 유지하고 LCP 개선은 주장하지 않는다.
