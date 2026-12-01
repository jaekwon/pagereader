# PageReader
Read web pages aloud with high quality neural text-to-speech, synthesized locally in your browser: [Phonon](https://github.com/gradium-ai/xn-ptts) for English, [Piper](https://github.com/rhasspy/piper) for other languages.

## Using it
- Right-click a page and choose **PageReader ▸ Read from here**. With text selected, reading starts at the selection; without, it reads the page's main content from the top.
- The sentence being read is highlighted on the page, and the page follows it down. Scroll away and it stays where you put it, until the place being read is back in view.
- The tab being read shows a speaker before its title and as its icon, and the toolbar icon shows a note. From any other tab, open PageReader and click **Show tab** to go to it.
- Reading stops when you choose **Stop reading**, close the tab, or leave the page. A reload of the same page is read on.

## Voices
- English is read by Phonon. Pick a voice at the top of the popup and click **Test** to hear it (click again to stop). The model (65 MB) and each voice are downloaded from Hugging Face the first time they speak, then kept by the browser.
- The list is short on purpose: five voices picked by measuring every English voice in Phonon's catalog (pitch, how far it moves, pace). **Tone** plays the chosen voice deeper and slower, or lighter and quicker; `extension/voices.js` has the list and where each voice starts.
- For other languages choose **Other languages** in the same list and install a Piper voice for the language in the section that opens.
- PageReader is also a speech engine for the browser itself (`chrome.tts`, `speechSynthesis`); there it offers the installed Piper voices.
- Nothing leaves the browser but the voice downloads from Hugging Face: the text being read stays on the device. For that reason the Russian, Luxembourgish and Arabic Piper voices are not offered: they need an online service to turn text into sounds.

## What is read
`extension/extract.js` picks the content of the page and leaves out what is furniture: menus, ads, cookie notices, share bars, related links, footers, footnote marks, icon text, code listings, grids of numbers, and the verse numbers of a scripture (told by how the page marks them, or by their counting up one by one).

`extension/textfilter.js` then rewords or drops what the voice would spell out or mispronounce: web addresses, hashes and wallet addresses, emoji and symbols, "$5" (otherwise said "dollar five"), "World War II" (otherwise said "roman two"), an all-caps "IT".

## Development
- `extension/` is the extension as it ships. `web/` is the source of `extension/piper/bundle.js`; `make build` rebuilds it.
- `extension/phonon/` is the npm package `phonon-tts`, vendored unchanged (see `VENDORED.md` there). `extension/phonon-engine.js` feeds it the text a sentence at a time (`extension/sentences.js`) and plays the speech; `extension/voices.js` lists its voices and pins the addresses they are fetched from.
- `extension/locate.js` finds the sentence being spoken on the page, from the notes `extract.js` keeps of where each line came from; `extension/marker.js` highlights it and keeps it in view.
- `extension/dev/reload.html` reloads the unpacked extension when opened (`chrome-extension://<id>/dev/reload.html`), waiting for any reading to end. It is left out of the store zip.
- `extension/img/tab-*.png` are rendered from the `.svg` beside them by `tools/render-icons.js`.
- Tests (`make test`, `make e2e`):
  - `tests/textfilter.test.js`: the text filter, no browser needed.
  - `tests/extract.test.js`: what would be said for each page in `tests/fixtures/`, in headless Chrome (needs `puppeteer`).
  - `tests/e2e.js`: the tab marker, the voices and the reading itself in a real Chrome with the extension loaded: start, switch tabs, stop, close, leave, reload, end, pick a voice, test it. Needs a display (`xvfb-run` will do) and network for the voice. `PAGEREADER_E2E_VOICE=piper` runs the readings with Piper.
  - `tests/click.js`: the shipped manifest driven by a real right-click (needs `xdotool` as well).
