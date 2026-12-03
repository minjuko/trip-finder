# TripFinder 기술·성능 감사 및 회귀 수정 (2026-12)

## 작업 범위

- 작업 브랜치: `perf/tripfinder-portfolio-2026-12`
- 기준 저장소: `origin/main` `ab4f6f5bffc5db2fe22ae5cad9ce76e5eab1e585`
- 측정 대상 전체 SHA: `425c50a389f56731963a9600198a6e42011a630a`
- 기준 Next.js/React: `16.4.5` / `19.2.8`
- 범위: 기존 성과의 근거 감사, 과거 코드 빌드 확인, 현재 production fixture 기준선, Explore 검색어 URL 동기화 결함 수정과 회귀 검증
- 운영 배포, main 병합, 실제 TourAPI 키, 운영 DB, Notion 수정은 수행하지 않았다.

이번 수정은 React 렌더 성능 최적화가 아니다. URL이 바뀌어도 검색 input의 로컬 상태가 남는 사용자 흐름 결함을 고쳤다. 수정 전후 속도 차이를 측정하지 않았고 이 수정의 성능 개선율을 주장하지 않는다.

## 저장소 및 기존 근거 감사

### 상태

- 작업 전 브랜치는 `fix/tf-01b-bookmarks-seo`였고 `origin/main`과 기준이 달랐다. 최신 `origin/main`에서 작업 브랜치를 분기했다.
- 작업 전 사용자의 미추적 `.rewrite-commit-messages.mjs`, `.rewrite-commit-messages.ps1`, `prompt/`를 보존했다.
- 최신 원격 main `ab4f6f5`의 GitHub Actions CI #44890122374는 성공했다. `Quality Check`와 `PostgreSQL Integration` 두 job이 통과했다.
- 최신 package manifest는 Next.js `16.4.5`, React `19.2.8`, TypeScript 5, Tailwind CSS 4, Zod 4, Better Auth, PostgreSQL, Drizzle ORM을 확인했다. README의 Next.js `16.4.2` 표기는 이 작업에서 `16.4.5`로 바로잡았다.
- 저장소의 열린 Issue 목록은 비어 있었다.

### 기존 성과 신뢰도

| 자료·주장                                       | 등급                 | 확인 결과와 사용 범위                                                                                                                                                                                                                                                   |
| ----------------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 지도 지연 로딩 `eager preload` 대 `lazy`        | A                    | `docs/map-lazy-loading-validation.md`, TF09 코드와 두 JSON에 환경·반복별 원본이 있다. 카드 보기에서 지도 chunk 요청이 `5/5 → 0/5`, 4초 내 JS 전송 중앙값이 `233,465 → 187,864 bytes`였던 통제 실험이다. 과거 코드를 그대로 실행한 실험은 아니며 LCP 개선 근거도 아니다. |
| 2026-10-14 Lighthouse 개선 기록                 | B                    | 세 번 측정 요약은 있으나 원본 Lighthouse JSON·trace가 저장소에 없다. 폰트와 지도 변경이 함께 적용됐고 실제 TourAPI 사용, 조건 고정 부족, TBT `12 → 248ms` 악화가 기록되어 있다. 새 수치와 직접 비교하거나 한 변경의 인과로 설명하지 않는다.                             |
| 2026-11-19 TF-02 기준선                         | A (해당 실험에 한정) | Lighthouse가 아니라 기존 production fixture·Playwright 측정이며 JSON이 있다. Next.js `16.4.5`, 당시 SHA `d22f4d1`, 조건과 fixture 범위 안에서 재현 근거로 사용할 수 있다. 이후 main과 직접 비교할 때는 코드와 실행 시점 차이를 별도로 고려한다.                         |
| 로컬 모바일 LCP `1,516ms`와 공개 배포 `2,392ms` | B                    | 서로 다른 데이터·이미지·캐시·실행 환경의 측정값이다. 제품의 전후 개선으로 쓸 수 없다.                                                                                                                                                                                   |
| 계정별 목록·PostgreSQL 소유권·충돌 처리         | A                    | Route Handler, 세션·소유권 검사, 제약·트랜잭션 코드와 통합 검증 스크립트가 있다. 2026-11-21 CI #44890122374에서 DB 및 브라우저–API–DB job이 성공했다. 이 검증은 공개 데모의 사용자 기능이나 실제 운영 트래픽을 뜻하지 않는다.                                           |

