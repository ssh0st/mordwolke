import { z } from "zod";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { kafka } from "../../../packages/shared/src/connections.js";
import { topics, type Telemetry } from "../../../packages/shared/src/model.js";
import { history, source } from "./generator.js";
const int = (v: unknown, fallback: number, min = 1) =>
  z.coerce
    .number()
    .int()
    .min(min)
    .safeParse(v ?? fallback);
function setting(name: string, fallback: number, min = 1) {
  const parsed = int(process.env[name], fallback, min);
  if (!parsed.success) throw Error(name);
  return parsed.data;
}
const mode = process.argv[2] ?? "history",
  seed = setting("SEED", 42, 0),
  servers = setting("SERVERS", 12),
  centers = setting("DATACENTERS", 3);
const interval = setting("INTERVAL_MS", 5000),
  sample = source(seed, servers, centers);
export function message(row: Telemetry) {
  return { key: row.serverId, value: JSON.stringify(row) };
}
async function run() {
  if (mode === "history") {
    const format = z
      .enum(["jsonl", "csv"])
      .parse(process.env.FORMAT ?? "jsonl");
    const start = Date.parse(process.env.START_AT ?? "2026-01-01T00:00:00Z");
    if (!Number.isFinite(start)) throw Error("Некорректное START_AT");
    await history(
      process.env.OUTPUT ?? "data/history." + format,
      setting("ROWS", 10000),
      format,
      seed,
      servers,
      centers,
      start,
      interval,
    );
    return;
  }
  z.enum(["metrics", "events", "inject"]).parse(mode);
  const producer = kafka("generator-" + mode).producer();
  await producer.connect();
  const controller = new AbortController();
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, () => controller.abort());
  let tick = 0;
  try {
    do {
      const now = Date.now();
      const messages = Array.from(
        { length: mode === "inject" ? 1 : servers },
        (_, i) => {
          const row = sample(tick * servers + i, now, mode === "inject");
          if (mode === "inject")
            row.eventId = process.env.INJECT_ID ?? randomUUID();
          if (mode !== "events") return message(row);
          const kind = (["deploy", "maintenance", "restart"] as const)[
            (i + tick) % 3
          ];
          return {
            key: row.serverId,
            value: JSON.stringify({
              eventId: "evt-" + row.eventId,
              timestamp: row.timestamp,
              serverId: row.serverId,
              datacenterId: row.datacenterId,
              kind,
              message: {
                deploy: "Развёртывание версии",
                maintenance: "Плановое обслуживание",
                restart: "Перезапуск сервера",
              }[kind],
            }),
          };
        },
      );
      await producer.send({
        topic: mode === "events" ? topics.events : topics.raw,
        messages,
      });
      if (mode === "inject") {
        console.log(JSON.parse(messages[0].value).eventId);
        break;
      }
      tick++;
      await sleep(interval * (mode === "events" ? 6 : 1), undefined, {
        signal: controller.signal,
      }).catch((e) => {
        if (!controller.signal.aborted) throw e;
      });
    } while (!controller.signal.aborted);
  } finally {
    await producer.disconnect();
  }
}
if (
  process.argv[1]?.endsWith("/main.js") ||
  process.argv[1]?.endsWith("/main.ts")
)
  run().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
