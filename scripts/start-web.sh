#!/usr/bin/env bash
set -euo pipefail
# Отдаём статические файлы и серверный манифест из одной сборки.
mkdir -p /srv/build
cp -R /work/apps/web/build/. /srv/build/
cp /work/apps/web/package.json /srv/package.json
ln -sfn /work/apps/web/node_modules /srv/node_modules
exec node /srv/build/index.js
