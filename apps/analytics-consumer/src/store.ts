import type { Db, Document } from "mongodb";
import { collection } from "../../../packages/shared/src/connections.js";
import {
  processed,
  type Processed,
} from "../../../packages/shared/src/model.js";
export function decode(text: string): Processed | undefined {
  try {
    return processed.safeParse(JSON.parse(text)).data;
  } catch {
    return undefined;
  }
}
export async function persist(db: Db, row: Processed, offset: string) {
  const ingestedAt = new Date();
  if (row.kind === "window") {
    const seq = offset.padStart(22, "0");
    const doc = { ...row, _id: row.id, seq, ingestedAt };
    await collection(db, "aggregated_metrics").updateOne(
      { _id: row.id },
      [
        {
          $replaceWith: {
            $cond: [
              { $gt: [{ $literal: seq }, { $ifNull: ["$seq", ""] }] },
              { $literal: doc },
              "$$ROOT",
            ],
          },
        },
      ],
      { upsert: true },
    );
    return;
  }
  if (row.kind === "status") {
    await Promise.all([
      collection(db, "servers").updateOne(
        { _id: row.serverId },
        { $set: { serverId: row.serverId, datacenterId: row.datacenterId } },
        { upsert: true },
      ),
      collection(db, "datacenters").updateOne(
        { _id: row.datacenterId },
        { $setOnInsert: { datacenterId: row.datacenterId } },
        { upsert: true },
      ),
    ]);
    const doc: Document = {
      ...row,
      _id: row.serverId,
      ingestedAt,
      order:
        new Date(row.timestamp).getTime().toString().padStart(16, "0") +
        ":" +
        row.eventId,
    };
    await collection(db, "server_status").updateOne(
      { _id: row.serverId },
      [
        {
          $replaceWith: {
            $cond: [
              { $gt: [{ $literal: doc.order }, { $ifNull: ["$order", ""] }] },
              { $literal: doc },
              "$$ROOT",
            ],
          },
        },
      ],
      { upsert: true },
    );
    return;
  }
  await collection(
    db,
    row.kind === "incident" ? "incidents" : "events",
  ).updateOne(
    { _id: row.eventId },
    { $setOnInsert: { ...row, ingestedAt } },
    { upsert: true },
  );
}
