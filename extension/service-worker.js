// PageReader's service worker: starts and stops readings, keeps the tab being
// read marked, and offers the voices to the browser's own speech.

importScripts("messages.js", "voices.js")


// ---- the player: the hidden document that makes the speech and plays it (offscreen.js)

let opening = null

function openPlayer() {
  if (!opening) {
    opening = (async () => {
      if (await chrome.offscreen.hasDocument()) return
      await chrome.offscreen.createDocument({
        url: "offscreen.html",
        reasons: ["AUDIO_PLAYBACK", "WORKERS"],
        justification: "Makes speech with a voice model and plays it while you browse"
      })
    })()
    opening.catch(() => { opening = null })
  }
  return opening
}

const player = {
  async ask(method, args) {
    await openPlayer()
    return ask("player", method, args)
  },
  //open, and answering
  async awake() {
    for (let i = 0; i < 100; i++) {
      if (await this.ask("ping").catch(() => false)) return
      await new Promise(r => setTimeout(r, 100))
    }
    throw new Error("PageReader could not start its voice")
  }
}


// ---- what is being read
//
// The player keeps the record of it: {id, tabId, speechId, state, pageUrl,
// pageTitle, hadIcon}. This is a copy, fetched again when this worker restarts.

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
        if (await chrome.offscreen.hasDocument()) r = (await player.ask("getState")) || null
      } catch (err) {}
      readingAsked = null
      if (reading === undefined) reading = r      //unless it was set while we asked
      return reading
    })()
  }
  return readingAsked
}

//Speaks the text. `about` says what it is: {tabId, pageUrl, pageTitle, hadIcon}
//for a page, {speechId} for a request from the browser's own speech.
async function speak(utterance, about, voice) {
  const session = {id: String(Math.random()), tabId: null, pageUrl: null, pageTitle: "", ...about, state: "loading"}
  //known here before the player reports it, so that its first events find it
  reading = session
  showBadge(session)
  await player.ask("speak", {utterance, session, voice})
}

//After a reading failed to start: back to what is true, and say what went wrong.
async function failed(err, tabId) {
  reading = undefined
  const r = await getReading()
  showBadge(r)
  if (tabId != null) setMarker(tabId, r && r.tabId == tabId ? r.state : null)
  showError((err && err.message) || String(err))
}

async function finished(tabId, sessionId) {
  const r = await getReading()
  if (r && r.id == sessionId) {
    reading = null
    showBadge(null)
    setMarker(tabId, null)
  } else if (!r || r.tabId != tabId) {
    setMarker(tabId, null)    //an older reading ended; leave the mark if a new one is on the same tab
  }
  tell("popup", "changed")
}

async function stopReading() {
  //nothing can be speaking if the document that speaks was never opened
  if (await chrome.offscreen.hasDocument()) await player.ask("stop").catch(console.error)
}


// ---- the mark on the tab being read (marker.js): a speaker before its title and for its icon

const BADGE = {loading: "…", speaking: "♪"}

//puts the mark in the page; answers with how the page stands: {state, title, ...}
async function injectMarker(tabId, state, hadIcon) {
  const results = await chrome.scripting.executeScript({target: {tabId}, files: ["messages.js", "locate.js", "marker.js"]})
  //a mark that is new to the page names its highlight, which the page is then given a colour for
  const highlight = results[0] && results[0].result
  if (highlight) {
    await chrome.scripting.insertCSS({target: {tabId}, css: `::highlight(${highlight}) { background-color: rgba(255, 196, 0, 0.45); }`})
  }
  return askTab(tabId, "set", {state, hadIcon})
}

//whether the tab shows an icon of the page's own (not none, and not our speaker)
function hasOwnIcon(tab, previous) {
  const icon = tab.favIconUrl || ""
  if (icon.startsWith("chrome-extension://") && /\/img\/tab-[a-z]+\.png$/.test(icon)) {
    return previous && previous.tabId == tab.id ? previous.hadIcon : false
  }
  return !!icon
}

