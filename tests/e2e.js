// End-to-end check of the tab marker, in a real Chrome with the extension
// loaded and real speech being synthesized.
//
// Needs a display (Xvfb will do) and network: every run starts from a clean
// browser profile, so the voice is downloaded as on a first install.
// Run where Chrome is installed:
//   NODE_PATH=/root/src/node_modules xvfb-run -a -s "-screen 0 1500x700x24" node tests/e2e.js
// The readings use the voice a new install has (Phonon). To run them all with
// Piper instead, as someone who has chosen it would: PAGEREADER_E2E_VOICE=piper
//
// The extension is loaded from a copy whose manifest may script any page, so
// the test can start a reading without the user's click that the shipped
// manifest (activeTab) waits for.

const http = require("node:http")
const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")
const {execSync} = require("node:child_process")
const puppeteer = require("puppeteer")

const repo = path.join(__dirname, "..")
const work = process.env.PAGEREADER_E2E_DIR || path.join(os.tmpdir(), "pagereader-e2e")
const extDir = path.join(work, "ext")
const SPEAKING = "🔊 "
const LOADING = "⏳ "

let failures = 0
function check(name, ok, detail) {
  if (!ok) failures++
  console.log((ok ? "PASS  " : "FAIL  ") + name + (detail !== undefined ? "   [" + String(detail).slice(0, 160) + "]" : ""))
}
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function waitFor(what, fn, ms = 15000) {
  const t0 = Date.now()
  let last
  while (Date.now() - t0 < ms) {
    try {
      last = await fn()
      if (last) return {ok: true, ms: Date.now() - t0, value: last}
    } catch (err) {
      last = err.message
    }
    await sleep(250)
  }
  return {ok: false, ms: Date.now() - t0, value: last}
}

// ---- a copy of the extension that needs no click
fs.mkdirSync(work, {recursive: true})
fs.rmSync(extDir, {recursive: true, force: true})
fs.cpSync(path.join(repo, "extension"), extDir, {recursive: true})
{
  const file = path.join(extDir, "manifest.json")
  const manifest = JSON.parse(fs.readFileSync(file, "utf8"))
  manifest.host_permissions = ["<all_urls>"]
  manifest.permissions.push("tabs")
  fs.writeFileSync(file, JSON.stringify(manifest, null, 2))
}
// A stamp to prove which build is running.
const build = String(Date.now())
fs.appendFileSync(path.join(extDir, "service-worker.js"), `\nglobalThis.__build = "${build}"\n`)
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "pagereader-profile-"))

// ---- pages to read
const icon = fs.readFileSync(path.join(repo, "extension", "img", "icon.png"))
const article = fs.readFileSync(path.join(__dirname, "fixtures", "article.html"), "utf8")
const sentences = n => Array.from({length: n}, (_, i) =>
  `<p>This is sentence number ${i + 1} of a long page that keeps the reader busy for a good while.</p>`).join("\n")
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
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x")
  if (url.pathname == "/favicon.ico" || url.pathname == "/icon.png") {
    res.writeHead(200, {"content-type": "image/png"})
    return res.end(icon)
  }
  const page = pages[url.pathname]
  if (!page) { res.writeHead(404); return res.end("no") }
  const headers = {"content-type": "text/html; charset=utf-8"}
  if (page.csp) headers["content-security-policy"] = page.csp
  res.writeHead(200, headers)
  res.end(page.html)
})

// a second site, with no icon of its own
const bare = http.createServer((req, res) => {
  if (req.url != "/") { res.writeHead(404); return res.end("no") }
  res.writeHead(200, {"content-type": "text/html; charset=utf-8"})
  res.end(`<!doctype html><title>A site with no icon</title><h1>No icon here</h1>${sentences(300)}`)
})

