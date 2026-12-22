#!/bin/sh
# Puts the voice model and the voices into tests/model/, for the tests to play Hugging Face with (tests/rig.js), and
# checks them. PageReader itself downloads them as it goes (extension/downloads.js).
#
# Their addresses, and the SHA-256 each has to have, are read from extension/voices.js.
set -eu
cd "$(dirname "$0")/.."
mkdir -p tests/model
node -e '
  const vm = require("node:vm"), fs = require("node:fs")
  const all = vm.runInNewContext(fs.readFileSync("extension/voices.js", "utf8") + "; VOICES.flatMap(filesFor)")
  const lines = all.map(f => [f.sha256, f.url, f.url.split("/").pop()].join(" "))
  console.log([...new Set(lines)].join("\n"))' |
while read -r sum url name; do
  if [ ! -s "tests/model/$name" ]; then
    echo "fetching $name"
    curl -fL --retry 3 -sS -o "tests/model/$name.part" "$url"
    mv "tests/model/$name.part" "tests/model/$name"
  fi
  if command -v sha256sum >/dev/null 2>&1; then is=$(sha256sum "tests/model/$name"); else is=$(shasum -a 256 "tests/model/$name"); fi
  [ "${is%% *}" = "$sum" ] || { echo "tests/model/$name is not the file voices.js names" >&2; exit 1; }
done
echo "tests/model has the model and the voices, checked"
