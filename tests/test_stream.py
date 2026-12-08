"""Проверки реальных преобразований Spark на граничной минуте."""
import sys
from pathlib import Path
import pytest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"spark"/"streaming"))
from job import decode, window_values, outputs
from pyspark.sql import SparkSession
import json


@pytest.fixture(scope="module")
def session():
    s=SparkSession.builder.master("local[2]").appName("course-tests").config("spark.ui.enabled","false").config("spark.sql.shuffle.partitions","2").config("spark.sql.session.timeZone","UTC").getOrCreate()
    yield s
    s.stop()


def test_windows_and_invalid(session):
    raw=[]
    for i, t in enumerate(["00:00:59", "00:01:00"]):
        row=dict(eventId=f"e{i}",timestamp=f"2026-01-01T{t}.000Z",serverId="srv-001",datacenterId="dc-01",cpu=85.0,ram=30.0,disk=20.0,netIn=1.0,netOut=0.0,requests=8,errors=5,temperature=70.0,latency=12.0,available=True)
        raw.append(("telemetry.raw",0,i,"srv-001",json.dumps(row)))
    raw.append(("telemetry.raw",0,2,"srv-001","{"))
    df=session.createDataFrame(raw,"topic string, partition int, offset long, key string, value string")
    metrics,events=decode(df)
    topics=[r.topic for r in outputs(metrics,events).collect()]
    assert topics.count("telemetry.invalid")==1 and topics.count("incidents.detected")==2
    minute=window_values(metrics,1).where("scope='server'").collect()
    assert len(minute)==2 and all(r.events==1 and r.incidents==1 for r in minute)
    slide=window_values(metrics,5).where("scope='datacenter'").collect()
    assert sum(r.events for r in slide)==10
    assert max(r.errors for r in slide)==10
