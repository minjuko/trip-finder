import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const inputFiles = {
  eagerPreload: "performance/results/map-lazy-loading-eager-preload.json",
  lazy: "performance/results/map-lazy-loading-lazy.json",
};

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
};

const round = (value, digits = 2) => Number(value.toFixed(digits));

const experiments = {};
for (const [key, relativePath] of Object.entries(inputFiles)) {
  const raw = await readFile(relativePath, "utf8");
  const source = JSON.parse(raw.replace(/^\uFEFF/, ""));
  experiments[key] = {
    source: relativePath,
    generatedAt: source.generatedAt,
    browser: source.browser,
    conditions: source.conditions,
    runs: source.results.map((run) => {
      const resources = run.javaScriptResourcesWithinCollectionWindow ?? [];
      const totalBytes = resources.reduce(
        (sum, resource) => sum + (resource.transferSize ?? 0),
        0,
      );
      const throughLcpBytes = resources
        .filter(
          (resource) => run.lcpMs != null && resource.responseEnd <= run.lcpMs,
        )
        .reduce((sum, resource) => sum + (resource.transferSize ?? 0), 0);
      const mapChunks = run.mapChunks ?? [];
      const mapBytes = mapChunks.reduce(
        (sum, resource) => sum + (resource.transferSize ?? 0),
        0,
      );
      const primaryMapChunkBytes = mapChunks.reduce(
        (largest, resource) => Math.max(largest, resource.transferSize ?? 0),
        0,
      );
      return {
        view: run.view,
        run: run.run,
        lcpMs: run.lcpMs,
        totalJsBytes: totalBytes,
        recordedTotalJsBytes: run.javaScriptTransferWithinCollectionWindowBytes,
        totalMatchesRecorded:
          totalBytes === run.javaScriptTransferWithinCollectionWindowBytes,
        jsBytesThroughLcpByResponseEnd: throughLcpBytes,
        recordedJsBytesThroughLcp: run.javaScriptTransferByLcpBytes,
        lcpSumMatchesRecorded:
          throughLcpBytes === run.javaScriptTransferByLcpBytes,
        mapChunkRequests: mapChunks.length,
        mapChunkBytes: mapBytes,
        primaryMapChunkBytes,
        mapChunkResources: mapChunks,
        resourceCount: resources.length,
      };
    }),
  };
}

const variants = Object.fromEntries(
  Object.entries(experiments).map(([variant, experiment]) => [
    variant,
    Object.fromEntries(
      ["grid", "map"].map((view) => {
        const runs = experiment.runs.filter((run) => run.view === view);
        const bytes = runs.map((run) => run.totalJsBytes);
        const lcpBytes = runs.map((run) => run.jsBytesThroughLcpByResponseEnd);
        const mapBytes = runs.map((run) => run.mapChunkBytes);
        const primaryMapBytes = runs.map((run) => run.primaryMapChunkBytes);
        return [
          view,
          {
            runs: runs.length,
            totalJsBytes: {
              median: median(bytes),
              min: Math.min(...bytes),
              max: Math.max(...bytes),
              values: bytes,
            },
            jsBytesThroughLcpByResponseEnd: {
              median: median(lcpBytes),
              min: Math.min(...lcpBytes),
              max: Math.max(...lcpBytes),
              values: lcpBytes,
            },
            mapChunkRequests: runs.reduce(
              (sum, run) => sum + run.mapChunkRequests,
              0,
            ),
            mapChunkRunCount: runs.filter((run) => run.mapChunkRequests > 0)
              .length,
            mapChunkBytes: {
              median: median(mapBytes),
              min: Math.min(...mapBytes),
              max: Math.max(...mapBytes),
              values: mapBytes,
            },
            largestMapChunkBytes: {
              median: median(primaryMapBytes),
              min: Math.min(...primaryMapBytes),
              max: Math.max(...primaryMapBytes),
              values: primaryMapBytes,
            },
            summaryFieldsMatchRawResources: runs.every(
              (run) => run.totalMatchesRecorded && run.lcpSumMatchesRecorded,
            ),
          },
        ];
      }),
    ),
  ]),
);

const eager = variants.eagerPreload;
const lazy = variants.lazy;
const reduction = (before, after) =>
  round(((before - after) / before) * 100, 4);
const output = {
  generatedAt: new Date().toISOString(),
  script: "performance/scripts/recompute-map-lazy-loading.mjs",
  method: {
    jsSelection:
      "Entries already captured by the original harness from /_next/static/*.js resource timing; no summary byte fields are used for the recomputation.",
    collectionBoundary:
      "The original harness calls page.goto(..., waitUntil: load), then waits 4,000ms before snapshotting PerformanceResourceTiming. The sum therefore describes JS resources present in the timing buffer at snapshot, not a strict 4-second request-start or completion interval.",
    lcpBoundary:
      "Sum transferSize for captured JavaScript entries whose responseEnd is <= that run's LCP startTime. This is a response-completion cutoff, not a measure of requests started before LCP.",
    caveat:
      "The existing JSON stores only filtered JavaScript resource entries, not the complete unfiltered ResourceTiming buffer; entries with responseEnd after snapshot can be present if already in the buffer. We preserve the original harness semantics rather than reconstructing unavailable events.",
  },
  inputs: Object.fromEntries(
    Object.entries(experiments).map(([key, item]) => [
      key,
      {
        path: item.source,
        generatedAt: item.generatedAt,
        browser: item.browser,
        conditions: item.conditions,
      },
    ]),
  ),
  variants,
  gridViewMedianJsReductionPercent: reduction(
    eager.grid.totalJsBytes.median,
    lazy.grid.totalJsBytes.median,
  ),
  mapViewMedianJsDifferencePercent: reduction(
    eager.map.totalJsBytes.median,
    lazy.map.totalJsBytes.median,
  ),
  runDetails: Object.fromEntries(
    Object.entries(experiments).map(([key, item]) => [key, item.runs]),
  ),
};

const outputPath = path.resolve(
  "performance/results/prompt13-map-lazy-loading-recomputed.json",
);
await writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`, "utf8");
console.log(outputPath);
console.log(JSON.stringify(variants, null, 2));
