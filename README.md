# PageReader
Read web pages aloud with high quality neural text-to-speech, synthesized locally in your browser by [Phonon](https://github.com/gradium-ai/xn-ptts).

## Using it
- Right-click a page and choose **PageReader ▸ Read from here**. With text selected, reading starts at the selection; without, it reads the page's main content from the top.
- The sentence being read is highlighted on the page, and the page follows it down. Scroll away and it stays where you put it, until the place being read is back in view.
- The tab being read shows a speaker before its title and as its icon, and the toolbar icon shows a note. From any other tab, open PageReader and click **Show tab** to go to it.
- Reading stops when you choose **Stop reading**, close the tab, or leave the page. A reload of the same page is read on.

## Voices
- Five voices, all English. Pick one at the top of the popup and click **Test** to hear it (click again to stop). The voice model (64 MB) and the voices come inside the extension: there is nothing to download.
- The list is short on purpose: the five were picked by measuring every English voice in Phonon's catalog (pitch, how far it moves, pace). **Tone** plays the chosen voice deeper and slower, or lighter and quicker; `extension/voices.js` has the list and where each voice starts.
- PageReader is also a speech engine for the browser itself (`chrome.tts`, `speechSynthesis`), where it offers the same five voices.
- PageReader makes no network requests at all, and its manifest forbids its own pages from connecting anywhere. The text being read stays on the device.

## What is read
`extension/extract.js` picks the content of the page and leaves out what is furniture: menus, ads, cookie notices, share bars, related links, footers, footnote marks, icon text, code listings, grids of numbers, and the verse numbers of a scripture (told by how the page marks them, or by their counting up one by one).

`extension/textfilter.js` then rewords or drops what the voice would spell out or mispronounce: web addresses, hashes and wallet addresses, emoji and symbols, "$5" (otherwise said "dollar five"), "World War II" (otherwise said "roman two"), an all-caps "IT".

## Development
`extension/` is the extension as it ships, but for the voice model, which is too big for git: `make model` fetches it (66 MB with the voices) into `extension/model/` and checks every file against `extension/model/SHA256SUMS`. Nothing else is built. `make zip` packs it all for the store.

- `service-worker.js` starts and stops readings and keeps the tab marked. `offscreen.js` is the player: a hidden document that makes the speech with `phonon-engine.js` and plays it. `popup.js` is the popup. They talk through `messages.js`.
- `phonon/` is the npm package `phonon-tts`, vendored unchanged (see `VENDORED.md` there). `phonon-engine.js` feeds it the text a sentence at a time (`sentences.js`); `voices.js` lists the voices; `model/` holds the model and the voices themselves (see `model/README.md` for where they are from).
- `marker.js` is put in the page being read: it marks the tab, and highlights the sentence being spoken, which `locate.js` finds from the notes `extract.js` keeps of where each line came from.
- `dev/reload.html` reloads the unpacked extension when opened (`chrome-extension://<id>/dev/reload.html`), waiting for any reading to end. It is left out of the store zip.
- `img/tab-*.png` are rendered from the `.svg` beside them by `tools/render-icons.js`.
- Tests (`make test`, `make e2e`):
  - `tests/textfilter.test.js`: the text filter, no browser needed.
  - `tests/extract.test.js`: what would be said for each page in `tests/fixtures/`, in headless Chrome (needs `puppeteer`).
  - `tests/e2e.js`: the reading, the tab marker and the voices in a real Chrome with the extension loaded: start, switch tabs, stop, close, leave, reload, end, pick a voice, test it, speak for another program. Needs a display (`xvfb-run` will do) and the model (`make model`). The test browser is cut off from the outside network, to show that PageReader does not need it.
  - `tests/click.js`: the shipped manifest driven by a real right-click (needs `xdotool` as well).

## Who made what
[AUTHORSHIP.md](AUTHORSHIP.md) has Jae's prompts verbatim and what Claude decided on its own.

## License
PageReader is free software under the GNO Network General Public License, version 6, with strong attribution: [LICENSE.md](LICENSE.md). It is the licence of [gno.land](https://gno.land/license) with PageReader's own attribution terms: anything built on it must say "built on PageReader", with links to this repository and to the extension's listing in the Chrome Web Store. Notices for the parts that came from others are in [NOTICE.md](NOTICE.md).
