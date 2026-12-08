"""Контракт телеметрии и правила, общие для пакетного и потокового Spark."""
import os
from pyspark.sql import functions as F

BASE = "eventId string, timestamp string, serverId string, datacenterId string"
FIELDS = ["eventId", "timestamp", "serverId", "datacenterId", "cpu", "ram", "disk",
          "netIn", "netOut", "requests", "latency", "errors", "temperature", "available"]
SCHEMA = (BASE + ", cpu double, ram double, disk double, netIn double, netOut double, "
          "requests int, latency double, errors int, temperature double, available boolean")
EVENT = BASE + ", kind string, message string"


def valid_base():
    valid = F.col("timestamp").rlike(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$") & F.col("ts").isNotNull()
    for name in ("eventId", "serverId", "datacenterId"):
        valid = valid & F.col(name).rlike(r"^[A-Za-z0-9._:-]{1,140}$")
    return valid


def valid_metric():
    valid = valid_base() & F.col("available").isNotNull()
    for name in ("cpu", "ram", "disk"):
        valid = valid & F.col(name).between(0, 100)
    for name in ("netIn", "netOut", "requests", "latency", "errors"):
        valid = valid & (F.col(name) >= 0) & (F.col(name) < float("inf"))
    return valid & F.col("temperature").between(-50, 200)


def reasons():
    rules = [("unavailable", ~F.col("available"))]
    for code, env, default in [("cpu", "CPU_LIMIT", 85), ("ram", "RAM_LIMIT", 90),
                               ("temperature", "TEMP_LIMIT", 85), ("errors", "ERROR_LIMIT", 5)]:
        rules.append((code, F.col(code) >= float(os.getenv(env, default))))
    return F.array_compact(F.array(*[F.when(test, F.lit(code)) for code, test in rules]))


def timed(df):
    return df.withColumn("ts", F.expr("try_cast(timestamp as timestamp)"))
