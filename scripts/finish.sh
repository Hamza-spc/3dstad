#!/bin/bash
set -eu
mkdir -p output .cache
py=.venv/bin/python
"$py" scripts/film.py
"$py" scripts/qa.py
"$py" scripts/film.py 0 1.5 4 5.82 6 8 8.1 9.7 10 12 12.35 13.7 14.64 19 22.95 23.25 24 25.12 25.64 26.32 27.5 33
