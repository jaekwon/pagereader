// PageReader: the text to be spoken, cut into sentences.
//
// The text has one line per paragraph, heading or list item. Phonon is given
// it a sentence at a time, and the page shows the sentence being said, so both
// need to agree on where sentences begin and end. Used by phonon-engine.js and
// by the tests.

(function (root) {
  "use strict"

  // A full stop after one of these does not end a sentence: "Dr. Smith",
  // "J. K. Rowling", "the U.S. Army", "at 5 p.m. Eastern".
  const ABBREVIATION = /(?:^|[\s(\["'“‘])(?:[A-Za-z]|Mr|Mrs|Ms|Dr|St|Jr|Sr|Mt|Ft|Inc|Ltd|Co|Corp|vs|etc|e\.g|i\.e|a\.m|p\.m|[A-Z]\.[A-Z]|U\.S|U\.K)\.$/

  // A sentence shorter than this is said together with the one after it:
  // "No. Not at all." reads badly in two breaths, and "1." belongs to its item.
  const SHORT = 25

  // The sentences of the text, in order: {text, start, end, last}, where start
  // and end are places in the whole text and last marks the end of a line.
  function split(text) {
    const out = []
    let offset = 0
    for (const line of text.split("\n")) {
      const first = out.length
      const breaks = /(?<=[.!?…]["'”’)\]]?)\s+(?=["'“‘(\[]?[A-Z0-9])/g
      let from = 0
      let m
      const add = to => {
        if (line.slice(from, to).trim()) out.push({text: line.slice(from, to), start: offset + from, end: offset + to, last: false})
      }
      while ((m = breaks.exec(line))) {
        if (m.index - from < SHORT || ABBREVIATION.test(line.slice(from, m.index))) continue
        add(m.index)
        from = m.index + m[0].length
      }
      add(line.length)
      if (out.length > first) out[out.length - 1].last = true
      offset += line.length + 1
    }
    return out
  }

  const api = {split}
  root.PageReaderSentences = api
  if (typeof module == "object" && module.exports) module.exports = api
})(typeof globalThis != "undefined" ? globalThis : this)
