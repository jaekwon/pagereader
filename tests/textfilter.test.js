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

// ------------------------------------------------------------ verse numbers

const para = text => ({kind: "para", level: 0, text, prefix: ""})
const said = (texts, opts = en) => T.cleanBlocks(texts.map(t => typeof t == "string" ? para(t) : t), opts)
const scripture = {lang: "en-US", scripture: true}

test("a page of scripture is told by its title, address or heading", () => {
  for (const about of ["Genesis 5 BSB openbible.com /chapter/genesis/5.htm", "John 3:16 - Wikipedia", "biblehub.com /psalms/119.htm",
    "www.esv.org /Genesis+5/", "Surah Maryam", "The New American Bible - IntraText", "1 Corinthians 13 NIV", "Psalm 23", "Douay-Rheims, Genesis Chapter 5"]) {
    assert.ok(T.isScripture(about), about)
  }
  for (const about of ["Notes from the reading group", "Book of Genesis - Wikipedia en.wikipedia.org /wiki/Book_of_Genesis", "John Smith's page",
    "Speech synthesis", "A bibliography of text to speech", "Numbers and Kings of the chessboard"]) {
    assert.ok(!T.isScripture(about), about)
  }
})

test("verse numbers stuck to the first word of each verse are not read", () => {
  assert.equal(said(["1This is the book of the generations of Adam. In the day that God created man, He made him in His own likeness. 2Male and female He created them, and He blessed them. 3When Adam was 130 years old, he had a son; 4and after he had become the father of Seth, Adam lived 800 years. 5I am told he had other sons."]),
    "This is the book of the generations of Adam. In the day that God created man, He made him in His own likeness. Male and female He created them, and He blessed them. When Adam was 130 years old, he had a son; and after he had become the father of Seth, Adam lived 800 years. I am told he had other sons.")
  // across paragraphs, and with a verse missing (Matthew 18:11)
  assert.equal(said(["9And if your eye causes you to sin, gouge it out and throw it away.", "10See that you do not look down on any of these little ones.", "12What do you think?", "13And if he finds it, truly I tell you, he rejoices more over that one sheep."]),
    "And if your eye causes you to sin, gouge it out and throw it away.\nSee that you do not look down on any of these little ones.\nWhat do you think?\nAnd if he finds it, truly I tell you, he rejoices more over that one sheep.")
  // with a quotation mark between the number and the word
  assert.equal(said(["2Jesus invited a little child to stand among them. 3“Truly I tell you,” He said, “unless you change and become like little children, you will never enter the kingdom of heaven. 4Therefore, whoever humbles himself like this little child is the greatest in the kingdom of heaven."]),
    "Jesus invited a little child to stand among them. “Truly I tell you,” He said, “unless you change and become like little children, you will never enter the kingdom of heaven. Therefore, whoever humbles himself like this little child is the greatest in the kingdom of heaven.")
})

test("verse numbers written chapter:verse are not read", () => {
  assert.equal(said(["5:1 This is the book of the generations of Adam. 5:2 Male and female created he them; and blessed them, 5:3 And Adam lived an hundred and thirty years."]),
    "This is the book of the generations of Adam. Male and female created he them; and blessed them, And Adam lived an hundred and thirty years.")
  assert.equal(said(["3:16 For God so loved the world.", "3:17 For God sent not his Son into the world to condemn the world.", "3:18 He that believeth on him is not condemned."]),
    "For God so loved the world.\nFor God sent not his Son into the world to condemn the world.\nHe that believeth on him is not condemned.")
})

test("verse numbers alone on their lines are not read", () => {
  assert.equal(said(["9", "Enosh lived ninety years, and became the father of Kenan.", "10", "Enosh lived after he became the father of Kenan eight hundred fifteen years, and became the father of other sons and daughters.", "11", "All of the days of Enosh were nine hundred five years, then he died.", "12 Kenan lived seventy years, then became the father of Mahalalel."]),
    "Enosh lived ninety years, and became the father of Kenan.\nEnosh lived after he became the father of Kenan eight hundred fifteen years, and became the father of other sons and daughters.\nAll of the days of Enosh were nine hundred five years, then he died.\nKenan lived seventy years, then became the father of Mahalalel.")
})

test("verse numbers after the ends of sentences are not read", () => {
  assert.equal(said(["16 “For God so loved the world that He gave His one and only Son. 17 For God did not send His Son into the world to condemn the world. 18 Whoever believes in Him is not condemned."]),
    "“For God so loved the world that He gave His one and only Son. For God did not send His Son into the world to condemn the world. Whoever believes in Him is not condemned.")
})

test("raised verse numbers typed as characters are not read", () => {
  assert.equal(said(["¹In the beginning God created the heavens and the earth. ²Now the earth was formless and void. ³And God said, “Let there be light.” ¹⁰And it was so."]),
    "In the beginning God created the heavens and the earth. Now the earth was formless and void. And God said, “Let there be light.” ¹⁰And it was so.")
})

