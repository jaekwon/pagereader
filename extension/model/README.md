# The voice model

What PageReader speaks with: Gradium's Phonon model and five of its voices, unchanged.

- `model.q8.gguf`, `tokenizer.json`, `config.json`: from https://huggingface.co/gradium/phonon-31m-en at commit
  92741c5b07d085ff840e26fea8ce43110b87852f.
- `voices/*.safetensors`: from https://huggingface.co/gradium/phonon-voices at commit
  0ee17205f254b5abc43b266c8a0f215565c352f7. `../voices.js` says which voice each file is.

Both are under the Apache License 2.0, a copy of which is `../phonon/LICENSE-APACHE` (the same text Gradium keeps in the model's repository).

The files are too big for git (the model is 64 MB), so only this note and `SHA256SUMS` are kept
there. `tools/fetch-model.sh` (`make model`) fetches the rest and checks every file against `SHA256SUMS`. They
ship inside the extension's package, and PageReader reads them from there: it downloads nothing when it runs.
