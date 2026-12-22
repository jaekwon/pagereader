// PageReader's player: the hidden document that makes the speech and plays it.
//
// It outlives the service worker, which sleeps when idle, so the record of
// what is being spoken is kept here: {id, tabId, speechId, voice, voiceId,
// rate, state, lang, pageUrl, pageTitle, hadIcon}. The service worker asks for
// it with getState, and is told as the speech starts, moves from sentence to
// sentence, and ends.

import * as phonon from "./phonon-engine.js"

let session = null

const ids = () => session ? {speechId: session.speechId, tabId: session.tabId, sessionId: session.id} : {}

// Ends what is being spoken, and says how it ended: onEnd, onError or onCancel.
function end(how, args) {
  if (!session) return
  const was = session
  const told = {...args, ...ids()}
  session = null
  tell("service-worker", how, told)
  // a page that was read is counted, if the person agreed to that (usage.js); a test of a voice is not
  if (was.tabId != null && was.state == "speaking") {
    usage.count({lang: was.lang, model: MODEL, voice: was.voiceId, seconds: Math.max(1, phonon.stats().played)})
  }
}

// The browser's own speech (chrome.tts) may pause and stop only what it started.
const theirs = args => !args.fromBrowser || (!!session && session.speechId != null)

answerAs("player", {
  ping: () => true,
  getVoice: () => voiceFor(),
  getState: () => session && {...session, progress: phonon.progress(), heard: phonon.stats()},

  // a page in a language there is no voice for: that too says what is wanted
  unread: ({lang}) => usage.count({lang, model: MODEL, voice: voiceFor().id, seconds: 0}),

  // speaks the text in the voice asked for, or else the chosen one, in place of whatever was being spoken
  speak({utterance, session: given, voice: voiceId}) {
    const voice = voiceFor(voiceId)
    end("onCancel")
    const mine = session = {id: String(Math.random()), tabId: null, pageUrl: null, pageTitle: "", lang: "en", ...given,
      voice: voice.label, voiceId: voice.id, rate: voice.rate, state: "loading"}
    const current = () => session === mine
    // not waited for: it runs for as long as the text takes to read
    phonon.speak(utterance, voice, {
      onDownload: percent => current() && tell("service-worker", "onDownload", {percent}),
      onStart() {
        if (!current()) return
        mine.state = "speaking"
        tell("service-worker", "onStart", ids())
      },
      onAt: (startIndex, endIndex) => current() && tell("service-worker", "onSentence", {startIndex, endIndex, ...ids()}),
      onBeat: () => current() && tell("service-worker", "onSentence", ids()),
      onEnd: () => current() && end("onEnd"),
      onError: error => current() && end("onError", {error: {name: error.name, message: error.message}}),
    })
  },
  pause(args) {
    if (theirs(args)) phonon.pause()
  },
  resume(args) {
    if (theirs(args)) phonon.resume()
  },
  stop(args) {
    if (!theirs(args)) return
    end("onCancel")
    phonon.stop()
  },
})

// what an earlier reading could not send
usage.send()
