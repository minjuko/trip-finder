// endpoint 성격에 따라 재사용할 TourAPI 캐시 정책 정의

export const TOUR_API_CACHE = {
  // 지역/분류 코드는 변경 빈도가 매우 낮음
  CODE: {
    revalidate: 60 * 60 * 24,
  },

  // 목록/검색 결과는 하루 요청 한도 내에서 재사용할 수 있도록 1시간 캐시
  CONTENT_LIST: {
    revalidate: 60 * 60,
  },

  // 관광지 상세 응답은 일일 요청 한도 내에서 재사용할 수 있도록 24시간 캐시
  CONTENT_DETAIL: {
    revalidate: 60 * 60 * 24,
  },
} as const;

export type TourApiCacheOptions =
  | {
      revalidate: number;
    }
  | {
      cache: "no-store";
    };
