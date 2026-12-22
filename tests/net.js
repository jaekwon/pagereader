// Stand-ins, on this machine, for the two servers PageReader talks to: Hugging Face, which has the voice model
// (tests/model, from tools/fetch-model.sh), and PageReader's own, which has the board and takes the usage counts.
// Chrome is sent here for their names (rig.js), and can reach nothing else.

const https = require("node:https")
const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")
const {execFileSync} = require("node:child_process")

const NAMES = ["huggingface.co", "us.aws.cdn.hf.co", "pagereader.kourt.xyz"]

function certificate() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pagereader-cert-"))
  const [key, cert] = [path.join(dir, "key"), path.join(dir, "cert")]
  execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256", "-nodes", "-days", "2",
    "-subj", "/CN=pagereader tests", "-keyout", key, "-out", cert], {stdio: "ignore"})
  const pair = {key: fs.readFileSync(key), cert: fs.readFileSync(cert)}
  fs.rmSync(dir, {recursive: true})
  return pair
}

// Starts them. Answers with what they saw, and with switches for making them misbehave.
async function standIns() {
  const net = {
    asked: [],          // every request: "GET huggingface.co/..."
    reports: [],        // the usage counts that came
    lines: [],          // the board
    breakAt: null,      // the next big download breaks off after this many bytes
    hold: false,        // and while this is on, what is asked for after that waits
    corrupt: null,      // files whose name contains this come with a byte changed
    down: false,        // nothing answers
  }
  let rev = 1
  const cors = req => ({"access-control-allow-origin": req.headers.origin || "*", "access-control-allow-headers": "content-type, range",
    "access-control-allow-methods": "GET, POST", "access-control-expose-headers": "*"})

  async function file(req, res, name) {
    const at = path.join(__dirname, "model", path.basename(name))
    if (!fs.existsSync(at)) { res.writeHead(404, cors(req)); return res.end() }
    let bytes = fs.readFileSync(at)
    if (net.corrupt && at.includes(net.corrupt)) { bytes = Buffer.from(bytes); bytes[bytes.length >> 1] ^= 1 }
    while (net.hold && !net.breakAt && !res.destroyed) await new Promise(r => setTimeout(r, 50))
    const from = Number((/^bytes=(\d+)-$/.exec(req.headers.range || "") || [])[1] || 0)
    res.writeHead(from ? 206 : 200, {...cors(req), "content-type": "application/octet-stream", "content-length": bytes.length - from,
      ...(from && {"content-range": `bytes ${from}-${bytes.length - 1}/${bytes.length}`})})
    if (net.breakAt && bytes.length > net.breakAt * 2) {
      const part = bytes.subarray(from, from + net.breakAt)
      net.breakAt = null
      return res.write(part, () => setTimeout(() => res.destroy(), 300))
    }
    res.end(bytes.subarray(from))
  }

  function api(req, res, url, body) {
    const answer = (status, out) => { res.writeHead(status, {...cors(req), "content-type": "application/json"}); res.end(JSON.stringify(out)) }
    const now = Math.floor(Date.now() / 1000)
    if (url.pathname == "/api/usage" && req.method == "POST") {
      net.reports.push(body)
      return answer(200, {ok: true})
    }
    if (url.pathname == "/api/board/take-back" && req.method == "POST") {
      net.lines = net.lines.filter(l => l.id != body.id || body.key != "key-" + l.id)
      rev++
      return answer(200, {ok: true})
    }
    if (url.pathname == "/api/board" && req.method == "POST") {
      const id = (net.lines.at(-1)?.id || 0) + 1
      net.lines.push({id, from: "visitor", name: body.name || "anon", cc: "US", tag: "a1b2c3", at: now, text: body.text})
      rev++
      setTimeout(() => {
        net.lines.push({id: id + 1, from: "clerk", name: "clerk", to: id, at: now, text: "Noted: <b>" + body.text + "</b>"})
        rev++
      }, 400)
      return answer(200, {ok: true, id, key: "key-" + id})
    }
    if (url.pathname == "/api/board" && req.method == "GET") {
      const t0 = Date.now(), wait = Math.min(Number(url.searchParams.get("wait") || 0), 15) * 1000
      const look = () => {
        if (url.searchParams.get("rev") == String(rev) && Date.now() - t0 < wait && !res.destroyed) return setTimeout(look, 50)
        answer(200, {ok: true, rev: String(rev), now, here: 2, tag: "a1b2c3", clerk: "on", lines: net.lines})
      }
      return look()
    }
    answer(404, {ok: false, message: "no"})
  }

  const server = https.createServer(certificate(), (req, res) => {
    const host = req.headers.host.split(":")[0], url = new URL(req.url, "https://" + host)
    if (net.down) return req.socket.destroy()
    if (req.method == "OPTIONS") { res.writeHead(204, cors(req)); return res.end() }
    net.asked.push(req.method + " " + host + url.pathname)
    let body = ""
    req.on("data", more => { body += more }).on("end", () => {
      if (host == "pagereader.kourt.xyz") return api(req, res, url, body ? JSON.parse(body) : null)
      // as Hugging Face does: the big files are elsewhere
      if (host == "huggingface.co" && /\/resolve\/.*\.(gguf|safetensors)$/.test(url.pathname)) {
        res.writeHead(302, {...cors(req), location: "https://us.aws.cdn.hf.co/files/" + path.basename(url.pathname)})
        return res.end()
      }
      file(req, res, url.pathname)
    })
  })
  server.unref()
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve))
  net.chrome = [
    "--ignore-certificate-errors",
    "--host-resolver-rules=" + NAMES.map(name => `MAP ${name} 127.0.0.1:${server.address().port}`).join(","),
    "--proxy-bypass-list=" + NAMES.join(";"),
  ]
  return net
}

module.exports = {standIns}
