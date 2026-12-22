// The board: PageReader's public chat, where the clerk answers. One file, byte for byte the same at the foot of
// PageReader's popup (the pagereader repo, extension/board.js) and on pagereader.kourt.xyz (pagereader-server, web/).
//
//   const board = PageReaderBoard(element, {server: "https://pagereader.kourt.xyz", app: "1.4.0"})
//   board.open()   asks the server for the latest lines, and goes on asking while the page is looked at
//   board.close()  stops asking
//   board.write()  puts the cursor where one types
//
// Nothing is asked of the server before open(). Every word that comes from it is put in the page as text, never as
// markup, and no address in it is made a link.

function PageReaderBoard(root, {server = "", app = ""} = {}) {
  const WAIT = 15                 // seconds the server may hold a question that has no news
  const kept = {
    get(key, or) {
      try { return JSON.parse(localStorage.getItem("board-" + key)) ?? or } catch (err) { return or }
    },
    set(key, value) {
      try { localStorage.setItem("board-" + key, JSON.stringify(value)) } catch (err) {}
    },
  }
  const make = (tag, className, text) => {
    const el = document.createElement(tag)
    if (className) el.className = className
    if (text != null) el.textContent = text
    return el
  }

  // ---- what is on the page

  const log = make("ol", "board-log")
  log.setAttribute("role", "log")
  log.setAttribute("aria-label", "Messages")
  log.tabIndex = 0
  const status = make("p", "board-status")
  status.setAttribute("aria-live", "polite")
  const form = make("form", "board-form")
  const name = make("input", "board-name")
  Object.assign(name, {type: "text", maxLength: 24, placeholder: "anon", title: "Your name here, if you want one", autocomplete: "off", spellcheck: false})
  name.setAttribute("aria-label", "Name")
  const text = make("textarea", "board-text")
  Object.assign(text, {rows: 1, maxLength: 1000, placeholder: "Ask, suggest or report something"})
  text.setAttribute("aria-label", "Message")
  const send = make("button", "board-send", "Send")
  form.append(name, text, send)
  const foot = make("p", "board-foot", "Public: your name and country show. The clerk is an AI.")
  root.classList.add("board")
  root.replaceChildren(log, status, form, foot)

  name.value = kept.get("name", "")
  text.value = kept.get("draft", "")          // the popup shuts at any click outside it: what was typed is still there
  const grow = () => {
    text.style.height = "auto"
    text.style.height = Math.min(text.scrollHeight + 2, 96) + "px"
  }

  // ---- the lines

  let lines = [], rev = "", ahead = 0         // ahead: how far the server's clock is before this one, in seconds
  const own = () => kept.get("mine", [])

  const places = (() => {
    try { return new Intl.DisplayNames([navigator.language, "en"], {type: "region"}) } catch (err) { return null }
  })()
  function mark(line) {
    const el = make("span", "board-flag")
    if (line.from == "clerk") {
      el.textContent = "🔊"
      el.title = "PageReader's clerk, an AI"
    } else if (line.from == "jae") {
      el.textContent = "⭐"
      el.title = "Jae, who makes PageReader"
    } else if (/^[A-Z]{2}$/.test(line.cc || "")) {
      el.textContent = String.fromCodePoint(...[...line.cc].map(c => 0x1F1E6 + c.charCodeAt(0) - 65))
      try { el.title = places.of(line.cc) } catch (err) { el.title = line.cc }
    }
    return el
  }

  function age(at) {
    const s = Math.max(0, Date.now() / 1000 + ahead - at)
    return s < 60 ? "just now" : s < 3600 ? Math.floor(s / 60) + "m" : s < 86400 ? Math.floor(s / 3600) + "h" : Math.floor(s / 86400) + "d"
  }

  function row(line, mine) {
    const li = make("li", "board-line from-" + line.from)
    const who = make("b", "board-who", line.name)
    li.append(mark(line), who)
    if (line.tag) {
      const tag = make("span", "board-tag", "·" + line.tag)
      tag.title = "Tells people of the same name apart. New every day."
      li.append(tag)
    }
    const to = line.to && lines.find(l => l.id == line.to)
    if (to) li.append(make("span", "board-to", "to " + to.name + (to.tag ? "·" + to.tag : "")))
    li.append(make("span", "board-words", line.text))
    const when = make("time", "board-age", age(line.at))
    when.dataset.at = line.at
    when.title = new Date(line.at * 1000).toLocaleString()
    li.append(when)
    if (mine) {
      li.classList.add("mine")
      const back = make("button", "board-back", "×")
      back.type = "button"
      back.title = "Take it back"
      back.setAttribute("aria-label", "Take this message back")
      back.addEventListener("click", () => takeBack(mine))
      li.append(back)
    }
    return li
  }

  function draw() {
    const low = log.scrollHeight - log.scrollTop - log.clientHeight < 40        // at the end: stay there
    const mine = new Map(own().map(m => [m.id, m]))
    log.replaceChildren(...lines.map(l => row(l, mine.get(l.id))))
    if (!lines.length) log.append(make("li", "board-none", "Nobody has written yet. Go first."))
    if (low) log.scrollTop = log.scrollHeight
  }

  // ---- what is said under them

  let news = {}, trouble = "", noteUntil = 0
  function say(words, bad) {
    status.textContent = words
    status.classList.toggle("bad", !!bad)
  }
  function told() {
    if (Date.now() < noteUntil) return
    if (trouble) return say(trouble, true)
    if (news.paused) return say(news.paused, true)
    const last = lines.at(-1)
    const waiting = last && last.from == "visitor" && own().some(m => m.id == last.id)
    say([
      news.clerk == "reading" && waiting ? "The clerk is reading…"
        : news.clerk == "resting" || news.clerk == "off" ? "The clerk is off for now. What you write is kept, and read." : "",
      news.here > 1 ? news.here + " here" : "",
    ].filter(Boolean).join(" · "))
  }
  function note(words, bad = true) {
    noteUntil = Date.now() + 8000
    say(words, bad)
    setTimeout(told, 8100)
  }

  // ---- talking to the server

  async function call(path, body, signal) {
    const res = await fetch(server + path, {
      method: body ? "POST" : "GET", credentials: "omit", cache: "no-store", signal,
      ...(body && {headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)}),
    })
    const out = await res.json().catch(() => ({}))
    if (!out.ok) throw Object.assign(new Error(out.message || "The board could not be reached."), {told: !!out.message})
    return out
  }

  let asking = null, again = null, slow = 0
  async function look() {
    clearTimeout(again)
    if (asking) asking.abort()
    const mine = asking = new AbortController()
    const limit = setTimeout(() => mine.abort(), (WAIT + 15) * 1000)
    try {
      const out = await call("/api/board" + (rev ? "?wait=" + WAIT + "&rev=" + encodeURIComponent(rev) : ""), null, mine.signal)
      if (mine != asking) return
      const drawn = rev
      news = out
      rev = out.rev
      ahead = out.now - Date.now() / 1000
      if (rev != drawn) {
        lines = out.lines
        draw()
      }
      trouble = ""
      slow = 0
      again = setTimeout(look, 250)
    } catch (err) {
      if (mine != asking) return
      trouble = "The board can't be reached. Trying again."
      slow = Math.min(slow * 2 || 3, 60)
      again = setTimeout(look, slow * 1000)
    } finally {
      clearTimeout(limit)
      told()
    }
  }

  async function post(event) {
    event.preventDefault()
    const words = text.value.trim()
    if (!words || send.disabled) return text.focus()
    send.disabled = true
    try {
      const out = await call("/api/board", {name: name.value.trim(), text: words, app})
      kept.set("mine", [...own(), {id: out.id, key: out.key}].slice(-50))
      text.value = ""
      kept.set("draft", "")
      grow()
      noteUntil = 0
      log.scrollTop = log.scrollHeight
      document.dispatchEvent(new CustomEvent("here", {detail: "say"}))
      rev = ""
      look()
    } catch (err) {
      note(err.told ? err.message : "That could not be sent. It is still here: try again.")
    }
    send.disabled = false
    text.focus()
  }

  async function takeBack(line) {
    try {
      await call("/api/board/take-back", line)
      kept.set("mine", own().filter(m => m.id != line.id))
      rev = ""
      look()
    } catch (err) {
      note(err.told ? err.message : "That could not be taken back. Try again.")
    }
  }

  form.addEventListener("submit", post)
  text.addEventListener("keydown", event => {
    if (event.key == "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault()
      form.requestSubmit()
    }
  })
  text.addEventListener("input", () => {
    kept.set("draft", text.value)
    grow()
  })
  name.addEventListener("input", () => kept.set("name", name.value))

  // ---- open and shut

  let opened = false, clock = null
  const seen = () => opened && document.visibilityState == "visible"
  function stop() {
    clearTimeout(again)
    clearInterval(clock)
    if (asking) asking.abort()
    asking = null
  }
  function start() {
    stop()
    if (!seen()) return
    clock = setInterval(() => {
      for (const el of log.querySelectorAll("time")) el.textContent = age(+el.dataset.at)
    }, 30000)
    look()
  }
  document.addEventListener("visibilitychange", () => opened && start())
  return {
    open() {
      opened = true
      grow()
      if (!rev) say("Opening the board…")
      start()
    },
    close() {
      opened = false
      stop()
    },
    write: () => text.focus(),
  }
}
