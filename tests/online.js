// What PageReader does on the network, in a real Chrome: it downloads its voice, checks it and keeps it; and it sends
// usage counts only once someone said yes to them, and nothing in them but the counts. The two servers it talks to are
// stand-ins (net.js). The first download breaks off on purpose. board.js has the board.
//
// Needs a display and the voice model in tests/model (make model), as e2e.js does:
//   NODE_PATH=/root/src/node_modules xvfb-run -a -s "-screen 0 1500x700x24" node tests/online.js

const os = require("node:os")
const path = require("node:path")
const {clickless, sleep, waitFor, sentences, serve, launch} = require("./rig.js")

const work = process.env.PAGEREADER_ONLINE_DIR || path.join(os.tmpdir(), "pagereader-online")

let failures = 0
function check(name, ok, detail) {
  if (!ok) failures++
  console.log((ok ? "PASS  " : "FAIL  ") + name + (detail !== undefined ? "   [" + String(detail).slice(0, 220) + "]" : ""))
}

const pages = {
  "/long": {html: `<!doctype html><html lang="en"><title>A secret long page</title><h1>A long page</h1>${sentences(200)}`},
  "/short": {html: `<!doctype html><html lang="en"><title>A secret title</title><p>Hello there. This page is short, and it is in English.</p>`},
  "/korean": {html: `<!doctype html><html lang="ko-KR"><title>한국어</title>` +
    `<p>이 페이지는 한국어로 쓰여 있습니다. 읽어 주는 목소리가 아직 없습니다. 언젠가는 읽을 수 있기를 바랍니다.</p>`.repeat(5)},
}

