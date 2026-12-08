#!/usr/bin/env bash
set -euo pipefail
if docker buildx version >/dev/null 2>&1;then exec scripts/compose build namenode;fi
if [[ -z "${DOCKER_CONTEXT:-}${DOCKER_HOST:-}" && "$(docker context show)" == default && ! -S /var/run/docker.sock && -S "${HOME}/.colima/default/docker.sock" ]];then export DOCKER_CONTEXT=colima;fi
DOCKER_BUILDKIT=0 docker build -t cloud-course-hadoop:3.4.3 infrastructure/hadoop