//marks the tab; answers false if the page being read is no longer in it
function setMarker(tabId, state) {
  if (tabId == null) return Promise.resolve(false)
  return askTab(tabId, "set", {state}).then(() => true, () => false)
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
  tell("popup", "changed")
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


// ---- what the player, the mark and the popup say and ask

//the browser's own speech is told how its request goes
function tellBrowser(speechId, event) {
  if (speechId != null) chrome.ttsEngine.sendTtsEvent(speechId, event)
}

answerAs("service-worker", {
  //from the player
  async onStart({speechId}) {
    reading = undefined       //ask the player: it knows what just started
    const r = await getReading()
    if (r) {
      showBadge(r)
      setMarker(r.tabId, r.state)
    }
    tell("popup", "changed")
    tellBrowser(speechId, {type: "start"})
  },
  onSentence({speechId, tabId, startIndex, endIndex}) {
    if (startIndex != null) {
      tellBrowser(speechId, {type: "sentence", charIndex: startIndex, length: endIndex - startIndex})
      //show on the page what is being said
      if (tabId != null) askTab(tabId, "at", {start: startIndex, end: endIndex}).catch(() => {})
    }
    //a look, every few seconds, at whether the page is still there
    if (Date.now() - lastCheck > 4000) {
      lastCheck = Date.now()
      checkReadingTab()
    }
  },
  onEnd({speechId, tabId, sessionId}) {
    finished(tabId, sessionId)
    tellBrowser(speechId, {type: "end"})
  },
  onError({speechId, tabId, sessionId, error}) {
    finished(tabId, sessionId)
    const message = (error && error.message) || "Speech failed"
    showError(message)
    tellBrowser(speechId, {type: "error", errorMessage: message})
  },
  //stopped, or replaced by another reading
  onCancel({tabId, sessionId}) {
    finished(tabId, sessionId)
  },

  //from the mark in the page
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
  //speaks a line in the chosen voice, so that voices can be compared
  async testVoice() {
    lastError = null
    try {
      await player.awake()
      await speak("This is how I sound when I read a page to you. Not bad for something that lives in a browser tab, is it?",
        {pageTitle: "a test of the voice"})
    } catch (err) {
      await failed(err)
    }
  },
  stop: stopReading,
  async showReadingTab() {
    const r = await getReading()
    if (!r || r.tabId == null) return
    const tab = await chrome.tabs.update(r.tabId, {active: true})
    await chrome.windows.update(tab.windowId, {focused: true})
  }
})


// ---- reading a page: right-click, "Read from here"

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

//the text of the page that is worth hearing (extract.js)
async function extractPage(tabId) {
  await chrome.scripting.executeScript({
    target: {tabId},
    func: opts => { globalThis.__pagereaderOpts = opts },
    args: [{lang: VOICE_LANG}]
  })
  const results = await chrome.scripting.executeScript({target: {tabId}, files: ["textfilter.js", "extract.js"]})
  return results[0]?.result
}

async function readFromTab(tab) {
  const tabId = tab.id
  lastError = null
  const hadIcon = hasOwnIcon(tab, await getReading())
  try {
    //mark the tab at once: the first reading waits for the voice to load
    await noteSelection(tabId)
    const mark = await injectMarker(tabId, "loading", hadIcon)
    const awake = player.awake()        //the player opens while the page is gone through
    awake.catch(() => {})
    const page = await extractPage(tabId)
    console.log("extracted", page && page.text.length, "characters,", page && page.mode)
    if (!page || !page.text) throw new Error("Nothing to read on this page")
    await awake
    await speak(page.text, {tabId, pageUrl: tab.url || null, pageTitle: mark.title, hadIcon})
  } catch (err) {
    await failed(err, tabId)
    throw err
  }
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId == "read-from-here") readFromTab(tab).catch(err => console.error("readFromTab", err))
  if (info.menuItemId == "stop-reading") stopReading()
})


// ---- the browser's own speech (chrome.tts, speechSynthesis): the same voices, for whatever asks

const spokenName = voice => "PageReader " + voice.label

function offerVoices() {
  chrome.ttsEngine.updateVoices(VOICES.map(voice => ({
    voiceName: spokenName(voice),
    lang: VOICE_LANG,
    eventTypes: ["start", "sentence", "end", "error"]
  })))
}

chrome.ttsEngine.onSpeak.addListener(async (utterance, options, sendTtsEvent) => {
  try {
    //Events go out later, from a worker that may have restarted in between, so they need the
    //request's number, which only sendTtsEvent knows: have it show its hand once.
    const speechId = await new Promise(fulfill => {
      const real = chrome.ttsEngine.sendTtsEvent
      chrome.ttsEngine.sendTtsEvent = requestId => {
        chrome.ttsEngine.sendTtsEvent = real
        fulfill(requestId)
      }
      sendTtsEvent({type: "dummy"})
    })
    const voice = VOICES.find(v => spokenName(v) == options.voiceName)
    await player.awake()
    await speak(utterance, {speechId, pageTitle: "for another program"}, voice && voice.id)
  } catch (err) {
    await failed(err)
    sendTtsEvent({type: "error", errorMessage: err.message})
  }
})

for (const what of ["pause", "resume", "stop"]) {
  chrome.ttsEngine["on" + what[0].toUpperCase() + what.slice(1)].addListener(async () => {
    if (await chrome.offscreen.hasDocument()) player.ask(what, {fromBrowser: true}).catch(console.error)
  })
}


// ---- installing, updating, starting

//What earlier versions left on disk and nothing uses now: the model that versions before
//1.3 downloaded (65 MB, in the cache Phonon keeps its downloads in), and the voices of
//versions before 1.2 (Piper's, tens of megabytes each, in the extension's private files).
async function forgetOldDownloads() {
  await caches.delete("phonon-tts-v1")
  const folder = await navigator.storage.getDirectory()
  const names = []
  for await (const name of folder.keys()) names.push(name)
  for (const name of names) await folder.removeEntry(name, {recursive: true})
}

chrome.runtime.onInstalled.addListener(details => {
  offerVoices()
  if (details.reason == "update") forgetOldDownloads().catch(console.error)
  chrome.contextMenus.removeAll(() => {
    for (const [id, title] of [["read-from-here", "Read from here"], ["stop-reading", "Stop reading"]]) {
      chrome.contextMenus.create({id, title, contexts: ["selection", "page"]})
    }
  })
})

chrome.runtime.onStartup.addListener(offerVoices)