async function main() {
  const site = await serve(pages)
  const chrome_ = await launch(clickless(work))
  const {net, browser, inWorker} = chrome_
  const swLog = chrome_.log()
  const state = () => inWorker(async () => (await chrome.offscreen.hasDocument()) ? player.ask("getState") : null)
  const read = async pathname => {
    const page = await browser.newPage()
    await page.goto(site + pathname, {waitUntil: "load"})
    await inWorker(async url => {
      const tab = (await chrome.tabs.query({})).find(t => t.url == url)
      readFromTab(tab).catch(err => console.error("readFromTab", err.message))
    }, site + pathname)
    return page
  }
  const speaking = () => waitFor(async () => { const s = await state(); return s && s.state == "speaking" && s }, 90000)
  const quiet = () => waitFor(async () => !(await state()), 40000)
  const popup = async () => {
    const page = await browser.newPage()
    await page.setViewport({width: 400, height: 600})
    await page.goto(chrome_.origin + "/index.html")
    return page
  }
  const shot = (page, name) => page.screenshot({path: path.join(work, name)})
  const files = pattern => net.asked.filter(a => pattern.test(a))
  const text = (page, selector) => page.$eval(selector, el => el.textContent)

  try {
    // ---- before anyone does anything
    let pop = await popup()
    await sleep(1500)
    check("the popup, opened for the first time, asks nothing of any server", net.asked.length == 0, net.asked.join(" "))
    check("it asks about usage counts, and the board is shut",
      await pop.evaluate(() => !document.getElementById("count-card").hidden && document.getElementById("board").hidden))
    await shot(pop, "popup-first.png")

    // ---- the first reading downloads the voice, over a connection that breaks
    net.breakAt = 20e6
    net.hold = true
    const long = await read("/long")
    const badge = () => inWorker(() => chrome.action.getBadgeText({}))
    await waitFor(async () => files(/\.gguf$/).length == 4, 20000)          // broken off, asked for again, and held there
    await sleep(500)
    const percent = await badge()
    check("while the voice downloads, the toolbar says how far it is", /^[12]?\d%$/.test(percent) && percent != "0%", percent)
    const during = await popup()
    let r = await waitFor(async () => (await text(during, "#now-title")) == `Downloading the voice, ${percent}: A secret long page`)
    check("and so does the popup", r.ok, await text(during, "#now-title"))
    await shot(during, "popup-downloading.png")
    await during.close()
    net.hold = false
    r = await speaking()
    check("the first reading speaks, though the download broke off on the way", r.ok, r.ms + " ms")
    check("the model was asked for again from where it broke, not twice over", files(/\.gguf$/).filter(a => a.includes("aws.cdn")).length == 2, files(/gguf/).join(" "))
    let kept = await inWorker(async () => (await (await caches.open("phonon-tts-v1")).keys()).map(k => k.url.split("/").pop()))
    check("the model and the one voice in use are kept", kept.length == 4 && kept.includes("model.q8.gguf"), kept.join(" "))
    await inWorker(() => stopReading())
    await quiet()
    await long.close()
    check("no usage counts were sent or noted: nobody said yes", net.reports.length == 0 && files(/gno\.live/).length == 0 &&
      await pop.evaluate(() => !localStorage.getItem("usage-counts")))

    // ---- a voice that is not the file it should be is not used
    const second = await pop.evaluate(() => VOICES[1])
    net.corrupt = second.file
    await pop.select("#voice-select", second.id)
    await pop.click("#voice-test-btn")
    r = await waitFor(async () => !(await pop.$eval("#error", el => el.hidden)) && text(pop, "#error"), 40000)
    kept = await inWorker(async () => (await (await caches.open("phonon-tts-v1")).keys()).length)
    check("a voice with one byte changed is refused, and not kept", r.ok && /could not be downloaded/.test(r.value) && kept == 4, r.value)
    net.corrupt = null
    await pop.click("#voice-test-btn")
    r = await speaking()
    check("and once it is right, it speaks", r.ok && r.value.voice == second.label, r.value && r.value.voice)
    await pop.click("#voice-test-btn")
    await quiet()
    await pop.select("#voice-select", await pop.evaluate(() => VOICES[0].id))

    // ---- usage counts, once someone says yes
    await pop.click("#count-yes")
    check("the question goes once it is answered", await pop.$eval("#count-card", el => el.hidden))
    const before = net.asked.length
    let page = await read("/short")
    r = await waitFor(() => net.reports.length == 1, 60000)
    const sent = net.reports[0] || {}
    const fields = Object.keys(sent).sort().join(" ")
    check("a reading is told of when it ends", r.ok, JSON.stringify(sent))
    check("with these counts and nothing else", fields == "app first lang model readings seconds voice" && sent.lang == "en" && sent.model == "phonon-31m-en" &&
      sent.voice == "american-man" && sent.readings == 1 && sent.seconds >= 2 && sent.seconds <= 15 && sent.first.join() == "day,month,ever", fields)
    check("not the page, its address or its title", !/secret|127\.0|short/i.test(JSON.stringify(sent)))
    check("and the voice was not downloaded again", !net.asked.slice(before).some(a => /hugging|aws/.test(a)), net.asked.slice(before).join(" "))
    await page.close()
    net.down = true
    page = await read("/short")
    await speaking()
    await quiet()
    await sleep(500)
    await page.close()
    net.down = false
    page = await read("/short")
    r = await waitFor(() => net.reports.length == 2, 60000)
    check("what could not be sent goes with the next, and this is no new person", r.ok && net.reports[1].readings == 2 && net.reports[1].first.length == 0, JSON.stringify(net.reports[1]))
    await quiet()
    await page.close()

    // ---- a page in a language there is no voice for
    page = await read("/korean")
    r = await waitFor(() => net.reports.length == 3, 20000)
    check("a page in Korean is counted as wanted, and not read", r.ok && net.reports[2].lang == "ko" && net.reports[2].seconds == 0, JSON.stringify(net.reports[2]))
    r = await waitFor(async () => !(await pop.$eval("#error", el => el.hidden)) && text(pop, "#error"), 5000)
    check("and the popup says why", r.ok && /not in English/.test(r.value), r.value)
    await page.close()
    await pop.click("#help-btn")
    await shot(pop, "popup-help.png")
    check("the answer can be changed under Help", await pop.$eval("#count-switch", el => el.checked))
    await pop.click("#count-switch")
    await pop.click("#help-close-btn")
    page = await read("/short")
    await speaking()
    await quiet()
    await sleep(800)
    check("after a no, nothing is counted", net.reports.length == 3 && await pop.evaluate(() => !localStorage.getItem("usage-counts")), net.reports.length)
    await page.close()

    check("through all that, the board's server was asked for nothing but the counts", files(/\/api\/board/).length == 0)

    // ---- and nowhere else
    const policy = await pop.evaluate(() => new Promise(resolve => {
      document.addEventListener("securitypolicyviolation", event => resolve(event.violatedDirective), {once: true})
      fetch("https://example.com/").catch(() => {})
      setTimeout(() => resolve("no violation"), 3000)
    }))
    check("the extension's pages are forbidden to connect anywhere else", policy.startsWith("connect-src"), policy)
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
