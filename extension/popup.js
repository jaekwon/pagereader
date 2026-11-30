
const stopBtn = document.getElementById("stop-btn")
const helpModal = document.getElementById("help-modal")
const now = document.getElementById("now")
const nowIcon = document.getElementById("now-icon")
const nowTitle = document.getElementById("now-title")
const showTabBtn = document.getElementById("show-tab-btn")
const errorBox = document.getElementById("error")
const voiceSelect = document.getElementById("voice-select")

function ask(to, method) {
  return chrome.runtime.sendMessage({
    to,
    type: "request",
    id: String(Math.random()),
    method,
    args: {}
  }).then(res => res && res.result)
}

//stop button

stopBtn.addEventListener("click", () => {
  stopBtn.disabled = true
  ask("piper-host", "stop").catch(console.error)
})

//the voice (the list and the choice are in voices.js)

const testBtn = document.getElementById("voice-test-btn")
const piper = document.getElementById("piper")
let testing = false

for (const v of PHONON_VOICES) {
  const option = document.createElement("option")
  option.value = "phonon:" + v.id
  option.textContent = v.label
  voiceSelect.appendChild(option)
}
{
  const option = document.createElement("option")
  option.value = "piper"
  option.textContent = "Other languages\u2026"
  voiceSelect.appendChild(option)
}
voiceSelect.value = chosenVoice().value

voiceSelect.addEventListener("change", () => {
  localStorage.setItem("voice", voiceSelect.value)      //used from the next reading on
  toneRange.disabled = voiceSelect.value == "piper"
  if (voiceSelect.value == "piper") piper.open = true
  else if (testing) test()                               //going through the voices: hear each as it is picked
})

function test() {
  ask("service-worker", "testVoice").catch(console.error)
  setTimeout(refresh, 200)
}

//Tone: deeper and slower, or lighter and quicker; each move of the slider is heard at once
const toneRange = document.getElementById("tone-range")
toneRange.value = chosenTone()
toneRange.disabled = voiceSelect.value == "piper"
toneRange.addEventListener("change", () => {
  localStorage.setItem("tone", toneRange.value)
  test()
})

//Test speaks a line in the chosen voice; while it speaks, the same button stops it
testBtn.addEventListener("click", () => {
  if (testing) ask("piper-host", "stop").catch(console.error)
  else test()
})

//the Piper voices are only loaded when they are asked for
piper.addEventListener("toggle", () => {
  const frame = document.getElementById("piper-frame")
  if (piper.open && !frame.getAttribute("src")) frame.src = "piper/index.html?uionly=true"
})
if (voiceSelect.value == "piper") piper.open = true

//what is being read, and in which tab

let polling = null

function refresh() {
  ask("service-worker", "getPlaybackState").then(async st => {
    if (!st) return
    let lead = st.state == "loading" ? "Getting ready: " : "Reading: "
    if (st.state == "loading") {
      //the first time, the voice itself is being downloaded
      const host = await ask("piper-host", "getState").catch(() => null)
      if (host && host.progress != null) lead = "Downloading the voice, " + Math.round(host.progress * 100) + "%: "
    }
    testing = st.isPlaying && st.tabId == null
    testBtn.textContent = testing ? "Stop" : "Test"
    stopBtn.disabled = !st.isPlaying
    now.hidden = !st.isPlaying
    showTabBtn.hidden = st.tabId == null
    nowIcon.textContent = st.state == "loading" ? "\u23F3" : "\uD83D\uDD0A"
    nowTitle.textContent = lead + (st.title || "a page")
    nowTitle.title = st.title || ""
    errorBox.hidden = !st.error
    errorBox.textContent = st.error || ""
    clearTimeout(polling)
    if (st.state == "loading") polling = setTimeout(refresh, 700)
  }).catch(console.error)
}

refresh()

showTabBtn.addEventListener("click", () => {
  ask("service-worker", "showReadingTab").catch(console.error)
})

//listen for playback state changes

chrome.runtime.onMessage.addListener((message) => {
  if (message.to === "popup" && message.type === "notification") {
    refresh()
  }
})

//help button

document.getElementById("help-btn").addEventListener("click", () => {
  helpModal.style.display = "block"
})
document.getElementById("help-close-btn").addEventListener("click", () => {
  helpModal.style.display = "none"
})
helpModal.addEventListener("click", (e) => {
  if (e.target === e.currentTarget) {
    e.currentTarget.style.display = "none"
  }
})
