import { writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const appBaseUrl = process.env.TRIPFINDER_BASE_URL ?? "http://127.0.0.1:3000";
const mockBaseUrl = process.env.MOCK_TOUR_API_URL ?? "http://127.0.0.1:4010";
const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const mockAdmin = async (pathName) => {
  const response = await fetch(new URL(pathName, mockBaseUrl));
  if (!response.ok)
    throw new Error(`Mock admin returned HTTP ${response.status}`);
  return response.json();
};

const fetchExplore = async (keyword) => {
  const url = new URL("/explore", appBaseUrl);
  url.searchParams.set("keyword", keyword);
  const response = await fetch(url);
  await response.arrayBuffer();
  return { status: response.status, keyword };
};

const searchCountFor = async (keyword) => {
  const state = await mockAdmin("/__admin/state");
  return state.requests.filter(
    (request) =>
      request.endpoint === "searchKeyword2" && request.keyword === keyword,
  ).length;
};

await mockAdmin("/__admin/reset");
const cacheKeyword = `p14-cache-${runId}`;
const sequentialCache = {
  keyword: cacheKeyword,
  firstRequest: await fetchExplore(cacheKeyword),
  secondRequest: await fetchExplore(cacheKeyword),
};
sequentialCache.upstreamSearchCalls = await searchCountFor(cacheKeyword);

const concurrentSameKey = [];
for (const callerCount of [2, 5, 10]) {
  await mockAdmin("/__admin/reset");
  const keyword = `p14-same-${callerCount}-${runId}`;
  const startedAt = performance.now();
  const responses = await Promise.all(
    Array.from({ length: callerCount }, () => fetchExplore(keyword)),
  );
  concurrentSameKey.push({
    keyword,
    callerCount,
    responses,
    elapsedMs: Math.round(performance.now() - startedAt),
    upstreamSearchCalls: await searchCountFor(keyword),
  });
}

await mockAdmin("/__admin/reset");
const distinctKeywords = [`p14-distinct-a-${runId}`, `p14-distinct-b-${runId}`];
const distinctStartedAt = performance.now();
const distinctResponses = await Promise.all(
  distinctKeywords.map((keyword) => fetchExplore(keyword)),
);
const distinctSearchCalls = await Promise.all(
  distinctKeywords.map(searchCountFor),
);
const distinctKeys = {
  keywords: distinctKeywords,
  responses: distinctResponses,
  elapsedMs: Math.round(performance.now() - distinctStartedAt),
  upstreamSearchCallsByKeyword: distinctSearchCalls,
};

const outputPath = path.resolve(
  process.env.PROMPT14_COALESCING_OUTPUT ??
    "performance/results/prompt14-request-coalescing.json",
);
const result = {
  schemaVersion: 1,
  measuredAt: new Date().toISOString(),
  sourceSha: process.env.PROMPT14_SOURCE_SHA ?? null,
  appBaseUrl,
  mockBaseUrl,
  mockResponseDelayMs: Number(process.env.MOCK_TOUR_API_DELAY_MS ?? 0),
  runtime: { node: process.version },
  method: {
    route: "/explore?keyword=…",
    cacheIsolation:
      "Each concurrency condition uses a new unique keyword. The sequential Data Cache condition uses its own unique keyword and runs before concurrency tests.",
    attribution:
      "Sequential same-key reuse measures Next.js Data Cache. Concurrent cold misses use different unique keys per condition and measure upstream calls while the process-local request is in flight.",
    policy:
      "The Explore search endpoint uses the existing 600-second revalidate policy. Distinct revalidate values are verified separately in requestTourApi unit tests.",
  },
  sequentialCache,
  concurrentSameKey,
  distinctKeys,
  assertions: {
    sequentialCacheReused:
      sequentialCache.firstRequest.status === 200 &&
      sequentialCache.secondRequest.status === 200 &&
      sequentialCache.upstreamSearchCalls === 1,
    allConcurrentSameKeyResponsesSuccessful: concurrentSameKey.every((run) =>
      run.responses.every((response) => response.status === 200),
    ),
    concurrentSameKeyUsedOneUpstreamCall: concurrentSameKey.every(
      (run) => run.upstreamSearchCalls === 1,
    ),
    distinctKeysMadeOneCallEach:
      distinctResponses.every((response) => response.status === 200) &&
      distinctSearchCalls.every((count) => count === 1),
  },
};

await writeFile(outputPath, `${JSON.stringify(result, null, 2)}\n`, "utf8");
console.log(JSON.stringify({ outputPath, result }, null, 2));

if (Object.values(result.assertions).some((passed) => !passed)) {
  process.exitCode = 1;
}