test("on a page of scripture, numbers at the heads of lines are verse numbers", () => {
  const verses = ["1 In the beginning God created the heavens and the earth.", "2 Now the earth was formless and void,", "3 and God said, “Let there be light.”", "4 And God saw that the light was good."]
  const bare = "In the beginning God created the heavens and the earth.\nNow the earth was formless and void\nand God said, “Let there be light.”\nAnd God saw that the light was good."
  assert.equal(said(verses, scripture), bare)
  // "1. In the beginning" is how a list is numbered, on a page of scripture too: an outline keeps its numbers
  const outline = ["1. God", "2. Adam and Eve", "3. Creation", "4. The Flood"]
  assert.equal(said(outline, scripture), outline.join("\n"))
  // elsewhere they are left alone: steps and amounts are written the same way
  assert.equal(said(verses), verses.join("\n").replace("void,", "void"))
  const steps = ["1 Preheat the oven.", "2 Mix the flour and the water.", "3 Bake for forty minutes."]
  assert.equal(said(steps), steps.join("\n"))
  // verses that run on after a comma, and one that begins with a word that is also a month
  assert.equal(said(["1 May the LORD answer you in the day of trouble; 2 may He send you help from the sanctuary, 3 and remember all your gifts. 4 May He give you the desires of your heart. 5 May we shout for joy at your victory."], scripture),
    "May the LORD answer you in the day of trouble; may He send you help from the sanctuary, and remember all your gifts. May He give you the desires of your heart. May we shout for joy at your victory.")
})

test("numbers that are not verse numbers stay", () => {
  for (const texts of [
    ["1 cup of flour", "2 eggs", "3 spoons of sugar"],
    ["The runners came 1st, 2nd and 3rd, and the rest came 4th."],
    ["Sizes 1XL, 2XL and 3XL are in stock, in 1kg, 2kg and 3kg bags."],
    ["The letters 1 John, 2 John and 3 John are short."],
    ["1 John", "2 John", "3 John", "Jude"],
    ["The 3 men had 4 dogs and 5 cats."],
    ["It opened in 2019. 3 years later it closed. 4 people lost their jobs. 5 of them sued."],
    ["1 May 2020 was a Friday. 2 May: rain all day. 3 May, sun at last."],
    ["Adam lived 930 years. Seth lived 912 years. Enosh lived 905 years."],
    ["It weighs 3.5 kg, costs 4,500 yen, and arrives at 5:30 pm on 6/7."],
    ["1xx (Informational): The request was received.", "2xx (Successful): The request was accepted.", "3xx (Redirection): Further action is needed.", "4xx (Client Error): The request is bad."],
    ["We let 1bed, 2bed and 3bed flats, with 1day, 2day or 3day notice."],
    ["1bed flat in London from 900 a month", "2bed flat in Leeds from 700 a month", "3bed house in York from 800 a month"],
    // a statute's subsections, each number on its own line
    ["(1)", "In this Act the Convention rights means the rights set out below.", "(2)", "Those Articles are to have effect.", "(3)", "The Articles are set out in Schedule 1."],
  ]) {
    assert.equal(said(texts), texts.join("\n"))
    assert.equal(said(texts, scripture), texts.join("\n"), "on a page of scripture: " + texts[0])
  }
  assert.equal(said(["See Fig. 1 Overview. Then Fig. 2 Results. Then Fig. 3 Discussion."]),
    "See Figure 1 Overview. Then Figure 2 Results. Then Figure 3 Discussion.")
  // a heading is never a verse
  const heading = text => ({kind: "heading", level: 2, text, prefix: ""})
  assert.equal(said([heading("1 Introduction"), "Text.", heading("2 Methods"), "More text.", heading("3 Results"), "The end."], scripture),
    "1 Introduction.\nText.\n2 Methods.\nMore text.\n3 Results.\nThe end.")
})

test("a look-alike never takes a verse number's place", () => {
  // stamps on a list of stories whose ranks count up: the stamps go as furniture, whole, and nothing else does
  assert.equal(said(["1", "8 hrs ago", "A story about 2 things", "2", "9 hrs ago", "A story about another thing", "3", "10 hrs ago", "A third story, about 4 more things", "4", "11 hrs ago", "And a fourth."]),
    "A story about 2 things\nA story about another thing\nA third story, about 4 more things\nAnd a fourth.")
  // "2nd" and "3D" stand between the numbers of a ranking that is dropped; they stay whole
  assert.equal(said(["1", "The 2nd coming of the 3D film", "2", "A 3D printer for 4K screens", "3", "Third story", "4", "Fourth story", "10", "x"]),
    "The 2nd coming of the 3D film\nA 3D printer for 4K screens\nThird story\nFourth story\n10")
  // verses that begin in the middle of a sentence are found between the ones that do not
  assert.equal(said(["1 Paul, a servant of Christ Jesus, called to be an apostle,", "2 the gospel He promised beforehand through His prophets,", "3 regarding His Son, who was a descendant of David,", "4 and who through the Spirit was declared to be the Son of God.", "5 Through Him we received grace and apostleship.", "6 And you also are among those called.", "7 to all in Rome who are loved by God: grace and peace to you."], scripture),
    "Paul, a servant of Christ Jesus, called to be an apostle\nthe gospel He promised beforehand through His prophets\nregarding His Son, who was a descendant of David\nand who through the Spirit was declared to be the Son of God.\nThrough Him we received grace and apostleship.\nAnd you also are among those called.\nto all in Rome who are loved by God: grace and peace to you.")
})

