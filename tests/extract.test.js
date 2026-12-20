// What the reader would say for each test page, checked in a real browser.
// Run where Chrome is installed:
//   NODE_PATH=/root/src/node_modules node --test tests/extract.test.js
const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const puppeteer = require("puppeteer")

const ext = path.join(__dirname, "..", "extension")
const filterSrc = fs.readFileSync(path.join(ext, "textfilter.js"), "utf8")
const extractSrc = fs.readFileSync(path.join(ext, "extract.js"), "utf8")
const locateSrc = fs.readFileSync(path.join(ext, "locate.js"), "utf8")
const sentencesSrc = fs.readFileSync(path.join(ext, "sentences.js"), "utf8")
const fixturePath = name => path.join(__dirname, "fixtures", name)

let browser
test.before(async () => {
  browser = await puppeteer.launch({headless: true, args: ["--no-sandbox"]})
})
test.after(async () => {
  await browser.close()
})

// Loads a test page and runs the extractor on it as the service worker does.
// `then` is given the page and what was extracted, while the page is still open.
async function onPage(name, {select, lang = "en-US", minify = false, scripture} = {}, then = (page, got) => got) {
  const page = await browser.newPage()
  try {
    if (minify) {
      // no whitespace between tags, as many sites ship their pages
      const html = fs.readFileSync(fixturePath(name), "utf8").replace(/>\s+</g, "><")
      await page.setContent(html, {waitUntil: "load"})
    } else {
      await page.goto("file://" + fixturePath(name), {waitUntil: "load"})
    }
    if (select) await page.evaluate(select)
    await page.evaluate((lang, scripture) => {
      globalThis.__pagereaderOpts = scripture === null ? {lang} : {lang, scripture}
    }, lang, scripture === undefined ? null : scripture)
    await page.evaluate(filterSrc)
    return await then(page, await page.evaluate(extractSrc))
  } finally {
    await page.close()
  }
}

// What would be said for the page.
const extract = (name, opts) => onPage(name, opts)

// For each sentence of what would be said, the stretch of the page that would
// be highlighted while it is spoken.
const located = (name, opts) => onPage(name, opts, async (page, got) => {
  await page.evaluate(locateSrc)
  await page.evaluate(sentencesSrc)
  return page.evaluate(text => PageReaderSentences.split(text).map(s => {
    const range = PageReaderLocate.rangeAt(globalThis.__pagereaderMap, s.start, s.end)
    return [s.text, range ? range.toString().replace(/\s+/g, " ") : null]
  }), got.text)
})

function sameLines(got, want) {
  assert.equal(got.text, want.join("\n"))
}

const ARTICLE = [
  "Tiny Voices Get Big.",
  "By Ada Example November 29, 2026",
  "Small speech models now run in a browser tab. That was not true in 2023. The change came quickly, and it came from several small teams at once.",
  "The models are:",
  "Fast.",
  "Small, under 100 MB.",
  "Free to use, see example.com.",
  "How to try one.",
  "1. Install the extension.",
  "2. Pick a voice.",
  "3. Press play.",
  "It costs 0 dollars and works offline, really. The area is 10 to the power 6 units, on the 1st try.",
  "Finally, thanks for reading.",
]

test("article: reads the story, not the ads, menus, cookie notice, share bar or footer", async () => {
  const got = await extract("article.html")
  sameLines(got, ARTICLE)
  assert.equal(got.mode, "careful")
})

test("article without whitespace between tags reads the same", async () => {
  sameLines(await extract("article.html", {minify: true}), ARTICLE)
})

test("read from here: starts at the selection, mid-list", async () => {
  const got = await extract("article.html", {
    select: () => {
      const li = document.querySelectorAll("ol li")[1]
      const r = document.createRange()
      r.setStart(li.firstChild, 5)
      r.setEnd(li.firstChild, 9)
      const sel = getSelection()
      sel.removeAllRanges()
      sel.addRange(r)
    },
  })
  sameLines(got, ["a voice.", ...ARTICLE.slice(10)])
  assert.equal(got.fromSelection, true)
})

