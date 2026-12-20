// End-to-end check of the reading, the tab marker and the voices, in a real
// Chrome with the extension loaded and real speech being made.
//
// Needs a display (Xvfb will do) and the voice model in extension/model (make model). Every
// run starts from a clean browser profile, cut off from the outside network (see rig.js).
// Run where Chrome is installed:
//   NODE_PATH=/root/src/node_modules xvfb-run -a -s "-screen 0 1500x700x24" node tests/e2e.js
//
// The extension is loaded from a copy whose manifest may script any page, so
// the test can start a reading without the user's click that the shipped
// manifest (activeTab) waits for, and may speak through the browser's own
// speech as another program would.

const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")
const {execSync} = require("node:child_process")
const {extension, sleep, waitFor, sentences, serve, launch} = require("./rig.js")

const work = process.env.PAGEREADER_E2E_DIR || path.join(os.tmpdir(), "pagereader-e2e")
const extDir = path.join(work, "ext")
const SPEAKING = "🔊 "

let failures = 0
function check(name, ok, detail) {
  if (!ok) failures++
  console.log((ok ? "PASS  " : "FAIL  ") + name + (detail !== undefined ? "   [" + String(detail).slice(0, 160) + "]" : ""))
}

// ---- a copy of the extension that needs no click
fs.mkdirSync(work, {recursive: true})
fs.rmSync(extDir, {recursive: true, force: true})
fs.cpSync(extension, extDir, {recursive: true})
{
  const file = path.join(extDir, "manifest.json")
  const manifest = JSON.parse(fs.readFileSync(file, "utf8"))
  manifest.host_permissions = ["<all_urls>"]
  manifest.permissions.push("tabs", "tts")
  fs.writeFileSync(file, JSON.stringify(manifest, null, 2))
}
// A stamp to prove which build is running.
const build = String(Date.now())
fs.appendFileSync(path.join(extDir, "service-worker.js"), `\nglobalThis.__build = "${build}"\n`)

// ---- pages to read
const article = fs.readFileSync(path.join(__dirname, "fixtures", "article.html"), "utf8")
const pages = {
  "/article": {html: article, csp: "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'"},
  "/long": {html: `<!doctype html><title>A long page</title><link rel="icon" href="/icon.png"><h1>A long page</h1>${sentences(300)}`},
  "/retitle": {html: `<!doctype html><title>Old title</title><link rel="icon" href="/icon.png"><h1>A page that renames itself</h1>${sentences(300)}
    <script>
      window.rename = () => {
        document.title = "New title (1)"
        const link = document.createElement("link"); link.rel = "icon"; link.href = "/icon.png?2"
        document.head.appendChild(link)
      }
    </script>`},
  "/tall": {html: `<!doctype html><title>A tall page</title><link rel="icon" href="/icon.png"><h1>A tall page</h1>` +
    Array.from({length: 30}, (_, i) => `<p style="margin-bottom: 700px">This is paragraph number ${i + 1} of a tall page, far below the one before it.</p>`).join("\n")},
  "/short": {html: `<!doctype html><title>A short page</title><link rel="icon" href="/icon.png"><p>Hello there. This page is short.</p>`},
  "/other": {html: `<!doctype html><title>Another page</title><p>Somewhere else entirely.</p>`},
}
// a second site, with no icon of its own
const barePages = {"/": {html: `<!doctype html><title>A site with no icon</title><h1>No icon here</h1>${sentences(300)}`}}

