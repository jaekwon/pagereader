import { ModelConfig } from "./types"
import config from "./config"
import { lazy } from "./utils"

export interface Phrase {
  readonly phonemes: string[]
  readonly phonemeIds: number[]
  readonly silenceSeconds: number
}


declare function createPiperPhonemize(module: {
  print(output: string): void
}): Promise<{
  callMain(args: string[]): number
}>

const getLocalPhonemizer = lazy(async () => {
  let results: Array<{text: string, phonemes: string[][]}> = []
  const piperPhonemize = await createPiperPhonemize({
    print(output) {
      results.push(JSON.parse(output))
    }
  })
  return {
    phonemize(texts: string[], lang: string) {
      results = []
      const exitCode = piperPhonemize.callMain([
        "--espeak_data", "/espeak-ng-data",
        "--language", lang,
        "--input", JSON.stringify(texts.map(text => ({text}))),
      ])
      if (exitCode != 0) throw new Error("Piper phonemizer failed with exit code " + exitCode)
      return results
    }
  }
})

//The text is turned into phonemes here, in the browser, and nowhere else: the
//text being read is never sent anywhere. The few voices this cannot serve
//(config.unsupportedLanguages, and those trained on plain text) are not offered.
async function batchPhonemize(texts: string[], lang: string, phonemeType: "text"|"espeak") {
  if (phonemeType != "espeak" || config.unsupportedLanguages.test(lang)) {
    throw new Error("This voice cannot be used: it needs an online service, and PageReader keeps the text on your device")
  }
  const {phonemize} = await getLocalPhonemizer()
  return phonemize(texts, lang)
}


export function makePhonemizer(modelConfig: ModelConfig) {
  const phonemeType = (modelConfig.phoneme_type ?? config.defaults.phonemeType) == "text" ? "text" : "espeak"
  const sentenceSilenceSeconds = config.defaults.sentenceSilenceSeconds

  return {
    async batchPhonemize(texts: string[]): Promise<Phrase[][]> {
      const results = await batchPhonemize(texts, modelConfig.espeak.voice, phonemeType)
      if (results.length != texts.length || results.some((x,i) => x.text != texts[i])) throw new Error("Unexpected")

      return results.map(result => {
        const sentences = result.phonemes
          .map(phonemes => ({
            phonemes,
            silenceSeconds: sentenceSilenceSeconds
          }))

        //TODO: handle phoneme_silence, i.e. break sentences further into phrases to insert phoneme silence
        const phrases = sentences

        return phrases
          .filter(x => x.phonemes.length)
          .map(({phonemes, silenceSeconds}) => ({
            phonemes,
            phonemeIds: toPhonemeIds(phonemes, modelConfig),
            silenceSeconds
          }))
      })
    }
  }
}


//from: piper-phonemize/src/phoneme_ids.cpp
function toPhonemeIds(phonemes: readonly string[], modelConfig: ModelConfig): number[] {
  if (!modelConfig.phoneme_id_map) throw new Error("Missing modelConfig.phoneme_id_map")

  const {bos, eos, pad, addBos, addEos, interspersePad} = config.phonemeIdConfig
  const missing = new Set<string>()
  const phonemeIds = [] as number[]

  if (addBos) {
    phonemeIds.push(...modelConfig.phoneme_id_map[bos])
    if (interspersePad)
      phonemeIds.push(...modelConfig.phoneme_id_map[pad])
  }

  for (const phoneme of phonemes) {
    if (phoneme in modelConfig.phoneme_id_map) {
      phonemeIds.push(...modelConfig.phoneme_id_map[phoneme])
      if (interspersePad)
        phonemeIds.push(...modelConfig.phoneme_id_map[pad])
    }
    else {
      missing.add(phoneme)
    }
  }

  if (addEos) {
    phonemeIds.push(...modelConfig.phoneme_id_map[eos])
  }

  if (missing.size) console.warn("Missing mapping for phonemes", missing)
  return phonemeIds
}
