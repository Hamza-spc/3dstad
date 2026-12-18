#!/bin/bash
set -eu
cd "$(dirname "$0")"
if [[ "${1:-}" == "--simulate" ]]; then
  shift
  exec bash backend/simulate.sh "$@"
fi
exec bash backend/start.sh "$@"