async function main() {
  await new Promise(r => server.listen(0, "127.0.0.1", r))
  await new Promise(r => bare.listen(0, "127.0.0.1", r))
  const origin = "http://127.0.0.1:" + server.address().port
  const bareOrigin = "http://127.0.0.1:" + bare.address().port
  const browser = await puppeteer.launch({
    headless: false,
    pipe: true,
    enableExtensions: [extDir],
    userDataDir: profile,
    args: ["--no-sandbox", "--window-size=1500,700", "--window-position=0,0"],
  })

  const isWorker = t => t.type() == "service_worker" && t.url().endsWith("/service-worker.js")
  const first = await browser.waitForTarget(isWorker, {timeout: 20000})
  const extOrigin = first.url().replace(/\/service-worker\.js$/, "")
  const running = await (await first.worker()).evaluate(() => globalThis.__build).catch(() => null)
  check("(the test is running this build of the extension)", running == build, running)

  // The service worker sleeps when idle; opening an extension page wakes it.
  async function sw() {
    let target = browser.targets().find(isWorker)
    if (!target) {
      const page = await browser.newPage()
      await page.goto(extOrigin + "/index.html").catch(() => {})
      target = await browser.waitForTarget(isWorker, {timeout: 10000})
      await page.close().catch(() => {})
    }
    const worker = await target.worker()
    // a worker that has just started may not have run its script yet
    for (let i = 0; i < 40 && !(await worker.evaluate(() => typeof readFromTab == "function").catch(() => false)); i++) await sleep(100)
    return worker
  }
  const swEval = async (fn, ...args) => (await sw()).evaluate(fn, ...args)

  // the voice is chosen in the popup; the choice is kept in the extension's localStorage
  const wanted = process.env.PAGEREADER_E2E_VOICE || null
  async function chooseVoice(value) {
    const page = await browser.newPage()
    await page.goto(extOrigin + "/index.html")
    await page.waitForSelector("#voice-select option")
    await page.select("#voice-select", value)
    const kept = await page.evaluate(() => localStorage.getItem("voice"))
    await page.close()
    return kept
  }
  if (wanted) check(`(the readings below use the voice "${wanted}")`, (await chooseVoice(wanted)) == wanted)
  const engine = wanted == "piper" ? "piper" : "phonon"
  const swLog = []
  const listening = new WeakSet()
  setInterval(async () => {
    const target = browser.targets().find(isWorker)
    if (!target || listening.has(target)) return
    listening.add(target)
    const worker = await target.worker().catch(() => null)
    if (worker) worker.on("console", m => swLog.push(m.text().slice(0, 300)))
  }, 200).unref()

  const tabOf = url => swEval(async url => {
    const tab = (await chrome.tabs.query({})).find(t => t.url == url)
    return tab ? {id: tab.id, title: tab.title, icon: tab.favIconUrl || "", status: tab.status, active: tab.active} : null
  }, url)
  const state = () => swEval(async () => (await chrome.offscreen.hasDocument()) ? piperHost.sendRequest("getState", {}) : null)
  const badge = () => swEval(() => chrome.action.getBadgeText({}))
  const read = id => swEval(async id => {
    readFromTab(await chrome.tabs.get(id)).catch(err => console.error("readFromTab", err))
  }, id)
  const stop = () => swEval(() => { stopReading() })
  // what the page is showing as being spoken
  const shown = id => swEval(id => chrome.tabs.sendMessage(id, {to: "pagereader-marker", method: "where"}).then(r => r.spoken, () => null), id)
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

  try {
    // ---- A: a page with a strict security policy
    const a = await open("/article")
    await sleep(1500)                       // let the tab pick up its own icon first
    const before = await tabOf(a.url)
    await read(a.id)
    let r = await waitFor("marked", async () => { const t = await tabOf(a.url); return /^(⏳|🔊) /u.test(t.title) && t })
    check("the tab is marked as soon as reading is asked for", r.ok, `${r.ms} ms: ${r.value && r.value.title}`)
    r = await waitFor("speaking", async () => { const t = await tabOf(a.url); return t.title.startsWith(SPEAKING) && speakingIcon(t.icon) && t }, 180000)
    check("first use: the voice downloads and the very first reading speaks", r.ok, r.ms + " ms")
    check("speaking: speaker before the title", r.ok && r.value.title == SPEAKING + "Tiny Voices Get Big — The Daily Example", r.value && r.value.title)
    check("speaking: speaker icon, on a page whose policy forbids drawn icons", r.ok && speakingIcon(r.value.icon), r.value && r.value.icon)
    let s = await state()
    check("the offscreen document knows which tab is speaking", s && s.tabId == a.id && s.state == "speaking", JSON.stringify(s))
    check(`the voice engine is ${engine}`, s && s.engine == engine, s && s.engine)
    if (engine == "phonon") {
      await sleep(1500)
      s = await state()
      check("sound is being made (seconds of speech, loudest sample)", s && s.heard.seconds > 1 && s.heard.peak > 0.02, s && JSON.stringify(s.heard))
    }
    check("toolbar badge shows a reading is on", (await badge()) == "♪", await badge())

    // ---- the sentence being spoken is shown on the page
    r = await waitFor("highlight", async () => await shown(a.id))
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
    r = await waitFor("popup", () => popup.evaluate(() => !document.getElementById("now").hidden && document.getElementById("now-title").textContent))
    check("popup says what is being read", r.ok && r.value == "Reading: Tiny Voices Get Big — The Daily Example", r.value)
    check("popup: Stop is enabled", await popup.evaluate(() => !document.getElementById("stop-btn").disabled))
    await popup.screenshot({path: path.join(work, "popup.png")})
    await b.page.bringToFront()
    await sleep(300)
    screenshot("tabs-speaking.png")
    await popup.evaluate(() => document.getElementById("show-tab-btn").click())
    r = await waitFor("show tab", async () => (await tabOf(a.url)).active)
    check("popup: Show tab goes to the speaking tab", r.ok)
    await popup.close()

    // ---- B: reading another tab moves the mark
    await read(b.id)
    r = await waitFor("B speaking", async () => { const t = await tabOf(b.url); return t.title.startsWith(SPEAKING) && speakingIcon(t.icon) && t }, 30000)
    check("a second reading marks the new tab", r.ok, r.value && r.value.title)
    r = await waitFor("A cleared", async () => { const t = await tabOf(a.url); return t.title == before.title && t.icon == before.icon && t })
    check("and its highlight is gone", (await shown(a.id)) == "" && !(await a.page.evaluate(() => CSS.highlights.has("pagereader-now"))))
    const one = await waitFor("B highlight", async () => await shown(b.id), 15000)
    const two = await waitFor("B moves on", async () => { const now = await shown(b.id); return now && now != one.value && now }, 20000)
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
    r = await waitFor("C speaking", async () => (await tabOf(c.url)).title == SPEAKING + "Old title", 30000)
    check("third tab marked", r.ok)
    await c.page.evaluate(() => window.rename())
    r = await waitFor("retitle", async () => { const t = await tabOf(c.url); return t.title == SPEAKING + "New title (1)" && speakingIcon(t.icon) && t })
    const cNow = await tabOf(c.url)
    check("the mark survives the page changing its title", cNow.title == SPEAKING + "New title (1)", cNow.title)
    check("and the page adding a new icon", speakingIcon(cNow.icon), cNow.icon)
    r = await waitFor("B cleared", async () => (await tabOf(b.url)).title == "A long page")
    check("the second tab was cleared when the third took over", r.ok, (await tabOf(b.url)).title)

    // ---- stop
    // what a tab shows when the same page does the same without ever being read
    const control = await open("/retitle?control")
    await sleep(1200)
    await control.page.evaluate(() => window.rename())
    await sleep(2500)
    const want = await tabOf(control.url)
    await control.page.close()
    await stop()
    r = await waitFor("stopped", async () => { const t = await tabOf(c.url); return t.title == want.title && t.icon == want.icon && t })
    const cEnd = await tabOf(c.url)
    check("Stop: the tab shows the page's own (new) title", cEnd.title == "New title (1)", cEnd.title)
    check("Stop: and the icon the page would show had it never been read", cEnd.icon == want.icon, `${cEnd.icon} (control ${want.icon})`)
    check("Stop: nothing is being read", (await state()) == null)
    check("Stop: badge cleared", (await badge()) == "", await badge())
    screenshot("tabs-stopped.png")

    // ---- the service worker forgets everything when it is restarted; what is being read must survive that
    await read(b.id)
    r = await waitFor("B again", async () => (await tabOf(b.url)).title.startsWith(SPEAKING), 30000)
    check("reading the second tab again", r.ok)
    // a restarted worker starts with this record unset, and has to ask the offscreen document
    const play = await swEval(() => { reading = undefined; return getReading() })
    check("a service worker that has lost its memory still learns which tab is speaking", play && play.tabId == b.id && play.state == "speaking",
      JSON.stringify(play))

    // ---- closing the speaking tab stops the reading
    await b.page.close()
    r = await waitFor("closed", async () => (await state()) == null, 8000)
    check("closing the speaking tab stops the reading", r.ok, r.ms + " ms")
    check("badge cleared after close", (await badge()) == "", await badge())

    // ---- leaving the page stops the reading
    const e = await open("/long?e")
    await read(e.id)
    r = await waitFor("E speaking", async () => (await tabOf(e.url)).title.startsWith(SPEAKING), 30000)
    check("fifth tab marked", r.ok)
    await e.page.goto(origin + "/other", {waitUntil: "load"})
    r = await waitFor("left", async () => (await state()) == null, 10000)
    check("going to another page stops the reading", r.ok, r.ms + " ms")
    const other = await tabOf(origin + "/other")
    check("the page arrived at carries no mark", other && other.title == "Another page", other && other.title)

    // ---- reloading the page keeps the reading and the mark
    const f = await open("/long?f")
    await read(f.id)
    r = await waitFor("F speaking", async () => (await tabOf(f.url)).title.startsWith(SPEAKING), 30000)
    check("sixth tab marked", r.ok)
    await f.page.reload({waitUntil: "load"})
    r = await waitFor("remarked", async () => { const t = await tabOf(f.url); return t.title == SPEAKING + "A long page" && speakingIcon(t.icon) }, 15000)
    check("a reload of the same page is marked again", r.ok, r.ms + " ms")
    s = await state()
    check("and is still being read", s && s.tabId == f.id && s.state == "speaking", JSON.stringify(s))

    // ---- a short page ends by itself and the mark goes
    const g = await open("/short")
    await sleep(1000)
    await read(g.id)
    r = await waitFor("G speaking", async () => (await tabOf(g.url)).title.startsWith(SPEAKING), 30000)
    check("short page marked", r.ok)
    r = await waitFor("F cleared", async () => (await tabOf(f.url)).title == "A long page")
    check("sixth tab cleared when the short page took over", r.ok)
    r = await waitFor("ended", async () => (await state()) == null && (await tabOf(g.url)).title == "A short page", 40000)
    check("when the speech ends by itself the mark goes", r.ok, r.ms + " ms; title " + (await tabOf(g.url)).title)
    const gEnd = await tabOf(g.url)
    check("and the icon is the page's own again", gEnd.icon == origin + "/icon.png", gEnd.icon)
    check("badge cleared at the end", (await badge()) == "", await badge())

    // ---- the page follows the reading down, unless the reader scrolls away
    const tall = await open("/tall")
    await tall.page.bringToFront()
    await read(tall.id)
    r = await waitFor("followed", async () => (await tall.page.evaluate(() => window.scrollY)) > 300 && (await shown(tall.id)), 40000)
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
    const atTop = await waitFor("scrolled up", async () => (await tall.page.evaluate(() => window.scrollY)) < 50, 5000)
    const marker = await swEval(id => chrome.tabs.sendMessage(id, {to: "pagereader-marker", method: "where"}), tall.id)
    const said = marker.spoken
    r = await waitFor("next sentence", async () => { const now = await shown(tall.id); return now && now != said }, 20000)
    await sleep(1200)
    const stayed = await tall.page.evaluate(() => window.scrollY)
    check("once the reader scrolls away, the page stays where they put it", atTop.ok && r.ok && stayed < 50,
      `was at ${wasAt}, wheel took it to top: ${atTop.ok}, marker following: ${marker.following}, later at ${stayed}`)
    await stop()
    await waitFor("tall stopped", async () => (await state()) == null, 5000)

    // ---- a site with no icon: the speaker must not be left behind
    const n = await browser.newPage()
    await n.goto(bareOrigin + "/", {waitUntil: "load"})
    await sleep(1500)
    const nUrl = bareOrigin + "/"
    const nTab = await tabOf(nUrl)
    check("(the bare site's tab starts with no icon)", !nTab.icon, nTab.icon)
    await read(nTab.id)
    r = await waitFor("N speaking", async () => { const t = await tabOf(nUrl); return t.title.startsWith(SPEAKING) && speakingIcon(t.icon) }, 30000)
    check("a site with no icon still gets the speaker", r.ok)
    await stop()
    r = await waitFor("N cleared", async () => { const t = await tabOf(nUrl); return t.title == "A site with no icon" && !speakingIcon(t.icon) && t }, 8000)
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
      voices: PHONON_VOICES.map(v => v.label),
      chosen: document.getElementById("voice-select").value,
      first: "phonon:" + PHONON_VOICES[0].id,
      piperLoaded: !!document.getElementById("piper-frame").getAttribute("src"),
      piperOpen: document.getElementById("piper").open,
    }))
    check("the popup offers a short list of voices, then other languages",
      menu.options.length == menu.voices.length + 1 && menu.voices.length <= 8 && menu.options.at(-1).startsWith("Other languages") &&
      menu.voices.every((label, i) => label && label == menu.options[i]), menu.options.join(" | "))
    if (engine == "phonon") {
      check("a new install has the first voice chosen", menu.chosen == menu.first, menu.chosen)
      check("the old lists of voices are out of sight and not loaded", !menu.piperOpen && !menu.piperLoaded)
    } else {
      check("with Other languages chosen, the Piper voices are shown", menu.chosen == "piper" && menu.piperOpen && menu.piperLoaded, menu.chosen)
    }
    await pick.screenshot({path: path.join(work, `popup-${engine}.png`)})

    const second = await pick.evaluate(() => "phonon:" + PHONON_VOICES[1].id)
    const secondName = await pick.evaluate(() => PHONON_VOICES[1].label)
    const firstName = await pick.evaluate(() => PHONON_VOICES[0].label)
    await pick.click("#voice-test-btn")
    r = await waitFor("test speaks", async () => { const st = await state(); return st && st.state == "speaking" && st }, 60000)
    check("Test speaks in the chosen voice, on no tab",
      r.ok && r.value.tabId == null && r.value.engine == engine && r.value.voice == (engine == "phonon" ? firstName : null),
      r.value && JSON.stringify({tabId: r.value.tabId, engine: r.value.engine, voice: r.value.voice}))
    r = await waitFor("test bar", () => pick.evaluate(() => !document.getElementById("now").hidden && document.getElementById("show-tab-btn").hidden &&
      document.getElementById("voice-test-btn").textContent == "Stop" && document.getElementById("now-title").textContent))
    check("while it speaks the popup says so and the Test button reads Stop", r.ok && r.value == "Reading: a test of the voice", r.value)
    await pick.select("#voice-select", second)
    r = await waitFor("next voice", async () => { const st = await state(); return st && st.state == "speaking" && st.voice == secondName }, 30000)
    check("picking another voice during a test speaks in that one", r.ok, secondName)
    await pick.click("#voice-test-btn")
    r = await waitFor("test stopped", async () => (await state()) == null, 5000)
    check("clicking the button again stops the test", r.ok, r.ms + " ms")
    r = await waitFor("button back", () => pick.evaluate(() => document.getElementById("voice-test-btn").textContent == "Test" && document.getElementById("now").hidden))
    check("and the button reads Test again", r.ok)
    await pick.select("#voice-select", menu.first)
    const base = await pick.evaluate(() => PHONON_VOICES[0].rate)
    const slide = value => pick.$eval("#tone-range", (el, value) => { el.value = value; el.dispatchEvent(new Event("change", {bubbles: true})) }, String(value))
    await slide(-2)
    r = await waitFor("deeper", async () => { const st = await state(); return st && st.state == "speaking" && st }, 30000)
    check("moving Tone toward deeper plays a test, lower and slower", r.ok && Math.abs(r.value.rate - base / 1.03 / 1.03) < 0.002, r.value && r.value.rate)
    await slide(0)
    r = await waitFor("as listed", async () => { const st = await state(); return st && st.state == "speaking" && Math.abs(st.rate - base) < 0.002 }, 30000)
    check("and back at the middle it is the voice as listed", r.ok, String(base))
    r = await waitFor("test ends", async () => (await state()) == null, 40000)
    check("a test left alone ends by itself", r.ok, r.ms + " ms")

    // ---- the other engine still reads
    const otherVoice = engine == "phonon" ? "piper" : menu.first
    await pick.select("#voice-select", otherVoice)
    if (otherVoice == "piper") {
      r = await waitFor("piper list", () => pick.evaluate(() => document.getElementById("piper").open && !!document.getElementById("piper-frame").getAttribute("src")))
      check("choosing Other languages opens the Piper voices", r.ok)
    }
    await pick.close()
    const k = await open("/short?k")
    await read(k.id)
    r = await waitFor("K speaking", async () => { const st = await state(); return st && st.state == "speaking" && st }, 120000)
    check(`after choosing ${otherVoice}, the next reading uses it`, r.ok && r.value.engine == otherVoice.split(":")[0] && r.value.tabId == k.id, r.value && r.value.engine)
    r = await waitFor("K ended", async () => (await state()) == null && (await tabOf(k.url)).title == "A short page", 40000)
    check("and it ends by itself with the mark gone", r.ok, r.ms + " ms")

    // ---- a page with nothing to read
    const h = await open("/other?h")
    await h.page.evaluate(() => { document.body.innerHTML = "<p>&#128512;</p>" })
    await read(h.id)
    r = await waitFor("error", async () => (await badge()) == "!", 10000)
    check("a page with nothing to read: error badge, no mark left", r.ok && (await tabOf(h.url)).title == "Another page",
      (await tabOf(h.url)).title)
  } catch (err) {
    failures++
    console.log("ERROR " + (err.stack || err.message).split("\n").filter(l => !l.includes("node_modules")).join("\n"))
  } finally {
    if (failures) console.log("\nservice worker log:\n  " + swLog.join("\n  "))
    await browser.close().catch(() => {})
    server.close()
    bare.close()
    fs.rmSync(profile, {recursive: true, force: true})
  }
  console.log(failures ? `\n${failures} FAILED` : "\nall passed")
  process.exit(failures ? 1 : 0)
}

main()
