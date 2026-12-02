// PageReader: how its parts talk to each other.
//
// The service worker, the document that plays the speech ("player"), the
// popup and the mark in the page being read ("marker") each answer to a name.
// A message is {to, method, args}; its answer is {result} or {error}.
//
// Loaded by all of them. In a page it may be loaded more than once, so these
// are function declarations, which may be made again.

// Answers the calls addressed to `me`. handlers: {method(args, sender)}.
function answerAs(me, handlers) {
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (!message || message.to != me || !handlers[message.method]) return
    Promise.resolve()
      .then(() => handlers[message.method](message.args || {}, sender))
      .then(result => respond({result}),
        error => respond({error: {name: error && error.name, message: (error && error.message) || String(error)}}))
    return true           // the answer comes later
  })
}

function answered(answer) {
  if (answer && answer.error) throw Object.assign(new Error(answer.error.message), {name: answer.error.name || "Error"})
  return answer ? answer.result : undefined
}

// Asks, and waits for the answer.
function ask(to, method, args) {
  try {
    return chrome.runtime.sendMessage({to, method, args}).then(answered)
  } catch (err) {
    return Promise.reject(err)      // the extension was reloaded under the page that asks
  }
}

// The same, of the mark in a tab's page.
function askTab(tabId, method, args) {
  return chrome.tabs.sendMessage(tabId, {to: "marker", method, args}).then(answered)
}

// Says, and does not wait. Nobody listening is no error: the popup may be shut.
function tell(to, method, args) {
  ask(to, method, args).catch(() => {})
}
