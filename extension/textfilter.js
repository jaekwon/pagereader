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
  const MONTH_SHORT = "Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec"          // May is short already
  const monthOf = short => MONTHS.find(name => name.toLowerCase().startsWith(short.toLowerCase().slice(0, 3)))
  const DAY_BEFORE_DATE = new RegExp("\\b(Mon|Tues?|Wed|Thu(?:rs?)?|Fri|Sat|Sun)\\.?,?\\s+(?=(?:" + MONTH_SHORT + "|May|\\d))", "g")
  const MONTH_BEFORE_DAY = new RegExp("\\b(" + MONTH_SHORT + ")\\.?\\s+(?=\\d{1,2}(?:st|nd|rd|th)?\\b|\\d{4}\\b)", "g")
  const DAY_BEFORE_MONTH = new RegExp("\\b(\\d{1,2})\\s+(" + MONTH_SHORT + ")\\.?(?=\\s+\\d{4}\\b|[\\s,.;:!?)]|$)", "g")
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


  // ---------------------------------------------------------------- scripture

  // The books whose names take a number: "1 John", "2 Kings". Some are people's names too.
  const BOOKS_NAMED_FOR_PEOPLE = "Samuel|Kings|Timothy|Peter|John"
  const BOOKS_WITH_NUMBERS = "Chronicles|Corinthians|Thessalonians|Maccabees|Esdras|Nephi"
  const BOOKS = "Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Joshua|Judges|Ruth|Ezra|Nehemiah|Esther|Job|Psalms?|" +
    "Proverbs|Ecclesiastes|Song of (?:Songs|Solomon)|Isaiah|Jeremiah|Lamentations|Ezekiel|Daniel|Hosea|Joel|Amos|" +
    "Obadiah|Jonah|Micah|Nahum|Habakkuk|Zephaniah|Haggai|Zechariah|Malachi|Matthew|Mark|Luke|Acts|Romans|Galatians|" +
    "Ephesians|Philippians|Colossians|Titus|Philemon|Hebrews|James|Jude|Revelation|Tobit|Judith|Sirach|Baruch|" +
    "Mosiah|Alma|Helaman|Moroni|" + BOOKS_NAMED_FOR_PEOPLE + "|" + BOOKS_WITH_NUMBERS

  // Is this a page of scripture? Asked of its title, address and main heading:
  // "Genesis 5 BSB", "biblehub.com /john/3.htm", "Surah Maryam".
  const SCRIPTURE = new RegExp("bibl(?:e|ia)|\\b(?:bibel|scriptures?|gospels?|psalms?|testament|qur'?an|koran|" +
    "surah?|torah|tanakh|talmud|mishnah|book of mormon|septuagint|vulgate|bhagavad|dhammapada|upanishads?)\\b|" +
    "\\b(?:" + BOOKS + ")[\\s+_.,/-]*(?:chapter[\\s+_./-]*)?\\d{1,3}\\b", "i")

  function isScripture(about) {
    return SCRIPTURE.test(about)
  }

  // "1 Chronicles 1:1" is said "First Chronicles". The books that are people's
  // names too need a chapter after them: "2 John Deere tractors" are not one.
  const NUMBER_OF_BOOK = new RegExp("(?<![\\p{L}\\p{N}.:,-])([123]) (?=(?:" + BOOKS_WITH_NUMBERS + ")\\b|(?:" + BOOKS_NAMED_FOR_PEOPLE + ") \\d)", "gu")


  // ----------------------------------------------------------- verse numbers

  // Scripture is printed with its verses numbered: "1 In the beginning ... 2 Now
  // the earth ...", "5:2 Male and female ...", or with the number stuck to the
  // word, "2Male and female ...". Nobody reading aloud says the numbers. The page
  // extractor leaves out the ones a page marks as verse numbers; what reaches
  // this file is plain text, so here a number is taken for one only when it
  // stands where a verse number would (alone on a line, at the head of a line or
  // of a sentence, or stuck to the front of a word) and the numbers around it
  // count up one by one.

  const RAISED_DIGITS = "⁰¹²³⁴⁵⁶⁷⁸⁹"
  const MAX_VERSE = 200                 // the longest chapter, Psalm 119, has 176
  const MAX_VERSE_GAP = 2500            // characters from one verse number to the next

  // Stuck to a number these are never the first word of a verse: "2nd", "3kg", "5GB".
  const UNIT_ON_NUMBER = /^(?:st|nd|rd|th|x|d|k|m|g|s|h|w|y|l|v|c|f|b|kg|mg|lb|lbs|oz|ml|cl|dl|cm|mm|km|nm|ft|yd|pm|ms|ns|hz|khz|mhz|ghz|kb|mb|gb|tb|px|pt|em|rem|fps|rpm|mph|kph|kmh|hp|kw|kwh|mah|hr|hrs|min|mins|sec|secs|yo|er|ème|xl|fa)$/i
  // Nor after a number and a space are these: "10 hrs ago", "3 comments", "5 min read".
  const COUNTED_AFTER_NUMBER = /^(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?|yrs?|comments?|replies|reply|views?|likes?|shares?|points?|votes?|reactions?|answers?|posts?|items?|results?|pages?|photos?|images?|videos?|followers?|members?|reviews?|ratings?|stars?|x|am|pm|percent|per|km|kg|cm|mm|ft|lbs?|oz)$/i
  // Nor are these: "1 John", "2 Kings" are books.
  const NUMBERED_BOOK = new RegExp("^(?:" + BOOKS_NAMED_FOR_PEOPLE + "|" + BOOKS_WITH_NUMBERS + "|Sam|Kgs|Chron|Chr|Cor|Thess|Tim|Pet|Jn|Macc|Enoch|Clement)\\b")
  // Nor is a day of the month: "1 May 2020", "2 May: rain". ("1 May the LORD answer you" is a verse.)
  const DATE_AFTER_NUMBER = new RegExp("^(?:" + MONTHS.join("|") + "|" + MONTH_SHORT + ")\\.?(?:\\s*(?:\\d|[,:;.–—-])|\\s*$)")
  // Before a number these stops do not end a sentence: "Fig. 2", "No. 3", "Jan. 5".
  const NOT_A_SENTENCE_END = new RegExp("(?:^|[^\\p{L}])(?:No|Nos|Fig|Figs|Eq|Eqs|Sec|Sect|Ch|Chap|Vol|Pt|Art|pp|p|vs|v|ca|cf|approx|Tab|Ex|Ref|App|Div|Reg|Op|" +
    "Mt|St|Dr|Mr|Mrs|Ms|Jr|Sr|Gen|Col|Lt|Sgt|Capt|Rev|" + MONTH_SHORT + "|\\p{Lu})\\.$", "u")

  // The numbers in a line that stand where a verse number could, each with how
  // much it looks like one by itself:
  //   sure   alone on its line, stuck to the front of a word, raised, or
  //          written chapter:verse
  //   mid    after the end of a sentence, before a capital: "... died. 6 When"
  //   start  at the head of a line, before a capital: a list of steps or of
  //          amounts looks the same ("2 Eggs"), so by itself it proves nothing
  //   weak   could be one ("3 and God said", "5I am"): believed only where a
  //          run of the others is missing exactly that number
  function verseCandidates(line, scripture) {
    const alone = /^\s*(\d{1,3})(?::(\d{1,3}))?\s*$/.exec(line)
    if (alone) {
      const n = Number(alone[2] || alone[1])
      if (!n || n > MAX_VERSE) return []
      return [{index: 0, length: line.length, n, chapter: alone[2] ? Number(alone[1]) : null, kind: "sure"}]
    }
    const found = []
    const re = /(\d{1,3})(?::(\d{1,3}))?|[⁰¹²³⁴⁵⁶⁷⁸⁹]{1,3}/g
    let m
    while ((m = re.exec(line))) {
      const before = line.slice(0, m.index)
      const after = line.slice(m.index + m[0].length)
      const raised = m[1] === undefined
      // it stands apart: after a space or an opening quote, not inside a longer number, a price, a code
      const lead = /[\s“"‘'(\[]*$/.exec(before)[0]
      if (before && !lead) continue
      if (/^[\d⁰¹²³⁴⁵⁶⁷⁸⁹]/.test(after)) continue
      if (m[2] && (/^0/.test(m[2]) || /^\s?[ap]\.?m\b/i.test(after))) continue        // "5:02", "5:15 pm": a time
      const n = raised ? [...m[0]].reduce((v, ch) => v * 10 + RAISED_DIGITS.indexOf(ch), 0) : Number(m[2] || m[1])
      if (!n || n > MAX_VERSE) continue
      const chapter = m[2] ? Number(m[1]) : null

      // where it stands: at the head of the line, after the end of a sentence, after a comma, or inside a sentence
      const prev = before.slice(0, before.length - lead.length)
      let place = "inside"
      if (!prev) place = "start"
      else if (/[.!?]["”’')\]]*$/.test(prev)) place = NOT_A_SENTENCE_END.test(prev.replace(/["”’')\]]+$/, "")) ? "inside" : "sentence"
      else if (/[,;:—–]["”’')\]]*$/.test(prev)) place = "clause"

      const stuck = /^([“"‘'(\[]*)(\p{L}+)/u.exec(after)
      if (stuck) {
        // "2Male and female": stuck to the front of a word, wherever it stands. Sure when the word
        // begins a sentence; "1bed, 2bed and 3bed flats" and "1xx, 2xx, 3xx" count up as well.
        const word = stuck[2]
        let kind = "sure"
        let wordy = true
        if (!raised && chapter == null) {
          const oneLetterWord = /^[IAOa]$/.test(word)
          if (UNIT_ON_NUMBER.test(word) && !oneLetterWord) continue
          if (/^[A-Za-z]+$/.test(word) && !/[aeiouy]/i.test(word)) continue         // "1xx", "2nd", "5Gbps": no word
          if (word.length <= 3 && word == word.toUpperCase() && !oneLetterWord) {
            kind = "weak"                     // "2FA", "7UP", "10AM"
            wordy = false
          } else if (/^(?:am|in|up)$/.test(word)) {
            kind = "weak"                     // "5in" is five inches as often as the start of "in the day that ..."
            wordy = false
          } else if (oneLetterWord || !(stuck[1] || /^\p{Lu}/u.test(word))) {
            kind = "weak"                     // "5I am", "4and after": a verse, if the numbers around it say so
          }
        }
        found.push({index: m.index, length: m[0].length, n, chapter, kind, wordy})
        continue
      }
      const gap = /^(\s+)([“"‘'(\[]*)(\p{L}+)/u.exec(after)
      if (!gap || place == "inside") continue
      const rest = after.slice(gap[0].length - gap[3].length)           // from the word on
      if (chapter == null && !raised) {
        if (n <= 4 && NUMBERED_BOOK.test(rest)) continue
        if (DATE_AFTER_NUMBER.test(rest) || COUNTED_AFTER_NUMBER.test(gap[3])) continue
      }
      const capital = !!gap[2] || /^\p{Lu}/u.test(gap[3])
      const length = m[0].length + gap[1].length
      let kind = "weak"
      if (raised || chapter != null) {
        kind = "sure"
      } else if (place == "clause") {
        if (!scripture) continue
      } else if (capital) {
        kind = place == "start" ? "start" : "mid"
      }
      // a verse is a few words at least: "3 more", "12 total" are not
      if (kind == "weak" && rest.trim().split(/\s+/).length < 4) continue
      found.push({index: m.index, length, n, chapter, kind, wordy: true})
    }
    return found
  }

  // The lines of each block with the verse numbers taken out, or null when there are none.
  function withoutVerseNumbers(blocks, opts) {
    const scripture = !!(opts && opts.scripture)
    const lines = blocks.map(block => String(block.text).split("\n"))
    const chains = []       // runs of numbers that count up: {members, pending, next, last, chapter}
    let live = []           // the runs that the next number could still belong to
    let loose = []          // look-alikes that no run was waiting for
    const fits = (chain, c) => c.at - chain.last.at <= MAX_VERSE_GAP &&
      (chain.chapter == null || c.chapter == null || chain.chapter == c.chapter)
    const longest = (a, z) => z.members.length - a.members.length
    const add = (chain, c) => {
      chain.last = c
      chain.next = c.n + 1
      if (c.chapter != null) chain.chapter = c.chapter
      if (c.kind == "weak") {
        chain.pending.push(c)
      } else {
        chain.members.push(...chain.pending, c)
        chain.pending = []
      }
    }
    let offset = 0
    for (let b = 0; b < blocks.length; b++) {
      for (let l = 0; l < lines[b].length; l++) {
        const line = lines[b][l]
        // a heading is never a verse, and its number is said ("Chapter 5", "3. Results")
        const candidates = blocks[b].kind == "heading" || !/[\d⁰¹²³⁴⁵⁶⁷⁸⁹]/.test(line) ? [] : verseCandidates(line, scripture)
        for (const c of candidates) {
          c.block = b
          c.line = l
          c.at = offset + c.index
          live = live.filter(chain => c.at - chain.last.at <= MAX_VERSE_GAP)
          // the number a run is waiting for
          let chain = live.filter(ch => ch.next == c.n && fits(ch, c)).sort(longest)[0]
          if (chain) {
            add(chain, c)
            continue
          }
          if (c.kind == "weak") {
            // a better look-alike for a number already taken by a poorer one ("3 and God said" after "3D")
            chain = live.find(ch => fits(ch, c) && c.wordy && ch.pending.some(p => p.n == c.n && !p.wordy))
            if (chain) {
              chain.pending = chain.pending.filter(p => p.n < c.n)
              add(chain, c)
            } else if (c.wordy) {
              loose.push(c)   // by itself it starts nothing
              if (loose.length > 60) loose = loose.slice(-30)
            }
            continue
          }
          // the real number, after a look-alike took its place in a run: the look-alike goes
          chain = live.find(ch => fits(ch, c) && ch.pending.some(p => p.n == c.n))
          if (chain) {
            chain.pending = chain.pending.filter(p => p.n < c.n)
            add(chain, c)
            continue
          }
          // one number missing: a verse the translation leaves out, or one written "3-4"
          chain = live.filter(ch => ch.next == c.n - 1 && ch.members.length >= 2 && !ch.pending.length && fits(ch, c)).sort(longest)[0]
          if (!chain) {
            chain = {members: [], pending: [], next: 0, last: c, chapter: null}
            chains.push(chain)
            live.push(chain)
            // the verses just before it that begin in a small way ("16 for God so loved ...") open the run
            let first = c.n
            for (let k = loose.length - 1; k >= 0 && first > 1 && c.at - loose[k].at <= MAX_VERSE_GAP; k--) {
              const w = loose[k]
              if (w.n != first - 1 || (w.chapter != null && c.chapter != null && w.chapter != c.chapter)) continue
              chain.members.unshift(w)
              first = w.n
            }
          }
          add(chain, c)
        }
        offset += line.length + 1
      }
    }

    const drop = []
    for (const chain of chains) {
      const count = {sure: 0, mid: 0, start: 0, weak: 0}
      for (const c of chain.members) count[c.kind]++
      // numbers at the heads of lines count once others say this is a numbering of verses, or the page does
      const heads = scripture || count.sure + count.mid >= 2 ? count.start : 0
      if (count.sure < 3 && count.sure + count.mid + heads < 3) continue
      drop.push(...chain.members)
      // the last verses of a chapter may begin in the middle of a sentence ("32 and Noah was ...") or with "I"
      drop.push(...chain.pending.filter(c => c.wordy))
    }
    if (!drop.length) return null
    // from the end of each line backwards, so the places of the earlier ones hold
    drop.sort((a, z) => z.index - a.index)
    for (const c of drop) {
      const line = lines[c.block][c.line]
      lines[c.block][c.line] = line.slice(0, c.index) + line.slice(c.index + c.length)
    }
    return lines
  }

  // A plain line that only says the notes begin ("Footnotes:"): the notes after
  // it are not read, as under a heading that says so. With no heading to say
  // where they end, they end at the first line that is not written as a note
  // is, behind its mark: "2 a Cited in ...", "b. Hebrew ...", "[c] Or ...".
  const NOTES_LABEL = /^\s*(?:foot|end)notes?\s*:?\s*$/i
  // A copyright notice at the foot of a page, and a line that is only the site's name.
  const COPYRIGHT_NOTICE = /\ball rights reserved\b|\bused by permission\b|\bcopyright\b.{0,40}\b(?:19|20)\d{2}\b/i
  const SITE_NAME = /^[\w-]+(?:\.[\w-]+)+\.?$/
  const NOTE_LINE = /^\s*(?:[(\[]?(?:\d{1,3}(?::\d{1,3})?|\p{Ll}{1,2}|[*†‡§¶]{1,3})[)\]]?[.:]?\s+){1,2}\S/u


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

    // marks set in braces between the verses of a Hebrew Bible: {S}, {P}, and {ס} with its letter gone
    if (opts && opts.scripture) t = t.replace(/\{\s*[A-Za-z]?\s*\}/g, " ")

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
    t = t.replace(DAY_BEFORE_DATE, (m, d) => DAY_ABBR[d.toLowerCase()] + ", ")
    t = t.replace(MONTH_BEFORE_DAY, (m, mon) => monthOf(mon) + " ")
    t = t.replace(DAY_BEFORE_MONTH, (m, d, mon) => d + " " + monthOf(mon))
    t = t.replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/g, "$1 $2 $3")

    // fractions and approximations
    t = t.replace(/(?<![\d\/.])\b1\/2\b(?![\d\/])/g, "one half").replace(/(?<![\d\/.])\b1\/3\b(?![\d\/])/g, "one third")
      .replace(/(?<![\d\/.])\b2\/3\b(?![\d\/])/g, "two thirds").replace(/(?<![\d\/.])\b1\/4\b(?![\d\/])/g, "one quarter")
      .replace(/(?<![\d\/.])\b3\/4\b(?![\d\/])/g, "three quarters")
    t = t.replace(/(^|[\s(])~\s?(?=\d)/g, "$1about ").replace(/≈\s?/g, " approximately ")

    // abbreviations the engine spells or clips
    for (const [re, to] of ABBREVIATIONS) t = t.replace(re, to)

    // the numbered books of the Bible, as they are said
    t = t.replace(NUMBER_OF_BOOK, (m, n) => ["First", "Second", "Third"][n - 1] + " ")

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
    const numberless = withoutVerseNumbers(blocks, opts)
    let skipLevel = 0          // > 0 while inside a skipped section
    let inNotes = false        // while the lines are footnotes that came after a plain "Footnotes:"
    let last = ""
    for (let index = 0; index < blocks.length; index++) {
      const block = blocks[index]
      if (inNotes) {
        inNotes = block.kind != "heading" && NOTE_LINE.test(String(block.text))
        if (inNotes) continue
      }
      if (block.kind == "heading") {
        const level = block.level || 2
        if (skipLevel && level <= skipLevel) skipLevel = 0
        if (!skipLevel && !(opts && opts.keepSections) && isSkipSectionHeading(block.text)) {
          skipLevel = level
          continue
        }
      }
      if (skipLevel) continue

      for (const rawLine of numberless ? numberless[index] : String(block.text).split("\n")) {
        if (block.kind == "para" && !(opts && opts.keepSections) && NOTES_LABEL.test(rawLine)) {
          inNotes = true       // the rest of this block, and the blocks after it that are notes
          break
        }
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
    // the page's last words are often its copyright notice, with the site's name under it
    if (!(opts && opts.keepSections)) {
      const isNotice = line => line.length <= 300 && COPYRIGHT_NOTICE.test(line)
      while (out.length > 1) {
        const tail = out[out.length - 1]
        if (!isNotice(tail) && !(SITE_NAME.test(tail) && isNotice(out[out.length - 2]))) break
        out.pop()
        if (opts && opts.lines) opts.lines.pop()
      }
    }
    return out.join("\n")
  }


  const api = {cleanLine, cleanBlocks, isBoilerplateLine, isSkipSectionHeading, isCodeToken, romanToInt, ensureTerminal,
    isEnglish, isScripture, verseCandidates}
  root.PageReaderText = api
  if (typeof module == "object" && module.exports) module.exports = api
})(typeof globalThis != "undefined" ? globalThis : this)
