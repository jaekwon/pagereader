
//This document holds the two voice engines and plays their speech: Piper, in
//the iframe, and Phonon, in phonon-engine.js. Which one reads is the user's
//choice of voice (voices.js); requests from the browser's own speech
//interface always go to Piper, whose voices are the ones it is told about.

let piperService
let voices = []       //Piper's installed voices, as it advertises them

//What is being spoken: {id, tabId, speechId, engine, voice, state, pageUrl,
//pageTitle, hadIcon}. Kept here because this document plays the speech and
//outlives the service worker, which asks for it with getState.
let session = null

const expectedOrigin = location.origin

const phononReady = new Promise(resolve => {
  if (window.phononEngine) resolve(window.phononEngine)
  else window.addEventListener("phonon-engine", () => resolve(window.phononEngine), {once: true})
})

function ids() {
  return session ? {speechId: session.speechId, tabId: session.tabId, sessionId: session.id} : {}
}

//ends the current session without waiting for the speech engine to say so
function cancelSession() {
  if (!session) return
  const args = ids()
  session = null
  notifyServiceWorker("onCancel", args)
}


//what the engines report, whichever of them is speaking

const speech = {
  onStart(args) {
    if (session) session.state = "speaking"
    notifyServiceWorker("onStart", {...args, ...ids()})
  },
  onSentence(args) {
    notifyServiceWorker("onSentence", {...args, ...ids()})
  },
  onEnd(args) {
    //an end before the start belongs to the speech this one replaced
    if (!session || session.state != "speaking") return
    const sessionIds = ids()
    session = null
    notifyServiceWorker("onEnd", {...args, ...sessionIds})
  },
  onError(args) {
    const sessionIds = ids()
    session = null
    const error = args && args.error ? {name: args.error.name, message: args.error.message} : undefined
    notifyServiceWorker("onError", {...args, error, ...sessionIds})
  }
}


//handle messages from piper-service (iframe)

const domDispatcher = makeDispatcher("piper-host", {
  advertiseVoices(args, sender) {
    piperService = sender
    voices = args.voices
    notifyServiceWorker("advertiseVoices", {voices})
  },
  onStart(args) {
    if (session && session.engine == "piper") speech.onStart(args)
  },
  onSentence(args) {
    if (session && session.engine == "piper") speech.onSentence(args)
  },
  onEnd(args) {
    if (session && session.engine == "piper") speech.onEnd(args)
  },
  onError(args) {
    if (session && session.engine == "piper") speech.onError(args)
  }
})

window.addEventListener("message", event => {
  if (event.origin !== expectedOrigin) return
  const send = message => event.source.postMessage(message, {targetOrigin: expectedOrigin})
  const sender = {
    sendRequest(method, args) {
      const id = String(Math.random())
      send({to: "piper-service", type: "request", id, method, args})
      return domDispatcher.waitForResponse(id)
    }
  }
  domDispatcher.dispatch(event.data, sender, send)
})

function stopPiper(args) {
  return piperService ? piperService.sendRequest("stop", args || {}).catch(console.error) : undefined
}


//handle messages from extension service worker

const extDispatcher = makeDispatcher("piper-host", {
  ping() {
    return true
  },
  //is Piper ready to speak (its default voice is downloaded on first use)
  async areYouThere() {
    return !!piperService && voices.length > 0
  },
  getVoices() {
    return voices
  },
  getVoice() {
    return chosenVoice()
  },
  //the first time, people who had set Piper up for another language keep it
  keepPiperForOtherLanguages() {
    if (localStorage.getItem("voice")) return false
    if (!voices.some(v => !/^en\b/i.test(v.lang))) return false
    localStorage.setItem("voice", "piper")
    return true
  },
  async getState() {
    if (!session) return null
    const phonon = await phononReady
    return {...session, progress: session.engine == "phonon" ? phonon.progress() : null, heard: phonon.stats()}
  },
  async speak(args) {
    const {session: given, ...speakArgs} = args
    const voice = args.speechId == null ? chosenVoice() : {engine: "piper"}
    if (voice.engine == "piper" && !piperService) throw new Error("No service")
    const phonon = await phononReady
    cancelSession()
    const mine = session = {
      id: String(Math.random()),
      tabId: null,
      pageUrl: null,
      pageTitle: "",
      ...given,
      speechId: args.speechId,
      engine: voice.engine,
      voice: voice.engine == "phonon" ? voice.label : null,
      rate: voice.engine == "phonon" ? voice.rate : null,
      state: "loading"
    }
    if (voice.engine == "phonon") {
      stopPiper()
      //not waited for: it runs for as long as the page takes to read
      phonon.speak(args.utterance, voice, {
        onStart: () => session === mine && speech.onStart({}),
        onAt: (startIndex, endIndex) => session === mine && speech.onSentence({startIndex, endIndex}),
        onBeat: () => session === mine && speech.onSentence({}),
        onEnd: () => session === mine && speech.onEnd({}),
        onError: error => session === mine && speech.onError({error})
      })
      return
    }
    phonon.stop()
    try {
      return await piperService.sendRequest("speak", speakArgs)
    } catch (err) {
      if (session === mine) session = null
      throw err
    }
  },
  async pause(args) {
    (await phononReady).pause()
    return piperService.sendRequest("pause", args)
  },
  async resume(args) {
    (await phononReady).resume()
    return piperService.sendRequest("resume", args)
  },
  async stop(args) {
    cancelSession()
    ;(await phononReady).stop()
    return stopPiper(args)
  }
})

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  return extDispatcher.dispatch(message, sender, res => {
    if (res.error instanceof Error || res.error instanceof DOMException) {
      res.error = {
        name: res.error.name,
        message: res.error.message
      }
    }
    sendResponse(res)
  })
})

function notifyServiceWorker(method, args) {
  chrome.runtime.sendMessage({
    to: "service-worker",
    type: "notification",
    method,
    args
  })
}
