#!/bin/bash
# Run once to populate the local encoder cache. No inference requests leave this computer.
set -eu
cd "$(dirname "$0")/.."
umask 077
mkdir -p .data/atlas
cd .data/atlas
if [[ ! -f env/bin/python || ! -f .ready ]]; then
  if command -v uv >/dev/null; then
    [[ -x env/bin/python ]] || uv venv --python 3.12 env
    uv pip install --python env/bin/python onnxruntime==1.23.2 tokenizers==0.22.1 numpy==2.3.4
  else
    python3 -m venv env
    env/bin/python -m pip install onnxruntime==1.23.2 tokenizers==0.22.1 numpy==2.3.4
  fi
fi
function fetch_atlas_model() {
  local file="${1##*/}" sha="$2"
  if [[ ! -f "$file" ]] || ! echo "$sha  $file" | shasum -a 256 -c - >/dev/null; then
    curl --retry 2 --max-time 600 -fLsS "https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2/resolve/2c4055b12046f11709e9df2c122e59ffbdc2f900/$1" -o "$file.part"
    echo "$sha  $file.part" | shasum -a 256 -c -
    mv "$file.part" "$file"
  fi
}
fetch_atlas_model tokenizer.json b60b6b43406a48bf3638526314f3d232d97058bc93472ff2de930d43686fa441
fetch_atlas_model onnx/model_quantized.onnx 66fc00f5f29afcaff34092e1bdd20008ca3918265a82fb9695a551e510cc4ebc
touch .ready
