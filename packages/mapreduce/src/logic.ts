import {
  telemetry,
  measures,
  anomalies,
  thresholds,
  type Telemetry,
  type Measure,
} from "../../shared/src/model.js";
const limits = thresholds();
export function parseRow(line: string) {
  try {
    return telemetry.safeParse(JSON.parse(line)).data;
  } catch {
    return undefined;
  }
}
export function map(row: Telemetry): [string, string][] {
  const alerts = anomalies(row, limits);
  return [
    ["dc/" + row.datacenterId, String(Number(alerts.length > 0))],
    [
      "server/" + row.serverId,
      JSON.stringify([
        Number(row.cpu >= limits.cpu),
        ...measures.map((k) => row[k]),
      ]),
    ],
  ];
}
export function accumulator() {
  const min = {} as Record<Measure, number>,
    max = {} as Record<Measure, number>;
  let rows = 0,
    overloads = 0,
    errors = 0,
    cpu = 0,
    ram = 0,
    incidents = 0;
  return {
    add(key: string, value: string) {
      if (key.startsWith("dc/")) {
        incidents += Number(value);
        rows++;
        return;
      }
      const [overload, ...v] = JSON.parse(value) as number[];
      overloads += overload;
      measures.forEach((name, i) => {
        min[name] = Math.min(min[name] ?? Infinity, v[i]);
        max[name] = Math.max(max[name] ?? -Infinity, v[i]);
      });
      cpu += v[0];
      ram += v[1];
      errors += v[measures.indexOf("errors")];
      rows++;
    },
    finish(key: string) {
      return key.startsWith("dc/")
        ? { rows, incidents }
        : {
            rows,
            overloads,
            avgCpu: cpu / rows,
            avgRam: ram / rows,
            errors,
            min,
            max,
          };
    },
  };
}