test("read from here: a selection in the sidebar is read, though a sidebar is otherwise left out", async () => {
  const got = await extract("article.html", {
    select: () => {
      const a = document.querySelectorAll("aside.sidebar a")[1]
      const r = document.createRange()
      r.selectNodeContents(a)
      const sel = getSelection()
      sel.removeAllRanges()
      sel.addRange(r)
    },
  })
  sameLines(got, ["Another story.", "A third story."])
})

test("wiki: no infobox, footnote marks, edit links, pronunciation, number grid, references", async () => {
  sameLines(await extract("wiki.html"), [
    "Example Protocol.",
    "The Example Protocol is a consensus protocol created in 2014. It was used in World War 2 studies and by Henry 8 scholars.",
    "History.",
    "Work began in 2014 at a cost of 5.2 million dollars.",
    "Design.",
    "The design has three parts:",
    "a proposer.",
    "validators.",
    "a commit rule.",
  ])
})

test("forum: posts without their headers, quote links, link bars", async () => {
  sameLines(await extract("forum.html"), [
    "What voice do you use for reading threads?",
    'Mine says "roman two" for World War 2.',
    "Also it reads every link out loud: example.org",
    "reading threads out loud",
    "it IS OVER. Use a filter!",
    "first line of a pre-wrap post",
    "second line",
    "third line after a blank one",
  ])
})

test("tables: fact rows are read, number grids are not, layout tables read as page", async () => {
  sameLines(await extract("tables.html"), [
    "Three kinds of table.",
    "A small table of facts is read row by row, each cell set apart.",
    "Born, 1955.",
    "Trade, Programmer.",
    "A grid of numbers is left out.",
    "A table used for layout is read like the page it is.",
    "Left column first paragraph.",
    "Left column second paragraph.",
    "Right column only paragraph.",
    "Term one.",
    "The meaning of term one.",
    "Term two.",
    "The meaning of term two.",
    "Click to expand.",
    "Already open.",
    "Open details text that is read.",
  ])
})

test("plain text page: hard-wrapped lines are joined into paragraphs", async () => {
  sameLines(await extract("plaintext.html"), [
    "Network Working Group J. Example Request for Comments: 9999 November 2026",
    "A Protocol For Reading Aloud",
    "1. Introduction",
    "This memo describes a protocol for reading pages aloud. It is hard-wrapped at seventy-two columns, so every line break inside this paragraph is only a wrap and not a pause.",
    "The second paragraph begins after a blank line. It should be read as its own paragraph.",
  ])
})

test("web components: shadow content and slotted content are read in place", async () => {
  sameLines(await extract("shadow.html"), [
    "Components.",
    "Light paragraph before the component, long enough to count as real page content for the reader.",
    "Slotted title text.",
    "Shadow paragraph inside the component.",
    "Slotted body paragraph in the light tree.",
    "Light paragraph after the component.",
  ])
})

test("a page that is only a list of links is still read", async () => {
  const got = await extract("links.html")
  assert.equal(got.text.split("\n").length, 6)
  assert.match(got.text, /^Show HN: A tiny speech model that runs in a tab\.\n/)
})

test("content inside a container named like furniture is found by the looser pass", async () => {
  const got = await extract("widgets.html")
  assert.equal(got.mode, "relaxed")
  assert.equal(got.text.split("\n").length, 6)
})

test("an app shell marked hidden behind a consent dialog is still the content", async () => {
  sameLines(await extract("shell.html"), [
    "The story inside the shell.",
    "This whole application is marked as hidden from assistive technology while a consent dialog is open, yet it is the content the reader came for.",
    "A second paragraph makes the story long enough to be clearly the main content of the page, well past any small threshold.",
  ])
})

