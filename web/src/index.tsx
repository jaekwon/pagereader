import * as React from "react"
import * as ReactDOM from "react-dom/client"
import { useImmer } from "use-immer"
import { playAudio } from "./audio"
import config from "./config"
import { advertiseVoices, deleteVoice, getPopularity, getVoiceList, installVoice, isUiOnly, makeAdvertisedVoiceList, messageDispatcher, parseAdvertisedVoiceName, sampler, updateStats } from "./services"
import { makeSpeech } from "./speech"
import * as storage from "./storage"
import { makeSynthesizer } from "./synthesizer"
import { MyVoice, PcmData, PlayAudio } from "./types"
import { immediate, makeWav } from "./utils"

ReactDOM.createRoot(document.getElementById("app")!).render(<App />)

const defaultExpandedLangs = ["en_US"]
const query = new URLSearchParams(location.search)
const synthesizers = new Map<string, ReturnType<typeof makeSynthesizer>>()
let currentSpeech: ReturnType<typeof makeSpeech>|undefined


function App() {
  const [state, stateUpdater] = useImmer({
    voiceList: null as MyVoice[]|null,
    popularity: {} as {[voiceKey: string]: number},
    activityLog: "",
    isExpanded: {} as Record<string, boolean>,
    showInfoBox: false,
    autoInstallPercent: null as number|null,
    test: {
      current: null as null|{type: "speaking"}|{type: "synthesizing", percent: number},
      downloadUrl: null as string|null
    }
  })
  const refs = {
    activityLog: React.useRef<HTMLTextAreaElement>(null!),
  }
  const installed = React.useMemo(() => state.voiceList?.filter(x => x.installState == "installed") ?? [], [state.voiceList])
  const notInstalled = React.useMemo(() => state.voiceList?.filter(x => x.installState != "installed") ?? [], [state.voiceList])
  const advertised = React.useMemo(() => makeAdvertisedVoiceList(state.voiceList), [state.voiceList])


  //startup
  React.useEffect(() => {
    getVoiceList()
      .then(async voiceList => {
        stateUpdater(draft => {
          draft.voiceList = voiceList
        })
        // Auto-install default voice if none installed
        const hasInstalled = voiceList.some(v => v.installState == "installed")
        if (!hasInstalled) {
          const defaultVoice = voiceList.find(v => v.key === "en_US-joe-medium")
          if (defaultVoice) {
            console.log("Auto-installing default voice:", defaultVoice.key)
            // Delete any corrupted files from previous attempts
            try { await deleteVoice(defaultVoice.key) } catch (e) {}
            stateUpdater(draft => {
              draft.voiceList!.find(x => x.key == defaultVoice.key)!.installState = "installing"
            })
            try {
              await installVoice(defaultVoice, (percent) => {
                stateUpdater(draft => {
                  draft.autoInstallPercent = percent
                })
              })
              stateUpdater(draft => {
                draft.voiceList!.find(x => x.key == defaultVoice.key)!.installState = "installed"
                draft.autoInstallPercent = null
              })
            } catch (err) {
              console.error("Auto-install failed:", err)
              stateUpdater(draft => {
                draft.voiceList!.find(x => x.key == defaultVoice.key)!.installState = "not-installed"
              })
            }
          }
        }
      })
      .catch(reportError)
    getPopularity()
      .then(popularity => stateUpdater(draft => {
        draft.popularity = popularity
      }))
      .catch(console.error)
  }, [])

  //advertise voices
  React.useEffect(() => {
    if (advertised) advertiseVoices(advertised)
  }, [
    advertised
  ])

  //handle requests (not in uionly mode - offscreen document handles TTS)
  React.useEffect(() => {
    if (isUiOnly) return
    messageDispatcher.updateHandlers({
      speak: onSpeak,
      synthesize: onSynthesize,
      pause: onPause,
      resume: onResume,
      stop: onStop,
      forward: onForward,
      rewind: onRewind,
      seek: onSeek,
    })
  })

  //auto-scroll activity log
  React.useEffect(() => {
    refs.activityLog.current.scrollTop = refs.activityLog.current.scrollHeight
  }, [
    state.activityLog
  ])


  return (
    <div className="container">
      <div className="text-end text-muted small mt-1 mb-4">
        <span className="link"
          onClick={() => stateUpdater(draft => {draft.showInfoBox = true})}>What is Piper?</span>
      </div>

      {(query.has("showTest") ? query.get("showTest") != "0" : top == self) &&
        <div>
          <h2 className="text-muted">Test</h2>
          <form>
            <textarea className="form-control" rows={3} name="text" defaultValue={config.testSpeech} />
            <select className="form-control mt-3" name="voice">
              <option value="">Select a voice</option>
              {advertised?.map(voice =>
                <option key={voice.voiceName} value={voice.voiceName}>{voice.voiceName}</option>
              )}
            </select>
            <div className="d-flex align-items-center mt-3">
              {state.test.current == null &&
                <button type="button" className="btn btn-primary" onClick={onTestSpeak}>Speak</button>
              }
              {state.test.current?.type == "speaking" &&
                <button type="button" className="btn btn-primary" disabled>Speak</button>
              }
              {location.hostname == "localhost" && state.test.current?.type == "speaking" &&
                <>
                  <button type="button" className="btn btn-secondary ms-1" onClick={onPause}>Pause</button>
                  <button type="button" className="btn btn-secondary ms-1" onClick={onResume}>Resume</button>
                  <button type="button" className="btn btn-secondary ms-1" onClick={onForward}>Forward</button>
                  <button type="button" className="btn btn-secondary ms-1" onClick={onRewind}>Rewind</button>
                  <button type="button" className="btn btn-secondary ms-1"
                    onClick={() => onSeek({index: Number(prompt())})}>Seek</button>
                </>
              }
              {state.test.current == null &&
                <button type="button" className="btn btn-secondary ms-1" onClick={onTestSynthesize}>Download</button>
              }
              {state.test.current?.type == "synthesizing" &&
                <button type="button" className="btn btn-secondary ms-1" disabled>{state.test.current.percent}%</button>
              }
              {state.test.current &&
                <button type="button" className="btn btn-secondary ms-1" onClick={onStopTest}>Stop</button>
              }
              {state.test.downloadUrl &&
                <audio src={state.test.downloadUrl} controls className="ms-1" />
              }
            </div>
          </form>
        </div>
      }

      <div>
        <h2 className="text-muted">Activity Log</h2>
        <textarea className="form-control" disabled rows={4} ref={refs.activityLog} value={state.activityLog} />
      </div>

      <div>
        <h2 className="text-muted">Installed</h2>
        {installed.length == 0 && state.autoInstallPercent == null &&
          <div className="text-muted small">Installed voices will appear here</div>
        }
        {state.autoInstallPercent != null &&
          <div className="text-muted small">Installing default voice... {Math.round(state.autoInstallPercent)}%</div>
        }
        {installed.map(voice =>
          <div key={voice.key} className="voice-item d-flex align-items-center justify-content-between">
            <div style={{minWidth: 0}}>
              <span className="me-1">{voice.name}</span>
              <span className="text-muted small">[{voice.quality}]</span>
              <span className="text-muted small ms-1">{(voice.modelFileSize /1e6).toFixed(0)}MB</span>
              {' '}
              <span className="text-muted small">
                {immediate(() => {
                  if (voice.numActiveUsers) return <span style={{fontWeight: "bold"}}>(in use)</span>
                  switch (voice.loadState) {
                    case "loading": return <span style={{color: "red"}}>(loading)</span>
                    case "loaded": return "(ready)"
                    default: return ""
                  }
                })}
              </span>
            </div>
            <button type="button" className="btn btn-danger btn-sm flex-shrink-0"
              onClick={() => onDelete(voice.key)}>Delete</button>
          </div>
        )}
      </div>

      <div>
        <h2 className="text-muted">Available</h2>
        <VoicesByLanguage
          voices={notInstalled}
          popularity={state.popularity}
          isExpanded={state.isExpanded}
          toggleExpanded={toggleExpanded}
          onInstall={onInstall}
          autoInstallPercent={state.autoInstallPercent}
        />
      </div>

      <div className="text-center text-muted small mb-2">
        Powered by <a target="_blank" href="https://github.com/rhasspy/piper" className="muted-link">Piper TTS</a>
      </div>

      {state.showInfoBox &&
        <div className="modal d-block" style={{backgroundColor: "rgba(0,0,0,.5)"}} tabIndex={-1} aria-hidden="true"
          onClick={e => e.target == e.currentTarget && stateUpdater(draft => {draft.showInfoBox = false})}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title">What is Piper?</h5>
                <button type="button" className="btn-close" aria-label="Close"
                  onClick={() => stateUpdater(draft => {draft.showInfoBox = false})}></button>
              </div>
              <div className="modal-body">
                <p>
                  Piper is a collection of high-quality, open-source text-to-speech voices developed by
                  the <a target="_blank" href="https://github.com/rhasspy/piper">Piper Project</a> (Michael Hansen),
                  powered by machine learning technology.
                  These voices are synthesized entirely in-browser, requiring no cloud services.
                </p>
                <p>
                  Each voice pack is a neural network model that must be separately installed.
                  Install only the voices you need, as they can be large.
                </p>
                <p className="text-muted small" style={{borderTop: "1px solid #eee", paddingTop: "8px", marginTop: "12px"}}>
                  <strong>Credits:</strong><br/>
                  PageReader by Jae Kwon<br/>
                  TTS engine: <a target="_blank" href="https://github.com/rhasspy/piper">Piper</a> by rhasspy / Michael Hansen<br/>
                  Voice models: trained on open datasets (CMU Arctic, LibriTTS, VCTK, and others)<br/>
                  Browser integration: originally by <a target="_blank" href="https://lsdsoftware.com">Hai Phan / LSD Software</a><br/>
                  License: <a target="_blank" href="https://github.com/jaekwon/pagereader/blob/main/LICENSE.md">GNO Network GPL v6</a>
                </p>
              </div>
            </div>
          </div>
        </div>
      }
    </div>
  )


  //controllers

  function reportError(err: unknown) {
    if (err instanceof Error) {
      console.error(err)
      appendActivityLog(String(err))
    }
    else {
      appendActivityLog(JSON.stringify(err))
    }
  }

  function appendActivityLog(text: string) {
    stateUpdater(draft => {
      draft.activityLog += text + '\n'
    })
  }

  function toggleExpanded(key: string) {
    stateUpdater(draft => {
      const langCode = key.startsWith("lang:") ? key.slice(5) : undefined
      const currentlyExpanded = key in draft.isExpanded
        ? draft.isExpanded[key]
        : (langCode ? defaultExpandedLangs.includes(langCode) : false)
      draft.isExpanded[key] = !currentlyExpanded
    })
  }

  async function onInstall(voice: MyVoice, onProgress: (percent: number) => void) {
    storage.requestPersistence()
      .then(granted => console.info("Persistent storage:", granted))
      .catch(console.error)
    try {
      stateUpdater(draft => {
        draft.voiceList!.find(x => x.key == voice.key)!.installState = "installing"
      })
      const {model, modelConfig} = await installVoice(voice, onProgress)
      stateUpdater(draft => {
        draft.voiceList!.find(x => x.key == voice.key)!.installState = "installed"
      })
    }
    catch (err) {
      reportError(err)
    }
  }

  async function onDelete(voiceKey: string) {
    if (!confirm("Are you sure you want to uninstall this voice?")) return;
    try {
      synthesizers.get(voiceKey)?.dispose()
      synthesizers.delete(voiceKey)
      await deleteVoice(voiceKey)
      stateUpdater(draft => {
        const voiceDraft = draft.voiceList!.find(x => x.key == voiceKey)!
        voiceDraft.loadState = "not-loaded"
        voiceDraft.installState = "not-installed"
      })
    }
    catch (err) {
      reportError(err)
    }
  }

  function onSpeak(
    {utterance, voiceName, pitch, rate, volume, externalPlayback}: Record<string, unknown>,
    sender: {send(message: unknown): void}
  ) {
    if (!voiceName && advertised?.length) {
      voiceName = advertised[0].voiceName
    }
    if (typeof utterance != "string") throw new Error("Missing utterance")
    if (typeof voiceName != "string") throw new Error("No voice available. Please wait for voice to install.")
    if (!(
      (typeof pitch == "number" || typeof pitch == "undefined") &&
      (typeof rate == "number" || typeof rate == "undefined") &&
      (typeof volume == "number" || typeof volume == "undefined") &&
      (typeof externalPlayback == "boolean" || typeof externalPlayback == "undefined")
    )) {
      throw new Error("Bad args")
    }
    speak({
      text: utterance,
      voiceName,
      playAudio(pcmData, appendSilenceSeconds) {
        if (externalPlayback) {
          const wav = makeWav([{pcmData, appendSilenceSeconds}])
          const id = String(Math.random())
          sender.send({to: "piper-host", type: "request", id, method: "audioPlay", args: {src: wav, rate, volume}})
          const playing = {
            completePromise: messageDispatcher.waitForResponse<void>(id),
            pause() {
              sender.send({to:"piper-host", type: "notification", method: "audioPause"})
              return {
                resume() {
                  sender.send({to: "piper-host", type: "notification", method: "audioResume"})
                  return playing
                }
              }
            }
          }
          return playing
        } else {
          return playAudio(pcmData, appendSilenceSeconds, pitch, rate, volume)
        }
      },
      callback(method, args) {
        sender.send({to: "piper-host", type: "notification", method, args})
      }
    })
  }

  function onSynthesize(
    {text, voiceName, pitch}: Record<string, unknown>,
    sender: {send(message: unknown): void}
  ) {
    if (!(
      typeof text == "string" &&
      typeof voiceName == "string" &&
      (typeof pitch == "number" || typeof pitch == "undefined")
    )) {
      throw new Error("Bad args")
    }
    const chunks = [] as Array<{pcmData: PcmData, appendSilenceSeconds: number}>
    speak({
      text,
      voiceName,
      playAudio(pcmData, appendSilenceSeconds) {
        chunks.push({pcmData, appendSilenceSeconds})
        const playing = {
          completePromise: Promise.resolve(),
          pause: () => ({resume: () => playing})
        }
        return playing
      },
      callback(method, args) {
        if (method == "onEnd") args = {...args, audioBlob: makeWav(chunks)}
        sender.send({to: "piper-host", type: "notification", method, args})
      }
    })
  }

  function speak({text, voiceName, playAudio, callback}: {
    text: string,
    voiceName: string,
    playAudio: PlayAudio,
    callback(method: string, args?: Record<string, unknown>): void
  }) {
    const {modelId, speakerName} = parseAdvertisedVoiceName(voiceName)
    const voice = state.voiceList!.find(({key}) => key.endsWith('-' + modelId))
    if (!voice) throw new Error("Voice not found")

    const speakerId = immediate(() => {
      if (speakerName) {
        if (!(speakerName in voice.speaker_id_map)) throw new Error("Speaker name not found")
        return voice.speaker_id_map[speakerName]
      }
    })

    appendActivityLog(`Synthesizing '${text.slice(0,50).replace(/\s+/g,' ')}...' using ${voice.name} [${voice.quality}] ${speakerName ?? ''}`)

    const synth = synthesizers.get(voice.key) ?? immediate(() => {
      appendActivityLog(`Initializing ${voice.name} [${voice.quality}], please wait...`)
      const tmp = makeSynthesizer(voice.key)
      synthesizers.set(voice.key, tmp)
      return tmp
    })

    currentSpeech?.cancel()
    const speech = currentSpeech = makeSpeech(synth, {speakerId, text, playAudio}, {
      onSentence(startIndex, endIndex) {
        notifyCaller("onSentence", {startIndex, endIndex})
      }
    })
    function notifyCaller(method: string, args?: Record<string, unknown>) {
      if (speech == currentSpeech)
        callback(method, args)
    }

    immediate(async () => {
      try {
        try {
          stateUpdater(draft => {
            draft.voiceList!.find(x => x.key == voice.key)!.loadState = "loading"
          })
          await synth.readyPromise
        }
        finally {
          stateUpdater(draft => {
            draft.voiceList!.find(x => x.key == voice.key)!.loadState = "loaded"
          })
        }

        const start = Date.now()
        try {
          stateUpdater(draft => {
            draft.voiceList!.find(x => x.key == voice.key)!.numActiveUsers++
          })
          notifyCaller("onStart", {sentenceStartIndicies: speech.sentenceStartIndicies})
          await speech.play()
          notifyCaller("onEnd")
        }
        finally {
          stateUpdater(draft => {
            draft.voiceList!.find(x => x.key == voice.key)!.numActiveUsers--
          })
          const duration = Date.now() - start
          updateStats(stats => {
            if (!stats.voiceUsage) stats.voiceUsage = {}
            const hashKey = voice.key + (speakerName ?? "")
            stats.voiceUsage[hashKey] = (stats.voiceUsage[hashKey] ?? 0) + duration
          })
        }
      }
      catch (err: any) {
        if (err.name != "CancellationException") {
          reportError(err)
          notifyCaller("onError", {error: err})
        }
      }
      finally {
        if (currentSpeech == speech) currentSpeech = undefined
      }
    })
  }

  function onPause() {
    currentSpeech?.pause()
  }

  function onResume() {
    currentSpeech?.resume()
  }

  function onStop() {
    currentSpeech?.cancel()
    currentSpeech = undefined
  }

  function onForward() {
    currentSpeech?.forward()
  }

  function onRewind() {
    currentSpeech?.rewind()
  }

  function onSeek({index}: Record<string, unknown>) {
    if (typeof index != "number") throw new Error("Bad args")
    currentSpeech?.seek(index)
  }

  function onTestSpeak(event: React.MouseEvent<HTMLButtonElement>) {
    const form = (event.target as HTMLButtonElement).form
    if (form?.text.value && form.voice.value) {
      if (state.test.downloadUrl) URL.revokeObjectURL(state.test.downloadUrl)
      stateUpdater(draft => {
        draft.test.downloadUrl = null
        draft.test.current = {type: "speaking"}
      })
      onSpeak({utterance: form.text.value, voiceName: form.voice.value}, {
        send({method, args}: {method: string, args?: Record<string, unknown>}) {
          console.log(method, args)
          if (method == "onEnd") {
            stateUpdater(draft => {
              draft.test.current = null
            })
          }
        }
      })
    }
  }

  function onTestSynthesize(event: React.MouseEvent<HTMLButtonElement>) {
    const form = (event.target as HTMLButtonElement).form!
    const text = form.text.value
    const voiceName = form.voice.value
    if (text && voiceName) {
      if (state.test.downloadUrl) URL.revokeObjectURL(state.test.downloadUrl)
      stateUpdater(draft => {
        draft.test.downloadUrl = null
        draft.test.current = {type: "synthesizing", percent: 0}
      })
      onSynthesize({text, voiceName}, {
        send({method, args}: {method: string, args?: Record<string, unknown>}) {
          console.log(method, args)
          if (method == "onEnd") {
            stateUpdater(draft => {
              draft.test.current = null
              if (args?.audioBlob instanceof Blob) draft.test.downloadUrl = URL.createObjectURL(args.audioBlob)
            })
          }
          else if (method == "onSentence") {
            stateUpdater(draft => {
              if (draft.test.current?.type == "synthesizing" && typeof args?.startIndex == "number")
                draft.test.current.percent = Math.round(100 * args.startIndex / text.length)
            })
          }
        }
      })
    }
  }

  function onStopTest() {
    onStop()
    stateUpdater(draft => {
      draft.test.current = null
    })
  }
}



