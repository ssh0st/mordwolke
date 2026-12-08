#!/usr/bin/env bash
set -euo pipefail
if [[ ! -d data/pytest/pytest || ! -d data/pytest/exceptiongroup || ! -d data/pytest/tomli || ! -f data/pytest/typing_extensions.py ]];then python3 -m pip install --target data/pytest 'pytest==8.4.2' 'exceptiongroup>=1.2,<2' 'tomli>=2,<3' 'typing_extensions>=4.10,<5';fi
scripts/compose run --rm --no-deps -v "$PWD/tests:/work/tests:ro" --entrypoint bash batch -ec '
export PYTHONPATH="/exchange/pytest:/opt/spark/python:$(ls /opt/spark/python/lib/py4j-*.zip)"
export SPARK_LOCAL_IP=127.0.0.1
cd /tmp
python3 -m pytest -p no:cacheprovider -q /work/tests/test_stream.py'
