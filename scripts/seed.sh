#!/usr/bin/env bash
set -euo pipefail
c=scripts/compose
active=()
for service in metrics events streaming;do
  if [[ -n "$("$c" ps --status running -q "$service")" ]];then active+=("$service");fi
done
if (( ${#active[@]} ));then
  "$c" stop "${active[@]}"
  trap '"$c" --profile live start "${active[@]}"' EXIT
fi
make generate
make hdfs-demo
make mapreduce
make spark-sql
