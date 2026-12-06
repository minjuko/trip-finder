import "server-only";

import { env } from "@/lib/env";

import type { TourApiCacheOptions } from "./cache";
import { TourApiError } from "./errors";

const TOUR_API_BASE_URL = (() => {
  const configuredBaseUrl = process.env.TOUR_API_BASE_URL;
  if (!configuredBaseUrl) {
    return "https://apis.data.go.kr/B551011/KorService2";
  }

  const parsedBaseUrl = new URL(configuredBaseUrl);
  const isLoopback = ["localhost", "127.0.0.1", "::1"].includes(
    parsedBaseUrl.hostname,
  );
  if (!isLoopback || parsedBaseUrl.protocol !== "http:") {
    throw new Error("TOUR_API_BASE_URL may only target a local HTTP mock");
  }

  return `${parsedBaseUrl.origin}${parsedBaseUrl.pathname.replace(/\/$/, "")}`;
})();

const DEFAULT_TIMEOUT_MS = 10_000;

const inFlightCacheableRequests = new Map<string, Promise<Response>>();

interface TourApiHttpErrorBody {
  OpenAPI_ServiceResponse?: {
    cmmMsgHeader?: {
      returnReasonCode?: string | number;
    };
  };
}

const readTourApiErrorCode = (responseBody: string): string | undefined => {
  try {
    const parsed = JSON.parse(responseBody) as TourApiHttpErrorBody;
    const code = parsed.OpenAPI_ServiceResponse?.cmmMsgHeader?.returnReasonCode;

    return code === undefined ? undefined : String(code);
  } catch {
    return undefined;
  }
};

interface TourApiRequestOptions {
  params?: Record<string, string | number>;
  signal?: AbortSignal;

  // 변경: endpoint별 캐시 정책을 호출부에서 전달
  cacheOptions?: TourApiCacheOptions;
}

export const requestTourApi = async (
  endpoint: string,
  options: TourApiRequestOptions = {},
): Promise<unknown> => {
  if (process.env.TOUR_API_E2E_FIXTURES === "true") {
    const { getE2eTourApiFixture } = await import("./e2e-fixtures");

    return getE2eTourApiFixture(endpoint, options.params);
  }

  const url = new URL(`${TOUR_API_BASE_URL}/${endpoint}`);

  url.searchParams.set("serviceKey", env.TOUR_API_SERVICE_KEY);
  url.searchParams.set("MobileOS", "ETC");
  url.searchParams.set("MobileApp", "TripFinder");
  url.searchParams.set("_type", "json");

  for (const [key, value] of Object.entries(options.params ?? {})) {
    url.searchParams.set(key, String(value));
  }

  const timeoutSignal = AbortSignal.timeout(DEFAULT_TIMEOUT_MS);

  const signal = options.signal
    ? AbortSignal.any([options.signal, timeoutSignal])
    : timeoutSignal;

  // 변경: no-store와 revalidate가 동시에 fetch에 전달되지 않도록 분기
  const cacheConfig: RequestInit & {
    next?: {
      revalidate: number;
    };
  } = options.cacheOptions
    ? "cache" in options.cacheOptions
      ? {
          cache: options.cacheOptions.cache,
        }
      : {
          next: {
            revalidate: options.cacheOptions.revalidate,
          },
        }
    : {};

  const fetchInit: RequestInit = {
    ...cacheConfig,
    signal,
  };

  const cacheable =
    options.cacheOptions !== undefined &&
    !("cache" in options.cacheOptions) &&
    options.signal === undefined;
  const inFlightKey = `${url.href}\n${JSON.stringify(cacheConfig)}`;

  let response: Response;

  try {
    if (!cacheable) {
      response = await fetch(url, fetchInit);
    } else {
      const pendingRequest = inFlightCacheableRequests.get(inFlightKey);

      if (pendingRequest) {
        response = (await pendingRequest).clone();
      } else {
        const request = fetch(url, fetchInit);
        inFlightCacheableRequests.set(inFlightKey, request);

        try {
          response = (await request).clone();
        } finally {
          if (inFlightCacheableRequests.get(inFlightKey) === request) {
            inFlightCacheableRequests.delete(inFlightKey);
          }
        }
      }
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      throw new TourApiError("TIMEOUT", "TourAPI request timed out");
    }

    throw new TourApiError("UNKNOWN", "Failed to request TourAPI");
  }

  if (!response.ok) {
    const responseBody = (await response.text()).trim().slice(0, 300);
    const resultCode = readTourApiErrorCode(responseBody);

    const errorType =
      response.status === 401 || response.status === 403
        ? "UNAUTHORIZED"
        : response.status === 429
          ? "RATE_LIMITED"
          : "SERVER_ERROR";

    throw new TourApiError(
      errorType,
      [
        `TourAPI HTTP request failed with status ${response.status}`,
        responseBody && `Response: ${responseBody}`,
      ]
        .filter(Boolean)
        .join(". "),
      resultCode,
    );
  }

  return response.json() as Promise<unknown>;
};
