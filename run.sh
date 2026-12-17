#!/bin/bash
set -eu
cd "$(dirname "$0")"
exec bash backend/start.sh "$@"
