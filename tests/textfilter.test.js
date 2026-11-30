// Run: node --test tests/
const test = require("node:test")
const assert = require("node:assert/strict")
const T = require("../extension/textfilter.js")

const en = {lang: "en-US"}
const line = (s, opts = en) => T.cleanLine(s, opts)

function table(name, rows, opts = en) {
  test(name, () => {
    const wrong = []
    for (const [input, want] of rows) {
      const got = T.cleanLine(input, opts)
      if (got !== want) wrong.push(`\n  input ${JSON.stringify(input)}\n   want ${JSON.stringify(want)}\n    got ${JSON.stringify(got)}`)
    }
    assert.equal(wrong.length, 0, wrong.join(""))
  })
}

table("web addresses keep only the site name", [
  ["See https://github.com/foo/bar-baz?x=1&y=2 for details", "See github.com for details"],
  ["Visit www.example.com/path/to/page.html today", "Visit example.com today"],
  ["Docs at docs.example.org/a/b#frag.", "Docs at docs.example.org."],
  ["Read https://example.com/a/b. Then stop.", "Read example.com. Then stop."],
  ["Is it at https://example.com/a?b=1? Yes.", "Is it at example.com? Yes."],
  ["Mail me: user@example.com", "Mail me: user@example.com"],
  ["node.js and file.txt stay", "node.js and file.txt stay"],
  ["(https://example.com/a)", "(example.com)"],
])

table("codes, hashes and addresses are dropped", [
  ["commit 6a7c7ef fixes it", "commit fixes it"],
  ["send to g1ecsuj0q572jr0dhu29q9njtnmw03hyu7tyyvv6 now", "send to now"],
  ["tx 0x1f9840a85d5af5bf1d1762f925bdaddc4201f984 confirmed", "tx confirmed"],
  ["id 1795991869612345 seen", "id seen"],
  ["It costs 2000000000 bytes", "It costs 2000000000 bytes"],
  ["a decade2020 retrospective", "a decade2020 retrospective"],
  ["face2face meeting in 1080p on a 4K screen", "face2face meeting in 1080p on a 4K screen"],
  ["the iPhone15 and Windows11 and PS5", "the iPhone15 and Windows11 and PS5"],
])

table("footnote and editorial marks are dropped", [
  ["The sky is blue.[1] Water is wet.[12][a]", "The sky is blue. Water is wet."],
  ["It was large[citation needed] and old[2–4].", "It was large and old."],
  ["History[edit]", "History"],
  ["An array [of things] stays", "An array [of things] stays"],
])

table("bullets, arrows, emoji and symbols", [
  ["• First point", "First point"],
  ["▪ item one", "item one"],
  ["- dash item", "dash item"],
  ["* star item", "star item"],
  ["Home | News | Sports", "Home, News, Sports"],
  ["Home › News » Sports", "Home, News, Sports"],
  ["Settings → Privacy → Clear data", "Settings, Privacy, Clear data"],
  ["Great job 😀🚀 team ❤️", "Great job team"],
  ["Acme™ Widget® ©2026", "Acme Widget 2026"],
  ["===== Title =====", "Title"],
  ["*****", ""],
  ["-----", ""],
  ["wait… what — really – yes", "wait... what, really, yes"],
  ["Really?!?! Yes!!!", "Really? Yes!"],
  ["**bold** and `code` and _emph_", "bold and code and emph"],
  ["snake_case_name stays", "snake_case_name stays"],
  ["  Menu item", "Menu item"],
  ["x", ""],
  ["J", ""],
  ["", ""],
  ["   ", ""],
  ["···", ""],
])

table("imageboard noise", [
  [">>113033000", ""],
  [">>113033000 (OP) this is wrong", "this is wrong"],
  [">be me", "be me"],
  [">>>/pol/113033000 see there", "see there"],
  ["Anonymous No.113033000 said hi", "Anonymous said hi"],
  ["Anonymous 11/28/26(Sat)12:34:56 No.104000001 hello", "Anonymous hello"],
])

table("letter rows", [
  ["A B C D E F G H I J K L M", ""],
  ["S P O N S O R E D", ""],
  ["A D V E R T I S E M E N T", ""],
  ["Vitamins A B and C matter", "Vitamins A B and C matter"],
])

table("shouted IT is the pronoun", [
  ["THE CAT SAT ON IT", "THE CAT SAT ON it"],
  ["IT IS WHAT IT IS", "it IS WHAT it IS"],
  ["IT'S OVER FOR THEM", "it'S OVER FOR THEM"],
  ["The IT department in the US", "The IT department in the US"],
  ["MAKE IT STOP said the man", "MAKE it STOP said the man"],
  ["IT IS OVER. Use a filter!!!", "it IS OVER. Use a filter!"],
  ["I work in IT. IT WAS A GOOD JOB.", "I work in IT. it WAS A GOOD JOB."],
])

