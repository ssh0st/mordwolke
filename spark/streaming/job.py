"""Проверка Kafka-сообщений, архив и две агрегации по времени события."""
import os
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pyspark.sql import SparkSession, functions as F
from model import EVENT, FIELDS, SCHEMA, reasons, timed, valid_base, valid_metric

BROKER = os.getenv("KAFKA_BROKERS", "kafka:9092")
ROOT = os.getenv("CLOUD_ROOT", "hdfs://namenode:9000/cloud")
MARK = os.getenv("WATERMARK", "30 seconds")
BASE_FIELDS = ["eventId", "timestamp", "serverId", "datacenterId"]


def decode(raw):
    wire = raw.selectExpr("topic", "partition", "offset", "CAST(key AS STRING) AS wireKey", "CAST(value AS STRING) AS payload")
    metrics = timed(wire.where("topic='telemetry.raw'").withColumn("r", F.from_json("payload", SCHEMA)).select("*", "r.*").drop("r"))
    events = timed(wire.where("topic='servers.events'").withColumn("r", F.from_json("payload", EVENT)).select("*", "r.*").drop("r"))
    key_ok = F.col("serverId") == F.col("wireKey")
    metrics = metrics.withColumn("valid", F.coalesce(valid_metric() & key_ok, F.lit(False))).withColumn("reasons", reasons())
    events = events.withColumn("valid", F.coalesce(valid_base() & key_ok & F.col("kind").isin("deploy", "maintenance", "restart")
                                                         & F.length("message").between(1, 240), F.lit(False)))
    return metrics, events


def record(df, topic, key, fields):
    return df.select(F.lit(topic).alias("topic"), key.alias("key"), F.to_json(F.struct(*fields)).alias("value"))


def invalid(df):
    return record(df.where("not valid"), "telemetry.invalid", F.col("wireKey"),
                  ["topic", "partition", "offset", "payload", F.lit("schema_or_key").alias("reason")])


def outputs(metrics, events):
    good = metrics.where("valid")
    status = record(good, "telemetry.aggregated", F.col("serverId"), [*FIELDS, "reasons", F.lit("status").alias("kind")])
    severe = F.when(F.array_contains("reasons", "unavailable") | F.array_contains("reasons", "temperature"), "critical").otherwise("warning")
    alerts = record(good.where(F.size("reasons") > 0), "incidents.detected", F.col("serverId"),
                    [*BASE_FIELDS, "reasons", severe.alias("severity"), F.lit("incident").alias("kind")])
    notices = record(events.where("valid"), "telemetry.aggregated", F.col("serverId"),
                     [*BASE_FIELDS, F.col("kind").alias("eventKind"), "message", F.lit("event").alias("kind")])
    return status.unionByName(alerts).unionByName(notices).unionByName(invalid(metrics)).unionByName(invalid(events))


def window_values(metrics, minutes):
    scoped = metrics.where("valid").select("*", F.explode(F.array(
        F.struct(F.lit("server").alias("scope"), F.col("serverId").alias("entity")),
        F.struct(F.lit("datacenter").alias("scope"), F.col("datacenterId").alias("entity"))
    )).alias("location")).select("*", "location.*")
    return (scoped.withWatermark("ts", MARK)
            .groupBy(F.window("ts", f"{minutes} minutes", "1 minute"), "scope", "entity")
            .agg(F.avg("cpu").alias("cpu"), F.avg("ram").alias("ram"), F.max("cpu").alias("maxCpu"),
                 F.sum("errors").alias("errors"), F.avg("latency").alias("latency"),
                 F.count("*").alias("events"), F.sum((F.size("reasons") > 0).cast("long")).alias("incidents"))
            .select("*", F.col("window.start").alias("start"), F.col("window.end").alias("end"),
                    F.lit(minutes).alias("minutes"), F.lit("window").alias("kind"))
            .withColumn("id", F.concat_ws(":", "scope", "entity", F.col("minutes"), F.unix_timestamp("start"))).drop("window"))


def main():
    spark = SparkSession.builder.appName("Cloud telemetry streaming").getOrCreate()
    spark.sparkContext.setLogLevel("WARN")
    raw = (spark.readStream.format("kafka").option("kafka.bootstrap.servers", BROKER)
           .option("subscribe", "telemetry.raw,servers.events").option("startingOffsets", "earliest")
           .option("maxOffsetsPerTrigger", 3000).load())
    metrics, events = decode(raw)
    def writer(df, name, mode="append"):
        return (df.writeStream.queryName(name).outputMode(mode).trigger(processingTime="10 seconds")
                .option("checkpointLocation", f"{ROOT}/checkpoints/{name}"))
    def kafka_sink(df, name, mode="append"):
        return writer(df, name, mode).format("kafka").option("kafka.bootstrap.servers", BROKER).start()
    queries = [writer(metrics.where("valid").select(*FIELDS, "ts"), "archive").format("parquet")
               .option("path", f"{ROOT}/live").start(),
               kafka_sink(outputs(metrics, events), "routing")]
    for minutes in (1, 5):
        result = window_values(metrics, minutes)
        queries.append(kafka_sink(record(result, "telemetry.aggregated", F.col("id"), result.columns),
                                  f"windows_{minutes}", "update"))
    try:
        spark.streams.awaitAnyTermination()
    finally:
        for query in queries:
            if query.isActive:
                query.stop()
        spark.stop()


if __name__ == "__main__":
    main()