function VoicesByLanguage({voices, popularity, isExpanded, toggleExpanded, onInstall, autoInstallPercent}: {
  voices: MyVoice[]
  popularity: {[key: string]: number}
  isExpanded: Record<string, boolean>
  toggleExpanded(key: string): void
  onInstall(voice: MyVoice, onProgress: (percent: number) => void): void
  autoInstallPercent?: number|null
}) {
  const langGroups = React.useMemo(() => {
    const groups = new Map<string, {label: string, voices: MyVoice[]}>()
    for (const voice of voices) {
      const langKey = voice.language.code
      if (!groups.has(langKey)) {
        groups.set(langKey, {
          label: `${voice.language.name_native} (${voice.language.country_english})`,
          voices: []
        })
      }
      groups.get(langKey)!.voices.push(voice)
    }
    const sorted = Array.from(groups.entries()).sort((a, b) => a[1].label.localeCompare(b[1].label))
    // Move pinned languages to top
    const pinned = sorted.filter(([k]) => defaultExpandedLangs.includes(k))
    const rest = sorted.filter(([k]) => !defaultExpandedLangs.includes(k))
    return [...pinned, ...rest]
  }, [voices])

  const isLangExpanded = (langKey: string) => {
    const key = "lang:" + langKey
    if (key in isExpanded) return isExpanded[key]
    return defaultExpandedLangs.includes(langKey)
  }

  return (
    <div>
      {langGroups.map(([langKey, group]) =>
        <div key={langKey}>
          <div className="lang-header" onClick={() => toggleExpanded("lang:" + langKey)}>
            <span>{isLangExpanded(langKey) ? '▼' : '▶'}</span>
            <span className="ms-1">{group.label}</span>
            <span className="text-muted small ms-1">({group.voices.length})</span>
          </div>
          {isLangExpanded(langKey) &&
            group.voices.map(voice =>
              <div key={voice.key} className="voice-item d-flex align-items-center justify-content-between ps-3">
                <div style={{minWidth: 0}}>
                  <span className="me-1">{voice.name}</span>
                  <span className="text-muted small">[{voice.quality}]</span>
                  <span className="text-muted small ms-1">{(voice.modelFileSize /1e6).toFixed(0)}MB</span>
                </div>
                <div className="d-flex gap-1 flex-shrink-0">
                  <button type="button" className="btn btn-outline-success btn-sm"
                    onClick={() => sampler.play(voice)}
                    title="Play sample">&#x1F50A;</button>
                  <InstallButton voice={voice} onInstall={onInstall}
                    externalPercent={voice.key === "en_US-joe-medium" ? autoInstallPercent : undefined} />
                </div>
              </div>
            )
          }
        </div>
      )}
    </div>
  )
}


function InstallButton({voice, onInstall, externalPercent}: {
  voice: MyVoice
  onInstall(voice: MyVoice, onProgress: (percent: number) => void): void
  externalPercent?: number|null
}) {
  const [percent, setPercent] = React.useState<number>(0)

  React.useEffect(() => {
    if (voice.installState == "not-installed") setPercent(0)
  }, [voice.installState])

  const displayPercent = externalPercent != null ? externalPercent : percent

  const text = immediate(() => {
    switch (voice.installState) {
      case "not-installed": return "Install"
      case "installing": return Math.round(displayPercent) + "%"
      case "installed": return "100%"
    }
  })

  return (
    <button type="button" className="btn btn-success btn-sm flex-shrink-0"
      disabled={voice.installState != "not-installed"}
      onClick={() => onInstall(voice, setPercent)}>{text}</button>
  )
}
