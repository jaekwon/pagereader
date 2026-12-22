# phonon-tts, vendored

The files here are the npm package `phonon-tts` version 0.8.0, unchanged
(https://www.npmjs.com/package/phonon-tts, source https://github.com/gradium-ai/xn-ptts,
MIT OR Apache-2.0). Tarball integrity, as the npm registry gives it:

    sha512-/4cuaX+z06u6/pfMXKPbe8k35MllfNjqaKsfCOkWP/fdNKTVHRb8ZXE6t95PV1InnWCuQKC4j/cDhdvY/oymTw==

Left out: the type declarations, the README, and `wasm-threads/` (the build that runs on
several threads; it is only loaded on a cross-origin isolated page, which the extension's
pages are not).

To update: `npm pack phonon-tts@<version>`, check the integrity, copy the same files, and
set the pinned commits, sizes and checksums in `../voices.js` (the model's commit is in the new `hub.js`), then `make model`.
