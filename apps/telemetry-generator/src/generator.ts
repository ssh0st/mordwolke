import { createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Telemetry } from "../../../packages/shared/src/model.js";

export function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
export function source(seed: number, servers: number, centers: number) {
  const next = random(seed);
  const round = (n: number) => Math.round(n * 100) / 100;
  return (index: number, time: number, force = false): Telemetry => {
    const host = index % servers,
      tick = Math.floor(index / servers),
      phase = (tick + host * 7) % 97;
    const serverId = "srv-" + String(host + 1).padStart(3, "0");
    const available = !force && phase !== 65;
    const cpu = round(
      force || (phase >= 78 && phase < 83)
        ? 90 + next() * 9
        : 22 + 15 * Math.sin(tick / 8 + host) + next() * 30,
    );
    const requests = available ? Math.floor(30 + next() * 250) : 0;
    return {
      eventId: serverId + "-" + time + "-" + index,
      timestamp: new Date(time).toISOString(),
      serverId,
      datacenterId: "dc-" + String((host % centers) + 1).padStart(2, "0"),
      cpu,
      ram: round(37 + phase * 0.56 + next() * 5),
      disk: round(35 + (host % 32) + next() * 8),
      netIn: round(available ? next() * 480 : 0),
      netOut: round(available ? next() * 180 : 0),
      requests,
      latency: round(available ? 18 + cpu * 0.8 + next() * 22 : 0),
      errors: available
        ? Math.min(requests, phase === 53 ? 12 : Math.floor(next() * 3))
        : 0,
      temperature: round(
        force || phase === 47 ? 94 + next() * 3 : 32 + cpu * 0.44,
      ),
      available,
    };
  };
}
export async function history(
  file: string,
  rows: number,
  format: "jsonl" | "csv",
  seed: number,
  servers: number,
  centers: number,
  start: number,
  step: number,
) {
  const sample = source(seed, servers, centers);
  function* lines() {
    for (let i = 0; i < rows; i++) {
      const row = sample(i, start + Math.floor(i / servers) * step);
      if (format === "csv" && i === 0) yield Object.keys(row).join(",") + "\n";
      yield (
        (format === "csv"
          ? Object.values(row).join(",")
          : JSON.stringify(row)) + "\n"
      );
    }
  }
  await pipeline(Readable.from(lines()), createWriteStream(file));
}
