#!/bin/bash
set -eu
mkdir -p renders/plates .cache
blender=/Applications/Blender.app/Contents/MacOS/Blender
export DEST=renders/plates
"$blender" -b --factory-startup assets/stadium.blend --python-exit-code 1 -P scripts/render.py -- travel
"$blender" -b --factory-startup assets/stadium.blend --python-exit-code 1 -P scripts/map.py
