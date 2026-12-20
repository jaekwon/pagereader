#!/bin/sh
# Puts the voice model and the voices into extension/model/, and checks them.
#
# They are not kept in git: the model is 64 MB. They come from Hugging Face,
# from the commits pinned below, and every file has to match
# extension/model/SHA256SUMS, which is in git. So what ships in the extension
# is the same bytes whoever builds it, and nothing is downloaded when
# PageReader runs.
#
#   sh tools/fetch-model.sh            fetch what is missing, then check everything
#   sh tools/fetch-model.sh --record   write SHA256SUMS anew (when a pin or the list of voices changes)
set -eu

MODEL=https://huggingface.co/gradium/phonon-31m-en/resolve/92741c5b07d085ff840e26fea8ce43110b87852f
VOICES=https://huggingface.co/gradium/phonon-voices/resolve/0ee17205f254b5abc43b266c8a0f215565c352f7/voices

cd "$(dirname "$0")/../extension"
mkdir -p model/voices

# fetch <address> <file>, unless the file is already there
fetch() {
  [ -s "$2" ] && return 0
  echo "fetching $2"
  curl -fL --retry 3 -sS -o "$2.part" "$1"
  mv "$2.part" "$2"
}

sums() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$@"; else shasum -a 256 "$@"; fi
}

fetch "$MODEL/model.q8.gguf" model/model.q8.gguf
fetch "$MODEL/tokenizer.json" model/tokenizer.json
fetch "$MODEL/config.json" model/config.json
# the voices PageReader offers are the ones voices.js names
names=$(sed -n 's/.*file: "\([A-Za-z0-9]*\)".*/\1/p' voices.js)
for name in $names; do
  fetch "$VOICES/$name.safetensors" "model/voices/$name.safetensors"
done

cd model
files="model.q8.gguf tokenizer.json config.json"
for name in $names; do files="$files voices/$name.safetensors"; done
if [ "${1:-}" = "--record" ]; then
  sums $files > SHA256SUMS
  echo "wrote extension/model/SHA256SUMS"
fi
# every file the extension needs is listed, and is what the list says
for file in $files; do
  grep -q "  $file\$" SHA256SUMS || { echo "extension/model/SHA256SUMS does not list $file" >&2; exit 1; }
done
sums -c SHA256SUMS
