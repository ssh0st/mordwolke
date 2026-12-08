import { type Db, type Document } from "mongodb";
import { collection, kafka } from "../../../packages/shared/src/connections.js";
import { z } from "zod";
const instant = z.iso
  .datetime()
  .transform((value) => new Date(value).toISOString());
export const query = z
  .object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(500).default(40),
    search: z.string().max(120).optional(),
    datacenter: z.string().max(140).optional(),
    server: z.string().max(140).optional(),
    status: z.enum(["up", "down"]).optional(),
    sort: z.enum(["serverId", "cpu", "ram", "timestamp"]).default("serverId"),
    severity: z.enum(["critical", "warning"]).optional(),
    from: instant.optional(),
    to: instant.optional(),
    scope: z.enum(["server", "datacenter"]).default("datacenter"),
    minutes: z.coerce
      .number()
      .pipe(z.union([z.literal(1), z.literal(5)]))
      .default(1),
    engine: z.enum(["mr", "sql"]).optional(),
    analysis: z.string().max(80).optional(),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: "Начало периода позже окончания",
  });
export type Query = z.infer<typeof query>;
function period(q: Query) {
  return {
    ...(q.from ? { $gte: q.from } : {}),
    ...(q.to ? { $lte: q.to } : {}),
  };
}
const textFilter = (s: string) => ({
  $regex: s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
  $options: "i",
});
export function service(db: Db) {
  const c = (n: string) => collection(db, n);
  async function page(
    name: string,
    filter: Document,
    sort: Record<string, 1 | -1>,
    q: Query,
  ) {
    const [items, total] = await Promise.all([
      c(name)
        .find(filter)
        .sort(sort)
        .skip((q.page - 1) * q.limit)
        .limit(q.limit)
        .toArray(),
      c(name).countDocuments(filter),
    ]);
    return { items, total, page: q.page, limit: q.limit };
  }
  async function getJson(url: string) {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(3500),
      headers: { Accept: "application/json" },
    });
    if (!res.ok) throw Error("HTTP " + res.status);
    return res.json();
  }
  async function infrastructure() {
    const checks: Record<string, () => Promise<string>> = {
      HDFS: async () => {
        const j = await getJson(
          (process.env.HDFS_HTTP ?? "http://namenode:9870") +
            "/jmx?qry=Hadoop:service=NameNode,name=FSNamesystemState",
        );
        return String(j.beans[0].NumLiveDataNodes) + " DataNode";
      },
      YARN: async () => {
        const j = await getJson(
          (process.env.YARN_HTTP ?? "http://resource:8088") +
            "/ws/v1/cluster/metrics",
        );
        return j.clusterMetrics.activeNodes + " NodeManager";
      },
      Spark: async () => {
        const j = await getJson(
          (process.env.SPARK_HTTP ?? "http://spark-master:8080") + "/json/",
        );
        return (
          j.workers.filter((w: { state: string }) => w.state === "ALIVE")
            .length + " Worker"
        );
      },
      Kafka: async () => {
        const a = kafka("health").admin();
        try {
          await a.connect();
          return (
            (await a.listTopics()).filter((t) => !t.startsWith("__")).length +
            " топиков"
          );
        } finally {
          await a.disconnect();
        }
      },
      MongoDB: async () => {
        await db.command({ ping: 1 });
        return "ping · ok";
      },
    };
    for (const [label, name, mult] of [
      ["Метрики", "server_status", 1],
      ["События", "events", 6],
    ] as const)
      checks[label] = async () => {
        const doc = await c(name)
          .find()
          .sort({ timestamp: -1 })
          .limit(1)
          .next();
        if (
          !doc ||
          Date.now() - Date.parse(doc.timestamp) >
            Math.max(90000, Number(process.env.INTERVAL_MS ?? 5000) * mult * 4)
        )
          throw Error("Нет свежих сообщений");
        return doc.timestamp;
      };
    return Promise.all(
      Object.entries(checks).map(async ([name, check]) => {
        try {
          const detail = await check();
          const expected = (
            { HDFS: 3, YARN: 3, Spark: 2 } as Record<string, number>
          )[name];
          return {
            name,
            ok: expected === undefined || parseInt(detail) >= expected,
            detail,
          };
        } catch (e) {
          return {
            name,
            ok: false,
            detail: e instanceof Error ? e.message : String(e),
          };
        }
      }),
    );
  }
  return {
    health: async () => {
      await db.command({ ping: 1 });
      return { ok: true };
    },
    infrastructure,
    servers: (q: Query) =>
      page(
        "server_status",
        {
          ...(q.search ? { serverId: textFilter(q.search) } : {}),
          ...(q.datacenter ? { datacenterId: q.datacenter } : {}),
          ...(q.status ? { available: q.status === "up" } : {}),
        },
        { [q.sort]: q.sort === "serverId" ? 1 : -1, _id: 1 },
        q,
      ),
    server: (id: string) => c("server_status").findOne({ _id: id }),
    timeseries: async (q: Query, id?: string) => {
      const filter = {
        scope: id ? "server" : q.scope,
        minutes: q.minutes,
        ...((id ?? q.server ?? q.datacenter)
          ? { entity: id ?? q.server ?? q.datacenter }
          : {}),
        ...(q.from || q.to ? { start: period(q) } : {}),
      };
      const items = await c("aggregated_metrics")
        .find(filter)
        .sort({ start: -1, entity: 1 })
        .limit(q.limit)
        .toArray();
      return { items: items.reverse() };
    },
    datacenters: () =>
      c("server_status")
        .aggregate([
          {
            $group: {
              _id: "$datacenterId",
              servers: { $sum: 1 },
              active: { $sum: { $cond: ["$available", 1, 0] } },
              cpu: { $avg: "$cpu" },
              ram: { $avg: "$ram" },
              errors: { $sum: "$errors" },
            },
          },
          { $sort: { _id: 1 } },
        ])
        .toArray(),
    incidents: (q: Query) =>
      page(
        "incidents",
        {
          ...(q.server ? { serverId: q.server } : {}),
          ...(q.datacenter ? { datacenterId: q.datacenter } : {}),
          ...(q.severity ? { severity: q.severity } : {}),
          ...(q.from || q.to ? { timestamp: period(q) } : {}),
          ...(q.search
            ? {
                $or: [
                  { serverId: textFilter(q.search) },
                  { reasons: textFilter(q.search) },
                  { eventId: textFilter(q.search) },
                ],
              }
            : {}),
        },
        { timestamp: -1, _id: 1 },
        q,
      ),
    summary: async () => {
      const [s, events] = await Promise.all([
        c("server_status")
          .aggregate([
            {
              $group: {
                _id: null,
                total: { $sum: 1 },
                active: { $sum: { $cond: ["$available", 1, 0] } },
                incidents: {
                  $sum: { $cond: [{ $gt: [{ $size: "$reasons" }, 0] }, 1, 0] },
                },
                cpu: { $avg: "$cpu" },
                ram: { $avg: "$ram" },
              },
            },
          ])
          .next(),
        c("events").find().sort({ timestamp: -1 }).limit(8).toArray(),
      ]);
      return {
        total: s?.total ?? 0,
        active: s?.active ?? 0,
        down: (s?.total ?? 0) - (s?.active ?? 0),
        incidents: s?.incidents ?? 0,
        cpu: s?.cpu ?? null,
        ram: s?.ram ?? null,
        events,
      };
    },
    analytics: async (q: Query) => {
      const runs = await c("batch_runs")
        .find({
          ...(q.engine ? { _id: q.engine } : {}),
          ...(q.from ? { to: { $gte: q.from } } : {}),
          ...(q.to ? { from: { $lte: q.to } } : {}),
        })
        .toArray();
      const search = {
        run: { $in: runs.map((r) => r.run) },
        ...(q.analysis ? { analysis: q.analysis } : {}),
        ...(q.search ? { entity: textFilter(q.search) } : {}),
        ...(q.from || q.to
          ? { $or: [{ time: { $exists: false } }, { time: period(q) }] }
          : {}),
      };
      return {
        ...(await page(
          "batch_results",
          search,
          { analysis: 1, entity: 1, time: 1, _id: 1 },
          q,
        )),
        runs,
      };
    },
    revision: async () => {
      const result = await Promise.all(
        [
          "server_status",
          "incidents",
          "events",
          "aggregated_metrics",
          "batch_runs",
        ].map((n) => c(n).find().sort({ ingestedAt: -1 }).limit(1).next()),
      );
      return {
        revision: result.map((r) => r?.ingestedAt?.getTime() ?? 0).join("-"),
        incidentId: result[1]?._id ?? null,
      };
    },
  };
}
