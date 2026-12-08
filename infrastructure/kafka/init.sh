#!/usr/bin/env bash
set -eu
for topic in telemetry.raw servers.events telemetry.aggregated incidents.detected telemetry.invalid; do
  /opt/kafka/bin/kafka-topics.sh --bootstrap-server kafka:9092 --create --if-not-exists --topic "$topic" --partitions 3 --replication-factor 1 --config retention.ms=86400000 --config retention.bytes=33554432 --config segment.bytes=8388608
done