async function main() {
  const origin = await serve(pages)
  const bareOrigin = await serve(barePages, {withIcon: false})
  const chrome_ = await launch(extDir)
  const {browser, inWorker} = chrome_
  const extOrigin = chrome_.origin
  const swLog = chrome_.log()

  const running = await inWorker(() => globalThis.__build).catch(() => null)
  check("(the test is running this build of the extension)", running == build, running)

  const tabOf = url => inWorker(async url => {
    const tab = (await chrome.tabs.query({})).find(t => t.url == url)
    return tab ? {id: tab.id, title: tab.title, icon: tab.favIconUrl || "", status: tab.status, active: tab.active} : null
  }, url)
  // what the player says is being spoken
  const state = () => inWorker(async () => (await chrome.offscreen.hasDocument()) ? player.ask("getState") : null)
  const badge = () => inWorker(() => chrome.action.getBadgeText({}))
  const read = id => inWorker(async id => {
    readFromTab(await chrome.tabs.get(id)).catch(err => console.error("readFromTab", err))
  }, id)
  const stop = () => inWorker(() => { stopReading() })
  // how the mark in a page stands: {state, spoken, following, title}
  const mark = id => inWorker(id => askTab(id, "where").catch(() => null), id)
  const shown = async id => { const m = await mark(id); return m && m.spoken }
  const screenshot = name => {
    try {
      execSync(`ffmpeg -loglevel error -y -f x11grab -video_size 1500x150 -i ${process.env.DISPLAY}+0,0 -frames:v 1 ${path.join(work, name)}`)
    } catch (err) {
      console.log("      (no screenshot: " + err.message.split("\n")[0] + ")")
    }
  }
  async function open(pathname) {
    const page = await browser.newPage()
    await page.goto(origin + pathname, {waitUntil: "load"})
    const tab = await tabOf(origin + pathname)
    return {page, id: tab.id, url: origin + pathname}
  }
  const speakingIcon = icon => /^chrome-extension:\/\/[^/]+\/img\/tab-speaking\.png$/.test(icon)
  const speaking = url => async () => { const t = await tabOf(url); return t.title.startsWith(SPEAKING) && speakingIcon(t.icon) && t }

  try {
    // ---- A: a page with a strict security policy
    const a = await open("/article")
    await sleep(1500)                       // let the tab pick up its own icon first
    const before = await tabOf(a.url)
    await read(a.id)
    let r = await waitFor(async () => { const t = await tabOf(a.url); return /^(⏳|🔊) /u.test(t.title) && t })
    check("the tab is marked as soon as reading is asked for", r.ok, `${r.ms} ms: ${r.value && r.value.title}`)
    r = await waitFor(speaking(a.url), 180000)
    check("first use: the very first reading speaks, with the outside network shut off", r.ok, r.ms + " ms")
    const probe = await open("/other?outside")
    const outside = await probe.page.evaluate(() => fetch("https://huggingface.co/", {mode: "no-cors"}).then(() => "reached", () => "shut off"))
    await probe.page.close()
    check("(the test browser cannot reach the outside network)", outside == "shut off", outside)
    check("speaking: speaker before the title", r.ok && r.value.title == SPEAKING + "Tiny Voices Get Big — The Daily Example", r.value && r.value.title)
    check("speaking: speaker icon, on a page whose policy forbids drawn icons", r.ok && speakingIcon(r.value.icon), r.value && r.value.icon)
    let s = await state()
    check("the player knows which tab is speaking", s && s.tabId == a.id && s.state == "speaking", JSON.stringify(s))
    const names = await inWorker(() => VOICES.map(v => v.label))
    check("in the first voice of the list", s && s.voice == names[0], s && s.voice)
    await sleep(1500)
    s = await state()
    check("sound is being made (seconds of speech, loudest sample)", s && s.heard.seconds > 1 && s.heard.peak > 0.02, s && JSON.stringify(s.heard))
    check("toolbar badge shows a reading is on", (await badge()) == "♪", await badge())

    // ---- the sentence being spoken is shown on the page
    r = await waitFor(() => shown(a.id))
    check("the sentence being spoken is highlighted on the page", r.ok && /Tiny Voices Get Big|By Ada Example|Small speech models|That was not true|The change came/.test(r.value), r.value)
    const paint = await a.page.evaluate(() => ({
      registered: CSS.highlights.has("pagereader-now"),
      colour: getComputedStyle(document.querySelector("h1"), "::highlight(pagereader-now)").backgroundColor,
    }))
    check("with the highlight's colour, on a page with a strict policy", paint.registered && paint.colour == "rgba(255, 196, 0, 0.45)", JSON.stringify(paint))
    await a.page.bringToFront()
    await a.page.screenshot({path: path.join(work, "highlight.png")})

    // ---- the popup names the tab and can go to it
    const b = await open("/long")
    const popup = await browser.newPage()
    await popup.setViewport({width: 400, height: 500})
    await popup.goto(extOrigin + "/index.html")
    r = await waitFor(() => popup.evaluate(() => !document.getElementById("now").hidden && document.getElementById("now-title").textContent))
    check("popup says what is being read", r.ok && r.value == "Reading: Tiny Voices Get Big — The Daily Example", r.value)
    check("popup: Stop is enabled", await popup.evaluate(() => !document.getElementById("stop-btn").disabled))
    await popup.screenshot({path: path.join(work, "popup.png")})
    await b.page.bringToFront()
    await sleep(300)
    screenshot("tabs-speaking.png")
    await popup.evaluate(() => document.getElementById("show-tab-btn").click())
    r = await waitFor(async () => (await tabOf(a.url)).active)
    check("popup: Show tab goes to the speaking tab", r.ok)
    await popup.close()

    // ---- B: reading another tab moves the mark
    await read(b.id)
    r = await waitFor(speaking(b.url), 30000)
    check("a second reading marks the new tab", r.ok, r.value && r.value.title)
    r = await waitFor(async () => { const t = await tabOf(a.url); return t.title == before.title && t.icon == before.icon && t })
    check("and its highlight is gone", (await shown(a.id)) == "" && !(await a.page.evaluate(() => CSS.highlights.has("pagereader-now"))))
    const one = await waitFor(() => shown(b.id), 15000)
    const two = await waitFor(async () => { const now = await shown(b.id); return now && now != one.value && now }, 20000)
    check("the highlight moves on with the reading", one.ok && two.ok && /sentence number \d+ of a long page/.test(two.value), `${one.value} -> ${two.value}`)
    const aNow = await tabOf(a.url)
    check("and the first tab gets its own title back", aNow.title == before.title, aNow.title)
    check("and its own icon back", aNow.icon == before.icon, `${aNow.icon} (was ${before.icon})`)
    s = await state()
    check("only the new tab is being read", s && s.tabId == b.id, JSON.stringify(s))

    // ---- C: the page renames itself and swaps its icon while being read
    const c = await open("/retitle")
    await sleep(1200)
    await read(c.id)
    r = await waitFor(async () => (await tabOf(c.url)).title == SPEAKING + "Old title", 30000)
    check("third tab marked", r.ok)
    await c.page.evaluate(() => window.rename())
    r = await waitFor(async () => { const t = await tabOf(c.url); return t.title == SPEAKING + "New title (1)" && speakingIcon(t.icon) && t })
    const cNow = await tabOf(c.url)
    check("the mark survives the page changing its title", cNow.title == SPEAKING + "New title (1)", cNow.title)
    check("and the page adding a new icon", speakingIcon(cNow.icon), cNow.icon)
    r = await waitFor(async () => (await tabOf(b.url)).title == "A long page")
    check("the second tab was cleared when the third took over", r.ok, (await tabOf(b.url)).title)

    // ---- reading the tab that is already being read starts over, under the page's own name
    const earlier = (await state()).id
    await read(c.id)
    r = await waitFor(async () => { const st = await state(); return st && st.id != earlier && st.state == "speaking" && st }, 30000)
    check("a tab read again keeps its own title in the record, without the speaker",
      r.ok && r.value.tabId == c.id && r.value.pageTitle == "New title (1)", r.value && r.value.pageTitle)

    // ---- stop
    // what a tab shows when the same page does the same without ever being read
    const control = await open("/retitle?control")
    await sleep(1200)
    await control.page.evaluate(() => window.rename())
    await sleep(2500)
    const want = await tabOf(control.url)
    await control.page.close()
    await stop()
    r = await waitFor(async () => { const t = await tabOf(c.url); return t.title == want.title && t.icon == want.icon && t })
    const cEnd = await tabOf(c.url)
    check("Stop: the tab shows the page's own (new) title", cEnd.title == "New title (1)", cEnd.title)
    check("Stop: and the icon the page would show had it never been read", cEnd.icon == want.icon, `${cEnd.icon} (control ${want.icon})`)
    check("Stop: nothing is being read", (await state()) == null)
    check("Stop: badge cleared", (await badge()) == "", await badge())
    screenshot("tabs-stopped.png")

    // ---- the service worker forgets everything when it is restarted; what is being read must survive that
    await read(b.id)
    r = await waitFor(async () => (await tabOf(b.url)).title.startsWith(SPEAKING), 30000)
    check("reading the second tab again", r.ok)
    // a restarted worker starts with this record unset, and has to ask the player
    const play = await inWorker(() => { reading = undefined; return getReading() })
    check("a service worker that has lost its memory still learns which tab is speaking", play && play.tabId == b.id && play.state == "speaking",
      JSON.stringify(play))

    // ---- closing the speaking tab stops the reading
    await b.page.close()
    r = await waitFor(async () => (await state()) == null, 8000)
    check("closing the speaking tab stops the reading", r.ok, r.ms + " ms")
    check("badge cleared after close", (await badge()) == "", await badge())

    // ---- leaving the page stops the reading
    const e = await open("/long?e")
    await read(e.id)
    r = await waitFor(async () => (await tabOf(e.url)).title.startsWith(SPEAKING), 30000)
    check("fifth tab marked", r.ok)
    await e.page.goto(origin + "/other", {waitUntil: "load"})
    r = await waitFor(async () => (await state()) == null, 10000)
    check("going to another page stops the reading", r.ok, r.ms + " ms")
    const other = await tabOf(origin + "/other")
    check("the page arrived at carries no mark", other && other.title == "Another page", other && other.title)

    // ---- reloading the page keeps the reading and the mark
    const f = await open("/long?f")
    await read(f.id)
    r = await waitFor(async () => (await tabOf(f.url)).title.startsWith(SPEAKING), 30000)
    check("sixth tab marked", r.ok)
    await f.page.reload({waitUntil: "load"})
    r = await waitFor(async () => { const t = await tabOf(f.url); return t.title == SPEAKING + "A long page" && speakingIcon(t.icon) }, 15000)
    check("a reload of the same page is marked again", r.ok, r.ms + " ms")
    s = await state()
    check("and is still being read", s && s.tabId == f.id && s.state == "speaking", JSON.stringify(s))

    // ---- a short page ends by itself and the mark goes
    const g = await open("/short")
    await sleep(1000)
    await read(g.id)
    r = await waitFor(async () => (await tabOf(g.url)).title.startsWith(SPEAKING), 30000)
    check("short page marked", r.ok)
    r = await waitFor(async () => (await tabOf(f.url)).title == "A long page")
    check("sixth tab cleared when the short page took over", r.ok)
    r = await waitFor(async () => (await state()) == null && (await tabOf(g.url)).title == "A short page", 40000)
    check("when the speech ends by itself the mark goes", r.ok, r.ms + " ms; title " + (await tabOf(g.url)).title)
    const gEnd = await tabOf(g.url)
    check("and the icon is the page's own again", gEnd.icon == origin + "/icon.png", gEnd.icon)
    check("badge cleared at the end", (await badge()) == "", await badge())

    // ---- the page follows the reading down, unless the reader scrolls away
    const tall = await open("/tall")
    await tall.page.bringToFront()
    await read(tall.id)
    r = await waitFor(async () => (await tall.page.evaluate(() => window.scrollY)) > 300 && (await shown(tall.id)), 40000)
    check("the page scrolls to keep the sentence being read in view", r.ok, r.value)
    const inView = await tall.page.evaluate(() => {
      const mark = [...CSS.highlights.get("pagereader-now")][0].getBoundingClientRect()
      return mark.top >= 0 && mark.bottom <= innerHeight
    })
    check("and the highlighted sentence is on screen", inView)
    await sleep(1500)                      // let the page finish gliding to the sentence
    const wasAt = await tall.page.evaluate(() => window.scrollY)
    await tall.page.mouse.move(400, 300)
    await tall.page.mouse.wheel({deltaY: -5000})
    const atTop = await waitFor(async () => (await tall.page.evaluate(() => window.scrollY)) < 50, 5000)
    const marker = await mark(tall.id)
    r = await waitFor(async () => { const now = await shown(tall.id); return now && now != marker.spoken }, 20000)
    await sleep(1200)
    const stayed = await tall.page.evaluate(() => window.scrollY)
    check("once the reader scrolls away, the page stays where they put it", atTop.ok && r.ok && stayed < 50,
      `was at ${wasAt}, wheel took it to top: ${atTop.ok}, marker following: ${marker.following}, later at ${stayed}`)
    await stop()
    await waitFor(async () => (await state()) == null, 5000)

    // ---- a site with no icon: the speaker must not be left behind
    const n = await browser.newPage()
    await n.goto(bareOrigin + "/", {waitUntil: "load"})
    await sleep(1500)
    const nUrl = bareOrigin + "/"
    const nTab = await tabOf(nUrl)
    check("(the bare site's tab starts with no icon)", !nTab.icon, nTab.icon)
    await read(nTab.id)
    r = await waitFor(speaking(nUrl), 30000)
    check("a site with no icon still gets the speaker", r.ok)
    await stop()
    r = await waitFor(async () => { const t = await tabOf(nUrl); return t.title == "A site with no icon" && !speakingIcon(t.icon) && t }, 8000)
    const nEnd = await tabOf(nUrl)
    check("and loses it when the reading stops", r.ok && /\/img\/tab-plain\.png$/.test(nEnd.icon), nEnd.title + " | " + nEnd.icon)
    screenshot("tabs-end.png")

    // ---- the popup's voice picker and its Test button
    const pick = await browser.newPage()
    await pick.setViewport({width: 400, height: 600})
    await pick.goto(extOrigin + "/index.html")
    await pick.waitForSelector("#voice-select option")
    const menu = await pick.evaluate(() => ({
      options: [...document.querySelectorAll("#voice-select option")].map(o => o.textContent),
      chosen: document.getElementById("voice-select").value,
      ids: VOICES.map(v => v.id),
      rate: VOICES[0].rate,
    }))
    check("the popup offers the short list of voices and nothing else",
      menu.options.length >= 2 && menu.options.length <= 8 && menu.options.join("|") == names.join("|"), menu.options.join(" | "))
    check("a new install has the first voice chosen", menu.chosen == menu.ids[0], menu.chosen)
    await pick.screenshot({path: path.join(work, "popup-voices.png")})
    await pick.click("#help-btn")
    const help = await pick.evaluate(() => {
      const box = document.querySelector("#help-modal .help-content").getBoundingClientRect()
      return {shown: getComputedStyle(document.getElementById("help-modal")).display == "block", height: Math.round(box.height)}
    })
    check("Help opens with room to be read", help.shown && help.height > 400, JSON.stringify(help))
    await pick.screenshot({path: path.join(work, "popup-help.png")})
    await pick.click("#help-close-btn")
    check("and closes", await pick.evaluate(() => getComputedStyle(document.getElementById("help-modal")).display == "none"))

    await pick.click("#voice-test-btn")
    r = await waitFor(async () => { const st = await state(); return st && st.state == "speaking" && st }, 60000)
    check("Test speaks in the chosen voice, on no tab", r.ok && r.value.tabId == null && r.value.voice == names[0],
      r.value && JSON.stringify({tabId: r.value.tabId, voice: r.value.voice}))
    r = await waitFor(() => pick.evaluate(() => !document.getElementById("now").hidden && document.getElementById("show-tab-btn").hidden &&
      document.getElementById("voice-test-btn").textContent == "Stop" && document.getElementById("now-title").textContent))
    check("while it speaks the popup says so and the Test button reads Stop", r.ok && r.value == "Reading: a test of the voice", r.value)
    await pick.select("#voice-select", menu.ids[1])
    r = await waitFor(async () => { const st = await state(); return st && st.state == "speaking" && st.voice == names[1] }, 30000)
    check("picking another voice during a test speaks in that one", r.ok, names[1])
    await pick.click("#voice-test-btn")
    r = await waitFor(async () => (await state()) == null, 5000)
    check("clicking the button again stops the test", r.ok, r.ms + " ms")
    r = await waitFor(() => pick.evaluate(() => document.getElementById("voice-test-btn").textContent == "Test" && document.getElementById("now").hidden))
    check("and the button reads Test again", r.ok)
    await pick.select("#voice-select", menu.ids[0])
    const slide = value => pick.$eval("#tone-range", (el, value) => { el.value = value; el.dispatchEvent(new Event("change", {bubbles: true})) }, String(value))
    await slide(-2)
    r = await waitFor(async () => { const st = await state(); return st && st.state == "speaking" && st }, 30000)
    check("moving Tone toward deeper plays a test, lower and slower", r.ok && Math.abs(r.value.rate - menu.rate / 1.03 / 1.03) < 0.002, r.value && r.value.rate)
    await slide(0)
    r = await waitFor(async () => { const st = await state(); return st && st.state == "speaking" && Math.abs(st.rate - menu.rate) < 0.002 }, 30000)
    check("and back at the middle it is the voice as listed", r.ok, String(menu.rate))
    r = await waitFor(async () => (await state()) == null, 40000)
    check("a test left alone ends by itself", r.ok, r.ms + " ms")

    // ---- the voice chosen is the voice of the next reading
    await pick.select("#voice-select", menu.ids[2])
    await pick.close()
    const k = await open("/short?k")
    await read(k.id)
    r = await waitFor(async () => { const st = await state(); return st && st.state == "speaking" && st }, 60000)
    check("after choosing another voice, the next reading uses it", r.ok && r.value.voice == names[2] && r.value.tabId == k.id, r.value && r.value.voice)
    r = await waitFor(async () => (await state()) == null && (await tabOf(k.url)).title == "A short page", 40000)
    check("and it ends by itself with the mark gone", r.ok, r.ms + " ms")

    // ---- the browser's own speech is offered the same voices, and speaks with them
    const offered = await inWorker(() => new Promise(resolve =>
      chrome.tts.getVoices(all => resolve(all.filter(v => v.extensionId == chrome.runtime.id).map(v => v.voiceName)))))
    check("the browser's own speech is offered the same voices", offered.join("|") == names.map(n => "PageReader " + n).join("|"), offered.join(" | "))
    const long = await open("/long?tts")
    await read(long.id)
    r = await waitFor(speaking(long.url), 30000)
    await inWorker(() => new Promise(resolve => {
      chrome.tts.stop()
      setTimeout(resolve, 1500)
    }))
    s = await state()
    check("a stop from the browser's speech does not stop the reading of a page", r.ok && s && s.tabId == long.id && s.state == "speaking", JSON.stringify(s))
    const spoken = inWorker(name => new Promise(resolve => {
      const seen = []
      const done = () => resolve(seen)
      chrome.tts.speak("Hello from another program. This is the second sentence of what it has to say.", {
        voiceName: name,
        onEvent(event) {
          seen.push(event.type)
          if (["end", "error", "interrupted", "cancelled"].includes(event.type)) done()
        },
      })
      setTimeout(done, 60000)
    }), "PageReader " + names[4])
    r = await waitFor(async () => { const st = await state(); return st && st.speechId != null && st.state == "speaking" && st }, 30000)
    check("another program's words are spoken in the voice it names", r.ok && r.value.voice == names[4] && r.value.tabId == null, r.value && r.value.voice)
    r = await waitFor(async () => (await tabOf(long.url)).title == "A long page")
    check("in place of the page that was being read, whose mark goes", r.ok)
    const events = await spoken
    check("and the program is told when they start and end", events[0] == "start" && events.at(-1) == "end" && events.includes("sentence"), events.join(" "))
    check("after which nothing is being read", (await state()) == null && (await badge()) == "", await badge())

    // ---- nothing was downloaded, and nothing may be
    const kept = await inWorker(() => caches.keys())
    check("after all that reading, no download is kept: the model was read from the extension itself", kept.length == 0, kept.join(" "))
    const door = await browser.newPage()
    await door.goto(extOrigin + "/index.html")
    const policy = await door.evaluate(() => new Promise(resolve => {
      document.addEventListener("securitypolicyviolation", event => resolve(event.violatedDirective), {once: true})
      fetch("https://huggingface.co/").catch(() => {})
      setTimeout(() => resolve("no violation"), 3000)
    }))
    await door.close()
    check("the extension's own pages are forbidden to connect anywhere", policy.startsWith("connect-src"), policy)

    // ---- an update from a version that kept voices, or a downloaded model, on disk
    const swept = await inWorker(async () => {
      const root = await navigator.storage.getDirectory()
      const old = await root.getDirectoryHandle("1.0.0", {create: true})
      const file = await (await old.getFileHandle("en_US-joe-medium.onnx", {create: true})).createWritable()
      await file.write("not really a voice")
      await file.close()
      const cache = await caches.open("phonon-tts-v1")
      await cache.put("https://huggingface.co/model.q8.gguf", new Response("not really a model"))
      await forgetOldDownloads()
      const left = []
      for await (const name of root.keys()) left.push(name)
      return {left, caches: await caches.keys()}
    })
    check("an update clears away what earlier versions downloaded", swept.left.length == 0 && swept.caches.length == 0, JSON.stringify(swept))

    // ---- a page with nothing to read
    const h = await open("/other?h")
    await h.page.evaluate(() => { document.body.innerHTML = "<p>&#128512;</p>" })
    await read(h.id)
    r = await waitFor(async () => (await badge()) == "!", 10000)
    check("a page with nothing to read: error badge, no mark left", r.ok && (await tabOf(h.url)).title == "Another page",
      (await tabOf(h.url)).title)
  } catch (err) {
    failures++
    console.log("ERROR " + (err.stack || err.message).split("\n").filter(l => !l.includes("node_modules")).join("\n"))
  } finally {
    if (failures) console.log("\nservice worker log:\n  " + swLog.join("\n  "))
    await chrome_.close()
  }
  console.log(failures ? `\n${failures} FAILED` : "\nall passed")
  process.exit(failures ? 1 : 0)
}

main()