table("money is said in the right order", [
  ["It cost $5.", "It cost 5 dollars."],
  ["It cost $1.", "It cost 1 dollar."],
  ["It cost $1,200 total", "It cost 1,200 dollars total"],
  ["A $5.2B deal", "A 5.2 billion dollars deal"],
  ["Raised $3 million", "Raised 3 million dollars"],
  ["Only £3m and €10K", "Only 3 million pounds and 10 thousand euros"],
  ["Price: $5.50", "Price: 5 dollars and 50 cents"],
  ["Just $0.99", "Just 99 cents"],
  ["US$40 each", "40 dollars each"],
  ["₩5000", "5000 won"],
])

table("dates", [
  ["Published 2026-11-29.", "Published November 29, 2026."],
  ["At 2026-11-29T12:30:45Z it began", "At November 29, 2026 at 12:30 it began"],
  ["On Jan. 5 and Feb 12", "On January 5 and February 12"],
  ["Mon, Nov 28", "Monday, November 28"],
  ["5 Sept 2026", "5 September 2026"],
  ["Due 11/29/2026", "Due 11 29 2026"],
  ["May 5 stays", "May 5 stays"],
  ["Jan said hello", "Jan said hello"],
])

table("abbreviations", [
  ["Cats vs. dogs", "Cats versus dogs"],
  ["Roe v. Wade", "Roe versus Wade"],
  ["No. 5 on the list", "number 5 on the list"],
  ["approx. 20 people", "approximately 20 people"],
  ["See Fig. 3 and pp. 12–15", "See Figure 3 and pages 12 to 15"],
  ["Prof. Smith and Sen. Jones", "Professor Smith and Senator Jones"],
  ["and/or his/her", "and or his her"],
  ["coffee w/ milk w/o sugar", "coffee with milk without sugar"],
  ["open 24/7", "open 24 7"],
  ["about 1/2 of them, 3/4 full", "about one half of them, three quarters full"],
  ["~20 people", "about 20 people"],
  ["2019–2023", "2019 to 2023"],
  ["km/h stays and TCP/IP splits", "km/h stays and TCP IP splits"],
])

table("roman numerals", [
  ["World War II ended", "World War 2 ended"],
  ["Henry VIII had six wives", "Henry 8 had six wives"],
  ["Chapter IV begins", "Chapter 4 begins"],
  ["Part III. The End", "Part 3. The End"],
  ["Start an IV drip", "Start an IV drip"],
  ["In IV fluids we trust", "In IV fluids we trust"],
  ["The Super Bowl LVIII halftime", "The Super Bowl 58 halftime"],
  ["II. Second section", "2. Second section"],
  ["size XL shirt", "size XL shirt"],
  ["I think so", "I think so"],
  ["Malcolm X spoke", "Malcolm X spoke"],
  ["Rocky IV was fine", "Rocky 4 was fine"],
  ["George IV ruled. Louis XIV too.", "George 4 ruled. Louis 14 too."],
  ["Give IV antibiotics. Hospital IV fluids ran out", "Give IV antibiotics. Hospital IV fluids ran out"],
  ["He saw Rocky III twice", "He saw Rocky 3 twice"],
])

table("hashtags and numbers", [
  ["We are #1", "We are number 1"],
  ["Love #winning", "Love hashtag winning"],
  ["## Heading", "Heading"],
])

table("glued sentences", [
  ["It ended.Next came more", "It ended. Next came more"],
  ["Is it?Yes it is", "Is it? Yes it is"],
  ["U.S.A. and e.g. stay", "U.S.A. and e.g. stay"],
])

table("scripts the voice cannot speak", [
  ["Seoul (서울) is big", "Seoul is big"],
  ["中文 mixed 日本語 text", "mixed text"],
  ["Привет world", "world"],
  ["alpha α and beta β", "alpha α and beta β"],
])

test("a voice keeps its own script", () => {
  assert.equal(T.cleanLine("서울 is 큰 도시", {lang: "ko-KR"}), "서울 is 큰 도시")
  assert.equal(T.cleanLine("Привет мир", {lang: "ru-RU"}), "Привет мир")
  assert.equal(T.cleanLine("It cost $5", {lang: "de-DE"}), "It cost $5")
})

test("boilerplate lines", () => {
  for (const s of ["Advertisement", "ADVERTISEMENT", "Sponsored Content", "Share this article", "Read more",
    "Skip to main content", "Subscribe", "Sign up", "12 comments", "Loading...", "Accept all cookies",
    "Most Popular", "Related Articles", "Story continues below advertisement", "Continue reading the main story",
    "5 min read", "We use cookies to improve your experience on our site.", "Back to top", "Tweet",
    "3 hours ago | hide | 45 comments", "Anonymous [Reply]", "pg 3 hours ago | root | parent | next [–]",
    "Share · Tweet · Email", "2 days ago", "Posted by u/someone 5 hours ago", "just now"]) {
    assert.ok(T.isBoilerplateLine(s), s)
  }
  for (const s of ["The advertisement was banned in 1962.", "She decided to subscribe to the theory.",
    "Share prices fell sharply on Monday.", "Related work is discussed in section two.", "Yes", "No",
    "Loading the truck took an hour.", "He left 3 hours ago, angry.", "Apples, pears, and plums",
    "Reply to this letter by Friday", "Anonymous sources said so"]) {
    assert.ok(!T.isBoilerplateLine(s), s)
  }
})

