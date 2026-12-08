#!/usr/bin/env bash
set -euo pipefail
run="/cloud/jobs/mr-$(date +%s)-$$"
scripts/compose exec -T namenode hadoop jar /opt/hadoop/share/hadoop/tools/lib/hadoop-streaming-3.4.3.jar \
  -D mapreduce.job.name=cloud-telemetry -D mapreduce.job.reduces=2 \
  -D mapreduce.input.fileinputformat.split.maxsize=1048576 \
  -files /jobs/mapper.cjs,/jobs/reducer.cjs -mapper 'node mapper.cjs' -reducer 'node reducer.cjs' \
  -cmdenv CPU_LIMIT="${CPU_LIMIT:-85}" -cmdenv RAM_LIMIT="${RAM_LIMIT:-90}" -cmdenv TEMP_LIMIT="${TEMP_LIMIT:-85}" -cmdenv ERROR_LIMIT="${ERROR_LIMIT:-5}" \
  -input /cloud/input/history.jsonl -output "$run" 2>&1 | tee data/mapreduce.log
scripts/compose exec -T namenode hdfs dfs -cat "$run/part-*" > data/mr.partial
mv data/mr.partial data/mr.jsonl
node --input-type=module - "$run" <<'JS'
import fs from 'node:fs';
const meta=JSON.parse(fs.readFileSync('data/history.meta.json','utf8'));
fs.writeFileSync('data/mr.meta.json',JSON.stringify({...meta,hdfs:process.argv[2]}));
JS
