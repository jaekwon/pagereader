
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


//communication with the offscreen document, which holds the voice engines

const piperHost = {
  //the document is open and answering
  async awake() {
    await ensureOffscreen()
    for (let i = 0; i < 100; i++) {
      try {
        if (await this.sendRequest("ping", {})) return
      } catch (err) {}
      await new Promise(r => setTimeout(r, 100))
    }
    throw new Error("PageReader could not start its voice")
  },
  //Piper is ready to speak
  async ready() {
    await ensureOffscreen()
    //on first use this waits for the default voice to download
    for (let i = 0; i < 300; i++) {
      try {
        if (await this.sendRequest("areYouThere", {})) return
      } catch (err) {}
      await new Promise(r => setTimeout(r, 1000))
    }
    throw new Error("The voice is not ready yet (it may still be downloading). Try again in a minute.")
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



//what is being read
//
//The offscreen document plays the speech and outlives this service worker, so
//it keeps the record of what is being read: {id, tabId, speechId, state,
//pageUrl, pageTitle}. This is a copy, fetched again when the worker restarts.

let reading        //undefined = not asked yet, null = nothing
let readingAsked = null
let lastError = null
let lastCheck = 0

function getReading() {
  if (reading !== undefined) return Promise.resolve(reading)
  if (!readingAsked) {
    readingAsked = (async () => {
      let r = null
      try {
        if (await chrome.offscreen.hasDocument()) r = (await piperHost.sendRequest("getState", {})) || null
      } catch (err) {}
      readingAsked = null
      if (reading === undefined) reading = r      //unless it was set while we asked
      return reading
    })()
  }
  return readingAsked
}



//the mark on the tab being read: a speaker before its title and for its icon

const BADGE = {loading: "…", speaking: "♪"}

//how the sentence being spoken is shown on the page (marker.js draws it)
const HIGHLIGHT_CSS = "::highlight(pagereader-now) { background-color: rgba(255, 196, 0, 0.45); }"

async function injectMarker(tabId, state, hadIcon) {
  const results = await chrome.scripting.executeScript({target: {tabId}, files: ["locate.js", "marker.js"]})
  //marker.js answers true when it is new to this page: the page then needs the highlight's colour too
  if (results[0] && results[0].result) await chrome.scripting.insertCSS({target: {tabId}, css: HIGHLIGHT_CSS})
  await chrome.tabs.sendMessage(tabId, {to: "pagereader-marker", method: "set", state, hadIcon})
}

const MARKS = /^(?:\u23F3|\uD83D\uDD0A) /

//whether the tab shows an icon of the page's own (not none, and not our speaker)
function hasOwnIcon(tab, previous) {
  const icon = tab.favIconUrl || ""
  if (icon.startsWith("chrome-extension://") && /\/img\/tab-[a-z]+\.png$/.test(icon)) {
    return previous && previous.tabId == tab.id ? previous.hadIcon : false
  }
  return !!icon
}

//marks the tab; returns false if the page being read is no longer in it
async function setMarker(tabId, state) {
  if (tabId == null) return false
  try {
    await chrome.tabs.sendMessage(tabId, {to: "pagereader-marker", method: "set", state})
    return true
  } catch (err) {
    return false
  }
}

function showBadge(r) {
  chrome.action.setBadgeBackgroundColor({color: "#3B82F6"})
  if (chrome.action.setBadgeTextColor) chrome.action.setBadgeTextColor({color: "#FFFFFF"})
  chrome.action.setBadgeText({text: r ? BADGE[r.state] || "" : ""})
  chrome.action.setTitle({title: r && r.pageTitle ? "PageReader is reading: " + r.pageTitle : "PageReader"})
}

function showError(message) {
  lastError = {message, time: Date.now()}
  chrome.action.setBadgeBackgroundColor({color: "#EF4444"})
  chrome.action.setBadgeText({text: "!"})
  chrome.action.setTitle({title: "PageReader: " + message})
  broadcastToPopup("onError", {message})
}

function sameDocument(a, b) {
  return !!a && !!b && a.split("#")[0] == b.split("#")[0]
}

//Is the page being read still in its tab? Reading stops when the tab is closed
//or goes to another page. A reload of the same page is marked again and read on.
async function checkReadingTab(attempt = 0) {
  const r = await getReading()
  if (!r || r.tabId == null) return
  let tab
  try {
    tab = await chrome.tabs.get(r.tabId)
  } catch (err) {
    return stopReading()
  }
  if (await setMarker(r.tabId, r.state)) return
  //the page is gone from the tab; the address is hidden from us once the tab leaves the site
  if (!sameDocument(tab.url, r.pageUrl)) return stopReading()
  if (tab.status == "loading" && attempt < 12) {
    setTimeout(() => checkReadingTab(attempt + 1), 700)
    return
  }
  //the same page, loaded again: mark it again (if that fails, the next look tries once more)
  injectMarker(r.tabId, r.state, r.hadIcon).catch(() => {})
}

async function stopReading() {
  //nothing can be speaking if the document that speaks was never opened
  if (!(await chrome.offscreen.hasDocument())) return
  return piperHost.sendRequest("stop", {}).catch(console.error)
}



//process messages from piper-host (offscreen document), the tab marker and the popup

importScripts("message-dispatcher.js")

const extDispatcher = makeDispatcher("service-worker", {
  advertiseVoices({voices}) {
    chrome.ttsEngine.updateVoices(voices)
  },
  piperServiceReady() {},
  async onStart({speechId}) {
    reading = undefined       //ask the offscreen document: it knows what just started
    const r = await getReading()
    if (r) {
      showBadge(r)
      setMarker(r.tabId, r.state)
    }
    broadcastToPopup("onStart")
    if (speechId != null) chrome.ttsEngine.sendTtsEvent(speechId, {type: "start"})
  },
  onSentence({speechId, tabId, startIndex, endIndex}) {
    if (speechId != null) chrome.ttsEngine.sendTtsEvent(speechId, {type: "sentence", charIndex: startIndex, length: endIndex-startIndex})
    //show on the page what is being said
    if (tabId != null && startIndex != null) {
      chrome.tabs.sendMessage(tabId, {to: "pagereader-marker", method: "at", start: startIndex, end: endIndex}).catch(() => {})
    }
    //a look, every few seconds, at whether the page is still there
    if (Date.now() - lastCheck > 4000) {
      lastCheck = Date.now()
      checkReadingTab()
    }
  },
  onEnd({speechId, tabId, sessionId}) {
    finished(tabId, sessionId)
    broadcastToPopup("onEnd")
    if (speechId != null) chrome.ttsEngine.sendTtsEvent(speechId, {type: "end"})
  },
  onError({speechId, tabId, sessionId, error}) {
    finished(tabId, sessionId)
    const message = (error && error.message) || "Speech failed"
    showError(message)
    if (speechId != null) chrome.ttsEngine.sendTtsEvent(speechId, {type: "error", errorMessage: message})
  },
  //stopped, or replaced by another reading
  onCancel({tabId, sessionId}) {
    finished(tabId, sessionId)
    broadcastToPopup("onEnd")
  },

  //from the tab marker
  pageHidden(args, sender) {
    if (sender.tab) setTimeout(() => checkReadingTab(), 300)
  },
  async markerState(args, sender) {
    const r = await getReading()
    return r && sender.tab && r.tabId == sender.tab.id ? r.state : null
  },

  //from the popup
  async getPlaybackState() {
    const r = await getReading()
    return {
      isPlaying: !!r,
      state: r ? r.state : null,
      tabId: r ? r.tabId : null,
      title: r ? r.pageTitle : null,
      error: lastError && Date.now() - lastError.time < 60000 ? lastError.message : null
    }
  },
  //speaks a line in the chosen voice, so that voices can be compared from the popup
  async testVoice() {
    lastError = null
    try {
      await piperHost.awake()
      const voice = await piperHost.sendRequest("getVoice", {})
      if (voice.engine == "piper") await piperHost.ready()
      const session = {id: String(Math.random()), tabId: null, state: "loading", pageUrl: null, pageTitle: "a test of the voice"}
      reading = session
      showBadge(session)
      await piperHost.sendRequest("speak", {
        utterance: "This is how I sound when I read a page to you. Not bad for something that lives in a browser tab, is it?",
        session
      })
    } catch (err) {
      reading = undefined
      showBadge(await getReading())
      showError((err && err.message) || String(err))
    }
    return true
  },
  async showReadingTab() {
    const r = await getReading()
    if (!r || r.tabId == null) return false
    const tab = await chrome.tabs.update(r.tabId, {active: true})
    await chrome.windows.update(tab.windowId, {focused: true})
    return true
  }
})

chrome.runtime.onMessage.addListener(extDispatcher.dispatch)

async function finished(tabId, sessionId) {
  const r = await getReading()
  if (r && r.id == sessionId) {
    reading = null
    showBadge(null)
    setMarker(tabId, null)
  } else if (!r || r.tabId != tabId) {
    setMarker(tabId, null)    //an older reading ended; leave the mark if a new one is on the same tab
  }
}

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
  //Phonon speaks English only: whoever had set Piper up for another language keeps Piper
  if (details.reason == "update") {
    piperHost.awake()
      .then(() => piperHost.ready())
      .then(() => piperHost.sendRequest("keepPiperForOtherLanguages", {}))
      .catch(() => {})
  }
  chrome.contextMenus.removeAll(() => {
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
})


//read from selection

//The selection is noted at the click: on first use the voice takes a while to
//arrive, and the selection may be gone by then.
function noteSelection(tabId) {
  return chrome.scripting.executeScript({
    target: {tabId},
    func: () => {
      const sel = window.getSelection()
      globalThis.__pagereaderStart = sel && sel.rangeCount && !sel.isCollapsed ? sel.getRangeAt(0).cloneRange() : null
    }
  })
}

async function extractPage(tabId, lang) {
  await chrome.scripting.executeScript({
    target: {tabId},
    func: opts => { globalThis.__pagereaderOpts = opts },
    args: [{lang}]
  })
  const results = await chrome.scripting.executeScript({
    target: {tabId},
    files: ["textfilter.js", "extract.js"]
  })
  return results[0]?.result
}

async function readFromTab(tab) {
  const tabId = tab.id
  lastError = null
  const hadIcon = hasOwnIcon(tab, await getReading())
  try {
    //mark the tab at once: the first reading waits for the voice to load
    await noteSelection(tabId)
    await injectMarker(tabId, "loading", hadIcon)
    await piperHost.awake()
    const voice = await piperHost.sendRequest("getVoice", {})
    let lang = voice.lang || "en-US"
    if (voice.engine == "piper") {
      await piperHost.ready()
      const voices = await piperHost.sendRequest("getVoices", {})
      if (voices && voices.length) lang = voices[0].lang
    }
    const page = await extractPage(tabId, lang)
    console.log("extracted", page && page.text.length, "characters,", page && page.mode, "for", voice.value)
    if (!page || !page.text) throw new Error("Nothing to read on this page")
    const session = {
      id: String(Math.random()),
      tabId,
      state: "loading",
      pageUrl: tab.url || null,
      pageTitle: (tab.title || page.title || "").replace(MARKS, ""),
      hadIcon
    }
    //known here before the offscreen document reports it, so that its first events find it
    reading = session
    showBadge(session)
    await piperHost.sendRequest("speak", {utterance: page.text, session})
  } catch (err) {
    const r = await getReading()
    if (r && r.tabId == tabId && r.state == "loading") {
      reading = null
      showBadge(null)
    }
    setMarker(tabId, r && r.tabId == tabId && r.state == "speaking" ? "speaking" : null)
    showError((err && err.message) || String(err))
    throw err
  }
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === "read-from-here") {
    try {
      await readFromTab(tab)
    } catch (err) {
      console.error("readFromTab error:", JSON.stringify(err), err)
    }
  }
  if (info.menuItemId === "stop-reading") {
    stopReading()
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
