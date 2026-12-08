import { createInterface } from "node:readline";
import { once } from "node:events";
import { map, parseRow } from "./logic.js";
async function run() {
  for await (const line of createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  })) {
    const row = parseRow(line);
    if (!row) {
      process.stderr.write("reporter:counter:Telemetry,Invalid,1\n");
      continue;
    }
    for (const [key, value] of map(row))
      if (!process.stdout.write(key + "\t" + value + "\n"))
        await once(process.stdout, "drain");
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
