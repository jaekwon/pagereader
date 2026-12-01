// PageReader page extractor.
//
// Injected into the page (after textfilter.js) when the user asks for it to
// be read. Walks the rendered page and returns the text worth speaking:
//
//   1. picks the part of the page that holds the content (an <article>, a
//      <main>, or the whole body), starting at the selection if there is one
//   2. walks it block by block, leaving out what is hidden and what is page
//      furniture: menus, ads, cookie notices, share bars, related links,
//      footers, footnote marks, icons, code listings, grids of numbers, and
//      the verse numbers of a scripture
//   3. hands the blocks to the text filter, which rewords or drops what the
//      speech engine would spell out or mispronounce
//   4. keeps a note of which part of the page each line of that text came
//      from, so the sentence being spoken can be shown on the page (locate.js)
//
// If the careful pass leaves almost nothing (a page built in an unusual way),
// it tries again with the guesswork switched off, and if that finds nothing at
// all it falls back to the page's plain text.
//
// The value of the last expression is returned to the service worker.

(() => {
  "use strict"

  const T = globalThis.PageReaderText
  const opts = globalThis.__pagereaderOpts || {}
  const MAX_LENGTH = 500000
  const english = /^en\b/i.test(opts.lang || "en")

  const body = document.body
  if (!body) return {text: "", mode: "empty", title: document.title, lang: document.documentElement.lang || ""}


  // ------------------------------------------------------------------ rules

  const SKIP_TAGS = new Set(["script", "style", "noscript", "template", "svg", "canvas", "video", "audio", "iframe",
    "frame", "object", "embed", "select", "datalist", "textarea", "input", "button", "progress", "meter", "map", "area",
    "head", "link", "meta", "title", "nav", "math", "mjx-container", "dialog", "img", "picture", "source", "track",
    "hr", "wbr", "param", "base", "menu", "label", "del", "s", "strike", "rt", "rp"])

  const SKIP_ROLES = new Set(["navigation", "banner", "contentinfo", "complementary", "search", "menu", "menubar",
    "menuitem", "toolbar", "tablist", "tab", "dialog", "alertdialog", "alert", "status", "marquee", "timer", "tooltip",
    "button", "switch", "checkbox", "radio", "slider", "spinbutton", "combobox", "listbox", "option", "scrollbar",
    "img", "doc-endnotes", "doc-bibliography", "doc-noteref", "doc-toc", "doc-pagebreak", "doc-backlink",
    "doc-footnote"])

  // Elements that are furniture on any site.
  const JUNK_SELECTOR = [
    "ins.adsbygoogle", "amp-ad", "amp-embed", "amp-sticky-ad", "gpt-ad", "ad-slot",
    '[id^="google_ads"]', '[id^="div-gpt-ad"]', '[id^="taboola"]', '[id^="outbrain"]', '[class*="OUTBRAIN"]',
    "[data-ad-slot]", "[data-ad-client]", "[data-ad-unit]", "[data-adunit]", "[data-google-query-id]",
    "[data-freestar-ad]", "[data-ad]", "[data-ad-container]",
  ].join(",")

  // Words in a class or id that mark furniture. Matched against whole words
  // ("ad-slot" has the word "ad"; "header" and "shadow" do not).
  const JUNK_WORDS = new Set([
    "ad", "ads", "adv", "advert", "adverts", "advertisement", "advertisements", "advertising", "advertorial",
    "adsense", "adslot", "adunit", "adbox", "adwrap", "adwrapper", "adcontainer", "adzone", "adblock", "nativead",
    "sponsor", "sponsors", "sponsored", "sponsorship", "promo", "promos", "promoted", "promotion", "promotions",
    "outbrain", "taboola", "dfp", "doubleclick", "revcontent", "mgid", "zergnet",
    "cookie", "cookies", "consent", "gdpr", "ccpa", "onetrust", "cookiebot", "trustarc", "paywall", "regwall",
    "newsletter", "newsletters", "subscribe", "subscription", "signup", "optin",
    "popup", "popover", "modal", "lightbox", "tooltip", "tooltips", "dropdown", "flyout", "offcanvas", "drawer",
    "toast", "snackbar",
    "share", "shares", "sharing", "sharebar", "social", "socials",
    "breadcrumb", "breadcrumbs", "pagination", "pager", "paginator", "nav", "navbar", "navigation", "menu", "menubar",
    "sidebar", "sidenav", "footer", "masthead", "topbar", "toolbar", "skiplink", "skip",
    "related", "recommended", "recommendations", "recirc", "recirculation", "trending", "popular", "mostread",
    "mostpopular",
    "widget", "widgets", "toc", "tagcloud", "noprint", "credit", "credits", "thumbcaption",
    "meta", "postmeta", "dateline", "timestamp", "datetime", "postinfo", "tags", "taglist", "keywords",
    "infobox", "navbox", "reflist", "references", "metadata", "ambox", "catlinks", "printfooter", "editsection",
    "sistersitebox",
  ])

  // Text put there for screen readers only: off-screen labels and skip links.
  const SR_WORDS = new Set(["sr", "screenreader", "visuallyhidden", "visually", "offscreen", "assistive", "a11y"])

  // Icon fonts: their text is a ligature name ("arrow_drop_down") or a
  // private-use glyph, never something to read.
  const ICON_WORDS = new Set(["fa", "fas", "far", "fab", "fal", "fad", "glyphicon", "material", "icon", "icons",
    "octicon", "bi", "ion", "dashicons", "mdi", "ti", "lucide", "feather", "symbol", "symbols", "emoji", "svgicon"])

  const JUNK_LABEL = /advertis|sponsor|cookie|consent|\bshare\b|social media|breadcrumb|pagination|\brelated\b|recommend|newsletter|subscribe|sign ?up|navigation|\bmenu\b|sidebar|\bfooter\b|toolbar|table of contents|skip to/i

  const BLOCK_INSIDE_CELL = "p, div, ul, ol, table, h1, h2, h3, h4, h5, h6, blockquote, pre, li, section, article"

  // Verse numbers. A number by itself in an element whose class says what it
  // is ("versenum", "verse-number", "reftext", "chapternum") is one anywhere.
  // The other words, and numbers with no word at all, are only believed on a
  // page of scripture or when the numbers count up as verses do.
  const VERSE_MARK = /^[(\[]?\d{1,3}(?:[:.]\d{1,3})?[)\]]?[.:]?$/
  const VERSE_WORDS = new Set(["verse", "verses", "vers", "versenum", "versenumber", "verseno", "versenr", "vnum",
    "vref", "reftext", "bcv", "versiculo"])
  // the chapter number, where it stands in for the number of verse 1 at the head of the chapter's text
  const CHAPTER_WORDS = new Set(["chapter", "chap", "chapternum", "chapternumber"])
  const WEAK_VERSE_WORDS = new Set(["v", "vs", "vn", "c", "num", "number", "no", "label"])
  const VERSE_BOX = "[data-usfm], [data-verse], [data-verse-id], [data-vid], [data-osis]"

  // Footnote marks that are not raised: "them,a" where "a" is a link to the note.
  const NOTE_WORDS = new Set(["fn", "fnref", "fnmark", "footnote", "footnotes", "footnoteref", "footnotemark",
    "footnotelink", "noteref", "notemark", "enref", "endnote", "endnoteref", "ftn", "ftnref", "sdfootnoteanc",
    "sdendnoteanc"])

  // Is this a page of scripture? Its title, address or main heading says so:
  // "Genesis 5 BSB", "/bible/john/3", "Surah Maryam".
  const BOOKS = "Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Joshua|Judges|Ruth|Samuel|Kings|Chronicles|Ezra|" +
    "Nehemiah|Esther|Job|Psalms?|Proverbs|Ecclesiastes|Song of (?:Songs|Solomon)|Isaiah|Jeremiah|Lamentations|" +
    "Ezekiel|Daniel|Hosea|Joel|Amos|Obadiah|Jonah|Micah|Nahum|Habakkuk|Zephaniah|Haggai|Zechariah|Malachi|" +
    "Matthew|Mark|Luke|John|Acts|Romans|Corinthians|Galatians|Ephesians|Philippians|Colossians|Thessalonians|" +
    "Timothy|Titus|Philemon|Hebrews|James|Peter|Jude|Revelation|Tobit|Judith|Sirach|Baruch|Maccabees|Nephi|" +
    "Mosiah|Alma|Helaman|Moroni"
  const SCRIPTURE = new RegExp("bibl(?:e|ia)|\\b(?:bibel|scriptures?|gospels?|psalms?|testament|qur'?an|koran|" +
    "surah?|torah|tanakh|talmud|mishnah|book of mormon|septuagint|vulgate|bhagavad|dhammapada|upanishads?)\\b|" +
    "\\b(?:" + BOOKS + ")[\\s+_.,/-]*(?:chapter[\\s+_./-]*)?\\d{1,3}\\b", "i")
  const scripture = "scripture" in opts ? !!opts.scripture : (() => {
    let about = document.title + " " + location.hostname + " "
    try { about += decodeURIComponent(location.pathname) } catch (err) { about += location.pathname }
    const h1 = document.querySelector("h1")
    if (h1) about += " " + h1.textContent.slice(0, 200)
    return SCRIPTURE.test(about)
  })()

  // The text of an element that holds one short run of text and nothing else
  // (however deeply wrapped), or null.
  function soleText(el) {
    let node = el
    for (let depth = 0; depth < 6; depth++) {
      let only = null
      for (let c = node.firstChild; c; c = c.nextSibling) {
        if (c.nodeType == 3 ? !c.nodeValue.trim() : c.nodeType != 1) continue      // white space, comments
        if (only) return null
        only = c
      }
      if (!only) return null
      if (only.nodeType == 3) return only.nodeValue.length <= 24 ? only.nodeValue.trim() : null
      node = only
    }
    return null
  }

  // Elements that hold only a number and count up through the page one by
  // one, as verse numbers do (footnote marks and line numbers too). Found in
  // one pass, the first time one is asked about.
  let counting = null
  function countsUp(el) {
    if (!counting) {
      counting = new Set()
      const groups = new Map()
      const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT)
      let looked = 0
      for (let node = walker.nextNode(); node && looked < 20000; node = walker.nextNode()) {
        if (node.nodeValue.length > 24) continue
        const text = node.nodeValue.trim()
        if (!text || !VERSE_MARK.test(text)) continue
        looked++
        // the outermost element set in the line of text that holds just this number
        let mark = null
        for (let up = node.parentElement; up && up !== body && soleText(up) === text; up = up.parentElement) {
          const display = getComputedStyle(up).display
          if (!display.startsWith("inline") && display != "contents") break
          mark = up
        }
        if (!mark) continue
        // numbers marked up the same way, in the same kind of place, are one numbering
        const key = mark.localName + "." + (mark.getAttribute("class") || "").replace(/\d+/g, "#") + "<" +
          (mark.parentElement ? mark.parentElement.localName : "")
        if (!groups.has(key)) groups.set(key, [])
        groups.get(key).push({mark, n: Number(/\d+(?=\D*$)/.exec(text)[0])})      // of "5:2", the 2
      }
      for (const group of groups.values()) {
        let steps = 0
        for (let i = 1; i < group.length; i++) if (group[i].n == group[i - 1].n + 1) steps++
        if (steps >= 2 && steps >= 0.5 * (group.length - 1)) for (const {mark} of group) counting.add(mark)
      }
    }
    return counting.has(el)
  }

  // Sites common enough to deserve their own rules.
  const SITES = [
    {
      test: () => document.body.classList.contains("mediawiki") || /(^|\.)wikipedia\.org$/.test(location.hostname),
      root: "#mw-content-text",
      skip: ".infobox, .infobox_v2, .navbox, .vertical-navbox, .sidebar, .reflist, .refbegin, ol.references, " +
        ".mw-references-wrap, .hatnote, .ambox, .mbox-small, .tmbox, .sistersitebox, .side-box, .portalbox, " +
        ".metadata, .catlinks, .printfooter, .thumbcaption, .gallery, .toc, #toc, .mw-editsection, sup.reference, " +
        ".mw-cite-backlink, .shortdescription, .authority-control, #coordinates, .IPA, .ext-phonos, .noexcerpt, " +
        ".mw-empty-elt, .navigation-not-searchable, figcaption, .mw-jump-link, .noprint",
    },
    {
      test: () => /(^|\.)(4chan|4channel)\.org$/.test(location.hostname),
      skip: ".postInfo, .file, .fileText, .backlink, .quotelink, .sideArrows, .navLinks, .boardBanner, " +
        ".globalMessage, #boardNavDesktop, #boardNavDesktopFoot, #boardNavMobile, .adl, .adg-rects, .middlead, " +
        ".bottomad, .topad, .postMenuBtn, .mobile, #blotter, .pagelist, #absbot, .summary, .abbr, .danbo-slot, " +
        ".postLink, .deadlink, #togglePostFormLink, .closed, .stickyIcon, .closedIcon, .bottomCtrl, " +
        ".deleteform, .stylechanger, .navLinksBot, #ctrl-top, #postForm",
    },
    {
      // a repository's front page, or one rendered document: the document is the content
      test: () => location.hostname == "github.com",
      root: () => {
        const docs = document.querySelectorAll("article.markdown-body")
        return docs.length == 1 ? docs[0] : null
      },
    },
    {
      test: () => location.hostname == "news.ycombinator.com",
      skip: ".comhead, .navs, .reply, .votelinks, .pagetop, .yclinks, .morelink, .subtext, .rank, .sitebit, " +
        ".hnmore, #pagespace, .title > .rank",
    },
  ]
  const site = SITES.find(s => { try { return s.test() } catch (e) { return false } })


  // ------------------------------------------------------------ start point

  // "Read from here": with a selection, reading starts at its first character.
  let startRange = null
  let startNode = null
  let startOffset = 0
  const forced = new Set()      // ancestors of the start point are never skipped
  {
    // the service worker notes the selection at the click; without that, use the selection as it is now
    let r = null
    if ("__pagereaderStart" in globalThis) {
      r = globalThis.__pagereaderStart
      delete globalThis.__pagereaderStart
      if (r && !r.startContainer.isConnected) r = null
    } else {
      const sel = window.getSelection()
      if (sel && sel.rangeCount && !sel.isCollapsed) r = sel.getRangeAt(0)
    }
    if (r) {
      startRange = document.createRange()
      startRange.setStart(r.startContainer, r.startOffset)
      startRange.collapse(true)
      if (r.startContainer.nodeType == 3) {
        startNode = r.startContainer
        startOffset = r.startOffset
      }
      for (let n = r.startContainer; n; n = n.parentNode || (n.getRootNode && n.getRootNode().host)) {
        if (n.nodeType == 1) forced.add(n)
      }
    }
  }

  // Where a point lies relative to the start: -1 before, 0 at, 1 after.
  function compareToStart(node, offset) {
    try {
      return startRange.comparePoint(node, offset)
    } catch (err) {
      // the node lives in a shadow tree: place it by its outermost host
      let host = node
      for (;;) {
        const r = host.getRootNode && host.getRootNode()
        if (r && r.host) host = r.host
        else break
      }
      if (host === node) return 1
      try { return startRange.comparePoint(host, 0) } catch (err2) { return 1 }
    }
  }


  // ---------------------------------------------------------- content root

  function chooseRoot() {
    if (site && site.root) {
      const el = typeof site.root == "function" ? site.root() : document.querySelector(site.root)
      if (el && el.innerText.length > 200) return el
    }
    const bodyLen = body.innerText.length
    if (bodyLen < 200) return body
    let best = body
    let bestLen = Infinity
    const candidates = document.querySelectorAll('main, [role="main"], article, [itemprop="articleBody"], ' +
      "#content, #main, #main-content, #article, .article, .post, .entry-content, .post-content, .article-content, " +
      ".article-body, .post-body, .story-body, .markdown-body, .prose, #readme")
    let seen = 0
    for (const el of candidates) {
      if (el === body) continue
      if (++seen > 60) break
      const len = el.innerText.length
      // the innermost container that still holds a good part of the page
      if (len >= 0.4 * bodyLen && len >= 250 && len < bestLen) {
        best = el
        bestLen = len
      }
    }
    return best
  }


  // ---------------------------------------------------------------- walker

  function run(strict) {
    let root = chooseRoot()
    if (startRange && !root.contains(startRange.startContainer)) root = body
    const rootLen = Math.max(1, root.innerText.length)

    const blocks = []
    let buf = []
    let bufNodes = []       // the text nodes the block in progress is made of, and as strings the breaks and gaps between them
    let chars = 0
    let started = !startRange
    const olNumbers = new Map()
    let pendingPrefix = ""

    // An element holding a large share of the content is never furniture,
    // whatever its class says (a <body class="has-sidebar">, an app shell
    // marked aria-hidden while a cookie dialog is open).
    function isBig(el) {
      if (el.textContent.length < 0.25 * rootLen) return false
      return el.innerText.length >= 0.25 * rootLen
    }

    function wordsOf(el) {
      const cls = typeof el.className == "string" ? el.className : (el.getAttribute("class") || "")
      const raw = cls + " " + (el.id || "")
      if (raw.length < 2) return null
      return raw.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/)
    }

    function hasWord(words, set) {
      for (const w of words) if (set.has(w)) return true
      return false
    }

    function isHidden(el, cs) {
      if (el.getAttribute("aria-hidden") == "true" && !isBig(el)) return true
      if (cs.contentVisibility == "hidden") return true
      const pos = cs.position
      if (pos == "absolute" || pos == "fixed") {
        if (/rect\((?:0(?:px)?[, ]+){3}0(?:px)?\)|rect\(1px[, ]+1px[, ]+1px[, ]+1px\)/.test(cs.clip)) return true
        if (/inset\((?:50|100)%\)/.test(cs.clipPath)) return true
        const r = el.getBoundingClientRect()
        const clips = cs.overflowX != "visible" || cs.overflowY != "visible"
        if (r.width <= 1 && r.height <= 1 && clips) return true
        if (r.width > 0 && (r.right + window.scrollX < 0 || r.bottom + window.scrollY < 0)) return true   // parked off-screen
      } else if ((cs.overflowY == "hidden" || cs.overflowY == "clip") && el.offsetHeight == 0 && el.clientHeight == 0 &&
          !cs.display.startsWith("inline") && el.textContent.trim()) {
        return true       // a collapsed panel
      }
      return false
    }

    function isFootnoteRef(el) {
      const text = el.textContent.trim()
      if (text.length > 12) return false
      if (/^(?:st|nd|rd|th|er?|re|e|ème|º|ª)$/i.test(text)) return false      // ordinals: 1st, 2e
      if (el.querySelector("a")) return true
      const link = el.closest("a")
      if (link && soleText(link) === text) return true                         // the link is the mark: <a><sup>b</sup></a>
      return /\b(?:ref|reference|cite|citation|footnote|fn|note|endnote)\b/i.test((el.className || "") + " " + (el.id || ""))
    }

    function isSmallOrRaised(el, cs) {
      const align = cs.verticalAlign
      if (el.localName == "sup" || align == "super" || align == "top" || align == "text-top") return true
      const parent = el.parentElement
      return !!parent && parseFloat(cs.fontSize) <= 0.86 * parseFloat(getComputedStyle(parent).fontSize)
    }

    // The first text inside `box` belongs to `el`.
    function leads(box, el) {
      const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.nodeValue.trim()) return el.contains(node)
      }
      return false
    }

    // A verse number (or the chapter number that stands in for verse 1) set in
    // the text of a scripture: left out, as it is when the text is read aloud.
    function isVerseNumber(el, name, cs, inline, st) {
      if (st.kind == "heading") return false
      const mark = soleText(el)
      if (mark == null || !VERSE_MARK.test(mark)) return false
      const words = wordsOf(el)
      if (words && (hasWord(words, VERSE_WORDS) || (scripture && hasWord(words, WEAK_VERSE_WORDS)))) return true
      const box = el.parentElement
      if (words && box && hasWord(words, CHAPTER_WORDS)) {
        // only at the head of a paragraph of text: "Chapter 5" in a list of contents is not this
        const para = box.closest("p, div, li, td, blockquote, section, article")
        if (para && leads(para, el) && para.textContent.length >= mark.length + 60) return true
      }
      if (!inline) return false
      if (box && (box.matches(VERSE_BOX) || hasWord(wordsOf(box) || [], VERSE_WORDS)) && leads(box, el)) return true
      // no word for it: numbers that count up like verses, set small or raised, or bare ("2", not "2.",
      // which is how a list is numbered) on a page of scripture
      return countsUp(el) && (isSmallOrRaised(el, cs) || (scripture && /^\d+(?::\d+)?$/.test(mark)))
    }

    // A footnote mark that is not a raised one: a letter, number or sign that
    // is a link to its note, or is named as one ("them,a", "man.”b").
    function isNoteMark(el, name, cs) {
      const mark = soleText(el)
      if (mark == null) return false
      const bare = mark.replace(/^[(\[]|[)\]]$/g, "")
      if (!/^(?:\p{L}|\p{Ll}{2}|\d{1,3}|[*†‡§¶#]{1,3})$/u.test(bare)) return false
      const link = name == "a" ? el : (el.querySelector("a") || el.closest("a"))
      if (hasWord(wordsOf(el) || [], NOTE_WORDS)) return true
      if (!link || (link !== el && soleText(link) !== mark)) return false
      if (hasWord(wordsOf(link) || [], NOTE_WORDS)) return true
      const href = link.getAttribute("href") || ""
      if (!/^#./.test(href)) return false
      // a link to a place on this page: set small or raised, or stuck to the word before it
      if (el.querySelector("sup") || isSmallOrRaised(el, cs)) return true
      const before = buf.length ? buf[buf.length - 1] : ""
      return /^(?:\p{Ll}|\d{1,3}|[*†‡§¶#]{1,3})$/u.test(bare) && /[^\s(\[“"‘']$/.test(before)
    }

    function alnumLength(text) {
      return (text.match(/[\p{L}\p{N}]/gu) || []).length
    }

    function linkDensity(el) {
      const links = el.getElementsByTagName("a")
      if (!links.length) return null
      // counted in letters and digits, so brackets and slashes between links do not dilute it
      const total = alnumLength(el.textContent)
      if (!total || total > 2000) return null
      let linked = 0
      let count = 0
      for (const a of links) {
        const len = alnumLength(a.textContent)
        if (len) { linked += len; count++ }
      }
      return {ratio: linked / total, count}
    }

    // Blocks made of links: a menu or a row of links, a pair of headline
    // teasers, a lone tag such as "Culture".
    function isLinkFurniture(el, name) {
      const d = linkDensity(el)
      if (!d) return false
      if (d.count >= 3) return d.ratio >= 0.75
      if (d.ratio < 0.9) return false
      const words = el.textContent.trim().split(/\s+/).length
      if (d.count == 2) return words >= 8
      return words <= 3 && name != "li" && name != "td" && name != "th" && name != "dt" && name != "dd"
    }

    // true = leave this element and everything in it out
    function isJunk(el, name, cs, inline) {
      if (el.matches(JUNK_SELECTOR)) return true
      if (site && site.skip && el.matches(site.skip)) return true
      if (name == "sup" && isFootnoteRef(el)) return true
      if (name == "figcaption") {
        const fig = el.closest("figure")
        if (!fig || fig.querySelector("img, picture, video, svg, iframe, canvas")) return true
      }
      const role = el.getAttribute("role")
      if (role && SKIP_ROLES.has(role) && !isBig(el)) return true
      if ((name == "aside" || name == "footer") && !isBig(el)) return true
      if (name == "header" && (role == "banner" || !el.closest("article, main, [role=main]")) &&
          !el.querySelector("h1") && !isBig(el)) return true

      const words = wordsOf(el)
      if (words) {
        if (hasWord(words, ICON_WORDS) && el.textContent.length <= 40) return true
        if (hasWord(words, SR_WORDS) && el.textContent.length <= 200) return true
      }
      if (!strict) return false

      // the rest is guesswork, used only on the careful pass
      if (cs.position == "fixed" && !isBig(el)) return true
      if (inline) return false
      if (words && hasWord(words, JUNK_WORDS) && !isBig(el)) return true
      const label = el.getAttribute("aria-label")
      if (label && JUNK_LABEL.test(label) && !isBig(el)) return true
      if (name == "form" && el.textContent.length < 600 &&
          el.querySelector('input[type="email"], input[type="password"], input[type="search"]')) return true
      if (!el.closest("h1, h2, h3, h4, h5, h6") && isLinkFurniture(el, name) && !isBig(el)) return true
      return false
    }

    function isProsePre(el) {
      const text = el.textContent
      if (text.length > 0.4 * rootLen) return true        // the page is one plain-text document
      if (el.querySelector("code")) return false
      if (/\b(?:code|highlight|hljs|prism|language|lang|syntax|shell|console|terminal|sourceCode|brush)\b/i.test(
          (el.className || "") + " " + ((el.parentElement && el.parentElement.className) || ""))) return false
      const symbols = (text.match(/[{}();=<>\[\]$#|\\\/_`~^*+]/g) || []).length
      return text.length > 200 && symbols / text.length < 0.02 && /[a-z]{3,} [a-z]{2,} [a-z]{2,}[^]*[.!?]\s/.test(text)
    }

    // A grid of short facts or numbers: tedious and meaningless when read out.
    function isDataGrid(table) {
      if (table.getAttribute("role") == "presentation" || table.getAttribute("role") == "none") return false
      const rows = table.rows
      if (!rows || rows.length < 4) return false
      let cells = 0
      let chars = 0
      let wide = 0
      const n = Math.min(rows.length, 30)
      for (let i = 0; i < n; i++) {
        const row = rows[i]
        if (row.cells.length >= 3) wide++
        for (const cell of row.cells) {
          if (cell.querySelector(BLOCK_INSIDE_CELL)) return false      // a layout table
          cells++
          chars += cell.textContent.trim().length
        }
      }
      return wide >= 0.6 * n && cells > 0 && chars / cells < 40
    }

    function isSimpleRow(tr) {
      const cells = tr.cells
      if (!cells || cells.length < 2) return false
      for (const cell of cells) {
        if (cell.textContent.length > 300 || cell.querySelector(BLOCK_INSIDE_CELL)) return false
      }
      return true
    }

    // The number an ordered list shows beside an item.
    function ordinalOf(li, list) {
      let numbers = olNumbers.get(list)
      if (!numbers) {
        numbers = new Map()
        const items = [...list.children].filter(c => c.localName == "li")
        const step = list.reversed ? -1 : 1
        let n = list.hasAttribute("start") ? list.start : (list.reversed ? items.length : 1)
        for (const item of items) {
          if (item.hasAttribute("value")) n = item.value
          numbers.set(item, n)
          n += step
        }
        olNumbers.set(list, numbers)
      }
      return numbers.get(li)
    }

    // A raised number is a power after a figure or a unit ("10⁶", "m²") and a
    // footnote mark after a word. Returns true when it has dealt with it.
    function raisedNumber(el) {
      const text = el.textContent.trim()
      if (!/^[-−]?\d{1,3}$/.test(text)) return false
      const before = buf.join("").slice(-12)
      const afterFigure = /\d$/.test(before)
      const afterUnit = /(?:^|[^\p{L}])\p{L}{1,2}$/u.test(before)
      if (!afterFigure && !afterUnit) return true                    // a footnote mark: say nothing
      bufNodes.push(" ")
      if (!english) buf.push(" " + text + " ")
      else if (text == "2" && afterUnit) buf.push(" squared ")
      else if (text == "3" && afterUnit) buf.push(" cubed ")
      else buf.push(" to the power " + text.replace("−", "-") + " ")
      return true
    }

    function flush(st) {
      if (!buf.length) return
      const text = buf.join("").replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").trim()
      const nodes = bufNodes
      buf = []
      bufNodes = []
      if (!text) return
      blocks.push({kind: st.kind, level: st.level, text, prefix: pendingPrefix, nodes})
      pendingPrefix = ""
      chars += text.length
    }

    function childrenOf(el) {
      const shadow = (globalThis.chrome && chrome.dom && chrome.dom.openOrClosedShadowRoot)
        ? chrome.dom.openOrClosedShadowRoot(el) : el.shadowRoot
      if (shadow) return shadow.childNodes
      if (el.localName == "slot") {
        const assigned = el.assignedNodes({flatten: true})
        if (assigned.length) return assigned
      }
      return el.childNodes
    }

    function walkChildren(el, st) {
      const kids = childrenOf(el)
      for (let i = 0; i < kids.length && chars <= MAX_LENGTH; i++) walk(kids[i], st)
    }

    function textNode(node, st) {
      let s = node.nodeValue
      if (!s) return
      if (!started) {
        if (node === startNode) s = s.slice(startOffset)
        else if (compareToStart(node, 0) < 0) return
        started = true
      }
      if (!st.visible) return
      if (st.space == "normal") {
        s = s.replace(/\s+/g, " ")
      } else if (st.space == "lines") {           // white-space: pre-wrap, as in posted comments
        s = s.replace(/[ \t\f\v\r]+/g, " ")
      } else {                                    // hard-wrapped plain text: a blank line ends a paragraph
        s = s.replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{2,}/g, "\u0001").replace(/\n/g, " ")
          .replace(/\u0001/g, "\n")
      }
      buf.push(s)
      bufNodes.push(node)
    }

    function walk(node, st) {
      if (node.nodeType == 3) return textNode(node, st)
      if (node.nodeType != 1) return
      const el = node
      const name = el.localName
      if (!started && compareToStart(el, el.childNodes.length) < 0) return   // wholly before the start
      if (name == "br") {
        buf.push("\n")
        bufNodes.push("\n")
        return
      }
      const isForced = forced.has(el)
      if (SKIP_TAGS.has(name) && !(isForced && name != "script" && name != "style")) return

      const cs = getComputedStyle(el)
      const display = cs.display
      if (display == "none") return
      const heading = /^h[1-6]$/.test(name) || el.getAttribute("role") == "heading"
      // a floated first letter (a drop cap) is still part of its word
      const dropCap = cs.float != "none" && el.textContent.trim().length <= 2
      // some sites lay a heading out inline beside an edit link: it is a block all the same
      const inline = !heading && (dropCap || display.startsWith("inline") || display == "contents" ||
        display.startsWith("ruby") || display.startsWith("table-column"))
      if (!isForced && (isHidden(el, cs) || isJunk(el, name, cs, inline))) return
      if (!isForced && !heading) {
        if (isVerseNumber(el, name, cs, inline, st)) {
          buf.push(" ")           // the verses either side stay two sentences
          bufNodes.push(" ")
          return
        }
        if (inline && isNoteMark(el, name, cs)) return
      }
      if (name == "sup" && raisedNumber(el)) return

      const visible = cs.visibility == "visible" && parseFloat(cs.fontSize) > 0
      const ws = cs.whiteSpace || ""
      const space = st.space == "unwrap" ? "unwrap" : (/pre/.test(ws) ? "lines" : "normal")

      if (inline) {
        // inline boxes, and inline pieces pushed apart by margins or padding, are separate words
        const box = !dropCap && (display.startsWith("inline-") || display.startsWith("table"))
        const before = box || (!dropCap && parseFloat(cs.marginLeft) + parseFloat(cs.paddingLeft) >= 2)
        const after = box || (!dropCap && parseFloat(cs.marginRight) + parseFloat(cs.paddingRight) >= 2)
        if (before) { buf.push(" "); bufNodes.push(" ") }
        walkChildren(el, (visible == st.visible && space == st.space) ? st : {...st, visible, space})
        if (after) { buf.push(" "); bufNodes.push(" ") }
        return
      }

      // a block: close the one in progress, read this one, close it
      flush(st)
      let next = {kind: st.kind == "heading" || st.kind == "item" ? st.kind : "para", level: st.level, visible, space}

      if (/^h[1-6]$/.test(name)) {
        next = {...next, kind: "heading", level: Number(name[1])}
      } else if (el.getAttribute("role") == "heading") {
        next = {...next, kind: "heading", level: Number(el.getAttribute("aria-level")) || 2}
      } else if (name == "li") {
        next = {...next, kind: "item"}
        const list = el.parentElement
        pendingPrefix = ""
        // an item the reading starts inside of is not announced by its number
        if (list && list.localName == "ol" && cs.listStyleType != "none" && !isForced) {
          pendingPrefix = ordinalOf(el, list) + "."
        }
      } else if (name == "dt" || name == "summary" || name == "caption") {
        next = {...next, kind: "item"}
      } else if (name == "p" || name == "blockquote" || name == "dd") {
        next = {...next, kind: st.kind == "item" ? "item" : "para"}
      } else if (name == "details" && !el.open) {
        const summary = el.querySelector(":scope > summary")
        if (summary) walk(summary, next)
        flush(next)
        return
      } else if (name == "pre") {
        if (!isForced && !isProsePre(el)) return
        next = {...next, kind: "para", space: "unwrap"}
      } else if (name == "table") {
        if (!isForced && isDataGrid(el)) return
      } else if (name == "tr" && isSimpleRow(el)) {
        // a row of short cells is read as one line, cells set apart by commas
        const cells = []
        const rowNodes = []
        for (const cell of el.cells) {
          const mark = blocks.length
          walk(cell, {...next, kind: "para"})
          flush(next)
          const made = blocks.splice(mark)
          const parts = made.map(b => b.text.replace(/\n/g, " "))
          for (const p of parts) chars -= p.length
          const text = parts.join(" ").trim()
          if (text) {
            cells.push(text.replace(/[,;:]+$/, ""))
            for (const b of made) rowNodes.push(...b.nodes, " ")
          }
        }
        if (cells.length) {
          const text = cells.join(", ")
          blocks.push({kind: "row", level: 0, text, prefix: "", nodes: rowNodes})
          chars += text.length
        }
        return
      }

      walkChildren(el, next)
      flush(next)
    }

    const top = {kind: "para", level: 0, visible: true, space: "normal"}

    // An article's title often sits above the container that holds its text.
    if (!startRange && root !== body) {
      const h1 = document.querySelector("h1")
      if (h1 && !root.contains(h1) && (h1.compareDocumentPosition(root) & Node.DOCUMENT_POSITION_FOLLOWING) &&
          h1.innerText.trim()) {
        walk(h1, top)
        flush(top)
      }
    }
    walk(root, top)
    flush(top)

    // the text, and for each of its lines the part of the page it came from
    const fromBlock = []
    const text = T.cleanBlocks(blocks, {lang: opts.lang, keepSections: !strict, lines: fromBlock, scripture})
    const lines = []
    let offset = 0
    for (const [i, line] of text.split("\n").entries()) {
      lines.push({start: offset, end: offset + line.length, block: fromBlock[i]})
      offset += line.length + 1
    }
    return {
      text,
      blocks: blocks.length,
      rootLen,
      map: {lines, nodes: blocks.map(b => b.nodes)},
    }
  }


  // --------------------------------------------------------------- extract

  let mode = "careful"
  let result = run(true)
  if (result.text.length < 200 || result.text.length < 0.1 * result.rootLen) {
    const relaxed = run(false)
    if (relaxed.text.length > 1.5 * result.text.length + 50) {
      result = relaxed
      mode = "relaxed"
    }
  }
  if (!result.text) {
    // last resort: the text as the browser renders it (from the start point on, if there is one)
    let raw = body.innerText
    if (startRange) {
      const rest = document.createRange()
      rest.setStart(startRange.startContainer, startRange.startOffset)
      rest.setEnd(body, body.childNodes.length)
      const sel = window.getSelection()
      const kept = sel.rangeCount ? sel.getRangeAt(0) : null
      sel.removeAllRanges()
      sel.addRange(rest)
      raw = String(sel)               // a selection's text leaves out scripts and hidden parts
      sel.removeAllRanges()
      if (kept) sel.addRange(kept)
    }
    const plain = T.cleanBlocks(raw.split("\n").map(text => ({kind: "para", level: 0, text, prefix: ""})),
      {lang: opts.lang, keepSections: true, scripture})
    if (plain) {
      result = {text: plain, blocks: 0, rootLen: result.rootLen, map: null}
      mode = "plain"
    }
  }

  // for locate.js: where each line of the text sits on the page
  const text = result.text.slice(0, MAX_LENGTH)
  globalThis.__pagereaderMap = result.map && {text, lines: result.map.lines, nodes: result.map.nodes, startNode, startOffset}

  return {
    text,
    mode,
    blocks: result.blocks,
    scripture,
    fromSelection: !!startRange,
    title: document.title,
    lang: document.documentElement.lang || "",
  }
})();
