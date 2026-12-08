#!/usr/bin/env bash
set -euo pipefail
c=scripts/compose
hdfs(){ "$c" exec -T namenode hdfs "$@"; }
hdfs dfsadmin -safemode wait
hdfs dfsadmin -report | tee data/nodes.txt
grep -q 'Live datanodes (3)' data/nodes.txt
for attempt in {1..30}; do
  if "$c" exec -T resource yarn node -list -states RUNNING > data/yarn.txt &&
     grep -Eq 'Total Nodes:[[:space:]]*3[[:space:]]*$' data/yarn.txt; then
    break
  fi
  if [[ $attempt == 30 ]]; then cat data/yarn.txt >&2; exit 1; fi
  sleep 2
done
cat data/yarn.txt
hdfs dfs -mkdir -p /cloud/input /cloud/demo /cloud/jobs /cloud/checkpoints
hdfs dfs -put -f /exchange/history.jsonl /cloud/input/history.jsonl
stamp="demo-$(date +%s)-$$"
hdfs dfs -mkdir "/cloud/demo/$stamp"
hdfs dfs -cp /cloud/input/history.jsonl "/cloud/demo/$stamp/copy"
hdfs dfs -mv "/cloud/demo/$stamp/copy" "/cloud/demo/$stamp/moved"
hdfs dfs -get -f "/cloud/demo/$stamp/moved" /exchange/downloaded.jsonl
cmp data/downloaded.jsonl data/history.jsonl
hdfs dfs -rm "/cloud/demo/$stamp/moved"
hdfs dfs -rmdir "/cloud/demo/$stamp"
hdfs dfs -ls -h /cloud/input
hdfs dfs -du -h /cloud/input
hdfs dfs -head /cloud/input/history.jsonl
hdfs fsck /cloud/input/history.jsonl -files -blocks -locations | tee data/replication.txt
grep -q 'Live_repl=3' data/replication.txt
