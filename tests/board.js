// The board at the foot of the popup, in a real Chrome, against a stand-in for its server (net.js).
//
// Needs a display, as e2e.js does:
//   NODE_PATH=/root/src/node_modules xvfb-run -a -s "-screen 0 1500x700x24" node tests/board.js

const os = require("node:os")
const path = require("node:path")
const fs = require("node:fs")
const {sleep, waitFor, launch} = require("./rig.js")

const work = process.env.PAGEREADER_BOARD_DIR || path.join(os.tmpdir(), "pagereader-board")
fs.mkdirSync(work, {recursive: true})

let failures = 0
function check(name, ok, detail) {
  if (!ok) failures++
  console.log((ok ? "PASS  " : "FAIL  ") + name + (detail !== undefined ? "   [" + String(detail).slice(0, 220) + "]" : ""))
}

async function main() {
  const chrome_ = await launch()
  const {net, browser} = chrome_
  const popup = async () => {
    const page = await browser.newPage()
    await page.setViewport({width: 400, height: 600})
    await page.goto(chrome_.origin + "/index.html")
    return page
  }
  const text = (page, selector) => page.$eval(selector, el => el.textContent)

  try {
    let r, pop = await popup()
    await sleep(1200)
    check("until it is opened, its server is asked for nothing", net.asked.length == 0, net.asked.join(" "))
    net.lines.push({id: 1, from: "visitor", name: "Mira", cc: "KR", tag: "0f3b9c", at: Math.floor(Date.now() / 1000) - 7300, text: "Could it read Korean?\nThat would be nice."},
      {id: 2, from: "clerk", name: "clerk", to: 1, at: Math.floor(Date.now() / 1000) - 7290, text: "Not yet. I wrote it down for Jae."})
    await pop.click("#feedback-btn")
    r = await waitFor(() => pop.evaluate(() => document.querySelectorAll(".board-line").length == 2), 10000)
    check("Feedback opens the board, ready to type", r.ok && await pop.evaluate(() => document.activeElement.className == "board-text"))
    const rows = await pop.$$eval(".board-line", els => els.map(el => el.innerText.replace(/\s+/g, " ")))
    const flag = await pop.$eval(".board-flag", el => el.title + " " + el.textContent)
    check("a line shows a flag, a name, the words and an age", /Mira.*·0f3b9c.*Could it read Korean\?.*2h/.test(rows[0]) && flag.startsWith("South Korea 🇰🇷"), rows[0] + " | " + flag)
    check("and the clerk's says whom it answers", /clerk ?to Mira·0f3b9c ?Not yet/.test(rows[1]), rows[1])
    await pop.type(".board-text", "Add <i>pause</i>")
    await pop.keyboard.press("Enter")
    r = await waitFor(() => pop.evaluate(() => document.querySelectorAll(".board-line").length == 4), 10000)
    const last = await pop.$$eval(".board-line", els => els.slice(-2).map(el => el.querySelector(".board-words").textContent + (el.querySelector("i, b:not(.board-who)") ? " MARKUP" : "")))
    check("Enter sends, as anon, and the clerk's answer comes by itself", r.ok && last[0] == "Add <i>pause</i>" && last[1] == "Noted: <b>Add <i>pause</i></b>", last.join(" | "))
    check("the line went out with a name, words and version, and no more", net.lines[2].name == "anon" && await pop.$eval(".board-text", el => el.value == ""))
    await pop.screenshot({path: path.join(work, "popup-board.png")})
    await pop.type(".board-text", "half a thou")
    await pop.close()
    pop = await popup()
    r = await waitFor(() => pop.evaluate(() => document.querySelectorAll(".board-line").length == 4), 10000)
    check("the popup shut and opened again: the board is open, and the draft still there", r.ok && await pop.$eval(".board-text", el => el.value == "half a thou"))
    const backs = await pop.$$eval(".board-back", els => els.length)
    await pop.click(".board-back")
    r = await waitFor(() => pop.evaluate(() => ![...document.querySelectorAll(".board-words")].some(el => el.textContent == "Add <i>pause</i>")), 10000)
    check("one's own line, and only that, can be taken back", r.ok && backs == 1 && !net.lines.some(l => l.id == 3), backs)
    const size = await pop.evaluate(() => ({w: document.documentElement.scrollWidth, h: document.body.offsetHeight}))
    check("all of it fits in a popup", size.w <= 400 && size.h <= 600, JSON.stringify(size))
    net.down = true
    r = await waitFor(async () => /can't be reached/.test(await text(pop, ".board-status")) , 40000)
    check("a server that is down is said, not shown as an empty board", r.ok && await pop.evaluate(() => document.querySelectorAll(".board-line").length > 0), await text(pop, ".board-status"))
    net.down = false
    r = await waitFor(async () => !/can't be reached/.test(await text(pop, ".board-status")), 40000)
    check("and it comes back by itself", r.ok)
    await pop.click("#board-bar")
    await sleep(500)
    const asked = net.asked.length
    await sleep(2500)
    check("shut again, it stops asking", net.asked.length == asked && await pop.$eval("#board", el => el.hidden))
  } catch (err) {
    failures++
    console.log("ERROR " + (err.stack || err.message).split("\n").filter(l => !l.includes("node_modules")).join("\n"))
  } finally {
    await chrome_.close()
  }
  console.log(failures ? `\n${failures} FAILED` : "\nall passed")
  process.exit(failures ? 1 : 0)
}

main()
