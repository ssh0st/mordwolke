import { createReadStream } from "node:fs";
import { writeFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { createHash } from "node:crypto";
let from = "",
  to = "",
  rows = 0;
const hash = createHash("sha256");
for await (const line of createInterface({
  input: createReadStream("data/history.jsonl"),
})) {
  hash.update(line + "\n");
  const { timestamp } = JSON.parse(line);
  if (!from || timestamp < from) from = timestamp;
  if (timestamp > to) to = timestamp;
  rows++;
}
await writeFile(
  "data/history.meta.json",
  JSON.stringify({ from, to, rows, sha256: hash.digest("hex") }),
);
