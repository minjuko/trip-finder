# TripFinder 채용·포트폴리오 근거

> 이 문서는 저장소 코드·테스트·측정 원본과 Notion의 TripFinder 프로젝트 기록을 묶어 정리한다. 공개 서비스의 계정별 목록은 비활성 상태이며, 서버 기능의 근거는 로컬/CI 검증 범위로 한정한다.

## 프로젝트 소개

TripFinder는 한국관광공사 TourAPI를 사용해 국내 여행지를 검색하고, 상세 정보를 확인하고, 관심 장소를 저장하는 개인 프로젝트다. Next.js App Router 기반으로 검색·상세·북마크 UI부터 서버 API, 인증, PostgreSQL 모델과 테스트까지 구현했다. 브라우저 localStorage 북마크와 계정별 PostgreSQL 여행 목록은 서로 다른 기능이다.

- 기간: 2026.08–2026.12 (개발·개선 통산; 초기 구현 종료 시점은 별도로 확정하지 않음)
- 역할: 개인 개발, 설계 및 전체 구현
- 서비스: [TripFinder 데모](https://trip-finder-mauve.vercel.app/)
- 코드: [GitHub 저장소](https://github.com/minjuko/trip-finder)
- 공개 데모 검증 범위: 검색·상세·브라우저 북마크. 계정별 목록 및 Google 로그인은 비활성.

## 대표 역량과 근거

### 1. URL 기반 탐색 상태

- **문제:** 필터와 keyword를 컴포넌트 상태로만 두면 새로고침·공유 링크·뒤로 가기에서 검색 맥락과 입력 값이 따로 움직일 수 있다.
- **판단:** 검색 조건은 URL을 기준으로 복원하고, 입력은 URL keyword가 바뀔 때 함께 초기화해야 한다.
- **구현:** 지역·하위 지역·분류·keyword·정렬·페이지·보기 방식을 query로 직렬화한다. 이번 작업에서 `ExploreSearch` 입력도 keyword prop 변경에 맞춰 재마운트하도록 고쳤다.
- **검증:** URL 복원 테스트, 새 unit test, 실제 브라우저 뒤로·앞으로 가기 E2E 통과.
- **근거:** `src/lib/search/explore-query.ts`, `src/components/search/ExploreSearch.tsx`, `src/components/search/ExploreSearch.test.tsx`, `e2e/home-explore.spec.ts`, commit `425c50a389f56731963a9600198a6e42011a630a`.
- **범위:** 검색 상태 동기화의 정확성 개선이다. 성능 개선 수치는 측정하지 않았다.

### 2. 지도 기능 코드 분할

- **문제:** 기본 카드 보기에서는 지도를 쓰지 않아도 Leaflet JS가 요청됐다.
- **판단:** 지도는 사용자가 지도 보기로 전환할 때 필요한 Client Component이므로 분리 로딩한다.
- **구현:** `next/dynamic`과 `ssr: false` 경계로 `ExploreMap`과 Leaflet을 지도 보기에서 로드한다.
- **검증:** 동일 production fixture의 통제 실험에서 카드 보기 5회씩 비교. 지도 chunk 요청 `5/5 → 0/5`, 페이지 load 후 4초 내 JS 전송 중앙값 `233,465 → 187,864 bytes`(45,601 bytes, 약 19.5% 감소). map 보기에서는 chunk가 양쪽 모두 5/5 요청되고 키보드 마커 팝업이 동작했다.
- **근거:** `src/components/search/ExploreMapLoader.tsx`, `performance/tf09/map-lazy-loading.spec.ts`, `performance/results/map-lazy-loading-eager-preload.json`, `performance/results/map-lazy-loading-lazy.json`, `docs/map-lazy-loading-validation.md`.
- **한계:** eager preload 대조군은 과거 코드를 그대로 실행한 결과가 아니다. LCP 개선은 확인되지 않았다. 운영 CDN, 지도 타일, 실제 사용자 지표를 포함하지 않는다.

### 3. 외부 API 데이터 계약

- **문제:** 외부 API의 누락·형식 변화가 화면별로 다르게 처리되면 오류가 반복되고 UI 모델이 공급자 응답 구조에 묶인다.
- **판단:** Zod schema, normalizer, 공통 TourContent 모델로 경계를 둔다.
- **구현:** TourAPI의 목록·상세 응답을 검증하고, timeout·인증·호출 제한·서버 오류를 구분한다. 지역/분류 코드는 24시간, 목록은 10분, 상세는 1시간 재검증으로 데이터 유형별 캐시를 둔다.
- **검증:** schema·normalizer·API client·검색 데이터의 Vitest 테스트. fixture 기반 브라우저 검증.
- **근거:** `src/lib/tour-api/`, `src/lib/search/explore-data.ts`, `src/lib/tour-api/cache.ts`, `src/lib/tour-api/errors.ts`.
- **한계:** 이번 성능 기준선은 실제 TourAPI 지연, 캐시 hit율 또는 운영 응답률을 측정하지 않았다.

### 4. 계정 소유권과 PostgreSQL 무결성

- **문제:** 사용자별 여행 목록 API에서 다른 계정의 데이터 접근, 중복 장소 저장, 동시 수정 경쟁을 막아야 한다.
- **판단:** 브라우저 값이 아니라 서버 세션을 인증 원천으로 삼고, 데이터베이스 제약과 트랜잭션을 함께 사용한다.
- **구현:** Better Auth 세션 확인, Route Handler의 소유권 조건, PostgreSQL UNIQUE/FK 제약, 트랜잭션·row lock·version 검사, 실패 시 rollback 경로를 구현했다.
- **검증:** 전용 `tripfinder_test` 대상 PostgreSQL 테스트와 browser→API→DB 흐름이 GitHub Actions #44890122374에서 성공했다.
- **근거:** `src/lib/auth/`, `src/lib/travel-lists/`, `src/lib/travel-list-items/`, `src/app/api/travel-lists/`, `scripts/verify-travel-lists-postgres.ts`, `scripts/verify-travel-list-items-postgres.ts`, `.github/workflows/ci.yml`.
- **한계:** 이번 로컬 세션에서는 `DATABASE_URL`이 없어 DB 테스트를 재실행하지 않았다. 공개 데모는 계정별 목록을 제공하지 않는다.

## 이력서에 사용할 문장

### 프론트엔드 개발자

- 검색 조건을 URL query로 관리해 지역·분류·정렬·페이지·보기 상태의 공유와 새로고침 복원을 구현하고, 실제 브라우저 back/forward에서 검색 input까지 동기화하는 회귀 테스트를 추가했습니다.
- 지도 사용 전 기본 탐색에서 Leaflet 코드를 지연 로딩하고, 동일 production fixture 반복 실험에서 지도 chunk 요청을 5/5회에서 0/5회로 줄였습니다. LCP 개선은 확인된 성과로 주장하지 않았습니다.
- localStorage 북마크의 저장·삭제·새로고침 및 두 탭 동기화 흐름을 컴포넌트·Playwright 테스트로 검증했습니다.
- TourAPI 데이터를 Zod schema와 normalizer로 검증해 외부 응답 구조와 화면 모델을 분리했습니다.

### 웹 개발자

- Next.js Server/Client Component를 나눠 서버 데이터 화면과 검색·필터·북마크 상호작용을 구현하고, Next.js Route Handler로 공개 데이터 API와 인증 API를 구성했습니다.
- Better Auth 세션과 목록 소유권 검사를 Route Handler에 적용하고, PostgreSQL 제약·트랜잭션·잠금·version 검사를 조합해 중복 저장과 동시 수정 경합을 처리했습니다.
- 계정별 목록의 단위·통합 검증을 PostgreSQL 및 브라우저–API–DB CI job으로 실행해 교차 계정 접근 차단과 실패 rollback을 확인했습니다.
- Vitest 227개, Playwright 22개, coverage와 production build를 로컬에서 검증했습니다. 별도 로컬 DB 통합 테스트는 이번 작업에서 실행하지 않았습니다.

### Java·백엔드 개발자 지원 시

- 사용자 세션과 리소스 소유권을 서버에서 검증하고, PostgreSQL UNIQUE/FK 제약과 트랜잭션으로 사용자별 목록 무결성을 구현했습니다.
- 동시에 들어오는 장소 저장·수정 요청을 row lock과 version 검사로 조정하고, 실패 경로에서 트랜잭션 rollback을 통합 테스트했습니다.
- TourAPI 입력을 Zod로 검증하고 오류 유형·timeout·데이터별 재검증 정책을 분리해 외부 API 경계를 구현했습니다.
- **정확한 기술 표기:** 이 사례의 API는 Next.js Route Handler/TypeScript다. Java, Spring Boot 프로젝트 경력이나 상용 Java 운영 경험으로 바꾸어 쓰지 않는다.

## 공개 포트폴리오용 원고

### 프로젝트 카드

URL 기반 검색 상태 복원과 계정별 PostgreSQL 여행 목록을 구현한 국내 여행지 서비스입니다. 지도 기능을 분리해 로컬 fixture 실험에서 기본 카드 보기의 지도 JS 요청을 5/5회에서 0/5회로 줄였습니다.

### 상세 페이지 소개

한국관광공사 TourAPI로 여행지를 검색하고, 상세 정보를 확인하고, 브라우저 북마크와 계정별 여행 목록에 저장하는 개인 프로젝트입니다. Next.js App Router로 서버 데이터 처리와 클라이언트 상호작용을 나누고, 외부 응답 검증부터 API·PostgreSQL 통합 테스트까지 연결했습니다. 계정별 목록은 로컬/CI에서 검증했으며 공개 데모에서는 비활성입니다.

### 핵심 구현

1. 지역·분류·keyword·정렬·보기 상태를 URL로 관리하고 뒤로·앞으로 가기에서도 input 값을 복원.
2. TourAPI 응답의 Zod 검증·정규화, 오류 분류, timeout, 유형별 cache revalidation.
3. 지도 보기에서만 Leaflet JS를 요청하고 production fixture로 chunk 요청과 LCP/JS 전송을 분리 측정.
4. Better Auth 세션과 PostgreSQL 제약·트랜잭션·잠금으로 계정별 목록을 검증.

### 대표 문제 해결 사례

- **지도 JS 요청:** 기본 카드 화면에 필요 없는 Leaflet 코드를 동적 import로 분리. 5회 fixture 실험에서 지도 chunk 요청 5/5회→0/5회, load 후 4초 JS 중앙값 약 19.5% 감소. LCP 개선은 미확인.
- **검색 input 상태:** 브라우저 뒤로 가기 후 URL keyword와 입력 값이 달라지는 문제를 재현하고 URL keyword 변경 시 input 상태를 초기화. 단위·E2E 회귀 테스트를 추가.
- **여행 목록 무결성:** 서버 세션 소유권 검사와 DB 제약·row lock·version 검사를 연결하고 PostgreSQL/브라우저 CI 흐름으로 검증.

### AI 활용 기록

AI는 기존 코드·Git 이력·측정 자료 분석, 수정 대안 검토, 회귀 테스트 및 문서 초안 작성에 사용했다. 최종 코드 경계, 동기 상태 처리 방식, 측정 수치 해석은 저장소 코드와 실제 실행 결과에 연결했다. 사용자는 면접 전에 `ExploreSearch`, URL query parser, map loader, TourAPI schema/cache, travel-list service/repository/route, PostgreSQL tests를 직접 읽고 설명할 수 있어야 한다.

## 면접 준비

답변은 현재 코드와 기록으로 확인 가능한 내용만 포함한다. ‘60초’는 설명을 확장할 때 쓸 선택 문장이다.

### 1. Next.js를 선택한 이유

**30초:** “TripFinder는 첫 화면에서 관광 데이터를 보여주면서 검색·필터·북마크 같은 상호작용도 필요했습니다. 현재 구현에서는 App Router의 Server Component로 데이터를 렌더링하고 필요한 조작만 Client Component로 두며, Route Handler와 서버 API도 같은 애플리케이션 안에 구성했습니다.”

**60초:** “프로젝트 초기에 기록한 선택 사유 문서는 확인하지 못했습니다. 현재 구조를 기준으로 설명하면 서버에서 TourAPI를 호출해 API 키를 브라우저에 보내지 않고, 서버 렌더링·URL 기반 탐색·Client Component 상호작용을 한 앱에서 구성할 수 있다는 점이 적합했습니다. 이후 계정별 목록 API도 Route Handler에서 세션과 소유권을 검사하도록 확장했습니다. 이 설명은 현재 구현의 적합성이지, 당시의 기록되지 않은 의사결정이라고 단정하지 않습니다.”

**후속 질문:** “왜 검색 input은 Client Component인가?”, “TourAPI 키는 어디서 읽나?”

### 2. Server Component와 Client Component를 어떻게 나눴나

**30초:** “초기 데이터와 검색 URL 파싱은 Server Component가 담당합니다. 검색어 입력, 필터 변경, 북마크처럼 브라우저 이벤트나 localStorage가 필요한 부분만 Client Component로 분리했습니다.”

**60초:** “Explore 페이지는 searchParams를 파싱하고 TourAPI 검색 결과를 서버에서 가져옵니다. 검색 입력이나 필터 컴포넌트는 router push, 이벤트, localStorage 같은 브라우저 동작이 필요해 Client Component입니다. Leaflet은 window 의존성이 있어 map loader 내부에서 `next/dynamic`과 `ssr:false`를 사용합니다. 같은 페이지에 있다는 이유만으로 전부 client로 만들지 않았습니다.”

**후속 질문:** “서버에서 세션 검증은 어디서 하나?”, “Server Component 데이터를 어떻게 전달하나?”

### 3. 웹 성능을 어떻게 측정했나

**30초:** “기능 E2E와 성능 실험을 구분했습니다. TF09는 production build와 고정 API/image fixture, 412×823 viewport, 매 실행 cold browser cache, 네트워크·CPU throttle, 각 5회 조건을 사용하고 반복별 raw JSON을 남깁니다.”

**60초:** “현재 baseline은 Lighthouse 13.5.0으로 네 경로를 각각 5회 측정했고, 별도 TF09에서는 grid/map을 각각 5회 비교했습니다. Lighthouse 값은 lab score·LCP·TBT·CLS·TTFB·요청과 전송량으로, TF09는 LCP 후보와 JS resource timing, 지도 chunk 요청·마커 상호작용으로 나눠 봤습니다. 운영 API·CDN·외부 폰트는 차단했으므로 이 결과를 실사용 CWV라고 부르지 않습니다.”

**후속 질문:** “왜 평균 대신 중앙값을 썼나?”, “캐시를 어떤 범위에서 비활성화했나?”

### 4. LCP·CLS·TBT의 차이는?

**30초:** “LCP는 화면의 가장 큰 주요 콘텐츠가 그려진 시점, CLS는 예기치 않은 화면 요소 이동, TBT는 Lighthouse에서 긴 작업이 사용자 입력을 막은 시간을 나타냅니다. TBT는 Lighthouse lab 지표이고 INP와 동일하지 않습니다.”

**60초:** “LCP·CLS는 실제 사용자 Core Web Vitals에도 쓰이는 지표지만, 이 작업의 수치는 Lighthouse local fixture 측정입니다. TF09는 별도 Performance API에서 LCP 후보를 수집하고 Lighthouse는 TBT를 계산합니다. CLS가 0으로 나와도 이 fixture 실행 중 이동이 관찰되지 않았다는 뜻일 뿐, 모든 사용자·실제 네트워크에서 레이아웃 이동이 없다는 증명은 아닙니다.”

**후속 질문:** “TBT가 높으면 무엇을 확인하나?”, “CLS 0을 서비스 품질 주장으로 써도 되나?”

### 5. 지도 코드를 어떻게 분할했나

**30초:** “카드/목록 화면에서 사용하지 않는 Leaflet을 별도 client loader로 옮기고 `view=map`일 때만 동적 import했습니다. 같은 local production fixture 실험에서 grid의 지도 chunk 요청은 5/5회에서 0/5회가 됐습니다.”

**60초:** “지도 component는 브라우저 API 의존성이 있어 Server Component에서 바로 렌더링하지 않습니다. `ExploreMapLoader`가 Client Component에서 `next/dynamic`의 `ssr:false`를 적용하고, Server Component는 URL과 결과 데이터를 계속 처리합니다. 4초 내 JS 전송량은 중앙값 233,465B에서 187,864B로 줄었지만, eager preload는 실제 과거 코드가 아니며 LCP 향상으로 연결하지 않았습니다.”

**후속 질문:** “지도 화면의 chunk는 정상 로드되나?”, “지도 타일이나 CDN도 측정했나?”

### 6. 렌더 최적화가 필요한지 어떻게 판단하나

**30초:** “`memo`나 `useMemo`를 먼저 추가하지 않고, 실제 사용자 흐름에서 렌더 비용이나 잘못된 상태가 재현되는지 확인합니다. 이번 발견은 반복 렌더 병목이 아니라 URL 변경 뒤 검색 입력이 오래된 상태에 남는 상태 일관성 문제였습니다.”

**60초:** “React Profiler로 commit 수나 duration을 측정하는 작업은 이번 턴에서 수행하지 않았습니다. 화면 사용자가 실제로 경험하는 뒤로·앞으로 가기 시나리오와 input/URL 값을 먼저 테스트해 버그를 재현했습니다. key로 내부 입력 컴포넌트를 재마운트했고, effect의 동기 setState는 현재 lint 규칙에서 금지되어 제외했습니다. 렌더 최적화 성과라고 과장하지 않습니다.”

**후속 질문:** “key 재마운트의 비용은?”, “언제 `useMemo`를 쓰겠나?”

### 7. URL 기반 검색 상태의 장점은?

**30초:** “검색 조건을 URL에 두면 링크 공유, 새로고침, 직접 접근, 브라우저 기록 이동에서 같은 탐색 조건을 복원할 수 있습니다. 새 검색에서는 page를 제거하고 나머지 필터는 유지합니다.”

**60초:** “`parseExploreQuery`가 URL 값을 검증·기본값 처리하고 Server Component가 데이터를 요청합니다. filter 변경은 URL을 push/replace해 기록에 반영합니다. 이번에는 `initialKeyword`가 바뀌어도 local input state는 초기화되지 않는 예외를 추가로 발견해, 실제 back/forward E2E로 방지했습니다.”

**후속 질문:** “push와 replace를 어떻게 선택했나?”, “잘못된 page 값은 어떻게 처리하나?”

### 8. 캐시 정책과 데이터 최신성은 어떻게 조정했나

**30초:** “변경 빈도가 낮은 지역·분류 코드 데이터는 24시간, 검색 목록은 10분, 상세 정보는 1시간 revalidation으로 나눴습니다. 캐시를 늘려 성능처럼 보이게 하지 않고 데이터 성격에 맞춰 선택했습니다.”

**60초:** “코드 데이터가 자주 바뀌지 않는 반면 목록·검색 결과는 콘텐츠 변화를 더 자주 반영해야 합니다. 상세 데이터는 목록보다 호출 빈도와 갱신 특성을 고려해 1시간으로 설정했습니다. 이 정책의 실제 운영 hit율이나 freshness SLA는 이번 local fixture 측정에서 확인하지 않았습니다.”

**후속 질문:** “stale 응답을 사용자에게 보여도 되나?”, “revalidate와 no-store는 어떻게 선택하나?”

### 9. 외부 API 응답 검증은 어떻게 했나

**30초:** “TourAPI 응답을 화면에서 직접 참조하지 않고 Zod schema로 검사한 뒤 normalizer가 공통 모델로 바꿉니다. HTTP 오류, result code 오류, timeout을 분리합니다.”

**60초:** “목록·상세 endpoint마다 response schema를 두고 문자열로 오거나 빈 항목으로 오는 관광 API 형식을 정규화합니다. API timeout은 10초로 제한하고 인증 오류, 호출 제한, server 오류를 `TourApiError` 유형으로 나눕니다. 성능 JSON은 mock/fixture 기반이며 실제 TourAPI 응답시간을 측정한 자료는 아닙니다.”

**후속 질문:** “검증 실패 시 페이지는 어떻게 되나?”, “필터 metadata가 실패해도 검색은 되나?”

### 10. 서버 API에서 소유권을 어떻게 확인하나

**30초:** “클라이언트가 보낸 user ID를 신뢰하지 않고 서버에서 Better Auth 세션을 확인합니다. 목록을 조회하거나 수정하기 전에 그 목록의 소유자가 현재 세션 사용자와 일치하는지 검사합니다.”

**60초:** “Route Handler가 session principal을 가져오고 service/repository가 해당 userId 조건을 쿼리에 포함합니다. 다른 사용자 자원 접근은 통합 테스트에서 거부합니다. 사용자 ID를 요청 본문에서 받아 권한 기준으로 삼지 않으며, 공개 데모에서는 계정 기능이 비활성입니다.”

**후속 질문:** “로그인하지 않은 요청의 상태 코드는?”, “목록 ID를 추측해도 어떤 경계가 막나?”

### 11. 중복 저장과 동시 수정은 어떻게 처리하나

**30초:** “앱에서 먼저 확인하는 것만으로는 race condition을 막을 수 없어서 PostgreSQL UNIQUE 제약을 두고 트랜잭션으로 저장합니다. 동시 수정은 parent row lock과 version 검사로 충돌을 판정합니다.”

**60초:** “여행 목록 item의 `(travel_list_id, content_id)` 중복은 데이터베이스 제약이 최종 방어선입니다. 목록 변경은 같은 parent row에서 순서를 직렬화하고, 요청이 알고 있는 version과 현재 version이 다르면 충돌로 처리합니다. 실패 시 rollback을 확인하는 PostgreSQL test script와 CI integration job이 근거이며, 이 패턴을 Java/Spring 구현이라고 소개하지 않습니다.”

**후속 질문:** “중복 요청을 동시에 보내면 어떤 제약이 이기나?”, “낙관적 version 검사와 row lock을 함께 둔 이유는?”

## 성과 근거 등급

| 성과                                  | 직무 관련성       | 근거                                          | 측정 조건                                         | 신뢰도                       | 공개 활용                                           |
| ------------------------------------- | ----------------- | --------------------------------------------- | ------------------------------------------------- | ---------------------------- | --------------------------------------------------- |
| 카드 보기에서 지도 chunk 요청 5/5→0/5 | FE 성능·코드 분할 | map-lazy raw JSON 2개, TF09 코드, 기술 문서   | local production fixture, 각 5회, 외부 HTTPS 차단 | A: 해당 실험에 한정          | 가능. “실서비스”나 “LCP 개선”과 함께 쓰지 않음      |
| 4초 내 JS 233,465B→187,864B           | FE 네트워크 비용  | 같은 raw JSON 및 중앙값 분석                  | eager preload 통제 대 lazy, 412×823, 4× CPU       | A: 해당 실험에 한정          | 가능. 비교군이 실제 과거 코드가 아님을 밝힘         |
| 2026-12 Lighthouse 현재 기준선        | FE 측정·분석      | JSON 20개와 `metadata.json`                   | 로컬 fixture, 경로별 5회                          | A: 실험 실행을 재현하는 근거 | 가능. 성능 개선 수치가 아닌 현재 lab baseline으로만 |
| 취약 의존성 최소 패치                 | 공급망 보안       | package manifest/lock, npm audit 결과       | Zod `4.6.5→4.6.6`, Vite `8.3.0→8.3.3`, omit-dev High/Critical 0건 | A: 감사 및 production-only install | 가능. Moderate 6건, 전체에 High/Critical 잔존 |
| 검색 input URL 동기화 수정            | FE 상태·회귀      | `425c50a389f56731963a9600198a6e42011a630a`, unit/E2E | 실제 브라우저 back/forward, fixture server | A: 기능 결함 재현과 수정 | 가능. 성능 수치로 쓰지 않음 |
| 계정별 목록 소유권·DB 일관성          | 웹/BE             | API/service/SQL 코드, 테스트, CI #44890122374 | 전용 PostgreSQL test DB와 브라우저–API–DB         | A: 로컬·CI 범위              | 가능. 운영 배포·실사용자 성과로 과장 금지           |
| 2026-10 Lighthouse `66→69`, LCP 감소  | FE 성능           | 요약 문서만, 원시 JSON 없음                   | 실제 API, 동시 폰트·지도 변경, 3회                | B                            | 공개 성과 수치로 사용 보류. TBT 악화도 함께 표시    |
| 로컬 대 공개 서비스 LCP 차이          | FE 성능           | 이전 기록                                     | 데이터·캐시·서버 조건 상이                        | D: 전후 비교 부적합          | 개선 주장에 사용 금지                               |

## 사용 전 확인

- 이 문서의 질문 답변은 사용자 본인이 코드와 테스트를 읽고 이해한 뒤 사용한다.
- React Profiler 결과, 실제 사용자 INP, CrUX, Vercel production Lighthouse, 실기기 접근성 검증은 이번 작업에서 확보하지 않았다.
- 실제 Java/Spring Boot 개발 경험은 별도 프로젝트의 근거로만 설명한다. TripFinder의 API 구현은 TypeScript/Next.js다.
- 공개 데모는 계정별 여행 목록을 비활성화한다. PostgreSQL 성과는 전용 test DB와 CI 결과에 한정한다.

## Prompt 14 증거 상태 (2026-12-05)

동시 공개 TourAPI 요청 합치기는 로컬 production build와 지연 mock 기반에서 2·5·10 callers가 각각 upstream 1회로 관측된 기술 검증이다. 이 구현은 단일 Node 프로세스의 in-flight Map 범위이며 사용자 인증 데이터에는 적용하지 않는다. 운영 요청 절감률이나 이력서 정량 성과로 기재하지 않는다. 재현 원본과 한계는 `performance/results/prompt14-request-coalescing.json`, `docs/prompt13-performance-analysis-2026-12.md`에 있다. Windows format 경고는 같은 HEAD fresh checkout의 줄바꿈 재현으로 설명되며 소스 대량 수정 근거가 아니다.
