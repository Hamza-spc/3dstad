#!/bin/bash
set -e
mkdir -p .cache renders output data assets
blender=/Applications/Blender.app/Contents/MacOS/Blender
"$blender" -b --factory-startup --python-exit-code 1 -P scripts/build.py >.cache/build.log 2>&1 || { tail -40 .cache/build.log; exit 1; }
if [ "$#" -gt 0 ]; then
 "$blender" -b --factory-startup assets/stadium.blend --python-exit-code 1 -P scripts/render.py -- "$@" >.cache/preview.log 2>&1 || { tail -40 .cache/preview.log; exit 1; }
fi
