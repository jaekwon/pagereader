// A development helper, not shipped to the store.
//
// dev/reload.html         reloads the unpacked extension from its folder, as the
//                         reload arrow on its card does. It waits while a page is
//                         being read, so a reading is never cut off.
// dev/reload.html?status  reloads nothing: it says in the tab's title which build
//                         is running, so that a script outside the browser can tell.

// an answer, or nothing if none comes soon
const soon = (to, method) => Promise.race([ask(to, method).catch(() => undefined), new Promise(r => setTimeout(r, 1500))])

function say(title, text) {
  document.title = title
  document.getElementById("say").textContent = text
}

async function status() {
  const version = chrome.runtime.getManifest().version
  const worker = await soon("service-worker", "getPlaybackState")
  const voice = await soon("player", "getVoice")
  const text = !worker ? "the extension does not answer"
    : "version " + version + " is running; " + (voice ? "voice " + voice.id : "no voice loaded yet")
  say("PageReader status: " + text, text)
}

async function reload() {
  for (let i = 0; i < 1800; i++) {
    const state = await soon("service-worker", "getPlaybackState")
    if (!state || !state.isPlaying) break
    say("PageReader: waiting for the reading to end", "PageReader is reading. It will reload when the reading ends or is stopped.")
    await new Promise(r => setTimeout(r, 1000))
  }
  chrome.runtime.reload()       // closes this tab with the rest of the extension's pages
}

if (location.search == "?status") status()
else reload()
