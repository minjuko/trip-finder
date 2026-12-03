# TripFinder

[![CI](https://github.com/minjuko/trip-finder/actions/workflows/ci.yml/badge.svg)](https://github.com/minjuko/trip-finder/actions/workflows/ci.yml)

공공 관광 데이터를 바탕으로 국내 여행지를 검색하고, 상세 정보를 확인하고, 관심 장소를 저장하는 반응형 웹서비스입니다.

- 서비스 주소: https://trip-finder-mauve.vercel.app/

## 프로젝트 개요

| 항목        | 내용                                      |
| ----------- | ----------------------------------------- |
| 형태        | 개인 프로젝트                             |
| 개발 기간   | 2026.08 ~ 2026.11 (2026.12 후속 개선 반영) |
| 주요 기술   | Next.js · React · TypeScript · PostgreSQL |
| 외부 데이터 | 한국관광공사 TourAPI                      |
| 검증        | Vitest · Playwright · GitHub Actions      |

## 주요 기능 및 화면

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/01-home-desktop.png" alt="TripFinder 홈 화면" />
      <br />
      <sub>홈 — 키워드 검색과 빠른 탐색으로 여행지를 찾습니다.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/02-explore-search-desktop.png" alt="지역과 키워드가 적용된 여행지 탐색 결과" />
      <br />
      <sub>탐색 — 지역·분류·키워드·정렬·이미지 조건으로 결과를 좁힙니다.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/03-detail-desktop.png" alt="경복궁 여행지 상세 화면" />
      <br />
      <sub>상세 — 여행지 정보와 이미지, 지도·공식 홈페이지 이동을 확인합니다.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/04-bookmarks-desktop.png" alt="저장한 여행지 목록 화면" />
      <br />
      <sub>관심 여행지 — 브라우저에 저장한 장소를 다시 확인하고 관리합니다.</sub>
    </td>
  </tr>
</table>

- 지역·관광 분류·키워드 검색과 카드, 목록, 지도 보기
- 제목순·수정일순·생성일순 정렬 및 대표 이미지가 있는 장소 필터
- 검색 조건을 URL에 보존해 링크 공유와 새로고침 후 상태 복원
- 상세 정보, 이미지 확대, 주소 복사, 공유 및 지도 연결
- 브라우저 북마크: localStorage 기반 관심 장소 저장·삭제
- 계정별 여행 목록: 목록 생성·수정·삭제, 장소 저장·삭제

공개 데모에서는 계정별 여행 목록과 Google 로그인이 비활성화되어 있습니다. 이 기능은 로컬 설정과 CI의 PostgreSQL 통합 검증 범위로 구분합니다.

## 기술 스택

| 구분        | 기술                                                                           |
| ----------- | ------------------------------------------------------------------------------ |
| 화면        | Next.js 16.4.5 App Router, React 19.2.8, TypeScript 5 (strict), Tailwind CSS 4 |
| 서버·저장   | Next.js Route Handlers (Node.js 런타임), Better Auth, PostgreSQL, Drizzle ORM  |
| 데이터·지도 | 한국관광공사 TourAPI, Zod 4, Leaflet, OpenStreetMap                            |
| 검증        | Vitest, React Testing Library, Playwright, axe-core, GitHub Actions            |

## 핵심 구현 및 기술적 의사결정

- Next.js Server Component에서 페이지 데이터와 초기 화면을 렌더링하고, 검색·필터·저장 등 상호작용은 Client Component로 분리했습니다.
- 탐색 조건을 URL에 반영해 직접 접근·새로고침·링크 공유를 지원하고, 뒤로·앞으로 이동 때 URL과 검색 입력 상태를 동기화합니다.
- TourAPI 응답은 Zod schema로 검증·정규화해 화면 모델과 분리합니다. 오류 유형을 구분하고 데이터 성격에 맞춰 캐시 및 재검증 정책을 적용합니다.
- 지도는 동적 import로 지도 보기에서만 Leaflet 모듈을 불러오며, 이미지 로딩도 화면 내 위치에 맞춰 최적화합니다. 동일한 로컬 production fixture에서 지도 선로딩 비교군과 통제 실험을 한 결과, 카드 보기의 load 후 4초 내 JS 전송량 중앙값이 `233,465B → 187,864B`로 19.5% 감소했습니다. [비교 조건과 반복별 결과](docs/map-lazy-loading-validation.md)를 참고하세요. 이 실험은 LCP 개선을 확인하지 않았습니다.
- 브라우저 북마크는 localStorage에 저장하고, 계정별 여행 목록은 별도 인증 API로 관리합니다. PostgreSQL 제약으로 중복 저장을 막고, 동시 수정은 잠금과 버전 검사로 검증합니다.

## 실행 방법

일반 실행에는 `.env.local`에 발급받은 `TOUR_API_SERVICE_KEY`가 필요합니다. 키를 저장소에 커밋하지 마세요.

```dotenv
TOUR_API_SERVICE_KEY=your_service_key
```

```bash
npm ci
npm run dev
```

| 명령                    | 설명                     |
| ----------------------- | ------------------------ |
| `npm run format:check`  | Prettier 형식 검사       |
| `npm run lint`          | ESLint 검사              |
| `npm run typecheck`     | TypeScript 검사          |
| `npm run test:coverage` | Vitest 및 coverage       |
| `npm run test:e2e`      | Playwright E2E           |
| `npm run build`         | Next.js production build |

계정별 목록 기능을 로컬에서 확인하려면 [`.env.example`](.env.example)을 참고해 `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`을 설정하고 `npm run db:migrate`를 실행하세요. 인증 설정이 없으면 여행지 탐색과 브라우저 북마크를 사용할 수 있습니다. 아래 계정 기능 검증은 CI 환경 기준입니다.

## 테스트 및 검증

- **최신 검증:** Vitest 227개 단위 테스트, Playwright Chromium E2E 22개, format, lint, typecheck 및 production build 통과. [CI #119 실행 결과](https://github.com/minjuko/trip-finder/actions/runs/46793055027)에서 Quality Check와 PostgreSQL Integration이 성공했습니다. 여행지 탐색 E2E는 TourAPI fixture를 사용합니다.
- **PostgreSQL 통합 검증:** 다른 계정의 목록 접근 제한, 동시 요청, 중복 저장 방지, 실패 시 롤백. [목록 테스트](scripts/verify-travel-lists-postgres.ts) · [목록 항목 테스트](scripts/verify-travel-list-items-postgres.ts). 과거 PR의 테스트 수와 CI 링크는 해당 시점의 검증 기록입니다.
- **브라우저–API–DB 통합 검증:** 목록 생성, 장소 저장·삭제 흐름은 이전 CI 실행 [#44774026984](https://github.com/minjuko/trip-finder/actions/runs/44774026984)에서 확인했습니다. 최신 코드의 최종 CI 상태는 위 CI #119 링크를 기준으로 확인하세요.

2026년 10월 Lighthouse 실험은 비교 조건이 충분히 통제되지 않았고 TBT도 악화되어 대표 성과로 사용하지 않습니다. 당시 기록과 제한 사항은 [과거 성능 분석 문서](docs/explore-performance-audit-2026.md)에 남겨 두었습니다.

2026년 12월 Lighthouse 결과는 로컬 production fixture에서 확보한 성능 기준선이며 개선 전후 비교나 새 성능 개선율, LCP 개선 성과가 아닙니다. 검색어 back/forward 회귀 수정과 측정 범위는 [기술·성능 감사](docs/tripfinder-performance-improvement-2026-12.md)에 정리했습니다. 이번 후속 개선의 성능 개선 수치는 확인하지 않았습니다. [최신 개선 PR #25](https://github.com/minjuko/trip-finder/pull/25)

## 관련 문서

- [모바일·접근성 감사](docs/mobile-accessibility-audit-2026.md)
- [Explore Lighthouse 과거 실험 기록](docs/explore-performance-audit-2026.md)
- [지도 지연 로딩 반복 측정](docs/map-lazy-loading-validation.md)
- [TF08 로컬 이미지 fixture 측정 방법](docs/tf08-local-image-performance-fixture.md)
- [TripFinder 성능·기술 감사](docs/tripfinder-performance-improvement-2026-12.md)
- [채용·포트폴리오 근거 및 면접 준비](docs/tripfinder-career-evidence.md)
