
const piperHost = {
  serviceReadyTopic: {
    callbacks: [],
    publish() {
      for (const callback of this.callbacks) callback()
      this.callbacks = []
    },
    subscribeOnce(callback) {
      this.callbacks.push(callback)
    }
  },
  async ready() {
    let serviceReady = false
    try {
      serviceReady = await this.sendRequest("areYouThere", {})
    }
    catch (err) {}
    if (!serviceReady) {
      await new Promise(f => this.serviceReadyTopic.subscribeOnce(f))
    }
  },
  async sendRequest(method, args) {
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



//process messages from piper-host

importScripts("message-dispatcher.js")

const extDispatcher = makeDispatcher("service-worker", {
  piperServiceReady() {
    piperHost.serviceReadyTopic.publish()
  },
  onStart({speechId}) {
    chrome.ttsEngine.sendTtsEvent(speechId, {type: "start"})
  },
  onSentence({speechId, startIndex, endIndex}) {
    chrome.ttsEngine.sendTtsEvent(speechId, {type: "sentence", charIndex: startIndex, length: endIndex-startIndex})
  },
  onEnd({speechId}) {
    chrome.ttsEngine.sendTtsEvent(speechId, {type: "end"})
  },
  onError({speechId, error}) {
    chrome.ttsEngine.sendTtsEvent(speechId, {type: "error", errorMessage: error.message})
  }
})

chrome.runtime.onMessage.addListener(extDispatcher.dispatch)



//extension button action - open side panel

chrome.action.onClicked.addListener(async (tab) => {
  await chrome.sidePanel.open({tabId: tab.id})
})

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
      await chrome.sidePanel.open({tabId: tab.id})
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
