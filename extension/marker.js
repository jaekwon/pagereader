// PageReader tab marker.
//
// Injected into the page being read. The speech itself plays in a hidden
// document, so the browser never puts its own sound mark on any tab. This
// puts one there: a speaker in front of the tab's title and a speaker for its
// icon, and takes both away when the reading ends.
//
// It also shows, on the page, the sentence being spoken: highlighted, and kept
// in view as the reading moves down (locate.js finds the sentence).
//
// The icons ship with the extension rather than being drawn here, because a
// page's own security policy can refuse a drawn (data:) icon.

(() => {
  "use strict"
  if (globalThis.__pagereaderMarker) return false    // already in this page, still listening
  globalThis.__pagereaderMarker = true

  const PREFIX = {loading: "⏳ ", speaking: "🔊 "}
  const ICON = {
    loading: chrome.runtime.getURL("img/tab-loading.png"),
    speaking: chrome.runtime.getURL("img/tab-speaking.png"),
    plain: chrome.runtime.getURL("img/tab-plain.png"),
  }
  const PAGE_ICONS = 'link[rel~="icon" i]'

  let state = null          // null | "loading" | "speaking"
  let pageTitle = ""        // the page's own title, without the speaker
  let hadTitle = true
  let hadIcon = true        // whether the tab showed an icon of the page's own before we marked it
  let observer = null
  let ourIcon = null
  let pageIcons = []        // the page's own icon links, set aside while ours shows

  function strip(title) {
    for (const prefix of Object.values(PREFIX)) {
      if (title.startsWith(prefix)) return title.slice(prefix.length)
    }
    return title
  }

  function wantedTitle() {
    return PREFIX[state] + (pageTitle || location.hostname + location.pathname)
  }

  function showTitle() {
    if (document.title != wantedTitle()) document.title = wantedTitle()
  }

  function showIcon() {
    for (const link of document.querySelectorAll(PAGE_ICONS)) {
      if (link === ourIcon) continue
      pageIcons.push({link, parent: link.parentNode, next: link.nextSibling})
      link.remove()
    }
    if (!ourIcon) {
      ourIcon = document.createElement("link")
      ourIcon.rel = "icon"
      ourIcon.type = "image/png"
    }
    if (ourIcon.href != ICON[state]) ourIcon.href = ICON[state]
    if (!ourIcon.isConnected && document.head) document.head.appendChild(ourIcon)
  }

  // The page may retitle itself or swap its icon while it is being read (an
  // unread count, a single-page app moving on). Keep the mark through that.
  function onPageChange() {
    if (!state) return
    if (document.title != wantedTitle()) {
      pageTitle = strip(document.title)
      showTitle()
    }
    const others = document.querySelectorAll(PAGE_ICONS)
    if (others.length != 1 || others[0] !== ourIcon) showIcon()
  }

  // ---- the sentence being spoken

  // The highlight is drawn by the browser over a range of the page (the CSS
  // Custom Highlight API), so the page itself is not touched. Its colour comes
  // from a style sheet the service worker inserts: ::highlight(pagereader-now).
  const HIGHLIGHT = "pagereader-now"
  let following = true        // false once the reader scrolls away, until the place is back in view
  let spoken = ""

  function scrolledByHand() {
    following = false
  }

  function scrollerOf(node) {
    for (let el = node.parentElement; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      const cs = getComputedStyle(el)
      if (/auto|scroll/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 4) return el
    }
    return null
  }

  function follow(range) {
    const rect = range.getBoundingClientRect()
    if (!rect.width && !rect.height) return
    const view = window.innerHeight
    const visible = rect.bottom > 0 && rect.top < view
    if (!following) {
      if (!visible) return        // the reader is looking elsewhere: leave the page where they put it
      following = true
    }
    if (rect.top >= view * 0.1 && rect.bottom <= view * 0.8) return
    const scroller = scrollerOf(range.startContainer)
    const top = scroller ? scroller.getBoundingClientRect().top : 0
    const height = scroller ? scroller.clientHeight : view
    const target = scroller || document.scrollingElement || document.documentElement
    target.scrollBy({top: rect.top - top - height * 0.3, behavior: document.hidden ? "auto" : "smooth"})
  }

  function showAt(start, end) {
    if (!state || !globalThis.PageReaderLocate || !globalThis.CSS || !CSS.highlights) return
    let range = null
    try {
      range = PageReaderLocate.rangeAt(globalThis.__pagereaderMap, start, end)
    } catch (err) {}
    if (!range) return          // not found on the page: the last highlight stays where it is
    CSS.highlights.set(HIGHLIGHT, new Highlight(range))
    spoken = range.toString()
    follow(range)
  }

  function clearHighlight() {
    if (globalThis.CSS && CSS.highlights) CSS.highlights.delete(HIGHLIGHT)
    spoken = ""
    following = true
    for (const type of ["wheel", "touchmove", "keydown"]) window.removeEventListener(type, scrolledByHand, true)
  }

  function clear() {
    if (!state) return
    state = null
    clearHighlight()
    if (observer) observer.disconnect()
    observer = null
    if (!hadTitle) {
      const title = document.querySelector("title")
      if (title) title.remove()
    } else if (document.title != pageTitle) {
      document.title = pageTitle
    }
    if (ourIcon) ourIcon.remove()
    ourIcon = null
    for (const {link, parent, next} of pageIcons) {
      try {
        parent.insertBefore(link, next && next.parentNode === parent ? next : null)
      } catch (err) {}
    }
    // A tab keeps the last icon that loaded, so taking ours away is not enough
    // when the page names none that loads: the speaker would stay.
    if (!hadIcon) {
      addIcon(ICON.plain)             // the page had no icon: leave a plain one
    } else if (!pageIcons.length && /^https?:$/.test(location.protocol)) {
      addIcon("/favicon.ico")         // the page named none and the site's default was showing: point back at it
    }
    pageIcons = []
  }

  function addIcon(href) {
    if (!document.head) return
    const link = document.createElement("link")
    link.rel = "icon"
    link.href = href
    document.head.appendChild(link)
  }

  function set(next, pageHadIcon) {
    if (!next || !PREFIX[next]) return clear()
    if (!document.head) return
    if (!state) {
      hadIcon = pageHadIcon !== false
      hadTitle = !!document.querySelector("title")
      pageTitle = strip(document.title)
      observer = new MutationObserver(onPageChange)
      observer.observe(document.head, {childList: true, subtree: true, characterData: true})
      for (const type of ["wheel", "touchmove", "keydown"]) window.addEventListener(type, scrolledByHand, {capture: true, passive: true})
    }
    state = next
    showTitle()
    showIcon()
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || message.to != "pagereader-marker") return
    if (message.method == "set") set(message.state, message.hadIcon)
    if (message.method == "at") showAt(message.start, message.end)
    sendResponse({state, spoken, following})
  })

  function tellServiceWorker(type, method) {
    try {
      return chrome.runtime.sendMessage({to: "service-worker", type, id: String(Math.random()), method, args: {}})
    } catch (err) {
      return Promise.reject(err)      // the extension was reloaded under this page
    }
  }

  // Leaving the page: take the mark off (the page may be kept for the back
  // button) and tell the service worker, which stops the reading.
  window.addEventListener("pagehide", () => {
    if (!state) return
    clear()
    tellServiceWorker("notification", "pageHidden").catch(() => {})
  })

  // Back on a kept page: mark it again only if it is still the one being read.
  window.addEventListener("pageshow", event => {
    if (!event.persisted) return
    tellServiceWorker("request", "markerState")
      .then(res => set(res && res.result, hadIcon))
      .catch(() => {})
  })

  return true
})();
