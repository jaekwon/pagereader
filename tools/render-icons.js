// Renders extension/img/tab-*.svg to the PNGs the extension ships.
// Run where Chrome is installed: NODE_PATH=<dir with puppeteer> node tools/render-icons.js
const fs = require("node:fs")
const path = require("node:path")
const puppeteer = require("puppeteer")

const dir = path.join(__dirname, "..", "extension", "img")

;(async () => {
  const browser = await puppeteer.launch({headless: true, args: ["--no-sandbox"]})
  const page = await browser.newPage()
  await page.setViewport({width: 64, height: 64, deviceScaleFactor: 1})
  for (const file of fs.readdirSync(dir).filter(f => /^tab-.*\.svg$/.test(f))) {
    const svg = fs.readFileSync(path.join(dir, file), "utf8")
    await page.setContent(`<body style="margin:0;background:transparent">${svg.replace("<svg ", '<svg width="64" height="64" style="display:block" ')}</body>`)
    const out = path.join(dir, file.replace(/\.svg$/, ".png"))
    await page.screenshot({path: out, omitBackground: true, clip: {x: 0, y: 0, width: 64, height: 64}})
    console.log("wrote", out)
  }
  await browser.close()
})()
