// What PageReader downloads: the voice model and the voices, from Hugging Face, each the first time it is needed.
//
// They are kept in the browser's cache under the name Phonon looks in, so Phonon finds them there and fetches nothing
// itself, and a second reading needs no network. voices.js names every file: its address (at one commit, so it can't
// change), its size and its SHA-256. A file that isn't those bytes is not kept.

import {CACHE_NAME} from "./phonon/fetch.js"

const QUIET = 30000           // a download that brings nothing for this long is given up, and gone on with
const TRIES = 4

const sleep = ms => new Promise(r => setTimeout(r, ms))

async function sha256(bytes) {
  const sum = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))
  return Array.from(sum, b => b.toString(16).padStart(2, "0")).join("")
}

// One file, whole and checked. A connection that breaks is taken up again where it broke.
async function download({url, bytes: size, sha256: want}, onLoaded) {
  const bytes = new Uint8Array(size)
  let loaded = 0, trouble
  for (let i = 0; i < TRIES; i++) {
    if (i) await sleep(1000 * i)
    const abort = new AbortController()
    let quiet = setTimeout(() => abort.abort(), QUIET)
    try {
      const response = await fetch(url, {
        signal: abort.signal, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store",
        headers: loaded ? {Range: `bytes=${loaded}-`} : {},
      })
      if (!response.ok) throw new Error("HTTP " + response.status)
      if (response.status != 206) loaded = 0                 // from the start, whatever was asked for
      for (const reader = response.body.getReader();;) {
        const {done, value} = await reader.read()
        if (done) break
        if (loaded + value.length > size) throw new Error("it is too long")
        bytes.set(value, loaded)
        loaded += value.length
        onLoaded(loaded)
        clearTimeout(quiet)
        quiet = setTimeout(() => abort.abort(), QUIET)
      }
      if (loaded < size) throw new Error("it broke off")
      if (await sha256(bytes) == want) return bytes
      loaded = 0
      throw new Error("it is not the file it should be")
    } catch (err) {
      trouble = err
      if (loaded > size || loaded == size) loaded = 0
    } finally {
      clearTimeout(quiet)
    }
  }
  console.error("downloading", url, trouble)
  throw new Error("The voice could not be downloaded from Hugging Face. Check the connection and try again.")
}

let last = Promise.resolve()

// Sees to it that the files are in the cache. onProgress is told how much of what is missing has come, 0 to 1. One
// call at a time: the next finds what the one before it brought.
export function fetchFiles(files, onProgress) {
  const mine = last.then(async () => {
    const cache = await caches.open(CACHE_NAME)
    const missing = []
    for (const file of files) if (!(await cache.match(file.url))) missing.push(file)
    const total = missing.reduce((sum, file) => sum + file.bytes, 0)
    let before = 0
    for (const file of missing) {
      const bytes = await download(file, loaded => onProgress((before + loaded) / total))
      try {
        await cache.put(file.url, new Response(bytes, {headers: {"content-length": String(bytes.length)}}))
      } catch (err) {
        console.error("keeping", file.url, err)
        throw new Error("There is no room on this disk for the voice (65 MB).")
      }
      before += file.bytes
    }
  })
  last = mine.catch(() => {})
  return mine
}
