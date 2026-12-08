"""Чтение ранее сохранённого Hive-каталога отдельным процессом."""
from pyspark.sql import SparkSession
spark=SparkSession.builder.appName("Cloud catalog check").enableHiveSupport().getOrCreate()
try:
    spark.catalog.setCurrentDatabase("cloud_monitoring")
    for t in sorted(spark.catalog.listTables(), key=lambda t:t.name):
        print(f"CATALOG {t.name} {spark.table(t.name).count()}",flush=True)
finally:
    spark.stop()
