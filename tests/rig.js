// What the browser tests share: a Chrome with the extension loaded, sites on
// this machine for it to read, and a way to wait.

const http = require("node:http")
const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")
const puppeteer = require("puppeteer")
const {standIns} = require("./net.js")

const extension = path.join(__dirname, "..", "extension")
const icon = fs.readFileSync(path.join(extension, "img", "icon.png"))

const sleep = ms => new Promise(r => setTimeout(r, ms))

// Tries until fn answers with something: {ok, ms, value}.
async function waitFor(fn, ms = 15000) {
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

// Paragraphs enough to keep the reader busy for a good while.
const sentences = n => Array.from({length: n}, (_, i) =>
  `<p>This is sentence number ${i + 1} of a long page that keeps the reader busy for a good while.</p>`).join("\n")

// A site: pages is {"/path": {html, csp}}. With an icon unless told otherwise.
// Answers with its address.
function serve(pages, {withIcon = true} = {}) {
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, "http://x").pathname
    if (withIcon && (pathname == "/favicon.ico" || pathname == "/icon.png")) {
      res.writeHead(200, {"content-type": "image/png"})
      return res.end(icon)
    }
    const page = pages[pathname]
    if (!page) { res.writeHead(404); return res.end("no") }
    const headers = {"content-type": "text/html; charset=utf-8"}
    if (page.csp) headers["content-security-policy"] = page.csp
    res.writeHead(200, headers)
    res.end(page.html)
  })
  server.unref()
  return new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve("http://127.0.0.1:" + server.address().port)))
}

// A copy of the extension whose manifest may script any page, so that a test can start a reading without the user's
// click that the shipped manifest (activeTab) waits for, and may speak through the browser's own speech as another
// program would. Answers with its folder.
function clickless(work) {
  const dir = path.join(work, "ext")
  fs.mkdirSync(work, {recursive: true})
  fs.rmSync(dir, {recursive: true, force: true})
  fs.cpSync(extension, dir, {recursive: true})
  const file = path.join(dir, "manifest.json")
  const manifest = JSON.parse(fs.readFileSync(file, "utf8"))
  manifest.host_permissions = ["<all_urls>"]
  manifest.permissions.push("tabs", "tts")
  fs.writeFileSync(file, JSON.stringify(manifest, null, 2))
  return dir
}

// A Chrome with the extension in `dir` loaded, on a clean profile, as on a
// first install. It is cut off from the outside network (a proxy that is not
// there; this machine's own sites are reached directly), but for the stand-ins
// of the two servers PageReader talks to (net.js), whose record is `net`.
async function launch(dir = extension) {
  const net = await standIns()
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "pagereader-profile-"))
  const browser = await puppeteer.launch({
    headless: false,
    pipe: true,
    enableExtensions: [dir],
    userDataDir: profile,
    args: ["--no-sandbox", "--window-size=1500,700", "--window-position=0,0", "--proxy-server=http://127.0.0.1:9", ...net.chrome],
  })
  const isWorker = t => t.type() == "service_worker" && t.url().endsWith("/service-worker.js")
  const first = await browser.waitForTarget(isWorker, {timeout: 20000})
  const origin = first.url().replace(/\/service-worker\.js$/, "")

  // The service worker sleeps when idle; opening one of the extension's pages wakes it.
  async function worker() {
    let target = browser.targets().find(isWorker)
    if (!target) {
      const page = await browser.newPage()
      await page.goto(origin + "/index.html").catch(() => {})
      target = await browser.waitForTarget(isWorker, {timeout: 10000})
      await page.close().catch(() => {})
    }
    const worker = await target.worker()
    // one that has just started may not have run its script yet
    for (let i = 0; i < 40 && !(await worker.evaluate(() => typeof readFromTab == "function").catch(() => false)); i++) await sleep(100)
    return worker
  }

  return {
    net,
    browser,
    origin,
    worker,
    // runs fn in the service worker
    inWorker: async (fn, ...args) => (await worker()).evaluate(fn, ...args),
    // what the service worker writes to its console, from now on
    log() {
      const lines = []
      const heard = new WeakSet()
      setInterval(async () => {
        const target = browser.targets().find(isWorker)
        if (!target || heard.has(target)) return
        heard.add(target)
        const w = await target.worker().catch(() => null)
        if (w) w.on("console", m => lines.push(m.text().slice(0, 300)))
      }, 200).unref()
      return lines
    },
    async close() {
      await browser.close().catch(() => {})
      fs.rmSync(profile, {recursive: true, force: true})
    },
  }
}

module.exports = {extension, clickless, sleep, waitFor, sentences, serve, launch}
