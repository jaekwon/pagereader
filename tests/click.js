// The extension exactly as it ships (it may touch a page only after the
// user's click), driven by a real right-click: PageReader > Read from here.
//
// Needs a display, xdotool and the voice model in extension/model (make model):
//   NODE_PATH=/root/src/node_modules xvfb-run -a -s "-screen 0 1500x700x24" node tests/click.js

const {execSync} = require("node:child_process")
const {sleep, sentences, serve, launch} = require("./rig.js")

const xdo = cmd => execSync("xdotool " + cmd, {stdio: "pipe"})

async function main() {
  const url = (await serve({"/": {html: `<!doctype html><title>A real click</title><h1>A real click</h1>${sentences(200)}`}})) + "/"
  const chrome_ = await launch()
  let ok = false
  try {
    const manifest = await chrome_.inWorker(() => chrome.runtime.getManifest())
    if (manifest.host_permissions && manifest.host_permissions.length) throw new Error("this test is for the shipped manifest")

    const page = (await chrome_.browser.pages())[0]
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
      const seen = await chrome_.inWorker(async () => {
        const state = (await chrome.offscreen.hasDocument()) ? await player.ask("getState").catch(() => null) : null
        const tab = state && state.tabId != null ? await chrome.tabs.get(state.tabId) : null
        return {state: state && state.state, title: tab && tab.title, icon: tab && tab.favIconUrl}
      }).catch(() => null)
      if (seen && seen.state) console.log(`      ${((i + 1) * 1.5).toFixed(1)} s: ${seen.state}, tab "${seen.title}"`)
      ok = !!seen && seen.state == "speaking" && seen.title == "🔊 A real click" && /\/img\/tab-speaking\.png$/.test(seen.icon || "")
    }
  } catch (err) {
    console.log("ERROR " + err.message)
  } finally {
    await chrome_.close()
  }
  console.log((ok ? "PASS" : "FAIL") + "  a right-click on Read from here, with only the shipped permissions, marks the tab and speaks")
  process.exit(ok ? 0 : 1)
}

main()
