// The voices PageReader reads with. Shared by the popup (the picker), the
// service worker (which offers them to the browser's own speech) and the
// document that plays the speech.
//
// The engine is Phonon. Its model and the voices are downloaded from Hugging
// Face the first time they are needed, and kept (downloads.js).

// A short list, chosen by measuring all 37 English voices of the catalog
// (gradium/phonon-voices) reading the same lines: median pitch, how far the
// pitch moves, words per minute. The first is what a new install reads with.
//
//   file    the catalog voice it is made from
//   sha256  of that file, which is VOICE_BYTES long
//   rate    under 1 plays it that much lower and slower. None of the catalog's
//           American voices is deep (the lowest man, Preston, sits at 109 Hz and
//           174 words a minute), so the voices are set a little lower here.
const VOICES = [
  // Preston: about 102 Hz, 164 wpm
  {id: "american-man", label: "American man", file: "qIxlZ7Ei8KvWlyQH", rate: 0.94,
    sha256: "6e04b84d3ae8751b22bca0a4f63936f9cb648f4f2182b2d0788071ea1c0b68a1"},
  // Delia: about 167 Hz
  {id: "low-american-woman", label: "American woman, low", file: "nGzMHMPAWGaJFHOo", rate: 0.95,
    sha256: "a0c3dcb91b2247eca56536be9ae8e8becc1c807b1136c5fe101552d6a155b24a"},
  // Everly: 173 Hz, the steadiest
  {id: "american-woman", label: "American woman", file: "vjFyp2BcCyTlUmYb", rate: 1,
    sha256: "958ea94da14f46dd48c7f64adac11ed2ad2aa45f7ccd165dfebab5272664402e"},
  // Morwenna: 146 Hz, slow and close
  {id: "sultry-woman", label: "Sultry woman", file: "nOykTmcH9ydsGGIc", rate: 1,
    sha256: "2ff2db91e70648623df8d42c0dcd7c336b2f14cb4362d602a20f292a4d862154"},
  // Spencer: about 116 Hz, unhurried
  {id: "british-man", label: "British man", file: "JOW0vchyswkQUMDS", rate: 0.97,
    sha256: "cc9ac1107b0ffce282374a19beb7bfa95847724e6b7afbac991b4ae4277d5e6d"},
]

// What they speak: the page's text is made ready for this language.
const VOICE_LANG = "en-US"

// The model they are spoken with, by the name the usage counts have for it, and its files: how long each is, and its
// SHA-256. The addresses are of one commit each, whose files can't change.
const MODEL = "phonon-31m-en"
const MODEL_AT = "https://huggingface.co/gradium/phonon-31m-en/resolve/92741c5b07d085ff840e26fea8ce43110b87852f/"
const VOICES_AT = "https://huggingface.co/gradium/phonon-voices/resolve/0ee17205f254b5abc43b266c8a0f215565c352f7/voices/"
const VOICE_BYTES = 256136
const MODEL_FILES = [
  {url: MODEL_AT + "model.q8.gguf", bytes: 64512352, sha256: "a7d9aad2cd6dc66473f24a08bc6d2939030ef4d751ef82349361fbef3272dbae"},
  {url: MODEL_AT + "tokenizer.json", bytes: 277967, sha256: "691a00068fa7b989f2f3e5ae5daa2d1a5bb319f2d5360deafcfb19a8bb6e7936"},
  {url: MODEL_AT + "config.json", bytes: 4634, sha256: "b5d0f88353638370d94035b7d73d7d6577c0554d78f8d7ecfd40490aae39ae85"},
]

// All that has to be here for a voice to speak.
const filesFor = voice => [...MODEL_FILES, {url: VOICES_AT + voice.file + ".safetensors", bytes: VOICE_BYTES, sha256: voice.sha256}]

// Tone: the listener's own setting on top of a voice's rate, from deeper (and
// slower) to lighter (and quicker), in steps of 3%. 0 is the voice as listed.
const TONE_STEPS = 4
const TONE_STEP = 1.03

function chosenTone() {
  let tone = 0
  try { tone = Math.round(Number(localStorage.getItem("tone"))) || 0 } catch (err) {}
  return Math.max(-TONE_STEPS, Math.min(TONE_STEPS, tone))
}

// The voice to speak with, at the listener's Tone: the one asked for by id,
// else the one chosen in the popup (kept in localStorage, which the popup and
// the document that plays the speech share), else the first.
function voiceFor(id) {
  if (!id) {
    try { id = localStorage.getItem("voice") } catch (err) {}
  }
  id = String(id || "").replace(/^phonon:/, "")       // as version 1.1 kept the choice
  const voice = VOICES.find(v => v.id == id) || VOICES[0]
  return {...voice, rate: voice.rate * Math.pow(TONE_STEP, chosenTone())}
}

// What Phonon is told about its files: where they are from, which is the name they are kept under.
function phononModel() {
  const voices = {}
  for (const v of VOICES) voices[v.file] = VOICES_AT + v.file + ".safetensors"
  return {
    weights: {q8: MODEL_AT + "model.q8.gguf"},
    tokenizer: MODEL_AT + "tokenizer.json",
    config: MODEL_AT + "config.json",
    voices,
    defaultVoice: VOICES[0].file,
  }
}
