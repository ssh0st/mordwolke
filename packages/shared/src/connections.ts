import { Kafka, logLevel } from "kafkajs";
import { MongoClient, type Db, type Document } from "mongodb";
export const kafka = (id: string) =>
  new Kafka({
    clientId: id,
    brokers: (process.env.KAFKA_BROKERS ?? "localhost:19092").split(","),
    logLevel: logLevel.WARN,
    retry: { retries: 8 },
  });
export const mongo = () =>
  new MongoClient(process.env.MONGO_URL ?? "mongodb://127.0.0.1:27018", {
    serverSelectionTimeoutMS: 4000,
  });
export const collection = (db: Db, name: string) =>
  db.collection<Document & { _id: string }>(name);
export async function indexes(db: Db) {
  await Promise.all([
    collection(db, "servers").createIndex({ datacenterId: 1 }),
    collection(db, "incidents").createIndex({ serverId: 1, timestamp: -1 }),
    collection(db, "incidents").createIndex({ severity: 1, timestamp: -1 }),
    collection(db, "aggregated_metrics").createIndex({
      scope: 1,
      entity: 1,
      minutes: 1,
      start: -1,
    }),
    collection(db, "server_status").createIndex({
      datacenterId: 1,
      available: 1,
    }),
    collection(db, "events").createIndex({ timestamp: -1 }),
    ...["aggregated_metrics", "incidents", "events"].map((name) =>
      collection(db, name).createIndex(
        { ingestedAt: 1 },
        { expireAfterSeconds: 7 * 86400 },
      ),
    ),
  ]);
}