test("each spoken sentence is found again on the page, for the highlight", async () => {
  const found = new Map(await located("article.html"))
  const expected = {
    "Tiny Voices Get Big.": "Tiny Voices Get Big",
    "Small speech models now run in a browser tab.": "Small speech models now run in a browser tab.",
    "That was not true in 2023.": "That was not true in 2023.",
    "The change came quickly, and it came from several small teams at once.": "The change came quickly, and it came from several small teams at once.",
    "Fast.": "Fast",
    "Small, under 100 MB.": "Small — under 100 MB",
    "Free to use, see example.com.": "Free to use, see https://example.com",
    "1. Install the extension.": "Install the extension",
    "2. Pick a voice.": "Pick a voice",
    "By Ada Example November 29, 2026": "By Ada Example schedule Nov. 29, 2026",
    "It costs 0 dollars and works offline, really.": "It costs $0 and works offline — really.",
    "The area is 10 to the power 6 units, on the 1st try.": "The area is 106 units, on the 1st try.",
    "Finally, thanks for reading.": "Finally, ignore this struck text thanks for reading.",
  }
  for (const [sentence, onPage] of Object.entries(expected)) assert.equal(found.get(sentence), onPage, sentence)
  // and every sentence is found somewhere
  for (const [sentence, onPage] of found) assert.ok(onPage, "not found: " + sentence)
})

test("read from here: the first highlight starts at the selection, not at the top of its paragraph", async () => {
  const found = await located("article.html", {
    select: () => {
      const li = document.querySelectorAll("ol li")[1]
      const r = document.createRange()
      r.setStart(li.firstChild, 5)
      r.setEnd(li.firstChild, 9)
      const sel = getSelection()
      sel.removeAllRanges()
      sel.addRange(r)
    },
  })
  assert.deepEqual(found[0], ["a voice.", "a voice"])
  assert.deepEqual(found[1], ["3. Press play.", "Press play."])
})

test("lines of a post, broken by line breaks, are found one by one", async () => {
  const found = new Map(await located("forum.html"))
  assert.equal(found.get("reading threads out loud"), "reading threads out loud")
  assert.equal(found.get("it IS OVER. Use a filter!"), "IT IS OVER. Use a filter!!!")
  assert.equal(found.get('Mine says "roman two" for World War 2.'), 'Mine says "roman two" for World War II.')
  assert.equal(found.get("second line"), "second line")
})

test("layout quirks: inline headings, a floated first letter, spaced bylines, teaser links", async () => {
  sameLines(await extract("quirks.html"), [
    "Quirks.",
    "Victoria Bourne and Amy Walker",
    "To say this page is odd is an understatement, and the sentence goes on long enough to be the bulk of it.",
    "Inline heading.",
    "Text under the inline heading, which must be read as its own line after the heading has ended.",
    "A further paragraph of ordinary prose gives the page enough body that a pair of teaser links is plainly a small part of it, as it would be at the foot of any real story of a few hundred words or more.",
    "And one more, for the same reason: the teasers below should weigh little against the text above them, so that they are judged as the furniture they are.",
    "The closing paragraph mentions one link and stays.",
    "Paris.",
    "Rome.",
  ])
})

test("scripture: verse numbers, footnote letters and the footnotes are not read", async () => {
  // the markup of biblehub.com and openbible.com
  sameLines(await extract("bsb.html"), [
    "Genesis 5",
    "Berean Study Bible",
    "The Descendants of Adam",
    "(First Chronicles 1:1 to 3)",
    "This is the book of the generations of Adam. In the day that God created man, He made him in His own likeness. Male and female He created them, and He blessed them. And in the day they were created, He called them “man.”",
    "When Adam was 130 years old, he had a son in his own likeness, after his own image; and he named him Seth. And after he had become the father of Seth, Adam lived 800 years and had other sons and daughters. So Adam lived a total of 930 years, and then he died.",
    "When Seth was 105 years old, he became the father of Enosh. And after he had become the father of Enosh, Seth lived 807 years and had other sons and daughters. So Seth lived a total of 912 years, and then he died.",
    "Enoch",
    "When Enoch was 65 years old, he became the father of Methuselah. And after he had become the father of Methuselah, Enoch walked with God 300 years and had other sons and daughters. So Enoch lived a total of 365 years.",
  ])
})

test("scripture: the highlight of a verse starts at its first word, not at its number", async () => {
  const found = new Map(await located("bsb.html"))
  assert.equal(found.get("This is the book of the generations of Adam."), "This is the book of the generations of Adam.")
  assert.equal(found.get("Male and female He created them, and He blessed them."), "Male and female He created them,a and He blessed them.")
  assert.equal(found.get("When Seth was 105 years old, he became the father of Enosh."), "When Seth was 105 years old, he became the father of Enosh.")
  assert.equal(found.get("So Enoch lived a total of 365 years."), "So Enoch lived a total of 365 years.")
  for (const [sentence, onPage] of found) assert.ok(onPage, "not found: " + sentence)
})

