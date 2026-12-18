#!/bin/bash
set -eu
cd "$(dirname "$0")"
if [[ "${1:-}" == "--production" ]]; then
  shift
  exec bash backend/start.sh "$@"
fi
exec bash backend/simulate.sh "$@"
