import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { execFileSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { Kafka, logLevel } from "kafkajs";
import { chromium } from "@playwright/test";
const api = process.env.API_URL ?? "http://127.0.0.1:13001",
  web = process.env.WEB_URL ?? "http://127.0.0.1:13000";
const broker = new Kafka({
  clientId: "cloud-smoke",
  brokers: [process.env.KAFKA_BROKERS ?? "127.0.0.1:19092"],
  logLevel: logLevel.ERROR,
});
const id = "defense-" + randomUUID(),
  bad = "invalid-" + id,
  producer = broker.producer(),
  reader = broker.consumer({ groupId: "smoke-" + id });
let observed = false;
async function get(path) {
  const r = await fetch(api + "/api/" + path);
  assert(r.ok, path + " " + r.status);
  return r.json();
}
async function until(description, action) {
  let last = "";
  for (let i = 0; i < 100; i++) {
    try {
      const result = await action();
      if (result) return result;
    } catch (e) {
      last = String(e);
    }
    await delay(3000);
  }
  throw Error(description + " " + last);
}
let browser;
try {
  await producer.connect();
  await reader.connect();
  await reader.subscribe({ topic: "telemetry.invalid", fromBeginning: false });
  const ready = new Promise((resolve) =>
    reader.on(reader.events.GROUP_JOIN, resolve),
  );
  await reader.run({
    eachMessage: async ({ message }) => {
      if (message.value?.toString().includes(bad)) observed = true;
    },
  });
  await ready;
  await producer.send({
    topic: "telemetry.raw",
    messages: [{ key: "srv-001", value: bad }],
  });
  browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  await page.goto(web + "/incidents?search=" + id);
  await page.getByText("В эфире", { exact: true }).waitFor();
  assert.equal(await page.locator("tbody tr").count(), 0);
  execFileSync(
    "scripts/compose",
    [
      "exec",
      "-T",
      "-e",
      "INJECT_ID=" + id,
      "metrics",
      "node",
      "dist/apps/telemetry-generator/src/main.js",
      "inject",
    ],
    { stdio: "pipe" },
  );
  const alert = await until("Нет контрольного инцидента", async () =>
    (await get("incidents?search=" + id)).items.find((v) => v.eventId === id),
  );
  assert(alert.reasons.includes("unavailable"));
  await until("Не получено повреждённое сообщение в DLQ", () => observed);
  const windows = {};
  const eventTime = Date.parse(alert.timestamp);
  for (const scope of ["server", "datacenter"])
    for (const minutes of [1, 5]) {
      const params = new URLSearchParams({
        minutes: String(minutes),
        scope,
        [scope]: scope === "server" ? alert.serverId : alert.datacenterId,
        from: new Date(eventTime - minutes * 60000).toISOString(),
        to: alert.timestamp,
      });
      const rows = await until(`Нет окна ${scope}/${minutes} для инцидента`, async () => {
        const response = await get("metrics/timeseries?" + params);
        const matched = response.items.filter((row) =>
          Date.parse(row.start) <= eventTime && eventTime < Date.parse(row.end) &&
          row.events > 0 && row.incidents > 0,
        );
        return matched.length === minutes && matched;
      });
      windows[scope + "-" + minutes] = rows.length;
    }
  const infra = await until("Сервисы не готовы после запуска", async () => {
    const checks = await get("infrastructure/status");
    const unavailable = checks.filter((item) => !item.ok);
    if (unavailable.length) throw Error(JSON.stringify(unavailable));
    for (const [name, expected] of [["HDFS", "3 DataNode"], ["YARN", "3 NodeManager"], ["Spark", "2 Worker"]]) {
      assert.equal(checks.find((item) => item.name === name)?.detail, expected);
    }
    return checks;
  });
  const historical = await get("analytics?limit=1");
  assert.equal(historical.runs.length, 2);
  await page
    .locator("tbody")
    .getByText("Критический", { exact: true })
    .waitFor({ timeout: 60000 });
  await page.getByRole("link", { name: "srv-001", exact: true }).waitFor();
  await page.screenshot({ path: "data/incident.png" });
  await page.goto(web);
  await page.getByText("В эфире", { exact: true }).waitFor();
  await page.locator("canvas").first().waitFor({ timeout: 30000 });
  await page.screenshot({ path: "data/dashboard.png" });
  const evidence = {
    id,
    incident: alert,
    windows,
    infra,
    batch: historical.runs,
    invalid: observed,
    web: page.url(),
    checkedAt: new Date().toISOString(),
  };
  await writeFile("data/smoke.json", JSON.stringify(evidence, null, 2));
  console.log(
    JSON.stringify({ id, windows, invalid: observed, services: infra.length }),
  );
} finally {
  await browser?.close();
  await reader.disconnect();
  await producer.disconnect();
}