test("the first verse of a passage may begin in a small way", () => {
  assert.equal(said(["16 for God so loved the world that He gave His one and only Son. 17 For God did not send His Son into the world to condemn the world. 18 Whoever believes in Him is not condemned. 19 And this is the verdict."]),
    "for God so loved the world that He gave His one and only Son. For God did not send His Son into the world to condemn the world. Whoever believes in Him is not condemned. And this is the verdict.")
  assert.equal(said(["4In Him was life, and that life was the light of men. 5The light shines in the darkness. 6There came a man who was sent from God. 7He came as a witness."]),
    "In Him was life, and that life was the light of men. The light shines in the darkness. There came a man who was sent from God. He came as a witness.")
  // but a measure before a ranking is no verse
  assert.equal(said(["The 5in screen is small.", "6", "Sixth story", "7", "Seventh story", "8", "Eighth story"]),
    "The 5in screen is small.\nSixth story\nSeventh story\nEighth story")
})

test("after a plain line that says the footnotes begin, the notes are not read", () => {
  // all in one block, as on biblehub.com; what follows the block is read again
  const blocks = ["The last verse of the chapter.", "Footnotes:\n\n2 a Cited in Matthew 19:4\n2 b Hebrew Adam", "Copyright line.", "More of the page."]
  assert.equal(said(blocks), "The last verse of the chapter.\nCopyright line.\nMore of the page.")
  assert.equal(said(blocks, {lang: "en-US", keepSections: true}),
    "The last verse of the chapter.\nFootnotes:\n2 a Cited in Matthew 19:4\n2 b Hebrew Adam\nCopyright line.\nMore of the page.")
  // each note its own block: they end at the first block that is not written as a note
  assert.equal(said(["The last verse.", "Footnotes", "a Or the man", "b. Hebrew Adam", "[c] Greek pleased God", "5:3 Or begot", "* Some manuscripts omit this", "The next thing on the page.", "a note-like line that is read, the notes being over"]),
    "The last verse.\nThe next thing on the page.\na note-like line that is read, the notes being over")
  // in a list of contents it is only an entry
  const item = text => ({kind: "item", level: 0, text, prefix: ""})
  assert.equal(said([item("Preface"), item("Footnotes"), item("a short entry")]), "Preface.\nFootnotes.\na short entry.")
})

test("a copyright notice at the foot of the page is not read", () => {
  const notice = "The Berean Bible (Berean.Bible) Berean Study Bible (BSB) © 2016, 2020 by Bible Hub and Berean.Bible. Used by Permission. All rights Reserved."
  assert.equal(said(["The last verse.", notice, "OpenBible.com"]), "The last verse.")
  assert.equal(said(["The last verse.", "Copyright 2026 Example Media. Some text follows it."]), "The last verse.")
  // only at the foot, and never the whole of what there is to read
  const lines = []
  assert.equal(T.cleanBlocks(["All rights reserved, said the sign on the door.", "He went in anyway.", "Visit example.com"].map(para), {lang: "en-US", lines}),
    "All rights reserved, said the sign on the door.\nHe went in anyway.\nVisit example.com")
  assert.deepEqual(lines, [0, 1, 2])
  const only = "Copyright 2026 Example Media, which is all that this page has to say for itself."
  assert.equal(said([only]), only)
  // the looser pass keeps everything
  const long = "Copyright 2026 Example Media, with a long line of other words after it."
  assert.equal(said(["The last verse.", long]), "The last verse.")
  assert.equal(said(["The last verse.", long], {lang: "en-US", keepSections: true}), "The last verse.\n" + long)
  const kept = []
  T.cleanBlocks(["One.", "Two.", "Used by permission."].map(para), {lang: "en-US", lines: kept})
  assert.deepEqual(kept, [0, 1])
})

table("numbered books of the Bible are said as they are spoken", [
  ["(1 Chronicles 1:1–3)", "(First Chronicles 1:1 to 3)"],
  ["See 2 Corinthians and 1 Thessalonians.", "See Second Corinthians and First Thessalonians."],
  ["Read 1 John 4:8, 2 Peter 3:9 and 3 John 4.", "Read First John 4:8, Second Peter 3:9 and Third John 4."],
  ["The 2 John Deere tractors and 3 Peter Pan actors", "The 2 John Deere tractors and 3 Peter Pan actors"],
  ["and he died. {S} And Seth lived {x} long", "and he died. {S} And Seth lived {x} long"],
])

table("on a page of scripture, the marks set in braces between verses are dropped", [
  ["and he died. {S} And Seth lived { } long {P}", "and he died. And Seth lived long"],
  ["a {name} stays", "a {name} stays"],
], scripture)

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
