// PageReader: where on the page is the sentence being spoken?
//
// The speech engine reports what it is saying as a span of the text it was
// given. That text is not the page's own: the filter has dropped footnote
// marks, shortened web addresses, reworded "$5". So the sentence is found on
// the page by its words: its first few locate where it starts, its last few
// where it ends, within the paragraph that extract.js noted the line came from.
// When the words cannot be found (they were reworded), it settles for a guess
// by length, so something near the right place is still shown.
//
// Loaded in the page before marker.js, and by the tests. No extension APIs.

(function (root) {
  "use strict"

  const WORDS = /[\p{L}\p{N}]+/gu
  const EDGE = "[\\p{L}\\p{N}]"

  // The paragraph a line came from: its text nodes joined, and how far the
  // reading has got in it.
  function blockOf(map, index) {
    if (!map.blocks) map.blocks = new Map()
    let block = map.blocks.get(index)
    if (!block) {
      // the text nodes joined, with a space wherever extract.js noted a break
      // between them, so the words either side of a line break stay two words
      const nodes = []
      const starts = []
      let raw = ""
      for (const node of map.nodes[index] || []) {
        if (typeof node == "string") {
          raw += node
        } else if (nodes[nodes.length - 1] !== node) {
          nodes.push(node)
          starts.push(raw.length)
          raw += node.nodeValue
        }
      }
      // a reading that began at a selection begins there in its first paragraph too
      const first = nodes.length && nodes[0] === map.startNode ? Math.min(starts[0] + (map.startOffset || 0), raw.length) : 0
      block = {nodes, starts, raw, first, cursor: first, last: -1}
      map.blocks.set(index, block)
    }
    return block
  }

  function lineAt(lines, offset) {
    let lo = 0
    let hi = lines.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (lines[mid].start <= offset) lo = mid
      else hi = mid - 1
    }
    return lines[lo] && lines[lo].start <= offset ? lines[lo] : null
  }

  // The first place at or after `from` (and starting no later than `limit`)
  // where the words appear in order, each whole, with little between them.
  function find(raw, words, from, limit) {
    if (!words.length || words.join("").length < 5) return null
    // the first word may have a verse number stuck to its front on the page ("2Male"), which the spoken text has lost
    const source = words.map((w, i) => (i || !/^\p{L}/u.test(w) ? `(?<!${EDGE})` : "(?<!\\p{L})") + w + `(?!${EDGE})`)
      .join("[\\s\\S]{0,40}?")
    const re = new RegExp(source, "giu")
    re.lastIndex = Math.max(0, from)
    const m = re.exec(raw)
    return m && m.index <= limit ? {index: m.index, end: m.index + m[0].length} : null
  }

  // The place in the page of an offset in a block's text. An end that falls
  // between two nodes belongs to the one before, so that what lies between
  // them on the page (a footnote mark, say) is left out.
  function pointAt(block, offset, isEnd) {
    let lo = 0
    let hi = block.nodes.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (block.starts[mid] <= offset) lo = mid
      else hi = mid - 1
    }
    if (isEnd && lo > 0 && offset == block.starts[lo]) lo--
    const node = block.nodes[lo]
    return {node, offset: Math.min(offset - block.starts[lo], node.nodeValue.length)}
  }

  // The range of the page that the text from `start` to `end` was read from,
  // or null when it cannot be told (the page has changed, or kept no note).
  function rangeAt(map, start, end) {
    if (!map || !map.lines || !map.lines.length) return null
    const line = lineAt(map.lines, start)
    if (!line || line.block == null) return null
    const block = blockOf(map, line.block)
    if (!block.raw || block.nodes.some(n => !n.isConnected)) return null

    const spoken = map.text.slice(Math.max(start, line.start), Math.min(end, line.end))
    const words = spoken.match(WORDS) || []
    if (start < block.last) block.cursor = block.first       // the reading went back: look from the top again
    block.last = start

    // where it starts: its first words, or failing those the ones just after
    let from = -1
    for (const [skip, take] of [[0, 4], [0, 3], [1, 4], [0, 2], [1, 3], [2, 4]]) {
      const at = find(block.raw, words.slice(skip, skip + take), block.cursor, block.cursor + 600)
      if (at) {
        from = at.index
        break
      }
    }
    let to = -1
    if (from < 0) {
      const rest = block.raw.length - block.cursor
      if (rest <= spoken.length * 2 + 20) {
        // too few words to look for, but little of the paragraph is left: it is that ("Fast.", a list item)
        from = block.cursor
        to = block.raw.length
      } else if (words.join("").length < 12) {
        return null           // nothing to go by: better no answer than a wrong one
      } else {
        from = block.cursor
      }
    }

    // where it ends: its last words, looked for from about where they should be
    const about = from + Math.max(0, Math.floor(spoken.length * 0.5) - 60)
    for (const [skip, take] of to < 0 ? [[0, 4], [0, 3], [1, 4], [0, 2], [1, 3]] : []) {
      const tail = words.slice(Math.max(0, words.length - skip - take), words.length - skip)
      const at = find(block.raw, tail, about, from + spoken.length * 2 + 200)
      if (at) {
        to = at.end
        if (skip) {
          // its very last word was reworded ("World War II" is said "World War 2"): take the page up to the end of the sentence
          const ahead = block.raw.slice(to, to + 16 * skip + 12)
          const stop = ahead.search(/[.!?…\n]/)
          to += stop >= 0 ? stop : Math.min(ahead.length, words.slice(-skip).join(" ").length + 1)
        }
        break
      }
    }
    if (to < 0) to = from + spoken.length
    to = Math.min(block.raw.length, Math.max(to, from + 1))
    // take in the closing punctuation, leave out the space around
    while (to < block.raw.length && /[.!?…,;:"'”’)\]]/.test(block.raw[to])) to++
    while (from < to && /\s/.test(block.raw[from])) from++
    while (to > from && /\s/.test(block.raw[to - 1])) to--
    if (to <= from) return null
    block.cursor = to

    if (!block.nodes.length) return null
    const a = pointAt(block, from)
    const b = pointAt(block, to, true)
    const range = document.createRange()
    try {
      range.setStart(a.node, a.offset)
      range.setEnd(b.node, b.offset)
    } catch (err) {
      return null
    }
    return range
  }

  root.PageReaderLocate = {rangeAt}
})(globalThis)
