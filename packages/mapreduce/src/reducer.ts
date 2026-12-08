import { createInterface } from "node:readline";
import { once } from "node:events";
import { accumulator } from "./logic.js";
async function run() {
  let current = "",
    state = accumulator();
  async function flush() {
    if (
      current &&
      !process.stdout.write(
        current + "\t" + JSON.stringify(state.finish(current)) + "\n",
      )
    )
      await once(process.stdout, "drain");
  }
  for await (const line of createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  })) {
    const pos = line.indexOf("\t");
    if (pos < 1) continue;
    const key = line.slice(0, pos);
    if (key !== current) {
      await flush();
      state = accumulator();
      current = key;
    }
    state.add(key, line.slice(pos + 1));
  }
  await flush();
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
