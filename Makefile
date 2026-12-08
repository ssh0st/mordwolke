SHELL := /bin/bash
ifneq (,$(wildcard .env))
include .env
export
endif
P := scripts/pnpm
C := scripts/compose
ROWS ?= 10000
.PHONY: setup up down status logs generate hdfs-demo mapreduce spark-sql stream seed test smoke-test demo clean purge-volumes light inject browser-test
setup:
	@test -f .env || cp .env.example .env
	$(P) install --frozen-lockfile
	$(P) run build
	bash infrastructure/hadoop/fetch.sh
	bash scripts/jars.sh
	bash scripts/build-hadoop.sh
up:
	$(C) up -d namenode resource dn1 dn2 dn3 spark-master sw1 sw2 kafka topics mongodb consumer api web
light:
	$(C) --profile live stop metrics events streaming sw1 sw2 spark-master dn1 dn2 dn3 resource namenode
	$(C) up -d kafka topics mongodb consumer api web
down:
	$(C) --profile live --profile jobs down
status:
	$(C) --profile live ps -a
logs:
	$(C) --profile live logs --tail 60
generate:
	ROWS=$(ROWS) $(P) generate
	@if [[ "$${FORMAT:-jsonl}" == jsonl && "$${OUTPUT:-data/history.jsonl}" == data/history.jsonl ]];then node scripts/history-meta.mjs; fi
hdfs-demo:
	bash scripts/hdfs.sh
mapreduce:
	bash scripts/mapreduce.sh
	$(C) exec -T consumer node dist/apps/analytics-consumer/src/import.js mr
spark-sql:
	bash scripts/batch.sh
	$(C) exec -T consumer node dist/apps/analytics-consumer/src/import.js sql
stream:
	$(C) --profile live up -d metrics events streaming
seed:
	bash scripts/seed.sh
inject:
	$(C) exec -T metrics node dist/apps/telemetry-generator/src/main.js inject
test:
	$(P) exec tsc
	node scripts/bundle.mjs
	$(P) test
	$(P) --filter web check
	bash scripts/python-test.sh
browser-test:
	$(P) exec playwright test
smoke-test:
	$(P) exec playwright install chromium
	node scripts/smoke.mjs
	$(MAKE) browser-test
demo:
	$(MAKE) setup
	$(MAKE) up
	$(MAKE) seed
	$(MAKE) stream
	$(MAKE) smoke-test
clean:
	$(C) --profile live --profile jobs down
	node scripts/clean.mjs
purge-volumes:
	$(C) --profile live --profile jobs down --volumes
