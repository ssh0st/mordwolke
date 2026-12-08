import {
  indexes,
  kafka,
  mongo,
} from "../../../packages/shared/src/connections.js";
import { topics } from "../../../packages/shared/src/model.js";
import { decode, persist } from "./store.js";
async function run() {
  const client = mongo();
  await client.connect();
  const db = client.db("cloud_monitoring");
  await indexes(db);
  const broker = kafka("analytics-consumer"),
    consumer = broker.consumer({ groupId: "cloud-mongo-v1" }),
    dlq = broker.producer();
  await dlq.connect();
  await consumer.connect();
  await consumer.subscribe({
    topics: [topics.processed, topics.incidents],
    fromBeginning: true,
  });
  async function stop() {
    await consumer.disconnect();
    await dlq.disconnect();
    await client.close();
  }
  for (const s of ["SIGINT", "SIGTERM"]) process.once(s, () => void stop());
  await consumer.run({
    eachMessage: async ({ topic, partition, message }) => {
      const value = message.value?.toString() ?? "",
        row = decode(value);
      if (row) {
        await persist(db, row, message.offset);
        return;
      }
      await dlq.send({
        topic: topics.invalid,
        messages: [
          {
            key: message.key,
            value: JSON.stringify({
              topic,
              partition,
              offset: message.offset,
              reason: "processed_schema",
              payload: value,
            }),
          },
        ],
      });
    },
  });
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
