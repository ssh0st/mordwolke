import { describe, it, expect } from "vitest";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { source, history } from "../apps/telemetry-generator/src/generator.js";
import { message } from "../apps/telemetry-generator/src/main.js";
import {
  telemetry,
  anomalies,
  thresholds,
  aggregate,
} from "../packages/shared/src/model.js";
import { accumulator, map, parseRow } from "../packages/mapreduce/src/logic.js";
import { decode } from "../apps/analytics-consumer/src/store.js";
import { app } from "../apps/api/src/main.js";
import { service, query } from "../apps/api/src/service.js";
const row = source(42, 12, 3)(0, 0);
describe("Генератор и контракт", () => {
  it("повторяет данные по seed и распределяет серверы", () => {
    const a = source(9, 12, 3),
      b = source(9, 12, 3),
      centers = new Set();
    for (let i = 0; i < 1200; i++) {
      const t = a(i, i);
      expect(t).toEqual(b(i, i));
      expect(telemetry.safeParse(t).success).toBe(true);
      centers.add(t.datacenterId);
    }
    expect(centers.size).toBe(3);
  });
  it("записывает оба формата потоково", async () => {
    const dir = await mkdtemp(join(tmpdir(), "cloud-unit-"));
    for (const format of ["csv", "jsonl"] as const) {
      const f = join(dir, format);
      await history(f, 21, format, 1, 3, 2, 0, 5000);
      const lines = (await readFile(f, "utf8")).trim().split("\n");
      expect(lines.length).toBe(format === "csv" ? 22 : 21);
      if (format === "csv") expect(lines[0]).toContain("netIn");
      else
        expect(JSON.parse(lines[3]).timestamp).toBe("1970-01-01T00:00:05.000Z");
    }
  });
  it("ограничивает проценты, счётчики и время", () => {
    for (const patch of [
      { ram: 101 },
      { errors: 1.2 },
      { available: "yes" },
      { timestamp: "вчера" },
      { latency: -1 },
    ])
      expect(telemetry.safeParse({ ...row, ...patch }).success).toBe(false);
  });
  it("обнаруживает каждую причину, включая границу", () => {
    const t = {
      ...row,
      cpu: 85,
      ram: 90,
      temperature: 85,
      errors: 5,
      available: false,
    };
    expect(anomalies(t, thresholds({}))).toEqual([
      "unavailable",
      "cpu",
      "ram",
      "temperature",
      "errors",
    ]);
    expect(
      anomalies(
        { ...t, cpu: 84, ram: 89, temperature: 84, errors: 4, available: true },
        thresholds({}),
      ),
    ).toEqual([]);
  });
  it("сериализует Kafka-сообщение с ключом сервера", () =>
    expect(message(row)).toEqual({
      key: row.serverId,
      value: JSON.stringify(row),
    }));
});
describe("MapReduce", () => {
  it("группирует по площадке и серверу, находит экстремумы", () => {
    const sum = accumulator(),
      dc = accumulator();
    for (const cpu of [10, 85]) {
      const [[dk, dv], [sk, sv]] = map({ ...row, cpu, errors: 1 });
      dc.add(dk, dv);
      sum.add(sk, sv);
    }
    expect(dc.finish("dc/test")).toEqual({ rows: 2, incidents: 1 });
    expect(sum.finish("server/test")).toMatchObject({
      rows: 2,
      overloads: 1,
      avgCpu: 47.5,
      errors: 2,
      min: { cpu: 10 },
      max: { cpu: 85 },
    });
  });
  it("пропускает повреждённые записи", () => {
    expect(parseRow("{")).toBeUndefined();
    expect(parseRow("{}")).toBeUndefined();
  });
  it("выполняет скомпилированный протокол stdin/stdout", () => {
    const m = spawnSync(process.execPath, ["dist/streaming/mapper.cjs"], {
      input: JSON.stringify(row) + "\n{\n",
      encoding: "utf8",
    });
    expect(m.status).toBe(0);
    expect(m.stderr).toContain("Invalid,1");
    const r = spawnSync(process.execPath, ["dist/streaming/reducer.cjs"], {
      input: m.stdout.trim().split("\n").sort().join("\n") + "\n",
      encoding: "utf8",
    });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("server/srv-001\t");
  });
});
describe("Consumer и API", () => {
  it("отклоняет чужую схему и пропускает корректный статус", () => {
    expect(decode("broken")).toBeUndefined();
    expect(decode(JSON.stringify(row))).toBeUndefined();
    expect(
      decode(JSON.stringify({ ...row, kind: "status", reasons: [] }))?.kind,
    ).toBe("status");
    expect(aggregate.safeParse({ minutes: 3 }).success).toBe(false);
  });
  it("валидирует запросы и интервал", () => {
    expect(query.parse({ from: "2026-01-01T00:00:00Z" }).from).toBe(
      "2026-01-01T00:00:00.000Z",
    );
    expect(query.safeParse({ limit: 501 }).success).toBe(false);
    expect(
      query.safeParse({
        from: "2026-02-01T00:00:00Z",
        to: "2026-01-01T00:00:00Z",
      }).success,
    ).toBe(false);
  });
  it("проверяет статусы 200, 400, 404 и OpenAPI", async () => {
    const api = await app({
      health: async () => ({ ok: true }),
      server: async () => null,
    } as ReturnType<typeof service>);
    try {
      expect((await api.inject("/api/health")).json()).toEqual({ ok: true });
      expect((await api.inject("/api/servers?limit=999")).statusCode).toBe(400);
      expect((await api.inject("/api/servers/missing")).statusCode).toBe(404);
      expect(
        Object.keys((await api.inject("/docs/json")).json().paths),
      ).toContain("/api/analytics");
    } finally {
      await api.close();
    }
  });
});
