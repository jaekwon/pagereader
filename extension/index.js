
let piperService
let piperVoiceCount = 0
let speechId


//handle messages from piper-service

const domDispatcher = makeDispatcher("piper-host", {
  advertiseVoices({voices}, sender) {
    chrome.ttsEngine.updateVoices(voices)
    piperService = sender
    piperVoiceCount = voices.length
    notifyServiceWorker("piperServiceReady")
  },
  onStart(args) {
    showStopButton(true)
    notifyServiceWorker("onStart", {...args, speechId})
  },
  onSentence(args) {
    notifyServiceWorker("onSentence", {...args, speechId})
  },
  onEnd(args) {
    showStopButton(false)
    notifyServiceWorker("onEnd", {...args, speechId})
  },
  onError(args) {
    showStopButton(false)
    notifyServiceWorker("onError", {...args, speechId})
  }
})

const expectedOrigin = location.origin

window.addEventListener("message", event => {
  if (event.origin !== expectedOrigin) return
  const send = message => event.source.postMessage(message, {targetOrigin: expectedOrigin})
  const sender = {
    sendRequest(method, args) {
      const id = String(Math.random())
      send({to: "piper-service", type: "request", id, method, args})
      return domDispatcher.waitForResponse(id)
    }
  }
  domDispatcher.dispatch(event.data, sender, send)
})


//handle messages from extension service worker

const extDispatcher = makeDispatcher("piper-host", {
  async areYouThere() {
    return !!piperService && piperVoiceCount > 0
  },
  speak(args) {
    if (!piperService) throw new Error("No service")
    speechId = args.speechId
    return piperService.sendRequest("speak", args)
  },
  pause(args) {
    return piperService.sendRequest("pause", args)
  },
  resume(args) {
    return piperService.sendRequest("resume", args)
  },
  stop(args) {
    return piperService.sendRequest("stop", args)
  }
})

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  return extDispatcher.dispatch(message, sender, res => {
    if (res.error instanceof Error || res.error instanceof DOMException) {
      res.error = {
        name: res.error.name,
        message: res.error.message
      }
    }
    sendResponse(res)
  })
})

//stop button

const stopBtn = document.getElementById("stop-btn")
stopBtn.addEventListener("click", () => {
  if (piperService) {
    stopBtn.disabled = true
    piperService.sendRequest("stop").catch(console.error)
  }
})

function showStopButton(show) {
  stopBtn.disabled = !show
}

//help button

document.getElementById("help-btn").addEventListener("click", () => {
  document.getElementById("help-modal").style.display = "block"
})
document.getElementById("help-close-btn").addEventListener("click", () => {
  document.getElementById("help-modal").style.display = "none"
})
document.getElementById("help-modal").addEventListener("click", (e) => {
  if (e.target === e.currentTarget) {
    e.currentTarget.style.display = "none"
  }
})

//close button

document.getElementById("close-btn").addEventListener("click", () => {
  window.close()
})

function notifyServiceWorker(method, args) {
  chrome.runtime.sendMessage({
    to: "service-worker",
    type: "notification",
    method,
    args
  })
}