### 과거 커밋과 재현

- `3a8c7ca14941f2d95afe4ba8ee8a04397594fcdb`는 Git object에서 확인됐고 원격 `main` 이력에서 도달 가능하다. 기존 문서의 참조 오류가 아니다.
- `3844409a701fc903159cf4acb75477e307be9dda`와 `3a8c7ca`는 각각 부모가 다른 별도 commit이지만, `git patch-id --stable` 결과가 같고 Explore 페이지, 폰트 URL, 지도 loader의 성능 변경 patch가 동일하다. 전체 tree는 README와 이미지 파일 차이 때문에 동일하지 않다.
- `3844409`를 `%TEMP%`의 독립 worktree에 체크아웃하고 별도 `npm ci` 후 Node `22.20.0`, npm `10.9.3` 환경에서 Next.js `16.3.5` production build를 성공시켰다. 테스트 API 키는 사용하지 않았다.
- 이미지 우선순위 후보 `f7f942602d0cc6f65a0325f523e9ebd2ee42cc8c`의 부모는 `144694c6d3544d17194ebe04818bbe483271f405`다. diff에는 `fetchPriority="high"` 및 응답 이미지 레이아웃용 메타데이터가 추가돼 있다. 해당 과거 tree에는 현재 사용 중인 `performance/tf08` 및 TourAPI fixture가 없어 공통 데이터로 양쪽을 측정하지 못했다. 별도 과거 worktree·독립 의존성·동등 fixture 연결을 완성하지 못했으므로 역사적 전후 수치는 이번 작업에서 확보하지 못했고 개선 효과를 주장하지 않는다.
- `7eb816c4df1c`의 diff도 사전·사후를 확인했으나, 우선순위가 더 높은 후보(f7f9426)조차 공통 fixture 기반 비교를 성립시키지 못해 해당 후보의 측정은 보류했다. 지도 후보 `3844409`/`3a8c7ca`는 기존에 기록된 지연 로딩 결과가 있으므로 반복하지 않았다.

## 현재 production fixture 기준선

### Lighthouse

Lighthouse `13.5.0`, Headless Chrome `158.0.0.0`, Next.js `16.4.5` production build에서 홈·기본 Explore·키워드 Explore·상세를 각각 5회 측정했다. 모바일 `412×823`, DPR `1.75`, simulated RTT `150ms`, 다운로드 `1,638.4Kbps`, 업로드 `675Kbps`, CPU slowdown `4×`를 사용했다. TourAPI와 이미지는 로컬 fixture이며 외부 HTTPS 요청은 막았다.

아래 값은 각 5회 표본의 중앙값이다. LCP와 TBT 괄호는 관측 범위다. 원본 20개 JSON과 환경 메타데이터는 [`performance/results/lighthouse-2026-12/`](../performance/results/lighthouse-2026-12/)에 보존했다.

| 경로                  | Performance |     FCP |            LCP (범위) |     TBT (범위) | CLS | TTFB | 전체 전송량 | JS 전송량 | 요청 |
| --------------------- | ----------: | ------: | --------------------: | -------------: | --: | ---: | ----------: | --------: | ---: |
| 홈 `/`                |          94 | 1,730ms | 2,911ms (2,796–2,927) |  86ms (75–141) |   0 |  9ms |    248,624B |  183,749B |   33 |
| 탐색 `/explore`       |          90 | 1,733ms | 3,204ms (2,951–3,340) | 126ms (76–183) |   0 | 28ms |    268,725B |  195,289B |   33 |
| 키워드 검색           |          89 | 1,731ms | 3,223ms (2,973–3,365) | 189ms (86–313) |   0 | 22ms |    272,129B |  195,289B |   35 |
| 상세 `/places/127480` |          91 | 1,730ms | 3,226ms (3,186–3,365) |  85ms (78–248) |   0 | 16ms |    292,670B |  194,784B |   32 |

