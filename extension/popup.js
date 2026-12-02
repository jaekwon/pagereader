// PageReader's popup: the voice, its tone, and what is being read.

const $ = id => document.getElementById(id)
const stopBtn = $("stop-btn")
const testBtn = $("voice-test-btn")
const voiceSelect = $("voice-select")
const toneRange = $("tone-range")

let testing = false       //a test of the voice is being spoken
let polling = null


// ---- the voice and its tone (voices.js has the list; the choices are used from the next reading on)

for (const voice of VOICES) voiceSelect.add(new Option(voice.label, voice.id))
voiceSelect.value = voiceFor().id
toneRange.value = chosenTone()

function test() {
  ask("service-worker", "testVoice").catch(console.error)
  setTimeout(refresh, 200)
}

voiceSelect.addEventListener("change", () => {
  localStorage.setItem("voice", voiceSelect.value)
  if (testing) test()               //going through the voices: hear each as it is picked
})

//deeper and slower, or lighter and quicker: each move of the slider is heard at once
toneRange.addEventListener("change", () => {
  localStorage.setItem("tone", toneRange.value)
  test()
})

//Test speaks a line in the chosen voice; while it speaks, the same button stops it
const stop = () => ask("service-worker", "stop").catch(console.error)
testBtn.addEventListener("click", () => testing ? stop() : test())
stopBtn.addEventListener("click", () => {
  stopBtn.disabled = true
  stop()
})


// ---- what is being read, and in which tab

async function refresh() {
  const st = await ask("service-worker", "getPlaybackState").catch(console.error)
  if (!st) return
  const loading = st.state == "loading"
  let lead = loading ? "Getting ready: " : "Reading: "
  if (loading) {
    //the first time, the voice itself is being downloaded
    const player = await ask("player", "getState").catch(() => null)
    if (player && player.progress != null) lead = "Downloading the voice, " + Math.round(player.progress * 100) + "%: "
  }
  testing = st.isPlaying && st.tabId == null
  testBtn.textContent = testing ? "Stop" : "Test"
  stopBtn.disabled = !st.isPlaying
  $("now").hidden = !st.isPlaying
  $("show-tab-btn").hidden = st.tabId == null
  $("now-icon").textContent = loading ? "⏳" : "🔊"
  $("now-title").textContent = lead + (st.title || "a page")
  $("now-title").title = st.title || ""
  $("error").hidden = !st.error
  $("error").textContent = st.error || ""
  clearTimeout(polling)
  if (loading) polling = setTimeout(refresh, 700)
}

answerAs("popup", {changed: refresh})
refresh()

$("show-tab-btn").addEventListener("click", () => ask("service-worker", "showReadingTab").catch(console.error))


// ---- help

const help = on => document.body.classList.toggle("helping", on)
$("help-btn").addEventListener("click", () => help(true))
$("help-close-btn").addEventListener("click", () => help(false))
$("help-modal").addEventListener("click", event => {
  if (event.target === event.currentTarget) help(false)
})
