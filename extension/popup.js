
const stopBtn = document.getElementById("stop-btn")
const helpModal = document.getElementById("help-modal")

//stop button

stopBtn.addEventListener("click", () => {
  stopBtn.disabled = true
  chrome.runtime.sendMessage({
    to: "piper-host",
    type: "request",
    id: String(Math.random()),
    method: "stop",
    args: {}
  }).catch(console.error)
})

//query initial playback state

chrome.runtime.sendMessage({
  to: "service-worker",
  type: "request",
  id: String(Math.random()),
  method: "getPlaybackState",
  args: {}
}).then(res => {
  if (res && res.result) {
    stopBtn.disabled = !res.result.isPlaying
  }
}).catch(console.error)

//listen for playback state changes

chrome.runtime.onMessage.addListener((message) => {
  if (message.to === "popup" && message.type === "notification") {
    if (message.method === "onStart") {
      stopBtn.disabled = false
    } else if (message.method === "onEnd" || message.method === "onError") {
      stopBtn.disabled = true
    }
  }
})

//help button

document.getElementById("help-btn").addEventListener("click", () => {
  helpModal.style.display = "block"
})
document.getElementById("help-close-btn").addEventListener("click", () => {
  helpModal.style.display = "none"
})
helpModal.addEventListener("click", (e) => {
  if (e.target === e.currentTarget) {
    e.currentTarget.style.display = "none"
  }
})