test("verse numbers are told by their markup or their counting on any page; other numbers stay", async () => {
  const got = await extract("verses.html")
  assert.equal(got.scripture, false)
  sameLines(got, [
    "Reading group notes.",
    "We met on Tuesday and read a few passages aloud. Here they are, copied from different places, each of which marks its verse numbers in its own way.",
    "First passage.",
    "For God so loved the world that He gave His one and only Son, that everyone who believes in Him shall not perish but have eternal life. For God did not send His Son into the world to condemn the world, but to save the world through Him. Whoever believes in Him is not condemned, but whoever does not believe has already been condemned, because he has not believed in the name of God’s one and only Son.",
    "Second passage.",
    "The LORD is my shepherd; I shall not want. He makes me lie down in green pastures; He leads me beside quiet waters. He restores my soul; He guides me in the paths of righteousness for the sake of His name.",
    "Third passage.",
    "In the beginning was the Word, and the Word was with God, and the Word was God. He was with God in the beginning. Through Him all things were made.",
    "Pasted as text.",
    "In Him was life, and that life was the light of men. The light shines in the darkness, and the darkness has not overcome it. There came a man who was sent from God. He came as a witness.",
    "“For God so loved the world that He gave His one and only Son. For God did not send His Son into the world to condemn the world. Whoever believes in Him is not condemned.",
    "What stays.",
    "Numbers that are not verse numbers are still read out.",
    "1 Preheat the oven.",
    "2 Mix the flour and the water.",
    "3 Bake for forty minutes.",
    "1 cup of flour",
    "2 eggs",
    "3 spoons of sugar",
    "The letters 1 John, 2 John and 3 John are short. The runners came 1st, 2nd and 3rd.",
    "See Figure 1 Overview. Then Figure 2 Results. Then Figure 3 Discussion.",
    "Plan B was better than plan A, said the note at the end.",
  ])
})

test("on a page of scripture, plainly set verse numbers are told by their counting alone", async () => {
  const got = await extract("mamre.html")
  assert.equal(got.scripture, true)
  sameLines(got, [
    "Genesis Chapter 5.",
    "This is the book of the generations of Adam. In the day that God created man, in the likeness of God made He him;",
    "male and female created He them, and blessed them, and called their name Adam, in the day when they were created.",
    "And Adam lived a hundred and thirty years, and begot a son in his own likeness, after his image; and called his name Seth.",
    "And the days of Adam after he begot Seth were eight hundred years; and he begot sons and daughters.",
    "Set as bare lines.",
    "Enosh lived ninety years, and became the father of Kenan.",
    "Enosh lived after he became the father of Kenan eight hundred fifteen years, and became the father of other sons and daughters.",
    "All of the days of Enosh were nine hundred five years, then he died.",
    "Kenan lived seventy years, then became the father of Mahalalel.",
    "Set as links.",
    "And Cainan lived after he begot Malaleel, eight hundred and forty years, and begot sons and daughters. And all the days of Cainan were nine hundred and ten years, and he died.",
    "With the chapter.",
    "And Enoch lived sixty and five years, and begat Methuselah: And Enoch walked with God after he begat Methuselah three hundred years, and begat sons and daughters: And all the days of Enoch were three hundred sixty and five years: And Enoch walked with God: and he was not; for God took him.",
  ])
  // the same page, not known to be scripture: bold full-size numbers could be steps, and stay
  const plain = await extract("mamre.html", {scripture: false})
  assert.match(plain.text, /^1 This is the book of the generations of Adam\./m)
  assert.match(plain.text, /^2 male and female created He them/m)
  assert.doesNotMatch(plain.text, /^(?:9|10|11)$/m)           // bare lines that count up are dropped anywhere
  assert.match(plain.text, /^And Enoch lived sixty and five years/m)
})

test("a voice in another language keeps its script and skips English rewording", async () => {
  const got = await extract("article.html", {lang: "de-DE"})
  assert.match(got.text, /It costs \$0 and works offline/)
})
