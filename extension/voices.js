// The voices PageReader offers, shared by the popup (the picker) and the
// offscreen document (the engines).
//
// Phonon is the voice engine for English: the model and its voices are fetched
// from Hugging Face the first time they are used, then kept by the browser.
// Every address is pinned to a commit, so what is fetched cannot change under us.

const PHONON_MODEL_REPO = "https://huggingface.co/gradium/phonon-31m-en/resolve/92741c5b07d085ff840e26fea8ce43110b87852f/"
const PHONON_VOICES_REPO = "https://huggingface.co/gradium/phonon-voices/resolve/0ee17205f254b5abc43b266c8a0f215565c352f7/voices/"

// A short list, chosen by measuring all 37 English voices of the catalog
// (gradium/phonon-voices) reading the same lines: median pitch, how far the
// pitch moves, words per minute. The first is what a new install reads with.
//
//   file  the catalog voice it is made from
//   rate  under 1 plays it that much lower and slower. None of the catalog's
//         American voices is deep (the lowest man, Preston, sits at 109 Hz and
//         174 words a minute), so the voices are set a little lower here.
const PHONON_VOICES = [
  {id: "american-man", label: "American man", file: "qIxlZ7Ei8KvWlyQH", rate: 0.94},                  // Preston: about 102 Hz, 164 wpm
  {id: "low-american-woman", label: "American woman, low", file: "nGzMHMPAWGaJFHOo", rate: 0.95},     // Delia: about 167 Hz
  {id: "american-woman", label: "American woman", file: "vjFyp2BcCyTlUmYb", rate: 1},                 // Everly: 173 Hz, the steadiest
  {id: "sultry-woman", label: "Sultry woman", file: "nOykTmcH9ydsGGIc", rate: 1},                     // Morwenna: 146 Hz, slow and close
  {id: "british-man", label: "British man", file: "JOW0vchyswkQUMDS", rate: 0.97},                    // Spencer: about 116 Hz, unhurried
]

// Tone: the listener's own setting on top of a voice's rate, from deeper (and
// slower) to lighter (and quicker), in steps of 3%. 0 is the voice as listed.
const TONE_STEPS = 4
const TONE_STEP = 1.03

function chosenTone() {
  let tone = 0
  try { tone = Math.round(Number(localStorage.getItem("tone"))) || 0 } catch (err) {}
  return Math.max(-TONE_STEPS, Math.min(TONE_STEPS, tone))
}

// The choices are kept in localStorage, which the popup and the offscreen
// document share. The voice: "phonon:<id>" or "piper" (the installed Piper
// voice, for other languages). With nothing chosen, or a choice that is no
// longer offered, it is the first voice.
function chosenVoice() {
  let value = null
  try { value = localStorage.getItem("voice") } catch (err) {}
  if (value == "piper") return {engine: "piper", value}
  const id = value && value.startsWith("phonon:") ? value.slice(7) : null
  const voice = PHONON_VOICES.find(v => v.id == id) || PHONON_VOICES[0]
  return {engine: "phonon", value: "phonon:" + voice.id, lang: "en-US", ...voice, rate: voice.rate * Math.pow(TONE_STEP, chosenTone())}
}

// What Phonon is told about its files.
function phononModel() {
  const voices = {}
  for (const v of PHONON_VOICES) voices[v.file] = PHONON_VOICES_REPO + v.file + ".safetensors"
  return {
    weights: {q8: PHONON_MODEL_REPO + "model.q8.gguf"},
    tokenizer: PHONON_MODEL_REPO + "tokenizer.json",
    config: PHONON_MODEL_REPO + "config.json",
    voices,
    defaultVoice: PHONON_VOICES[0].file,
  }
}
