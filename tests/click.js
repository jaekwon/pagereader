// The extension exactly as it ships (it may touch a page only after the
// user's click), driven by a real right-click: PageReader > Read from here.
//
// Needs a display, xdotool and network (a clean profile downloads the voice):
//   NODE_PATH=/root/src/node_modules xvfb-run -a -s "-screen 0 1500x700x24" node tests/click.js

const http = require("node:http")
const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")
const {execSync} = require("node:child_process")
const puppeteer = require("puppeteer")

const ext = path.join(__dirname, "..", "extension")
const sleep = ms => new Promise(r => setTimeout(r, ms))
const xdo = cmd => execSync("xdotool " + cmd, {stdio: "pipe"})

const icon = fs.readFileSync(path.join(ext, "img", "icon.png"))
const body = Array.from({length: 200}, (_, i) =>
  `<p>This is sentence number ${i + 1} of a long page that keeps the reader busy for a good while.</p>`).join("")
const server = http.createServer((req, res) => {
  if (req.url == "/favicon.ico") { res.writeHead(200, {"content-type": "image/png"}); return res.end(icon) }
  res.writeHead(200, {"content-type": "text/html"})
  res.end(`<!doctype html><title>A real click</title><h1>A real click</h1>${body}`)
})

server.listen(0, "127.0.0.1", async () => {
  const url = `http://127.0.0.1:${server.address().port}/`
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "pagereader-click-"))
  const browser = await puppeteer.launch({headless: false, pipe: true, enableExtensions: [ext], userDataDir: profile,
    args: ["--no-sandbox", "--window-size=1500,700", "--window-position=0,0"]})
  let ok = false
  try {
    const isWorker = t => t.type() == "service_worker" && t.url().endsWith("/service-worker.js")
    const first = await browser.waitForTarget(isWorker, {timeout: 20000})
    const manifest = await (await first.worker()).evaluate(() => chrome.runtime.getManifest())
    if (manifest.host_permissions && manifest.host_permissions.length) throw new Error("this test is for the shipped manifest")

    const page = (await browser.pages())[0]
    await page.goto(url, {waitUntil: "load"})
    await page.bringToFront()
    await sleep(1500)
    xdo("mousemove 600 400 click 1")
    await sleep(300)
    xdo("mousemove 600 400 click 3")          // the page's context menu
    await sleep(900)
    // from the foot of the menu: Inspect, View page source, PageReader; then into its submenu, first item
    for (const key of ["Up", "Up", "Up", "Right", "Return"]) {
      xdo("key " + key)
      await sleep(350)
    }

    for (let i = 0; i < 80 && !ok; i++) {
      await sleep(1500)
      const target = browser.targets().find(isWorker)
      if (!target) continue
      const seen = await (await target.worker()).evaluate(async () => {
        const state = (await chrome.offscreen.hasDocument()) ? await piperHost.sendRequest("getState", {}).catch(() => null) : null
        const tab = state && state.tabId != null ? await chrome.tabs.get(state.tabId) : null
        return {state: state && state.state, title: tab && tab.title, icon: tab && tab.favIconUrl}
      }).catch(() => null)
      if (seen && seen.state) console.log(`      ${((i + 1) * 1.5).toFixed(1)} s: ${seen.state}, tab "${seen.title}"`)
      ok = !!seen && seen.state == "speaking" && seen.title == "🔊 A real click" && /\/img\/tab-speaking\.png$/.test(seen.icon || "")
    }
  } catch (err) {
    console.log("ERROR " + err.message)
  } finally {
    await browser.close().catch(() => {})
    fs.rmSync(profile, {recursive: true, force: true})
    server.close()
  }
  console.log((ok ? "PASS" : "FAIL") + "  a right-click on Read from here, with only the shipped permissions, marks the tab and speaks")
  process.exit(ok ? 0 : 1)
})
