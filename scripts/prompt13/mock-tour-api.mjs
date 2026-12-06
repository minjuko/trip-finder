import { createServer } from "node:http";

const host = process.env.MOCK_TOUR_API_HOST ?? "127.0.0.1";
const port = Number(process.env.MOCK_TOUR_API_PORT ?? 4010);
const responseDelayMs = Math.max(
  0,
  Number(process.env.MOCK_TOUR_API_DELAY_MS ?? 0),
);
let version = process.env.MOCK_TOUR_API_VERSION ?? "v1";
const requests = [];
const counts = new Map();

const item = (keyword) => ({
  addr1: "Test address",
  addr2: "",
  zipcode: "00000",
  contentid: `mock-${keyword}`,
  contenttypeid: "12",
  title: `${keyword} ${version}`,
  tel: "",
  firstimage: "",
  firstimage2: "",
  cpyrhtDivCd: "",
  mapx: "127.0",
  mapy: "37.5",
  mlevel: "6",
  createdtime: "20260101000000",
  modifiedtime: "20260101000000",
  areacode: "",
  sigungucode: "",
  cat1: "",
  cat2: "",
  cat3: "",
  lDongRegnCd: "",
  lDongSignguCd: "",
  lclsSystm1: "",
  lclsSystm2: "",
  lclsSystm3: "",
});

const codes = (items) => ({
  response: {
    header: { resultCode: "0000", resultMsg: "OK" },
    body: {
      items: { item: items },
      numOfRows: items.length,
      pageNo: 1,
      totalCount: items.length,
    },
  },
});

const regionsFixture = codes([
  { rnum: 1, code: "11", name: "서울특별시" },
  { rnum: 2, code: "26", name: "부산광역시" },
]);
const classificationsFixture = codes([
  { code: "NA", name: "자연관광", rnum: 1 },
  { code: "FD", name: "음식", rnum: 2 },
]);

const send = (response, status, data) => {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(data));
};

const sendUpstreamResponse = (response, status, data) => {
  if (responseDelayMs === 0) {
    return send(response, status, data);
  }

  return setTimeout(() => {
    if (!response.destroyed) send(response, status, data);
  }, responseDelayMs);
};

const server = createServer((request, response) => {
  const url = new URL(request.url ?? "/", `http://${host}:${port}`);
  if (url.pathname === "/__admin/state") {
    return send(response, 200, {
      version,
      counts: Object.fromEntries(counts),
      requests,
    });
  }
  if (url.pathname === "/__admin/version") {
    version = url.searchParams.get("value") ?? version;
    return send(response, 200, { version });
  }
  if (url.pathname === "/__admin/reset") {
    requests.length = 0;
    counts.clear();
    return send(response, 200, { ok: true });
  }

  const endpoint = url.pathname.split("/").filter(Boolean).at(-1) ?? "";
  const keyword = url.searchParams.get("keyword") ?? "(no-keyword)";
  const key = `${endpoint}?${url.searchParams.toString()}`;
  const count = (counts.get(key) ?? 0) + 1;
  counts.set(key, count);
  requests.push({
    at: new Date().toISOString(),
    endpoint,
    keyword,
    count,
    version,
  });

  if (endpoint === "ldongCode2") {
    return sendUpstreamResponse(response, 200, regionsFixture);
  }
  if (endpoint === "lclsSystmCode2") {
    return sendUpstreamResponse(response, 200, classificationsFixture);
  }
  if (endpoint !== "searchKeyword2") {
    return sendUpstreamResponse(response, 404, {
      error: "Unknown mock endpoint",
    });
  }
  if (keyword === "fail-once" && count === 1) {
    return sendUpstreamResponse(response, 503, {
      response: {
        header: {
          resultCode: "9999",
          resultMsg: "controlled transient failure",
        },
        body: { items: "", numOfRows: 12, pageNo: 1, totalCount: 0 },
      },
    });
  }

  return sendUpstreamResponse(response, 200, {
    response: {
      header: { resultCode: "0000", resultMsg: "OK" },
      body: {
        items: { item: [item(keyword)] },
        numOfRows: 12,
        pageNo: 1,
        totalCount: 1,
      },
    },
  });
});

server.listen(port, host, () => {
  process.stdout.write(`mock-tour-api listening on http://${host}:${port}\n`);
});
