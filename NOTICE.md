# Notices

PageReader is Copyright (C) 2026 Jae Kwon. It is licensed under the GNO Network General Public License,
version 6, with the Additional Terms (Strong Attribution) set out in [LICENSE.md](LICENSE.md). That is the
licence of everything here that is his to license. Among its terms: any interface built on PageReader, and
anything that promotes such a work, must say "built on PageReader", with links to this repository and to the
extension's listing in the Chrome Web Store.

The parts below came from others and keep their own notices.

## The Piper TTS browser extension, by Hai Phan (LSD Software)

PageReader began as a fork of it. Its speech engine and its lists of voices are gone since version 1.2.0; what
remains from it is chiefly how `extension/service-worker.js` answers the browser's own speech requests. Those
parts are used under its licence:

    MIT License

    Copyright (c) 2024 Sarsa Parilla

    Permission is hereby granted, free of charge, to any person obtaining a copy
    of this software and associated documentation files (the "Software"), to deal
    in the Software without restriction, including without limitation the rights
    to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
    copies of the Software, and to permit persons to whom the Software is
    furnished to do so, subject to the following conditions:

    The above copyright notice and this permission notice shall be included in all
    copies or substantial portions of the Software.

    THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
    IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
    FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
    AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
    LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
    OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
    SOFTWARE.

## phonon-tts, by Gradium

`extension/phonon/` is the npm package `phonon-tts` 0.8.0, unchanged (MIT OR Apache-2.0). Its licences, and
those of what it is built from, are beside it: `LICENSE-MIT`, `LICENSE-APACHE` and `THIRD_PARTY_LICENSES.md`.
`VENDORED.md` there says where the files came from.

The voice model and the five voices in `extension/model/` are Gradium's too: `gradium/phonon-31m-en` and
`gradium/phonon-voices` on Hugging Face, both under the Apache License 2.0, a copy of which is
`extension/phonon/LICENSE-APACHE`. They are unchanged, and are not kept in git: `tools/fetch-model.sh` fetches them from
the commits it names and checks them against `extension/model/SHA256SUMS`. They ship inside the extension's
package.

## Words in the tests

The scripture quoted in `tests/` is from translations in the public domain: the Berean Standard Bible, the
World English Bible, the King James Version, the Douay-Rheims and the JPS translation of 1917.
