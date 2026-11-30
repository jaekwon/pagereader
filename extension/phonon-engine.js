// PageReader's English voice engine: Phonon.
//
// Runs in the offscreen document beside Piper. Phonon makes speech in a worker
// of its own and hands it over as it goes, 80 ms at a time, so the first sound
// comes a fraction of a second after the text is given. This file feeds it the
// text a paragraph at a time and plays what comes back.
//
// offscreen.js reaches it through window.phononEngine.

import {PhononTTS} from "./phonon/index.js"

// How far ahead of the listener speech is made. Phonon runs several times
// faster than it is heard; without a limit a long page would be made in full,
// and held in memory, in the first minute.
const AHEAD_SECONDS = 20
const PARAGRAPH_PAUSE = 0.45
const SENTENCE_PAUSE = 0.12

let loading = null          // the model, once asked for
let progress = null         // 0..1 while the model downloads
let run = 0                 // each reading has a number; a later one retires the earlier
let controller = null
let audio = null
let stats = {seconds: 0, peak: 0}

const sleep = ms => new Promise(r => setTimeout(r, ms))

function load() {
  if (!loading) {
    progress = 0
    loading = PhononTTS.load({
      lang: "en",
      model: phononModel(),
      quant: "q8",
      voices: [],             // each voice is fetched when it is first used
      onProgress: p => {
        if (p.total && p.total > 10e6) progress = p.loaded / p.total      // the weights; the rest is small
      },
    }).then(tts => {
      progress = null
      return tts
    }, err => {
      loading = null
      progress = null
      throw err
    })
  }
  return loading
}

function stopAudio() {
  if (controller) controller.abort()
  controller = null
  if (audio) audio.close().catch(() => {})
  audio = null
}

// Speaks the text in a voice from voices.js: {file, rate}. A rate under 1 plays
// the speech that much lower and slower, which is how the stock voices, none of
// them deep, are made deeper: the audio clock itself runs at the slower rate, so
// the pieces still join without a seam.
// callbacks: onStart (first sound), onAt (a sentence begins to be heard: where
// it starts and ends in the text), onBeat (every few seconds while speaking),
// onEnd (all of it has been heard), onError.
async function speak(text, voice, callbacks) {
  const mine = ++run
  stopAudio()
  const abort = controller = new AbortController()
  stats = {seconds: 0, peak: 0}
  let beat = null
  let clock = null
  try {
    const tts = await load()
    if (mine != run) return
    const ctx = audio = new AudioContext({sampleRate: Math.round(tts.sampleRate * (voice.rate || 1))})
    if (ctx.state == "suspended") await ctx.resume()
    let at = 0              // when, on the audio clock, the next sound is due
    let started = false
    // sound is made ahead of being heard: say which sentence it is when its turn comes
    const due = []
    clock = setInterval(() => {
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
        stats.seconds += buffer.duration
        for (let i = 0; i < pcm.length; i += 16) {
          const s = pcm[i] < 0 ? -pcm[i] : pcm[i]
          if (s > stats.peak) stats.peak = s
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

function stop() {
  run++
  stopAudio()
}

window.phononEngine = {
  speak,
  stop,
  pause: () => audio && audio.suspend(),
  resume: () => audio && audio.resume(),
  progress: () => progress,
  stats: () => stats,
}
window.dispatchEvent(new Event("phonon-engine"))
