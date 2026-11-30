// A development helper, not shipped to the store.
//
// dev/reload.html         reloads the unpacked extension from its folder, as the
//                         reload arrow on its card does. It waits while a page is
//                         being read, so a reading is never cut off.
// dev/reload.html?status  reloads nothing: it says in the tab's title which build
//                         is running, so that a script outside the browser can tell.

function ask(to, method) {
  const answer = chrome.runtime.sendMessage({to, type: "request", id: String(Math.random()), method, args: {}})
    .then(res => res && res.result, () => undefined)
  return Promise.race([answer, new Promise(r => setTimeout(r, 1500))])
}

async function status() {
  const say = text => {
    document.title = "PageReader status: " + text
    document.getElementById("say").textContent = text
  }
  const voice = await ask("piper-host", "getVoice")
  if (voice) return say("the build with Phonon is running; voice " + voice.value)
  if (await ask("piper-host", "areYouThere")) return say("an older build is still running")
  const worker = await ask("service-worker", "getPlaybackState")
  say(worker ? "reloaded; no voice loaded yet" : "the extension does not answer")
}

async function reload() {
  for (let i = 0; i < 1800; i++) {
    const state = await ask("service-worker", "getPlaybackState")
    if (!state || !state.isPlaying) break
    document.title = "PageReader: waiting for the reading to end"
    document.getElementById("say").textContent = "PageReader is reading. It will reload when the reading ends or is stopped."
    await new Promise(r => setTimeout(r, 1000))
  }
  chrome.runtime.reload()       // closes this tab with the rest of the extension's pages
}

if (location.search == "?status") status()
else reload()
