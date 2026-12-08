#!/usr/bin/env bash
set -euo pipefail
c=scripts/compose
was=$("$c" ps --status running -q streaming)
if [[ -n "$was" ]];then "$c" stop streaming;trap '"$c" --profile live start streaming' EXIT;fi
"$c" up -d spark-master sw1 sw2
"$c" run --rm --no-deps -e PERIOD_FROM -e PERIOD_TO -e CPU_LIMIT -e RAM_LIMIT -e TEMP_LIMIT -e ERROR_LIMIT batch 2>&1 | tee data/spark-sql.log
