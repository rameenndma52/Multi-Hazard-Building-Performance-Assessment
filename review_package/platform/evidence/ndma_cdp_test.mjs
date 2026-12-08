import fs from "node:fs";

const PORT = Number(process.env.NDMA_CDP_PORT || 9223);
const BASE = `http://127.0.0.1:${PORT}`;
const APP = "http://127.0.0.1:8000/";
const TMP = process.env.TEMP || ".";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function httpJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  return res.json();
}

async function waitForTarget(timeout = 20000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try {
      const list = await httpJson(`${BASE}/json/list`);
      const target = list.find((item) => item.type === "page");
      if (target?.webSocketDebuggerUrl) return target;
    } catch {}
    await sleep(250);
  }
  throw new Error("Chrome DevTools target was not available.");
}

const target = await waitForTarget();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener("open", resolve, { once: true });
  ws.addEventListener("error", reject, { once: true });
});

let nextId = 0;
const pending = new Map();
const exceptions = [];
const logs = [];
const failedRequests = [];

ws.addEventListener("message", (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(JSON.stringify(message.error)));
    else resolve(message.result);
    return;
  }
  if (message.method === "Runtime.exceptionThrown") {
    const details = message.params.exceptionDetails;
    exceptions.push({
      text: details.text,
      description: details.exception?.description,
      value: details.exception?.value,
      url: details.url,
      line: details.lineNumber,
    });
  }
  if (message.method === "Log.entryAdded") {
    const entry = message.params.entry;
    logs.push({ level: entry.level, text: entry.text, source: entry.source });
  }
  if (message.method === "Runtime.consoleAPICalled") {
    const args = (message.params.args || []).map((arg) => arg.value ?? arg.description ?? "");
    logs.push({ level: message.params.type, text: args.join(" "), source: "console" });
  }
  if (message.method === "Network.loadingFailed") {
    failedRequests.push({
      url: message.params.requestId,
      error: message.params.errorText,
      canceled: Boolean(message.params.canceled),
    });
  }
});

function send(method, params = {}) {
  const id = ++nextId;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }
    }, 60000);
  });
}

async function evaluate(expression) {
  const result = await send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
    userGesture: true,
  });
  if (result.exceptionDetails) {
    throw new Error(`Page exception: ${result.exceptionDetails.exception?.description || result.exceptionDetails.text}`);
  }
  return result.result.value;
}

async function waitUntil(expression, timeout, label) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    try {
      last = await evaluate(expression);
      if (last) return last;
    } catch (error) {
      last = String(error);
    }
    await sleep(300);
  }
  throw new Error(`Timeout waiting for ${label}. Last value: ${JSON.stringify(last)}`);
}

async function clickText(selector, text) {
  const clicked = await evaluate(`(() => {
    const nodes = [...document.querySelectorAll(${JSON.stringify(selector)})];
    const node = nodes.find((item) => (item.textContent || "").includes(${JSON.stringify(text)}) && !item.disabled);
    if (!node) return false;
    node.scrollIntoView({ block: "center" });
    node.click();
    return true;
  })()`);
  if (!clicked) throw new Error(`Could not find clickable ${selector} containing ${text}`);
}

