import { env } from "$env/dynamic/private";
import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
export const GET: RequestHandler = async ({ params, url, fetch }) => {
  if (!/^[A-Za-z0-9_/-]+$/.test(params.route))
    return json({ error: "Маршрут не найден" }, { status: 404 });
  try {
    const reply = await fetch(
      (env.API_INTERNAL ?? "http://127.0.0.1:13001") +
        "/api/" +
        params.route +
        url.search,
      { signal: AbortSignal.timeout(12000) },
    );
    return new Response(reply.body, {
      status: reply.status,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
      },
    });
  } catch {
    return json({ error: "Нет соединения с API" }, { status: 503 });
  }
};