test("skipped sections", () => {
  for (const s of ["References", "External links", "See also", "Further reading", "Notes", "Related Articles",
    "References[edit]", "Bibliography", "Leave a Reply", "You may also like"]) {
    assert.ok(T.isSkipSectionHeading(s), s)
  }
  for (const s of ["History", "Reference implementation", "Notes on the design", "Sources of error", "Tags and labels"]) {
    assert.ok(!T.isSkipSectionHeading(s), s)
  }
})

test("cleanBlocks joins, terminates, dedupes and skips sections", () => {
  const text = T.cleanBlocks([
    {kind: "heading", level: 1, text: "A Fine Title"},
    {kind: "para", text: "Advertisement"},
    {kind: "para", text: "First paragraph.[1] It has two sentences"},
    {kind: "item", text: "• apples", prefix: ""},
    {kind: "item", text: "oranges", prefix: "2."},
    {kind: "item", text: "oranges", prefix: "2."},
    {kind: "row", text: "Born, 1955"},
    {kind: "para", text: "Share"},
    {kind: "para", text: "😀"},
    {kind: "heading", level: 2, text: "References"},
    {kind: "para", text: "Smith, J. (2020). A book."},
    {kind: "heading", level: 3, text: "Primary sources"},
    {kind: "para", text: "More citations."},
    {kind: "heading", level: 2, text: "Legacy"},
    {kind: "para", text: "It lives on."},
    {kind: "heading", level: 2, text: "External links"},
    {kind: "para", text: "Official site"},
  ], en)
  assert.equal(text, [
    "A Fine Title.",
    "First paragraph. It has two sentences",
    "apples.",
    "2. oranges.",
    "Born, 1955.",
    "Legacy.",
    "It lives on.",
  ].join("\n"))
})

test("cleanBlocks can say which block each line came from", () => {
  const lines = []
  const text = T.cleanBlocks([
    {kind: "para", text: "Advertisement"},
    {kind: "para", text: "one\ntwo"},
    {kind: "para", text: "😀"},
    {kind: "item", text: "three"},
  ], {lang: "en-US", lines})
  assert.equal(text, "one\ntwo\nthree.")
  assert.deepEqual(lines, [1, 1, 3])
})

test("cleanBlocks splits a block on line breaks", () => {
  assert.equal(T.cleanBlocks([{kind: "para", text: "line one\nline two\n\n>>12345678\nline three"}], en),
    "line one\nline two\nline three")
})

test("code tokens", () => {
  for (const s of ["6a7c7ef", "0x1f9840a85d5af5bf1d1762f925bdaddc4201f984", "g1ecsuj0q572jr0dhu29q9njtnmw03hyu7tyyvv6",
    "1795991869612", "d41d8cd98f00b204e9800998ecf8427e", "AKIAIOSFODNN7EXAMPLE1234", "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh"]) {
    assert.ok(T.isCodeToken(s), s)
  }
  for (const s of ["decade2020", "face2face", "iPhone15", "2000000000", "deadbeef", "Windows11", "abc123", "covid19",
    "1080p", "internationalization", "h264", "mp3player", "b2b", "y2k", "web3", "3d", "100k"]) {
    assert.ok(!T.isCodeToken(s), s)
  }
})

test("roman numerals parse", () => {
  const cases = {II: 2, III: 3, IV: 4, VI: 6, VIII: 8, IX: 9, XI: 11, XIV: 14, XIX: 19, XXIV: 24, XXXIX: 39, LVIII: 58,
    LXXXIX: 89}
  for (const [r, n] of Object.entries(cases)) assert.equal(T.romanToInt(r), n, r)
  for (const r of ["IIII", "VV", "IC", "XM", "ABC", "", "IIX", "VX"]) assert.equal(T.romanToInt(r), 0, r)
})

const S = require("../extension/sentences.js")

test("sentences: cut where a sentence ends, not at an abbreviation, with their places in the text", () => {
  const text = "Dr. Smith met J. K. Rowling in the U.S. Army museum at 5 p.m. Eastern. It went well! Did it? Yes. It really did, by all accounts.\nA heading.\n1. Install the extension."
  const got = S.split(text)
  assert.deepEqual(got.map(s => s.text), [
    "Dr. Smith met J. K. Rowling in the U.S. Army museum at 5 p.m. Eastern.",
    "It went well! Did it? Yes.",
    "It really did, by all accounts.",
    "A heading.",
    "1. Install the extension.",
  ])
  assert.deepEqual(got.map(s => s.last), [false, false, true, true, true])
  for (const s of got) assert.equal(text.slice(s.start, s.end), s.text)
})

test("sentences: a long paragraph is cut at each sentence", () => {
  const text = "Small speech models now run in a browser tab. That was not true in 2023. The change came quickly, and it came from several small teams at once."
  assert.deepEqual(S.split(text).map(s => s.text), [
    "Small speech models now run in a browser tab.",
    "That was not true in 2023.",
    "The change came quickly, and it came from several small teams at once.",
  ])
})