async function textOf(selector) {
  return evaluate(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)});
    return node ? (node.innerText || node.textContent || "").trim() : null;
  })()`);
}

async function screenshot(name) {
  const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  const path = `${TMP}\\${name}.png`;
  fs.writeFileSync(path, Buffer.from(shot.data, "base64"));
  return path;
}

const report = { app: APP, checks: {}, screenshots: [], exceptions, logs: [], failedRequests };

try {
  await Promise.all([
    send("Page.enable"),
    send("Runtime.enable"),
    send("Log.enable"),
    send("Network.enable"),
  ]);
  await send("Page.navigate", { url: APP });
  await waitUntil(`document.readyState === "complete"`, 30000, "document load");
  await waitUntil(
    `document.body && document.body.innerText.includes("Backend online")`,
    60000,
    "backend health pill",
  );
  report.checks.initial = await evaluate(`(() => ({
    title: document.title,
    viewer: document.querySelector(".viewer-status")?.textContent,
    models: [...document.querySelectorAll(".model-row-name")].map((n) => n.textContent),
    jobs: [...document.querySelectorAll(".history-title")].map((n) => n.textContent),
    heartbeats: document.body.innerText.includes("3D viewer failed"),
  }))()`);

  if (report.checks.initial.viewer !== "Viewer ready") {
    throw new Error(`Viewer did not initialise: ${report.checks.initial.viewer}`);
  }

  await clickText("button", "Verified sample");
  await waitUntil(
    `document.body.innerText.includes("Verified IFC-derived workflow available")`,
    120000,
    "verified sample metadata",
  );
  await waitUntil(
    `(document.querySelector(".viewer-status")?.textContent || "").includes("IFC loaded")`,
    120000,
    "IFC geometry load",
  );
  report.checks.sample = await evaluate(`(() => ({
    activeModel: document.querySelector("#active-model-label")?.textContent,
    viewer: document.querySelector(".viewer-status")?.textContent,
    viewerBadge: document.querySelector(".viewer-badge")?.innerText,
    summary: document.querySelectorAll(".metric-grid.compact")[0]?.innerText,
    elements: document.querySelectorAll(".element-row").length,
    elementCaption: document.querySelector(".list-caption")?.textContent,
    warnings: document.querySelectorAll(".note-list.warn li").length,
    missing: [...document.querySelectorAll("details.fold")].find((d) => d.innerText.includes("Missing engineering data"))?.querySelectorAll("li").length ?? 0,
    conversion: [...document.querySelectorAll(".conversion-banner")].map((n) => n.innerText),
    canvas: Boolean(document.querySelector(".viewer-stage canvas")),
  }))()`);
  report.screenshots.push(await screenshot("ndma_cdp_after_sample"));

  // Open the first element in the index to prove GlobalId -> express ID -> properties.
  await clickText(".element-row", "");
  await waitUntil(
    `Boolean(document.querySelector(".property-groups, .element-hero"))`,
    30000,
    "element properties",
  );
  report.checks.element = await evaluate(`(() => ({
    hero: document.querySelector(".element-hero")?.innerText,
    rows: document.querySelectorAll(".property-kv").length,
    groups: document.querySelectorAll(".property-group").length,
    propertySetsLabel: [...document.querySelectorAll(".section-row h4")].map((n) => n.textContent),
    note: document.querySelector(".info-strip")?.innerText,
  }))()`);

  // Run the validated benchmark through the web UI.
  await clickText("button", "Run simulation");
  await waitUntil(`Boolean(document.querySelector(".job-head"))`, 30000, "job status card");
  await waitUntil(
    `(() => {
      const head = document.querySelector(".job-head");
      return head && head.innerText.toLowerCase().includes("completed");
    })()`,
    180000,
    "benchmark job completion",
  );
  await waitUntil(
    `document.querySelectorAll(".results-metrics .metric-tile").length === 4`,
    60000,
    "benchmark result metrics",
  );
  report.checks.benchmark = await evaluate(`(() => ({
    job: document.querySelector(".job-head")?.innerText,
    phase: document.querySelector(".job-phase")?.innerText,
    subtitle: document.querySelector(".results-subtitle")?.innerText,
    metrics: [...document.querySelectorAll(".results-metrics .metric-tile")].map((n) => n.innerText),
    provenance: document.querySelector(".provenance-block")?.innerText,
    mapping: document.querySelector(".mapping-block")?.innerText,
    assumptionsTab: [...document.querySelectorAll(".tab")].map((n) => n.textContent.trim()),
  }))()`);
  report.screenshots.push(await screenshot("ndma_cdp_benchmark_results"));

  // Time-history charts.
  await clickText(".tab", "Time histories");
  await waitUntil(`document.querySelectorAll(".chart-svg").length >= 3`, 30000, "benchmark charts");
  report.checks.charts = await evaluate(`(() => ({
    charts: [...document.querySelectorAll(".chart")].map((n) => n.querySelector(".chart-head")?.innerText),
    paths: document.querySelectorAll(".chart-svg path").length,
    legends: [...document.querySelectorAll(".chart-legend")].map((n) => n.innerText),
  }))()`);

  // Assumptions, artifact table, logs.
  await clickText(".tab", "Assumptions");
  await waitUntil(`Boolean(document.querySelector(".assumptions-grid"))`, 15000, "assumptions tab");
  report.checks.assumptions = await evaluate(`(() => ({
    cards: [...document.querySelectorAll(".assumption-card")].map((n) => n.innerText.slice(0, 600)),
  }))()`);

  await clickText(".tab", "Artifacts");
  await waitUntil(`document.querySelectorAll(".artifact-table tbody tr").length > 1`, 15000, "artifact table");
  report.checks.artifacts = await evaluate(`(() => ({
    rows: document.querySelectorAll(".artifact-table tbody tr").length,
    first: [...document.querySelectorAll(".artifact-table tbody tr")].slice(0, 5).map((n) => n.innerText),
    csvHref: document.querySelector('a[href$="/results/csv"]')?.getAttribute("href"),
  }))()`);

  await clickText(".tab", "Logs");
  await clickText("button", "Solver log");
  await waitUntil(`Boolean(document.querySelector(".log-pre"))`, 20000, "solver log");
  report.checks.logs = await evaluate(`(() => ({
    blocks: document.querySelectorAll(".log-block").length,
    pre: document.querySelector(".log-pre")?.innerText.slice(0, 500),
  }))()`);

  // Analytical schematic for the benchmark.
  await clickText(".segment", "Analytical");
  await sleep(1200);
  report.checks.analytical = await evaluate(`(() => ({
    badge: document.querySelector(".viewer-badge")?.innerText,
    hint: document.querySelector(".viewer-hint")?.innerText,
    active: document.querySelector(".segment.active")?.textContent,
    canvas: Boolean(document.querySelector(".viewer-stage canvas")),
  }))()`);
  report.screenshots.push(await screenshot("ndma_cdp_analytical_benchmark"));

  // Open the completed IFC-derived run from Recent runs, rather than inventing a result.
  await clickText(".history-row", "IFC-derived reference");
  await waitUntil(
    `(document.querySelector(".results-subtitle")?.innerText || "").includes("IFC-derived")`,
    30000,
    "IFC job selection",
  );
  await waitUntil(
    `document.querySelectorAll(".results-metrics .metric-tile").length === 4`,
    60000,
    "IFC result metrics",
  );
  report.checks.ifcRun = await evaluate(`(() => ({
    subtitle: document.querySelector(".results-subtitle")?.innerText,
    metrics: [...document.querySelectorAll(".results-metrics .metric-tile")].map((n) => n.innerText),
    mapping: document.querySelector(".mapping-block")?.innerText,
    provenance: document.querySelector(".provenance-block")?.innerText,
    convergence: document.querySelector(".convergence")?.innerText,
    job: document.querySelector(".job-head")?.innerText,
  }))()`);

  await clickText(".tab", "Time histories");
  await waitUntil(`document.querySelectorAll(".chart-svg").length >= 3`, 30000, "IFC charts");
  report.checks.ifcCharts = await evaluate(`(() => ({
    charts: [...document.querySelectorAll(".chart")].map((n) => n.querySelector(".chart-head")?.innerText),
    paths: document.querySelectorAll(".chart-svg path").length,
  }))()`);
  report.screenshots.push(await screenshot("ndma_cdp_ifc_results"));

  report.checks.final = await evaluate(`(() => ({
    bodyHasErrorToast: Boolean(document.querySelector(".toast.error")),
    bodyTextHasViewerFailure: document.body.innerText.includes("3D viewer failed"),
    activeModel: document.querySelector("#active-model-label")?.textContent,
  }))()`);
} catch (error) {
  report.fatal = error instanceof Error ? error.stack || error.message : String(error);
  try {
    report.failureDom = await evaluate(`(() => ({
      jobHead: document.querySelector(".job-head")?.innerText,
      jobPhase: document.querySelector(".job-phase")?.innerText,
      resultsSubtitle: document.querySelector(".results-subtitle")?.innerText,
      toasts: [...document.querySelectorAll(".toast")].map((n) => n.innerText),
      bodyTail: document.body.innerText.slice(-2500),
    }))()`);
  } catch {}
  try {
    report.screenshots.push(await screenshot("ndma_cdp_failure"));
  } catch {}
} finally {
  report.exceptions = exceptions;
  report.logs = logs;
  report.failedRequests = failedRequests;
  const outPath = `${TMP}\\ndma_cdp_report.json`;
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2), "utf8");
  console.log(`REPORT=${outPath}`);
  console.log(JSON.stringify(report, null, 2).slice(0, 12000));
  try {
    await send("Browser.close");
  } catch {}
  ws.close();
}
