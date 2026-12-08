"""Материализация четырёх таблиц и выгрузка строк результата SQL."""
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pyspark.sql import SparkSession, functions as F
from model import FIELDS, SCHEMA, reasons, timed, valid_metric


def iso(value):
    return value.replace(tzinfo=timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def main():
    root = os.getenv("CLOUD_ROOT", "hdfs://namenode:9000/cloud")
    spark = (SparkSession.builder.appName("Cloud historical SQL").config("spark.sql.warehouse.dir", root+"/warehouse")
             .enableHiveSupport().getOrCreate())
    spark.sparkContext.setLogLevel("WARN")
    run = uuid4().hex
    try:
        spark.sql(f"CREATE DATABASE IF NOT EXISTS cloud_monitoring LOCATION '{root}/warehouse'")
        spark.catalog.setCurrentDatabase("cloud_monitoring")
        frame = timed(spark.read.schema(SCHEMA).json(os.getenv("HISTORY_PATH", root+"/input/history.jsonl"))).where(valid_metric())
        frames = {"telemetry": frame.select(*FIELDS, "ts"), "datacenters": frame.select("datacenterId").distinct(),
                  "servers": frame.select("serverId", "datacenterId").distinct(),
                  "incidents": frame.withColumn("reasons", reasons()).where(F.size("reasons") > 0).select("eventId", "serverId", "datacenterId", "ts", "reasons")}
        for name, result in frames.items():
            path = f"{root}/snapshots/{run}/{name}"
            result.write.parquet(path)
            spark.sql(f"CREATE TABLE IF NOT EXISTS {name} USING parquet LOCATION '{path}'")
            spark.sql(f"ALTER TABLE {name} SET LOCATION '{path}'")
            spark.catalog.refreshTable(name)
        period = spark.table("telemetry")
        for key, op in (("PERIOD_FROM","from"),("PERIOD_TO","to")):
            if os.getenv(key):
                instant = datetime.fromisoformat(os.environ[key].replace("Z","+00:00"))
                period = period.where(F.col("ts") >= instant if op == "from" else F.col("ts") < instant)
        period.createOrReplaceTempView("period")
        counts = {name:spark.table(name).count() for name in frames}
        span = period.agg(F.min("ts"), F.max("ts"), F.count("*")).first()
        if not span[2]:
            raise ValueError("В выбранном периоде отсутствуют наблюдения")
        print("TABLES", counts, flush=True)
        queries = (Path(__file__).resolve().parents[1]/"sql"/"queries.sql").read_text()
        output = Path(os.getenv("BATCH_RESULT", "/exchange/sql.jsonl"))
        with output.with_suffix(".partial").open("w") as out:
            for name, sql in re.findall(r"-- (\w+)\n(.*?);", queries, flags=re.S):
                df = spark.sql(sql)
                print(name, df.schema.simpleString(), flush=True)
                for row in df.toLocalIterator():
                    data = row.asDict()
                    if "time" in data: data["time"] = iso(data["time"])
                    print(json.dumps({"analysis":name, "engine":"Spark SQL", **data}), file=out)
        output.with_suffix(".partial").replace(output)
        meta = {"from":iso(span[0]),"to":iso(span[1]),"rows":span[2],"tables":counts,"run":run}
        output.with_suffix(".meta.json").write_text(json.dumps(meta))
        print("RESULT", meta, flush=True)
    finally:
        spark.stop()


if __name__ == "__main__":
    main()
