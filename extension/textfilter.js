// PageReader text filter.
//
// Turns the text blocks pulled out of a page into text that is worth hearing.
// The speech engine reads every character it is given, so anything that is
// not prose has to be dropped or reworded before it gets there:
//
//   - things that get spelled out letter by letter: web addresses, crypto
//     addresses and hashes, footnote marks like [1] and [a], rows of single
//     letters, "IT" in an all-caps headline
//   - things that get read as their symbol name: bullets, arrows, emoji,
//     trademark signs, rules made of ==== or ****
//   - things read in the wrong order or the wrong words: "$5" (said "dollar
//     five"), "World War II" (said "roman two"), "vs." (said "v s")
//   - page furniture that survives as text: "Advertisement", "Share",
//     "Read more", cookie notices
//
// Pure functions, no DOM. Loaded in the page before extract.js, and by the
// tests under Node.

(function (root) {
  "use strict"

  // ---------------------------------------------------------------- scripts

  // Scripts a voice cannot pronounce are removed (an English voice says
  // "Chinese letter" once per character). Latin text is always kept.
  const SCRIPTS = {
    Han: "\\p{Script=Han}",
    Hiragana: "\\p{Script=Hiragana}",
    Katakana: "\\p{Script=Katakana}",
    Hangul: "\\p{Script=Hangul}",
    Cyrillic: "\\p{Script=Cyrillic}",
    Arabic: "\\p{Script=Arabic}",
    Hebrew: "\\p{Script=Hebrew}",
    Thai: "\\p{Script=Thai}",
    Devanagari: "\\p{Script=Devanagari}",
    Bengali: "\\p{Script=Bengali}",
    Tamil: "\\p{Script=Tamil}",
    Telugu: "\\p{Script=Telugu}",
    Georgian: "\\p{Script=Georgian}",
    Armenian: "\\p{Script=Armenian}",
    Greek: "\\p{Script=Greek}",
  }
  const LANG_SCRIPTS = {
    zh: ["Han"], ja: ["Han", "Hiragana", "Katakana"], ko: ["Hangul", "Han"],
    ru: ["Cyrillic"], uk: ["Cyrillic"], bg: ["Cyrillic"], sr: ["Cyrillic"], kk: ["Cyrillic"],
    ar: ["Arabic"], fa: ["Arabic"], ur: ["Arabic"],
    he: ["Hebrew"], yi: ["Hebrew"],
    th: ["Thai"], hi: ["Devanagari"], ne: ["Devanagari"], mr: ["Devanagari"],
    bn: ["Bengali"], ta: ["Tamil"], te: ["Telugu"], ka: ["Georgian"], hy: ["Armenian"],
    el: ["Greek"],
  }
  const foreignScriptCache = new Map()

  function foreignScriptRegex(lang) {
    const base = String(lang || "en").toLowerCase().split(/[-_]/)[0]
    if (!foreignScriptCache.has(base)) {
      const own = new Set(LANG_SCRIPTS[base] || [])
      // Greek letters are common in English prose (alpha, beta, pi) and the
      // English voice names them, so Greek is only removed for nobody.
      const drop = Object.keys(SCRIPTS).filter(name => !own.has(name) && name != "Greek")
      foreignScriptCache.set(base, new RegExp("(?:" + drop.map(n => SCRIPTS[n]).join("|") + ")+", "gu"))
    }
    return foreignScriptCache.get(base)
  }

  function isEnglish(lang) {
    return /^en\b/i.test(String(lang || "en"))
  }


  // ------------------------------------------------------------- boilerplate

  // Whole short lines that are page furniture, not content.
  const BOILERPLATE = new RegExp("^(?:" + [
    "advertisements?", "advertising", "adverts?", "ads?", "ad choices", "adchoices",
    "sponsored(?: content| post| links?| stories)?", "sponsored by .{0,40}", "promoted(?: content| by .{0,40})?",
    "paid (?:post|content|partnership|promotion)", "partner content", "affiliate (?:link|disclosure)s?",
    "(?:story |article )?continues? (?:below|after)(?: (?:the )?(?:advertisement|ad))?",
    "continue reading(?: below| the main story)?", "scroll to continue(?: with content)?",
    "skip (?:to )?(?:the )?(?:main )?(?:content|navigation|footer|search|ad|advertisement)",
    "jump to (?:navigation|search|content|main content)",
    "share(?: this)?(?: article| story| post| page)?", "share (?:on|via|to) \\w+", "tweet", "pin it", "copy link",
    "link copied", "print(?: this)?(?: page| article)?", "email(?: this)?(?: article)?", "save(?: for later)?", "bookmark",
    "subscribe(?: now| today)?", "sign up(?: now| for free)?", "sign in", "log ?in", "log ?out", "register", "create (?:an )?account",
    "my account", "join now", "get started", "try (?:it )?(?:for )?free", "start (?:your )?free trial",
    "read more", "read next", "read (?:the )?full (?:article|story)", "show more", "show less", "see more", "see all",
    "view (?:more|all)", "load more", "more", "expand", "collapse", "expand all", "collapse all", "learn more",
    "loading", "please wait", "menu", "search", "close", "open", "toggle navigation", "back to top", "top", "home",
    "related", "related (?:articles?|stories|posts?|topics?|content|links?|videos?|news)", "more from .{0,30}",
    "more (?:stories|articles|news|on this(?: story| topic)?)", "you (?:may|might) also like", "recommended(?: for you)?",
    "most (?:read|popular|viewed|shared|commented)", "trending(?: now)?", "popular(?: now)?", "latest(?: news| stories)?",
    "editor'?s? picks?", "don'?t miss", "up next", "what to read next", "around the web", "from (?:our|the) (?:partners|web)",
    "comments?", "\\d+ comments?", "(?:leave|post|add|write) a (?:comment|reply)", "view (?:all )?(?:\\d+ )?comments", "reply",
    "report", "permalink", "flag", "embed",
    "accept(?: all)?(?: cookies)?", "reject(?: all)?", "allow all", "cookie (?:settings|preferences|policy|notice)",
    "manage (?:cookies|preferences|consent)", "privacy (?:settings|policy|preferences)", "terms (?:of (?:use|service))",
    "(?:we|this (?:site|website)) uses? cookies.{0,300}", "by (?:continuing|using) .{0,120}cookies.{0,200}",
    "previous", "next", "prev", "older(?: posts?)?", "newer(?: posts?)?", "first", "last", "page \\d+(?: of \\d+)?",
    "\\d+ ?(?:/|of) ?\\d+",
    "(?:image|photo|picture|video) ?(?:credit|source|by)?", "(?:getty|ap|afp|reuters|shutterstock|istock|alamy)(?: images?| photo)?",
    "watch(?: now| video)?", "listen(?: now)?", "play(?: video)?", "pause", "mute", "unmute", "fullscreen",
    "follow(?: us)?(?: on \\w+)?", "like", "dislike", "upvote", "downvote", "vote",
    "edit", "delete", "hide", "show", "cancel", "submit", "send", "download", "upload", "preview", "translate",
    "table of contents", "contents", "on this page", "in this article", "jump to section",
    "all rights reserved.{0,80}", "(?:copyright|\\(c\\)) ?(?:\\d{4}).{0,80}",
    "\\d+ min(?:ute)?s? read", "\\d+ (?:views?|shares?|likes?|points?|replies|reactions?)",
    "listen to (?:this )?(?:article|story).{0,40}", "\\d+:\\d+(?::\\d+)?",
    "(?:\\S+ )?(?:about |over |almost )?(?:an?|\\d+) ?(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?|[smhdwy]) ago",
    "just now", "yesterday", "edited", "anonymous(?: \\(you\\))?", "anon", "root", "parent", "context", "quote",
    "favorite", "unvote", "sage", "op", "original poster", "posted by .{0,40}", "last (?:edited|updated|modified).{0,60}",
    "catalog", "archive", "return", "bottom", "update", "auto", "post a reply", "start a new thread", "file only",
    "explore more on these topics", "reuse this content", "view image in fullscreen", "open in app",
  ].join("|") + ")$", "i")

  function trimEdges(s) {
    return s.replace(/^[\s\W_]+|[\s\W_]+$/g, "")
  }

  // A line is furniture when it is a furniture phrase, or a short row of
  // them ("3 hours ago | hide | 45 comments").
  function isBoilerplateLine(line) {
    const t = trimEdges(line)
    if (!t) return true
    if (t.length > 400) return false
    if (BOILERPLATE.test(t)) return true
    const parts = t.split(/\s*[,|·•\[\]()]+\s*/).map(trimEdges).filter(Boolean)
    if (parts.length < 2 || parts.length > 8) return false
    return parts.every(part => BOILERPLATE.test(part))
  }

  // Section headings that open a part of the page not meant to be read
  // aloud (a reference list, link farms after the article).
  const SKIP_SECTION = /^(?:browser compatibility|references?(?: and notes)?|notes(?: and references)?|footnotes?|endnotes?|citations?|works cited|bibliography|sources|external links|further reading|see also|related (?:articles?|stories|posts?|topics?|content|links?|reading|news)|more (?:stories|articles|from .{0,30})|you (?:may|might) also like|recommended(?: for you)?|most (?:read|popular|viewed)|trending(?: now)?|popular (?:posts|stories|articles)|share this(?: article| story| post)?|about the authors?|tags|categories|newsletter|subscribe(?: to .{0,40})?|sign up .{0,60}|leave a (?:reply|comment)|post a comment|navigation menu|navigation|site ?map)$/i

  function isSkipSectionHeading(text) {
    return SKIP_SECTION.test(text.replace(/\s*\[\s*edit[^\]]*\]\s*$/i, "").replace(/^[\s\W_]+|[\s\W_]+$/g, ""))
  }


  // ------------------------------------------------------------ small tools

  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
    "November", "December"]
  const MONTH_ABBR = {jan: 0, feb: 1, mar: 2, apr: 3, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11}
  const DAY_ABBR = {mon: "Monday", tue: "Tuesday", tues: "Tuesday", wed: "Wednesday", thu: "Thursday", thur: "Thursday",
    thurs: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday"}

  const CURRENCY = {"$": ["dollar", "dollars"], "£": ["pound", "pounds"], "€": ["euro", "euros"], "¥": ["yen", "yen"],
    "₩": ["won", "won"], "₹": ["rupee", "rupees"], "₿": ["bitcoin", "bitcoin"], "₽": ["ruble", "rubles"],
    "₪": ["shekel", "shekels"]}
  const SCALE = {k: "thousand", m: "million", mm: "million", mn: "million", b: "billion", bn: "billion", t: "trillion",
    tn: "trillion", thousand: "thousand", million: "million", billion: "billion", trillion: "trillion"}

  const ABBREVIATIONS = [
    [/\bvs\.?(?=\s)/gi, "versus"],
    [/\b([A-Z][A-Za-z.'&-]*)\s+v\.\s+(?=[A-Z])/g, "$1 versus "],
    [/\b[Nn]os\.\s*(?=\d)/g, "numbers "],
    [/\bNo\.\s*(?=\d)/g, "number "],
    [/\bno\.\s+(?=\d)/g, "number "],
    [/\bapprox\.?(?=\s)/gi, "approximately"],
    [/\bFigs\.\s*(?=\d)/g, "Figures "],
    [/\bFig\.\s*(?=\d)/g, "Figure "],
    [/\bEqs?\.\s*(?=[\d(])/g, "Equation "],
    [/\bSec\.\s*(?=\d)/g, "Section "],
    [/\bCh\.\s*(?=\d)/g, "Chapter "],
    [/\bVol\.\s*(?=\d)/g, "Volume "],
    [/\bpp\.\s*(?=\d)/g, "pages "],
    [/\bp\.\s*(?=\d)/g, "page "],
    [/\bProf\.(?=\s)/g, "Professor"],
    [/\bSen\.(?=\s+[A-Z])/g, "Senator"],
    [/\bRep\.(?=\s+[A-Z])/g, "Representative"],
    [/\bGen\.(?=\s+[A-Z])/g, "General"],
    [/\bGov\.(?=\s+[A-Z])/g, "Governor"],
    [/\bLt\.(?=\s+[A-Z])/g, "Lieutenant"],
    [/\bSgt\.(?=\s+[A-Z])/g, "Sergeant"],
    [/\bCapt\.(?=\s+[A-Z])/g, "Captain"],
    [/\bCol\.(?=\s+[A-Z])/g, "Colonel"],
    [/\bPres\.(?=\s+[A-Z])/g, "President"],
    [/\bDept\.(?=\s)/g, "Department"],
    [/\bi\.e\.,?(?=\s)/gi, "that is,"],
    [/\bw\/o\b/gi, "without"],
    [/\bw\/(?=\s|[a-z])/gi, "with "],
    [/\b24\/7\b/g, "24 7"],
  ]

  // Words that are followed by a numeral naming a part ("Chapter IV").
  const NUMBERED_THINGS = /^(?:chapter|part|volume|vol|book|section|act|scene|phase|stage|step|title|article|appendix|type|class|grade|level|tier|group|series|season|episode|war|bowl|mark|model|version|generation|gen|round|week|day|year|figure|table|schedule|annex|lesson|unit|module|period|division|category|rule|item|no|number)$/i

  const IV_NOUNS = /^\s+(?:fluids?|drips?|lines?|therapy|bags?|access|antibiotics?|infusions?|drugs?|catheters?|poles?|push|tubes?|tubing|medications?|sedation|contrast|iron|steroids?|treatments?|use|users?|needles?)\b/i

  function romanToInt(s) {
    if (!/^(?:L?X{0,3})(?:IX|IV|V?I{0,3})$/.test(s) || !s) return 0   // up to 89
    const val = {I: 1, V: 5, X: 10, L: 50}
    let n = 0
    for (let i = 0; i < s.length; i++) {
      const a = val[s[i]], b = val[s[i + 1]] || 0
      n += a < b ? -a : a
    }
    return n
  }

  function hostOf(url) {
    let h = url.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").replace(/^[^@\/]*@/, "")
    h = h.split(/[\/?#:]/)[0].replace(/^www\d?\./i, "").replace(/[.,;:!?)\]'"]+$/, "")
    return h
  }

  // The sentence punctuation that trailed a web address ("see example.com/a.").
  function urlTail(url) {
    return (url.match(/[.,;:!?)\]]+$/) || [""])[0]
  }

  // A run of letters and digits that is a code, not a word: hashes, keys,
  // wallet addresses, long ids.
  function isCodeToken(tok) {
    const len = tok.length
    if (len < 7) return false
    const digits = (tok.match(/\d/g) || []).length
    const letters = (tok.match(/[A-Za-z]/g) || []).length
    if (!letters) return digits >= 13                      // ids and millisecond timestamps
    if (!digits) return false
    let flips = 0
    for (let i = 1; i < len; i++) {
      if (/\d/.test(tok[i]) != /\d/.test(tok[i - 1])) flips++
    }
    if (/^(?:0x)?[0-9a-fA-F]+$/.test(tok)) return len >= 16 || flips >= 3   // hex: short commit ids too
    if (len >= 20) return digits >= 3 && letters >= 3
    return len >= 12 && flips >= 5                         // mixed ids such as product keys
  }


  // --------------------------------------------------------------- cleaning

  const TERMINAL = /[.!?…:;,]["'”’)\]]*$/

  function ensureTerminal(text) {
    return TERMINAL.test(text) ? text : text + "."
  }

  // Cleans one block of text. Returns "" when nothing speakable is left.
  function cleanLine(input, opts) {
    const lang = opts && opts.lang
    const english = isEnglish(lang)
    let t = String(input)

    // invisible characters, icon-font glyphs, odd spaces
    t = t.replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g, " ")
    t = t.replace(/[-]|[\u{F0000}-\u{FFFFD}]|[\u{100000}-\u{10FFFD}]/gu, " ")
    t = t.replace(/[   -   　\t\f\v\r\n]/g, " ")
    t = t.replace(/￼|�/g, " ")

    // arrows become a pause (before emoji removal: many arrows are emoji too)
    t = t.replace(/\s*[←-⇿⟰-⟿⤀-⥿⬀-⬑⬰-⭏➔-➾]+\s*/g, ", ")
    t = t.replace(/\s*(?:-{1,2}>|=>|<-{1,2}|<=>)\s*/g, ", ")

    // emoji, with their joiners, skin tones and variation selectors
    t = t.replace(/(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[\u{1F3FB}-\u{1F3FF}︎️‍⃣])+/gu, " ")
    t = t.replace(/[​-‏‪-‮⁠-⁤﻿­]/g, "")

    // web addresses: keep only the site name
    t = t.replace(/\b(?:[a-z][a-z0-9+.-]*:\/\/|www\d?\.)[^\s<>"'`]+/gi, m => " " + hostOf(m) + urlTail(m) + " ")
    t = t.replace(/\b((?:[a-z0-9-]+\.)+(?:com|org|net|edu|gov|io|ai|dev|app|co|xyz|info|me|tv|land|world|video|shop|law|cash|email|church|pro)(?:\.[a-z]{2})?)(\/[^\s<>"'`]*)?/gi,
      (m, host, path) => host.replace(/^www\d?\./i, "") + (path ? urlTail(path) : ""))

    // footnote and editorial marks: [1], [12–14], [a], [citation needed]
    t = t.replace(/\[\s*(?:\d{1,3}(?:\s*[-–,]\s*\d{1,3})*|[a-z]{1,2}|(?:note|nb|n|fn)\s*\d+|citation needed|edit|update|sic|when\?|who\?|where\?|why\?|which\?|by whom\?|according to whom\?|clarification needed|better source needed|failed verification|verification needed|original research\??|page needed|full citation needed|non-primary source needed|unreliable source\??|self-published source\??|dead link|permanent dead link|needs update|specify|quantify|vague|year needed|dubious[^\]]{0,24}|disputed[^\]]{0,24}|further explanation needed)\s*\]/gi, "")

    // imageboard post references and post numbers
    t = t.replace(/>>>?\/?(?:[a-z0-9]+\/)?\d+(?:\s*\((?:OP|You|Dead|Cross-thread)\))?/gi, " ")
    t = t.replace(/\bNo\.\s?\d{6,}\b/g, " ")
    t = t.replace(/\b\d{2}\/\d{2}\/\d{2}\s?\((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\)\s?\d{2}:\d{2}(?::\d{2})?\b/g, " ")

    // leading list bullets, quote marks and markdown headings
    t = t.replace(/^\s*(?:[-–—*+•◦▪▫‣⁃·∙○●■□▶▸►▹>»›#]+\s+)+/u, "")
    t = t.replace(/^\s*>+(?=\S)/, "")

    // separators between items become pauses
    t = t.replace(/\s+[|¦•·∙‧⋅◦▪●○■□◆◇★☆›»«‹]+\s+/gu, ", ")
    t = t.replace(/\s*\|\s*/g, ", ")

    // remaining symbols that are only ever read as their name
    t = t.replace(/[•‣⁃⁌⁍∙■-◿☀-⛿✀-➿─-▟⬒-⬯⭐-⭙　-〃〈-】]/g, " ")
    t = t.replace(/[™®©℠¶†‡⁂※]/g, "")

    // rules and decorations made of repeated punctuation
    t = t.replace(/([-=_*~#+^<>\\\/])\1{2,}/g, " ")
    t = t.replace(/\.(?:\s?\.){3,}/g, "...")
    t = t.replace(/\s\.\s\.\s\.(?=\s|$)/g, "...")
    t = t.replace(/…/g, "...")
    t = t.replace(/[!?]*\?[!?]+/g, "?").replace(/!{2,}/g, "!")

    // markdown emphasis and code marks
    t = t.replace(/\*+/g, "").replace(/`+/g, "")
    t = t.replace(/(^|\s)_+(?=\S)/g, "$1").replace(/(\S)_+(?=\s|$|[.,;:!?])/g, "$1")

    // scripts the voice cannot speak
    t = t.replace(foreignScriptRegex(lang), " ")

    // letter-spaced words and alphabet rows: "S P O N S O R E D", "A B C D"
    t = t.replace(/(?:^|(?<=\s))(?:[A-Za-z]\s){3,}[A-Za-z](?=\s|$|[.,;:!?])/g, m => {
      const joined = m.replace(/\s/g, "")
      return isBoilerplateLine(joined) ? " " : (/^(?:[A-Z]\s)+[A-Z]$/.test(m) && joined.length > 6 ? " " : m)
    })

    // codes: hashes, keys, addresses, long ids
    t = t.replace(/\b(?:0x)?[A-Za-z0-9]{7,}\b/g, m => isCodeToken(m) ? " " : m)

    // sentences glued together by missing spaces: "the end.Next one"
    t = t.replace(/([a-zß-ÿ][.!?])([A-Z][a-z])/g, "$1 $2")
    t = t.replace(/([a-z])([.!?])(["”’)])([A-Z])/g, "$1$2$3 $4")

    if (english) t = cleanEnglish(t)

    // hashtags and number signs
    if (english) {
      t = t.replace(/(^|[\s(])#(\d+)\b/g, "$1number $2")
      t = t.replace(/(^|[\s(])#([A-Za-z]\w*)/g, "$1hashtag $2")
    }
    t = t.replace(/#/g, " ")

    // dashes used as punctuation become pauses
    t = t.replace(/(\d)\s?[–—]\s?(?=\d)/g, english ? "$1 to " : "$1, ")
    t = t.replace(/\s+[-–—]{1,3}\s+/g, ", ")
    t = t.replace(/[—―]/g, ", ")
    t = t.replace(/(\S)–(?=\S)/g, "$1, ")

    // tidy up what the removals left behind
    t = t.replace(/\(\s*[,;:.\s]*\)/g, " ").replace(/\[\s*[,;:.\s]*\]/g, " ")
    t = t.replace(/\s+/g, " ")
    t = t.replace(/\s+([,.;:!?%)\]])/g, "$1").replace(/([(\[])\s+/g, "$1")
    t = t.replace(/,(?:\s*,)+/g, ",").replace(/([.!?;:]),+/g, "$1").replace(/,+([.!?;:])/g, "$1")
    t = t.replace(/^[\s,;:.)\]]+(?=\S)/, "").replace(/[\s,(\[]+$/, "")
    t = t.trim()

    if (!/[\p{L}\p{N}]/u.test(t)) return ""
    if (t.length == 1) return ""          // a stray letter: an avatar initial, a close button
    return t
  }


  function cleanEnglish(t) {
    // all-caps "IT" in a shouted sentence is the pronoun, not the acronym
    t = t.replace(/[^.!?]+(?:[.!?]+\s*|$)/g, sentence => {
      const letters = (sentence.match(/[A-Za-z]/g) || []).length
      const upper = (sentence.match(/[A-Z]/g) || []).length
      const words = (sentence.match(/[A-Za-z]{2,}/g) || []).length
      if (words >= 3 && upper >= 0.7 * letters) return sentence.replace(/\bIT(?='S\b|\b)/g, "it")
      return sentence.replace(/\b([A-Z]{2,})\s+IT\s+(?=[A-Z]{2,}\b)/g, (m, a) => a + " it ")
    })

    // money: the engine says "dollar five" for "$5"
    t = t.replace(/(?:(?<![A-Za-z])(?:US|A|C|NZ|HK|S|CA|AU)?)([$£€¥₩₹₿₽₪])\s?(\d[\d,]*)(\.\d+)?(?:\s?(thousand|million|billion|trillion|mm|mn|bn|tn|[kmbt])\b)?/gi,
      (m, sym, whole, frac, scale) => {
        const names = CURRENCY[sym]
        if (!names) return m
        const scaleWord = scale ? SCALE[scale.toLowerCase()] : ""
        if (scaleWord) return whole + (frac || "") + " " + scaleWord + " " + names[1]
        const wholeNum = Number(whole.replace(/,/g, ""))
        if (frac && frac.length == 3 && (sym == "$" || sym == "£" || sym == "€")) {
          const cents = Number(frac.slice(1))
          const small = sym == "£" ? "pence" : (cents == 1 ? "cent" : "cents")
          if (!wholeNum) return cents + " " + small
          if (!cents) return whole + " " + (wholeNum == 1 ? names[0] : names[1])
          return whole + " " + (wholeNum == 1 ? names[0] : names[1]) + " and " + cents + " " + small
        }
        return whole + (frac || "") + " " + (wholeNum == 1 && !frac ? names[0] : names[1])
      })

    // dates
    t = t.replace(/\b(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?(?![\d-])/g,
      (m, y, mo, d, time) => {
        const mi = Number(mo) - 1, di = Number(d)
        if (mi < 0 || mi > 11 || di < 1 || di > 31) return m
        return MONTHS[mi] + " " + di + ", " + y + (time ? " at " + time : "")
      })
    t = t.replace(/\b(Mon|Tues?|Wed|Thu(?:rs?)?|Fri|Sat|Sun)\.?,?\s+(?=(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec|\d))/g,
      (m, d) => DAY_ABBR[d.toLowerCase()] + ", ")
    t = t.replace(/\b(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\.?\s+(?=\d{1,2}(?:st|nd|rd|th)?\b|\d{4}\b)/g,
      (m, mon) => MONTHS[MONTH_ABBR[mon.toLowerCase()]] + " ")
    t = t.replace(/\b(\d{1,2})\s+(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\.?(?=\s+\d{4}\b|[\s,.;:!?)]|$)/g,
      (m, d, mon) => d + " " + MONTHS[MONTH_ABBR[mon.toLowerCase()]])
    t = t.replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/g, "$1 $2 $3")

    // fractions and approximations
    t = t.replace(/(?<![\d\/.])\b1\/2\b(?![\d\/])/g, "one half").replace(/(?<![\d\/.])\b1\/3\b(?![\d\/])/g, "one third")
      .replace(/(?<![\d\/.])\b2\/3\b(?![\d\/])/g, "two thirds").replace(/(?<![\d\/.])\b1\/4\b(?![\d\/])/g, "one quarter")
      .replace(/(?<![\d\/.])\b3\/4\b(?![\d\/])/g, "three quarters")
    t = t.replace(/(^|[\s(])~\s?(?=\d)/g, "$1about ").replace(/≈\s?/g, " approximately ")

    // abbreviations the engine spells or clips
    for (const [re, to] of ABBREVIATIONS) t = t.replace(re, to)

    // "and/or", "client/server": a slash between words is read as a break
    t = t.replace(/\b([A-Za-z]{2,})\/(?=[A-Za-z]{2,}\b)/g, "$1 ")

    // roman numerals: "World War II" is otherwise read "roman two"
    t = t.replace(/(^|[\s(])\(?([IVXL]{1,7})[.)](?=\s)/g, (m, lead, num) => {
      if (num.length < 2 || lead.trim()) return m
      const n = romanToInt(num)
      return n ? lead + n + "." : m
    })
    t = t.replace(/\b([A-Za-z][A-Za-z'’.-]*)\s+([IVXL]{2,7})\b(?![.']?[A-Za-z])/g, (m, word, num, offset, str) => {
      const n = romanToInt(num)
      if (!n) return m
      const bare = word.replace(/[.'’-]+$/, "")
      if (NUMBERED_THINGS.test(bare)) return word + " " + n
      // numerals that are also abbreviations: a size, a place, a rating
      if (/^(?:XL|LI|LV|XX|XXX)$/.test(num)) return m
      if (!/^[A-Z][a-z]/.test(word)) return m
      // "IV" after a name is the fourth, but before these it is the drip
      if (num == "IV" && IV_NOUNS.test(str.slice(offset + m.length))) return m
      return word + " " + n
    })

    return t
  }


  // Cleans a list of blocks and joins them into the text to be spoken.
  //   block: {text, kind, level}
  //   kind:  "heading" | "para" | "item" | "row" | "quote"
  // Each block becomes one line; the speech engine pauses at line ends.
  // If opts.lines is an array, it receives, for each line of the result, the
  // index of the block the line came from (to find the line on the page again).
  function cleanBlocks(blocks, opts) {
    const out = []
    let skipLevel = 0          // > 0 while inside a skipped section
    let last = ""
    for (let index = 0; index < blocks.length; index++) {
      const block = blocks[index]
      if (block.kind == "heading") {
        const level = block.level || 2
        if (skipLevel && level <= skipLevel) skipLevel = 0
        if (!skipLevel && !(opts && opts.keepSections) && isSkipSectionHeading(block.text)) {
          skipLevel = level
          continue
        }
      }
      if (skipLevel) continue

      for (const rawLine of String(block.text).split("\n")) {
        let line = cleanLine(rawLine, opts)
        if (!line) continue
        if (line.split(/\s+/).length <= 8 && isBoilerplateLine(line)) continue
        if (block.prefix) {
          line = block.prefix + " " + line
          block.prefix = ""
        }
        if (block.kind == "heading" || block.kind == "item" || block.kind == "row") line = ensureTerminal(line)
        const key = line.toLowerCase()
        if (key == last) continue
        last = key
        out.push(line)
        if (opts && opts.lines) opts.lines.push(index)
      }
    }
    return out.join("\n")
  }


  const api = {cleanLine, cleanBlocks, isBoilerplateLine, isSkipSectionHeading, isCodeToken, romanToInt, ensureTerminal}
  root.PageReaderText = api
  if (typeof module == "object" && module.exports) module.exports = api
})(typeof globalThis != "undefined" ? globalThis : this)
