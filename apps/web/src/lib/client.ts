export interface Status {
  serverId: string;
  datacenterId: string;
  timestamp: string;
  cpu: number;
  ram: number;
  disk: number;
  available: boolean;
  netIn: number;
  netOut: number;
  errors: number;
  latency: number;
  requests: number;
  temperature: number;
  reasons: string[];
}
export interface Alert {
  eventId: string;
  serverId: string;
  datacenterId: string;
  timestamp: string;
  severity: "critical" | "warning";
  reasons: string[];
}
export interface Center {
  _id: string;
  servers: number;
  active: number;
  cpu: number;
  ram: number;
  errors: number;
}
export interface Window {
  entity: string;
  start: string;
  cpu: number;
  ram: number;
  errors: number;
  latency: number;
  events: number;
  incidents: number;
}
export interface Notice {
  eventId: string;
  timestamp: string;
  message: string;
  serverId: string;
}
export interface Summary {
  total: number;
  active: number;
  down: number;
  incidents: number;
  cpu: number | null;
  ram: number | null;
  events: Notice[];
}
export interface Check {
  name: string;
  ok: boolean;
  detail: string;
}
export interface Result {
  analysis: string;
  entity: string;
  engine: string;
  time?: string;
  [key: string]: unknown;
}
export interface Run {
  _id: string;
  from: string;
  to: string;
  rows: number;
  records: number;
  run: string;
}
export interface Page<T> {
  items: T[];
  page: number;
  total: number;
  limit: number;
}
export type Analytics = Page<Result> & { runs: Run[] };
export function client(fetcher: typeof fetch) {
  async function get<T>(route: string, params?: URLSearchParams): Promise<T> {
    const r = await fetcher(
      "/gateway/" + route + (params?.size ? "?" + params : ""),
    );
    const body = await r.json();
    if (!r.ok) throw Error(body.error ?? "Ошибка API");
    return body;
  }
  return {
    summary: () => get<Summary>("metrics/summary"),
    centers: () => get<Center[]>("datacenters"),
    servers: (q: URLSearchParams) => get<Page<Status>>("servers", q),
    server: (id: string) => get<Status>("servers/" + encodeURIComponent(id)),
    alerts: (q: URLSearchParams) => get<Page<Alert>>("incidents", q),
    windows: (q: URLSearchParams, id?: string) =>
      get<{ items: Window[] }>(
        id
          ? "servers/" + encodeURIComponent(id) + "/metrics"
          : "metrics/timeseries",
        q,
      ),
    analytics: (q: URLSearchParams) => get<Analytics>("analytics", q),
    infra: () => get<Check[]>("infrastructure/status"),
  };
}
export function csv(rows: Result[]) {
  const keys = Array.from(new Set(rows.flatMap((r) => Object.keys(r)))).filter(
    (k) => !["_id", "run"].includes(k),
  );
  function cell(v: unknown) {
    const s = typeof v === "object" ? JSON.stringify(v) : String(v ?? "");
    return '"' + s.replaceAll('"', '""') + '"';
  }
  return (
    "\uFEFF" +
    [
      keys.map(cell).join(","),
      ...rows.map((r) => keys.map((k) => cell(r[k])).join(",")),
    ].join("\r\n")
  );
}
export const reason: Record<string, string> = {
  unavailable: "Сервер недоступен",
  cpu: "Перегрузка CPU",
  ram: "Недостаток памяти",
  temperature: "Перегрев CPU",
  errors: "Рост числа ошибок",
};
export const fmt = (n: number | null | undefined) =>
  n == null
    ? "—"
    : new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 }).format(n);
export const when = (s: string) =>
  new Date(s).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "Europe/Saratov",
  });
export const titles: Record<string, string> = {
  "": "Обзор инфраструктуры",
  servers: "Серверы",
  datacenters: "Дата-центры",
  incidents: "Инциденты",
  analytics: "Историческая аналитика",
  infrastructure: "Состояние сервисов",
};
