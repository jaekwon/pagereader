// Usage counts, for people who said yes to them in the popup. After a page has been read, PageReader tells its own
// server how many readings there were and how long they were heard, the language, the voice, its model, and PageReader's
// version. Never the page, its address or its words, and no number that would tell one person's reports from another's.
//
// So that people can be counted all the same, each PageReader knows for itself whether this is its first report of the
// day, of the month, or ever, and says so. Until someone says yes nothing is counted, not even here.
//
// Loaded by the popup, where one answers, and by the player, which counts. They share localStorage.

const SERVER = "https://pagereader.kourt.xyz"

// PageReader's version. The player is a hidden document, which has no chrome.runtime.getManifest.
const versionHere = async () => (await (await fetch("manifest.json")).json()).version

const usage = {
  // "yes", "no", or "" while the question is open
  answer: () => localStorage.getItem("usage") || "",

  decide(yes) {
    localStorage.setItem("usage", yes ? "yes" : "no")
    if (!yes) localStorage.removeItem("usage-counts")        // what was not sent yet never is
  },

  // counts a reading: {lang, model, voice, seconds}
  count({lang, model, voice, seconds}) {
    if (usage.answer() != "yes") return
    const counts = usage.waiting()
    const key = [lang, model, voice].join(" ")
    const sum = counts[key] || (counts[key] = {readings: 0, seconds: 0})
    sum.readings++
    sum.seconds += Math.round(seconds)
    localStorage.setItem("usage-counts", JSON.stringify(counts))
    usage.send()
  },

  waiting() {
    try { return JSON.parse(localStorage.getItem("usage-counts")) || {} } catch (err) { return {} }
  },

  // sends what is waiting; what does not arrive waits for the next time
  async send() {
    if (usage.answer() != "yes" || usage.sending) return
    usage.sending = true
    try {
      const app = await versionHere()
      for (const [key, sum] of Object.entries(usage.waiting())) {
        const [lang, model, voice] = key.split(" ")
        const today = new Date().toISOString().slice(0, 10), before = localStorage.getItem("usage-last") || ""
        const first = []
        if (before != today) first.push("day")
        if (before.slice(0, 7) != today.slice(0, 7)) first.push("month")
        if (!before) first.push("ever")
        const res = await fetch(SERVER + "/api/usage", {
          method: "POST", credentials: "omit", referrerPolicy: "no-referrer", keepalive: true,
          headers: {"Content-Type": "application/json"},
          body: JSON.stringify({app, lang, model, voice,
            readings: Math.min(sum.readings, 500), seconds: Math.min(sum.seconds, 86400), first}),
        })
        if (!res.ok && res.status != 400) return             // 400: it will never be taken, so it is dropped
        if (res.ok) localStorage.setItem("usage-last", today)
        const counts = usage.waiting()                       // a reading may have ended meanwhile
        const now = counts[key]
        if (now) {
          now.readings -= sum.readings
          now.seconds -= sum.seconds
          if (now.readings <= 0) delete counts[key]
          localStorage.setItem("usage-counts", JSON.stringify(counts))
        }
      }
    } catch (err) {
      console.warn("usage counts not sent, the next reading tries again:", err)
    } finally {
      usage.sending = false
    }
  },
}
