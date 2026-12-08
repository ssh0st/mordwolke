import { z } from "zod";

export const identifier = z.string().regex(/^[A-Za-z0-9._:-]{1,140}$/);
export const base = z.object({
  eventId: identifier,
  timestamp: z.iso.datetime(),
  serverId: identifier,
  datacenterId: identifier,
});
const ratio = z.number().min(0).max(100);
const count = z.number().int().min(0).max(2147483647);
export const telemetry = base.extend({
  cpu: ratio,
  ram: ratio,
  disk: ratio,
  netIn: z.number().nonnegative(),
  netOut: z.number().nonnegative(),
  requests: count,
  latency: z.number().nonnegative(),
  errors: count,
  temperature: z.number().min(-50).max(200),
  available: z.boolean(),
});
export const serverEvent = base.extend({
  kind: z.enum(["deploy", "restart", "maintenance"]),
  message: z.string().min(1).max(240),
});
export type Telemetry = z.infer<typeof telemetry>;
export const measures = [
  "cpu",
  "ram",
  "disk",
  "netIn",
  "netOut",
  "requests",
  "latency",
  "errors",
  "temperature",
] as const;
export type Measure = (typeof measures)[number];
export const codes = [
  "unavailable",
  "cpu",
  "ram",
  "temperature",
  "errors",
] as const;
export const ruleCodes = z.array(z.enum(codes));
export function thresholds(env: NodeJS.ProcessEnv = process.env) {
  const values = {
    cpu: Number(env.CPU_LIMIT ?? 85),
    ram: Number(env.RAM_LIMIT ?? 90),
    temperature: Number(env.TEMP_LIMIT ?? 85),
    errors: Number(env.ERROR_LIMIT ?? 5),
  };
  return z
    .object({
      cpu: ratio,
      ram: ratio,
      temperature: z.number().min(-50).max(200),
      errors: count,
    })
    .parse(values);
}
export function anomalies(t: Telemetry, limits = thresholds()) {
  return codes.filter((code) =>
    code === "unavailable" ? !t.available : t[code] >= limits[code],
  );
}
export const snapshot = telemetry.extend({
  kind: z.literal("status"),
  reasons: ruleCodes,
});
export const incident = base.extend({
  kind: z.literal("incident"),
  reasons: ruleCodes.min(1),
  severity: z.enum(["critical", "warning"]),
});
export const aggregate = z.object({
  kind: z.literal("window"),
  id: identifier,
  scope: z.enum(["server", "datacenter"]),
  entity: identifier,
  start: z.iso.datetime(),
  end: z.iso.datetime(),
  minutes: z.union([z.literal(1), z.literal(5)]),
  cpu: ratio,
  ram: ratio,
  maxCpu: ratio,
  errors: z.number().nonnegative(),
  latency: z.number().nonnegative(),
  events: z.number().int().positive(),
  incidents: z.number().int().nonnegative(),
});
export const processed = z.discriminatedUnion("kind", [
  snapshot,
  aggregate,
  incident,
  serverEvent.extend({
    kind: z.literal("event"),
    eventKind: serverEvent.shape.kind,
  }),
]);
export type Processed = z.infer<typeof processed>;
export const topics = {
  raw: "telemetry.raw",
  events: "servers.events",
  processed: "telemetry.aggregated",
  incidents: "incidents.detected",
  invalid: "telemetry.invalid",
} as const;