점수만 보면 홈이 가장 높지만, Explore와 상세의 LCP 중앙값은 약 3.2초다. 이번 결과는 fixture, 차단된 외부 폰트, 합성 이미지와 이 로컬 host의 lab 결과이므로 운영 성능이나 실제 사용자 Core Web Vitals로 해석하지 않는다. LCP는 큰 콘텐츠가 화면에 그려지는 시점이고 CLS는 예기치 않은 레이아웃 이동, TBT는 Lighthouse lab 구간에서 긴 작업이 입력 응답을 막은 시간이다. 정의와 기준은 [LCP](https://web.dev/articles/lcp), [CLS](https://web.dev/articles/cls), [TBT](https://developer.chrome.com/docs/lighthouse/performance/lighthouse-total-blocking-time) 공식 문서를 참고했다.

LCP discovery 진단에서 Explore의 후보는 첫 카드 `IMG`, 상세의 후보는 대표 `IMG`였다. 두 요소 모두 HTML에서 발견되고 eager로 로드되며 높은 우선순위로 요청돼, 추가 우선순위 변경 근거는 없었다. Explore-1 원본에서 가장 큰 스크립트 청크는 71,741B 중 미사용 추정 27,731B, 다른 청크는 30,281B 중 24,749B였고 script evaluation은 약 651ms였다. 이는 Lighthouse 추정치라서 전량 제거 가능 용량이나 사용자 체감 개선으로 환산할 수 없다. 해당 청크의 의존성과 프로파일러 commit 수를 연결하는 추가 분석 및 profiling build 측정은 이번 작업에서 완료하지 못했다.

필터 metadata와 검색 결과 요청은 현재 동시에 시작되지만 페이지는 `Promise.allSettled` 전체가 끝날 때까지 기다린다. fixture metadata에 750ms 지연을 설정한 첫 시도에서 6회 first-byte가 92–158ms로 나와 설정된 지연과 맞지 않았다. 실행 프로세스의 fixture 활성화와 환경 변수 전달을 독립 확인하지 못해 이 표본은 폐기했다. 통제된 지연 실험과 스트리밍 대안은 검증되지 않았으며, 실제 응답 지연이 결과 표시를 막는 정도도 미확인이다. 근거가 불충분해 렌더 경계는 변경하지 않았다.

### 지도 JS와 Network 기준선

Lighthouse와 별도로 기존 TF09 테스트를 사용해 동일 production fixture의 grid/map을 각각 5회 실행했다. 브라우저 cache는 회차마다 비활성화했고 외부 요청을 차단했다. 이 측정은 지도 전용 chunk의 실제 요청과 브라우저 Resource Timing 전송량을 수집한다.

| 화면 | FCP 중앙값 (범위) |     LCP 중앙값 (범위) | LCP 후보 | LCP까지 JS 중앙값 | 페이지 load 후 4초 JS 중앙값 |          지도 chunk |
| ---- | ----------------: | --------------------: | -------: | ----------------: | ---------------------------: | ------------------: |
| grid | 796ms (776–1,864) | 1,404ms (1,388–1,864) |    `IMG` |          113,453B |                     194,096B |                 0/5 |
| map  |   752ms (708–780) | 1,300ms (1,236–1,344) |      `P` |          113,453B |                     239,647B | 5/5, 중앙값 45,551B |

map 보기의 첫 마커와 키보드 팝업 상호작용 중앙값은 각각 `2,855ms`, `3,071ms`였다. 이는 정해진 Playwright 시나리오의 로컬 구간 시간이며 INP가 아니다. 원본 JSON은 [`tfp-2026-12-main-after.json`](../performance/results/tfp-2026-12-main-after.json)에 있고 source SHA는 `425c50a389f56731963a9600198a6e42011a630a`다.

이번 결과는 현재 앱의 새 기준선이다. 기존 eager preload 수치와는 측정일, source SHA, 빌드 및 브라우저 실행 조건이 다르므로 두 수치의 차이를 이번 작업의 개선으로 계산하지 않았다. 개선 전후 Lighthouse 측정도 없으므로 새 코드 변경의 성능 효과는 **미확인**으로 남긴다.

## 발견한 문제와 수정

### 재현

`ExploreSearch`는 `initialKeyword`를 `useState`의 초기값으로만 읽었다. App Router가 검색 URL을 바꾸며 같은 Client Component를 재사용하면 prop은 새 keyword로 바뀌어도 local input state는 이전 검색어를 유지했다.

재현 순서: `/explore?keyword=해수욕장`에서 `경복궁`을 검색하고 뒤로 이동한다. URL과 서버 검색 결과는 `해수욕장`으로 돌아오지만 입력창에는 `경복궁`이 남는다. 앞으로 이동할 때도 같은 불일치가 발생했다.

### 구현 선택

- `ExploreSearch`는 `initialKeyword`를 key로 가진 내부 입력 컴포넌트를 렌더링한다. URL keyword가 달라질 때만 입력 상태를 새 prop으로 초기화한다.
- `useEffect`에서 동기 `setState`하는 안은 이 저장소의 React lint 규칙 `react-hooks/set-state-in-effect`에 걸렸고 추가 렌더도 만든다. 이 방식은 사용하지 않았다.
- URL keyword가 바뀌는 탐색에서 input 하위 컴포넌트가 다시 마운트된다. URL이 그대로인 동안에는 기존 타이핑 상태가 유지된다.

회귀 테스트는 prop 변경에 대한 컴포넌트 테스트와 실제 브라우저 뒤로·앞으로 가기 E2E를 추가했다. E2E는 URL과 input 값이 모두 이전·다음 keyword로 전환되는 것을 확인한다.

### 전후 결과

| 항목                            | 수정 전                    | 수정 후                 | 결과와 범위                                   |
| ------------------------------- | -------------------------- | ----------------------- | --------------------------------------------- |
| 뒤로/앞으로 가기 후 URL keyword | 이전 검색어로 복원         | 이전·다음 검색어로 복원 | 정상                                          |
| 검색 input 값                   | 이전 검색어가 남을 수 있음 | URL keyword에 일치      | 회귀 테스트에서 확인                          |
| 성능 차이                       | 미측정                     | 미측정                  | 이 결함 수정은 성능 개선 수치로 주장하지 않음 |

## 테스트와 검증

| 명령·검증                   | 결과                                                                                                                                                                 |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci`                    | lockfile 설치 성공. audit 요약 18개 취약점(14 moderate, 3 high, 1 critical)을 출력했으며 이번 작업에서는 일괄 자동 수정하지 않음                                     |
| `npm run lint`              | 통과                                                                                                                                                                 |
| `npm run typecheck`         | 통과                                                                                                                                                                 |
| `npm run test`              | 47개 파일, 227개 테스트 통과                                                                                                                                         |
| `npm run test:coverage`     | 통과. statements 71.80%, branches 63.24%, functions 71.52%, lines 73.13%                                                                                             |
| `npm run build`             | fixture env로 Next.js 16.4.5 production build 성공                                                                                                                   |
| `npm run test:e2e`          | 최종 전체 실행에서 22개 통과. 새 뒤로·앞으로 가기 시나리오 포함                                                                                                      |
| ExploreSearch regression    | 6개 컴포넌트 테스트 통과; URL keyword 변경 테스트 포함                                                                                                               |
| TF09 production measurement | grid/map 각각 5회, test 1개 통과; raw JSON 저장                                                                                                                      |
| Lighthouse                  | 4개 경로 각각 5회, JSON 20개 생성                                                                                                                                    |
| `npm run format:check`      | 로컬 Windows 실행에서 기존 변경 파일 외 47개 파일이 포맷 불일치로 보고됨. 새 변경 파일은 별도 Prettier check 통과. 최신 원격 main CI #448901의 format check는 성공   |
| `npm run format:check -- --end-of-line auto` | 통과. 기본 검사 47개 불일치는 Windows CRLF와 Prettier 기본 LF 비교에서 재현됐고, 자동 줄바꿈 판정 후 모든 파일이 통과 |
| 보안 감사 및 최소 수정 | Zod `4.6.5→4.6.6`으로 Zod High(GHSA-mrhx-c7xc-m3w5)를 제거. 초기 `npm audit --omit=dev`에 나타난 Vite High는 `better-auth` optional peer → Vitest → `@vitest/mocker` → Vite 경로였으므로 Vite를 peer 범위 안의 `8.3.3`으로 올렸다. 이후 `npm audit --omit=dev`는 Moderate 6, High/Critical 0. 실제 `npm ci --omit=dev` 트리에도 `better-auth` optional peer로 Vitest, Vite, Drizzle Kit이 설치되고 Moderate 이슈가 남는다. 취약한 `@esbuild-kit`는 Drizzle Kit 경로에 있다. 전체 audit은 16건(14 moderate, 1 high, 1 critical): High `undici`는 `jsdom` 경로, Critical `cross-spawn`은 ESLint 경로이며 둘은 omit-dev 설치에서 확인되지 않았다. 남은 항목은 도구 및 migration 경로를 포함하므로 “dev 전용이라 영향 없음”으로 처리하지 않고 후속 의존성 검토 대상으로 기록한다. |
| Lint / typecheck / 단위 테스트 | `npm run lint`, `npm run typecheck`, `npm test -- --run` 통과. 47개 파일, 227개 테스트 통과 |
| PostgreSQL 로컬 통합        | 실행하지 않음. 로컬 `DATABASE_URL` 미설정. 통합 스크립트는 localhost의 전용 `tripfinder_test`만 허용하며, main CI #448901의 PostgreSQL 및 브라우저–API–DB job은 성공 |

`git diff --check` 및 `--end-of-line auto` 포맷 검사는 통과했다. 현재 Lighthouse와 TF09 결과는 실제 API/CDN/운영 DB를 사용하지 않는다.

## 재현 방법

기존 TF09 harness를 사용한다. production build와 Playwright webServer는 fixture 환경변수를 사용한다.

```powershell
$env:TOUR_API_E2E_FIXTURES='true'
$env:TOUR_API_PERF_FIXTURES='true'
$env:TOUR_API_SERVICE_KEY='fixture-only-not-a-real-key'
$env:NEXT_TELEMETRY_DISABLED='1'
npm.cmd run build

$env:TF09_GIT_SHA='425c50a389f56731963a9600198a6e42011a630a'
$env:TF09_VARIANT='main-search-input-sync'
$env:TF09_OUTPUT='performance/results/tfp-2026-12-main-after.json'
npm.cmd run test:e2e -- --config=playwright.tf09.config.ts
```

Lighthouse는 버전 `13.5.0`을 고정하고 `performance/results/lighthouse-2026-12/metadata.json`에 기록된 viewport·throttling·외부 요청 차단 조건을 사용했다. 각 보고서는 개별 JSON으로 저장했다.

## 후속 기술 학습 과제

이번 집중 개선은 아래 항목의 완료를 주장하지 않는다.

- **과거 코드 공통 fixture 성능 비교:** `f7f9426` 전후의 측정 가치와 diff는 확인했지만, 양쪽 코드에서 같은 TourAPI·이미지 fixture를 공급하는 격리 harness를 완성하지 못했다. 수치를 만들지 않고 보류했다.
- **React Profiler 렌더 분석:** 검색·필터 조작의 React commit 횟수와 duration을 수집하지 않았다. 다음 학습 작업에서 profiling build와 동일 상호작용 시나리오를 구성한다.
- **Next.js 모듈 단위 번들 분석:** Lighthouse의 chunk 미사용 코드 추정만 확인했다. Turbopack analyzer로 route별 import chain을 저장·분석하지 않았다.
- **필터 metadata 지연 및 Suspense 검토:** 첫 지연 주입 시도는 750ms 설정과 first-byte 결과가 일치하지 않아 폐기했다. fixture 환경을 검증한 지연 실험 후 검색 결과의 blocking 여부를 확인하고 대안을 평가한다.
- **Lighthouse 반복 측정 자동화:** 기존 20개 원본은 보존했지만 신규 경로·시나리오의 반복 측정 자동화는 구성하지 않았다.

## 포트폴리오 활용 범위

공개 포트폴리오에는 기존 지도 요청 통제 실험을 로컬 fixture 비교로 명확히 설명할 수 있다. 카드 보기의 4초 내 JS `19.5%` 감소와 지도 chunk `5/5 → 0/5`는 그 실험에 한정된 수치다. LCP가 빨라졌다고 붙이지 않는다.

이번 검색 input 수정은 브라우저 탐색 상태 결함을 실제로 재현하고 테스트로 방지한 사례다. “성능 개선” 대신 “URL 상태와 controlled input의 동기화 및 뒤로·앞으로 가기 회귀 검증”으로 설명한다.

계정별 목록과 PostgreSQL은 코드·통합 테스트·CI 실행이 근거다. 실제 공개 서비스에서 로그인과 계정별 기능이 켜져 있다고 표현하지 않는다.
