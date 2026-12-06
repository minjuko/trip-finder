import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.TOUR_API_SERVICE_KEY = "prompt13-test-key";
  delete process.env.TOUR_API_E2E_FIXTURES;
});

vi.mock("server-only", () => ({}));

import { requestTourApi } from "./client";

const response = (value: unknown): Response =>
  new Response(JSON.stringify(value), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

describe("requestTourApi in-flight requests", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([2, 5, 10])(
    "shares one concurrent cacheable GET across %i callers",
    async (callerCount) => {
      let resolveFetch: (value: Response) => void = () => undefined;
      const pendingResponse = new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      });
      const fetchMock = vi.fn(() => pendingResponse);
      vi.stubGlobal("fetch", fetchMock);

      const callers = Array.from({ length: callerCount }, () =>
        requestTourApi("searchKeyword2", {
          params: { keyword: "same" },
          cacheOptions: { revalidate: 600 },
        }),
      );
      resolveFetch(response({ request: "shared" }));

      await expect(Promise.all(callers)).resolves.toEqual(
        Array.from({ length: callerCount }, () => ({ request: "shared" })),
      );
      expect(fetchMock).toHaveBeenCalledOnce();
    },
  );

  it("keeps different query parameters as separate in-flight requests", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) =>
      response({ url: String(input) }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await Promise.all([
      requestTourApi("searchKeyword2", {
        params: { keyword: "first" },
        cacheOptions: { revalidate: 600 },
      }),
      requestTourApi("searchKeyword2", {
        params: { keyword: "second" },
        cacheOptions: { revalidate: 600 },
      }),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("keeps the same URL with different revalidation policies separate", async () => {
    const observedCalls: Array<{ url: string; revalidate?: number }> = [];
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        observedCalls.push({
          url: String(input),
          revalidate: (init as RequestInit & { next?: { revalidate: number } })
            .next?.revalidate,
        });
        return response({ ok: true });
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    await Promise.all([
      requestTourApi("searchKeyword2", {
        params: { keyword: "same" },
        cacheOptions: { revalidate: 600 },
      }),
      requestTourApi("searchKeyword2", {
        params: { keyword: "same" },
        cacheOptions: { revalidate: 3600 },
      }),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(new Set(observedCalls.map((call) => call.url)).size).toBe(1);
    expect(
      observedCalls
        .map((call) => call.revalidate)
        .sort((left, right) => (left ?? 0) - (right ?? 0)),
    ).toEqual([600, 3600]);
  });

  it("does not coalesce explicit no-store requests", async () => {
    const fetchMock = vi.fn(async () => response({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    await Promise.all([
      requestTourApi("detailCommon2", {
        params: { contentId: "127480" },
        cacheOptions: { cache: "no-store" },
      }),
      requestTourApi("detailCommon2", {
        params: { contentId: "127480" },
        cacheOptions: { cache: "no-store" },
      }),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("removes a failed in-flight entry so a later request can recover", async () => {
    const fetchMock = vi
      .fn<() => Promise<Response>>()
      .mockRejectedValueOnce(new Error("temporary upstream failure"))
      .mockResolvedValueOnce(response({ recovered: true }));
    vi.stubGlobal("fetch", fetchMock);

    const failedCallers = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        requestTourApi("searchKeyword2", {
          params: { keyword: "recover" },
          cacheOptions: { revalidate: 600 },
        }),
      ),
    );
    expect(failedCallers.every((result) => result.status === "rejected")).toBe(
      true,
    );
    await expect(
      requestTourApi("searchKeyword2", {
        params: { keyword: "recover" },
        cacheOptions: { revalidate: 600 },
      }),
    ).resolves.toEqual({ recovered: true });

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("removes a shared HTTP error response so a later request can recover", async () => {
    const fetchMock = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValueOnce(
        new Response("temporary upstream failure", { status: 503 }),
      )
      .mockResolvedValueOnce(response({ recovered: true }));
    vi.stubGlobal("fetch", fetchMock);

    const failed = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        requestTourApi("searchKeyword2", {
          params: { keyword: "http-recover" },
          cacheOptions: { revalidate: 600 },
        }),
      ),
    );
    expect(failed.every((result) => result.status === "rejected")).toBe(true);
    await expect(
      requestTourApi("searchKeyword2", {
        params: { keyword: "http-recover" },
        cacheOptions: { revalidate: 600 },
      }),
    ).resolves.toEqual({ recovered: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("preserves the TourAPI daily quota error code from an HTTP 429 body", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              OpenAPI_ServiceResponse: {
                cmmMsgHeader: {
                  errMsg: "LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR",
                  returnAuthMsg: "일일 서비스 요청제한 횟수 초과 에러",
                  returnReasonCode: "22",
                },
              },
            }),
            { status: 429, headers: { "content-type": "application/json" } },
          ),
      ),
    );

    await expect(
      requestTourApi("detailCommon2", {
        params: { contentId: "126204" },
        cacheOptions: { revalidate: 86_400 },
      }),
    ).rejects.toMatchObject({
      type: "RATE_LIMITED",
      resultCode: "22",
    });
  });

  it("removes a timed-out in-flight entry so a later request can recover", async () => {
    const timeout = new DOMException("timed out", "TimeoutError");
    const fetchMock = vi
      .fn<() => Promise<Response>>()
      .mockRejectedValueOnce(timeout)
      .mockResolvedValueOnce(response({ recovered: true }));
    vi.stubGlobal("fetch", fetchMock);

    const timedOutCallers = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        requestTourApi("searchKeyword2", {
          params: { keyword: "timeout-recover" },
          cacheOptions: { revalidate: 600 },
        }),
      ),
    );
    expect(
      timedOutCallers.every(
        (result) =>
          result.status === "rejected" &&
          (result.reason as { type?: string }).type === "TIMEOUT",
      ),
    ).toBe(true);
    await expect(
      requestTourApi("searchKeyword2", {
        params: { keyword: "timeout-recover" },
        cacheOptions: { revalidate: 600 },
      }),
    ).resolves.toEqual({ recovered: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
