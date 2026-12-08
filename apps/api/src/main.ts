import Fastify from "fastify";
import websocket from "@fastify/websocket";
import swagger from "@fastify/swagger";
import swaggerUI from "@fastify/swagger-ui";
import { z } from "zod";
import { indexes, mongo } from "../../../packages/shared/src/connections.js";
import { identifier } from "../../../packages/shared/src/model.js";
import { query, service, type Query } from "./service.js";
type Store = ReturnType<typeof service>;
export async function app(store: Store, logger = false) {
  const api = Fastify({ logger });
  await api.register(swagger, {
    openapi: {
      info: { title: "Телеметрия облачной инфраструктуры", version: "1.0.0" },
    },
  });
  await api.register(swaggerUI, { routePrefix: "/docs" });
  await api.register(websocket);
  api.setErrorHandler((err, req, reply) => {
    if (err instanceof z.ZodError)
      return reply
        .code(400)
        .send({ error: "Некорректные параметры", details: err.issues });
    req.log.error(err);
    return reply.code(503).send({ error: "Источник данных недоступен" });
  });
  const routes: [string, string, (q: Query, id: string) => unknown][] = [
    ["health", "Доступность базы", () => store.health()],
    ["servers", "Текущие показатели серверов", (q) => store.servers(q)],
    ["servers/:id", "Карточка сервера", (_q, id) => store.server(id)],
    ["servers/:id/metrics", "Окна сервера", (q, id) => store.timeseries(q, id)],
    ["datacenters", "Состояние дата-центров", () => store.datacenters()],
    ["incidents", "Журнал инцидентов", (q) => store.incidents(q)],
    ["metrics/summary", "Сводка и события", () => store.summary()],
    ["metrics/timeseries", "Временные ряды", (q) => store.timeseries(q)],
    [
      "analytics",
      "Опубликованные пакетные результаты",
      (q) => store.analytics(q),
    ],
    [
      "infrastructure/status",
      "Проверки компонентов",
      () => store.infrastructure(),
    ],
  ];
  for (const [path, summary, handler] of routes) {
    api.get(
      "/api/" + path,
      {
        schema: {
          summary,
          ...(path.includes(":id")
            ? {
                params: {
                  type: "object",
                  properties: { id: { type: "string" } },
                  required: ["id"],
                },
              }
            : {}),
          querystring: {
            type: "object",
            properties: Object.fromEntries(
              [
                "page",
                "limit",
                "search",
                "datacenter",
                "server",
                "status",
                "sort",
                "severity",
                "from",
                "to",
                "scope",
                "minutes",
                "engine",
                "analysis",
              ].map((k) => [k, { type: "string" }]),
            ),
          },
        },
      },
      async (req, reply) => {
        const id = (req.params as { id?: string }).id;
        const result = await handler(
          query.parse(req.query),
          id ? identifier.parse(id) : "",
        );
        if (result === null)
          return reply.code(404).send({ error: "Сервер не найден" });
        return result;
      },
    );
  }
  api.get("/ws", { websocket: true }, (socket) => {
    socket.send(JSON.stringify({ type: "connected" }));
  });
  let previous = "",
    busy = false;
  const timer = setInterval(async () => {
    if (busy || !api.websocketServer.clients.size) return;
    busy = true;
    try {
      const update = await store.revision();
      if (update.revision !== previous) {
        previous = update.revision;
        for (const socket of api.websocketServer.clients)
          if (socket.readyState === 1)
            socket.send(JSON.stringify({ type: "update", ...update }));
      }
    } catch (e) {
      api.log.warn(e);
    } finally {
      busy = false;
    }
  }, 2000);
  timer.unref();
  api.addHook("onClose", async () => {
    clearInterval(timer);
  });
  return api;
}
async function main() {
  const client = mongo();
  await client.connect();
  const db = client.db("cloud_monitoring");
  await indexes(db);
  const api = await app(service(db), true);
  async function close() {
    for (const peer of api.websocketServer.clients) peer.close();
    await api.close();
    await client.close();
  }
  for (const s of ["SIGINT", "SIGTERM"]) process.once(s, () => void close());
  await api.listen({ port: Number(process.env.PORT ?? 3001), host: "0.0.0.0" });
}
if (process.argv[1]?.endsWith("/apps/api/src/main.js"))
  main().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
