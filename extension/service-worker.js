
//offscreen document lifecycle

let offscreenPromise = null

async function ensureOffscreen() {
  if (!offscreenPromise) {
    offscreenPromise = (async () => {
      if (!(await chrome.offscreen.hasDocument())) {
        await chrome.offscreen.createDocument({
          url: "offscreen.html",
          reasons: ["AUDIO_PLAYBACK", "WORKERS"],
          justification: "TTS engine with WASM inference and audio playback"
        })
      }
    })()
  }
  return offscreenPromise
}


//piper host communication

const piperHost = {
  async ready() {
    await ensureOffscreen()
    for (let i = 0; i < 120; i++) {
      try {
        if (await this.sendRequest("areYouThere", {})) return
      } catch (err) {}
      await new Promise(r => setTimeout(r, 1000))
    }
    throw new Error("Piper service not ready after 120s")
  },
  async sendRequest(method, args) {
    await ensureOffscreen()
    const {error, result} = await chrome.runtime.sendMessage({
      to: "piper-host",
      type: "request",
      id: String(Math.random()),
      method,
      args
    })
    return error ? Promise.reject(error) : result
  }
}



//process messages from piper-host (offscreen document)

importScripts("message-dispatcher.js")

let isPlaying = false

const extDispatcher = makeDispatcher("service-worker", {
  advertiseVoices({voices}) {
    chrome.ttsEngine.updateVoices(voices)
  },
  piperServiceReady() {},
  onStart({speechId}) {
    isPlaying = true
    broadcastToPopup("onStart")
    if (speechId != null) chrome.ttsEngine.sendTtsEvent(speechId, {type: "start"})
  },
  onSentence({speechId, startIndex, endIndex}) {
    if (speechId != null) chrome.ttsEngine.sendTtsEvent(speechId, {type: "sentence", charIndex: startIndex, length: endIndex-startIndex})
  },
  onEnd({speechId}) {
    isPlaying = false
    broadcastToPopup("onEnd")
    if (speechId != null) chrome.ttsEngine.sendTtsEvent(speechId, {type: "end"})
  },
  onError({speechId, error}) {
    isPlaying = false
    broadcastToPopup("onError")
    if (speechId != null) chrome.ttsEngine.sendTtsEvent(speechId, {type: "error", errorMessage: error.message})
  },
  getPlaybackState() {
    return {isPlaying}
  }
})

chrome.runtime.onMessage.addListener(extDispatcher.dispatch)

function broadcastToPopup(method, args) {
  chrome.runtime.sendMessage({
    to: "popup",
    type: "notification",
    method,
    args
  }).catch(() => {})  //popup may not be open
}



//context menus

chrome.runtime.onInstalled.addListener(details => {
  chrome.contextMenus.create({
    id: "read-from-here",
    title: "Read from here",
    contexts: ["selection", "page"]
  })
  chrome.contextMenus.create({
    id: "stop-reading",
    title: "Stop reading",
    contexts: ["selection", "page"]
  })
})


//read from selection

async function readFromTab(tabId) {
  console.log("readFromTab", tabId)
  await piperHost.ready()
  const results = await chrome.scripting.executeScript({
    target: {tabId},
    files: ["content-script.js"]
  })
  const text = results[0]?.result
  console.log("extracted text length:", text?.length)
  if (text) {
    await piperHost.sendRequest("speak", {utterance: text})
  }
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === "read-from-here") {
    try {
      await readFromTab(tab.id)
    } catch (err) {
      console.error("readFromTab error:", JSON.stringify(err), err)
    }
  }
  if (info.menuItemId === "stop-reading") {
    piperHost.sendRequest("stop").catch(console.error)
  }
})



//ttsEngine commands

chrome.ttsEngine.onSpeak.addListener(async (utterance, options, sendTtsEvent) => {
  try {
    const speechId = await new Promise(fulfill => {
      const tmp = chrome.ttsEngine.sendTtsEvent
      chrome.ttsEngine.sendTtsEvent = function(requestId) {
        chrome.ttsEngine.sendTtsEvent = tmp
        fulfill(requestId)
      }
      sendTtsEvent({type: "dummy"})
    })
    console.debug("speechId", speechId)
    await piperHost.ready()
    await piperHost.sendRequest("speak", {speechId, utterance, ...options})
  }
  catch (err) {
    console.error(err)
    sendTtsEvent({type: "error", errorMessage: err.message})
  }
})

chrome.ttsEngine.onPause.addListener(() => {
  piperHost.sendRequest("pause")
    .catch(console.error)
})

chrome.ttsEngine.onResume.addListener(() => {
  piperHost.sendRequest("resume")
    .catch(console.error)
})

chrome.ttsEngine.onStop.addListener(() => {
  piperHost.sendRequest("stop")
    .catch(console.error)
})
