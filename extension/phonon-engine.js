// PageReader's voice engine: Phonon.
//
// Phonon makes speech in a worker of its own and hands it over as it goes,
// 80 ms at a time, so the first sound comes a fraction of a second after the
// text is given. This file feeds it the text a sentence at a time and plays
// what comes back. offscreen.js, the document it runs in, decides what is said.

import {PhononTTS} from "./phonon/index.js"
import {fetchFiles} from "./downloads.js"

// How far ahead of the listener speech is made. Phonon runs several times
// faster than it is heard; without a limit a long page would be made in full,
// and held in memory, in the first minute.
const AHEAD_SECONDS = 20
const PARAGRAPH_PAUSE = 0.45
const SENTENCE_PAUSE = 0.12

let loading = null          // the model, once asked for
let fetched = null          // 0..1 while the model or a voice downloads
let tellPercent = () => {}  // who hears how far it is: the latest reading
let run = 0                 // each reading has a number; a later one retires the earlier
let controller = null
let audio = null
let heard = {seconds: 0, peak: 0, played: 0}

const sleep = ms => new Promise(r => setTimeout(r, ms))

// Phonon, with all it needs for this voice on this computer. The first time that is
// downloaded (downloads.js), into the cache Phonon reads its files from.
async function ready(voice) {
  try {
    await fetchFiles(filesFor(voice), part => {
      const before = Math.floor(fetched * 100), percent = Math.floor(part * 100)
      fetched = part
      if (percent != before) tellPercent(percent)
    })
  } finally {
    fetched = null
  }
  if (!loading) {
    loading = PhononTTS.load({
      lang: "en",
      model: phononModel(),
      quant: "q8",
      voices: [],             // each voice is read when it is first used
    })
    loading.catch(() => { loading = null })
  }
  return loading
}

function stopAudio() {
  if (controller) controller.abort()
  controller = null
  if (audio) audio.close().catch(() => {})
  audio = null
}

// Speaks the text in a voice from voices.js. A rate under 1 plays the speech that
// much lower and slower, which is how the stock voices, none of them deep, are
// made deeper: the audio clock itself runs at the slower rate, so the pieces
// still join without a seam.
// callbacks: onDownload (how many percent of what it needs are here), onStart
// (first sound), onAt (a sentence begins to be heard: where it starts and ends in
// the text), onBeat (every few seconds while speaking), onEnd (all of it has been
// heard), onError.
export async function speak(text, voice, callbacks) {
  const mine = ++run
  stopAudio()
  const abort = controller = new AbortController()
  heard = {seconds: 0, peak: 0, played: 0}
  tellPercent = percent => mine == run && callbacks.onDownload(percent)
  let beat = null
  let clock = null
  try {
    const tts = await ready(voice)
    if (mine != run) return
    const ctx = audio = new AudioContext({sampleRate: Math.round(tts.sampleRate * (voice.rate || 1))})
    if (ctx.state == "suspended") await ctx.resume()
    let at = 0              // when, on the audio clock, the next sound is due
    let started = false
    // sound is made ahead of being heard: say which sentence it is when its turn comes
    const due = []
    clock = setInterval(() => {
      if (mine == run) heard.played = Math.min(ctx.currentTime, heard.seconds)
      while (mine == run && due.length && ctx.currentTime >= due[0].time - 0.03) {
        const piece = due.shift()
        callbacks.onAt(piece.start, piece.end)
      }
    }, 60)

    // a sentence at a time (sentences.js): making stays close to hearing, a Stop does not wait
    // on a whole page, and it is known which sentence each stretch of sound belongs to
    for (const piece of PageReaderSentences.split(text)) {
      while (mine == run && at - ctx.currentTime > AHEAD_SECONDS) await sleep(200)
      if (mine != run) return
      let first = true
      for await (const pcm of tts.stream(piece.text, {voice: voice.file, signal: abort.signal})) {
        if (mine != run) return
        const buffer = ctx.createBuffer(1, pcm.length, ctx.sampleRate)
        buffer.getChannelData(0).set(pcm)
        const source = ctx.createBufferSource()
        source.buffer = buffer
        source.connect(ctx.destination)
        at = Math.max(at, ctx.currentTime + 0.05)
        if (first) {
          first = false
          due.push({time: at, start: piece.start, end: piece.end})
        }
        source.start(at)
        at += buffer.duration
        heard.seconds += buffer.duration
        for (let i = 0; i < pcm.length; i += 16) {
          const s = pcm[i] < 0 ? -pcm[i] : pcm[i]
          if (s > heard.peak) heard.peak = s
        }
        if (!started) {
          started = true
          callbacks.onStart()
          beat = setInterval(() => callbacks.onBeat(), 5000)
        }
      }
      if (mine != run) return
      at += piece.last ? PARAGRAPH_PAUSE : SENTENCE_PAUSE
    }

    // made in full; now let it be heard
    while (mine == run && ctx.currentTime < at) await sleep(100)
    if (mine != run) return
    stopAudio()
    callbacks.onEnd()
  } catch (err) {
    if (mine == run && err.name != "AbortError") {
      stopAudio()
      callbacks.onError(err)
    }
  } finally {
    if (beat) clearInterval(beat)
    if (clock) clearInterval(clock)
  }
}

export function stop() {
  run++
  stopAudio()
}

export const pause = () => audio && audio.suspend()
export const resume = () => audio && audio.resume()

// How far a download has got (0..1), or null when nothing is downloading.
export const progress = () => fetched

// The reading in progress: seconds of speech made so far, seconds of it heard, loudest sample.
export const stats = () => heard
