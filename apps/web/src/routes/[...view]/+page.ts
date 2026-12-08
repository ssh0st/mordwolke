import { error } from "@sveltejs/kit";
import type { PageLoad } from "./$types";
import {
  client,
  titles,
  type Summary,
  type Status,
  type Center,
  type Alert,
  type Window,
  type Check,
  type Result,
  type Run,
} from "$lib/client";
export const load: PageLoad = async ({ params, url, fetch, depends }) => {
  depends("cloud:live");
  const [view, id, extra] = (params.view ?? "").split("/");
  if (!(view in titles) || extra || (id && view !== "servers"))
    error(404, "Страница не найдена");
  const api = client(fetch),
    q = new URLSearchParams(url.search);
  for (const [k, v] of [...q]) if (!v) q.delete(k);
  if (view === "analytics")
    for (const [field, end] of [
      ["fromDay", false],
      ["toDay", true],
    ] as const) {
      const value = q.get(field);
      if (value) {
        q.set(
          end ? "to" : "from",
          value + (end ? "T23:59:59.999Z" : "T00:00:00.000Z"),
        );
        q.delete(field);
      }
    }
  const out = {
    view,
    id,
    title: id ? id : titles[view],
    error: "",
    query: q.toString(),
    summary: null as Summary | null,
    server: null as Status | null,
    centers: [] as Center[],
    servers: [] as Status[],
    alerts: [] as Alert[],
    windows: [] as Window[],
    checks: [] as Check[],
    rows: [] as Result[],
    runs: [] as Run[],
    total: 0,
    limit: 40,
    page: Number(q.get("page") ?? 1),
  };
  try {
    if (!view) {
      const [s, d, w, a] = await Promise.all([
        api.summary(),
        api.centers(),
        api.windows(
          new URLSearchParams({
            limit: "480",
            minutes: q.get("minutes") ?? "1",
          }),
        ),
        api.alerts(new URLSearchParams({ limit: "5" })),
      ]);
      Object.assign(out, {
        summary: s,
        centers: d,
        windows: w.items,
        alerts: a.items,
      });
    }
    if (view === "servers" && id) {
      const [s, w, a] = await Promise.all([
        api.server(id),
        api.windows(new URLSearchParams({ limit: "480" }), id),
        api.alerts(new URLSearchParams({ server: id, limit: "20" })),
      ]);
      Object.assign(out, { server: s, windows: w.items, alerts: a.items });
    }
    if (view === "servers" && !id) {
      const [s, d] = await Promise.all([api.servers(q), api.centers()]);
      Object.assign(out, {
        servers: s.items,
        total: s.total,
        limit: s.limit,
        centers: d,
      });
    }
    if (view === "datacenters") out.centers = await api.centers();
    if (view === "incidents") {
      const a = await api.alerts(q);
      Object.assign(out, { alerts: a.items, total: a.total, limit: a.limit });
    }
    if (view === "analytics") {
      const a = await api.analytics(q);
      Object.assign(out, {
        rows: a.items,
        runs: a.runs,
        total: a.total,
        limit: a.limit,
      });
    }
    if (view === "infrastructure") out.checks = await api.infra();
  } catch (e) {
    out.error = e instanceof Error ? e.message : "Ошибка загрузки";
  }
  return out;
};
