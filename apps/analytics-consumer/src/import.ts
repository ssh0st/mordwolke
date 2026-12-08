import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { createHash } from "node:crypto";
import { collection, mongo } from "../../../packages/shared/src/connections.js";
async function main() {
  const engine = process.argv[2];
  if (engine !== "mr" && engine !== "sql") throw Error("Ожидается mr или sql");
  const dir = process.env.EXCHANGE ?? "data",
    file = dir + "/" + engine + ".jsonl",
    meta = JSON.parse(
      await readFile(dir + "/" + engine + ".meta.json", "utf8"),
    );
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  const run = hash.update(JSON.stringify(meta)).digest("hex"),
    client = mongo();
  await client.connect();
  try {
    const db = client.db("cloud_monitoring"),
      rows = collection(db, "batch_results");
    await rows.createIndex({ run: 1, analysis: 1, entity: 1, time: 1 });
    let index = 0,
      batch = [];
    for await (const line of createInterface({
      input: createReadStream(file),
      crlfDelay: Infinity,
    })) {
      if (!line.trim()) continue;
      let item;
      if (engine === "mr") {
        const tab = line.indexOf("\t");
        if (tab < 1) throw Error("Формат Hadoop Streaming");
        const [analysis, entity] = line.slice(0, tab).split("/");
        item = {
          analysis,
          entity,
          engine: "MapReduce",
          ...JSON.parse(line.slice(tab + 1)),
        };
      } else item = JSON.parse(line);
      const id = run + ":" + index++;
      batch.push({
        replaceOne: {
          filter: { _id: id },
          replacement: { ...item, _id: id, run },
          upsert: true,
        },
      });
      if (batch.length === 500) {
        await rows.bulkWrite(batch);
        batch = [];
      }
    }
    if (batch.length) await rows.bulkWrite(batch);
    if (!index) throw Error("Пустой результат");
    await collection(db, "batch_runs").replaceOne(
      { _id: engine },
      { _id: engine, ...meta, run, records: index, ingestedAt: new Date() },
      { upsert: true },
    );
    console.log(JSON.stringify({ engine, records: index, run }));
  } finally {
    await client.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
