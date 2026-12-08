#!/usr/bin/env bash
set -euo pipefail
export HADOOP_OPTS="-XX:ActiveProcessorCount=2 -XX:+UseSerialGC"
case "$1" in
 name)
  if [[ ! -f /state/name/current/VERSION ]];then hdfs namenode -format -nonInteractive cloud-course; fi
  exec hdfs namenode ;;
 resource) exec yarn resourcemanager ;;
 worker)
  hdfs datanode & dn=$!
  yarn nodemanager & nm=$!
  trap 'kill "$dn" "$nm" 2>/dev/null || true' EXIT TERM INT
  wait -n "$dn" "$nm"
  exit 1 ;;
esac
