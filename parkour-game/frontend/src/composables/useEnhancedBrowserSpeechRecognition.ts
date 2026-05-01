import { ref } from 'vue'
import type { PlayerAction } from '../game/types'

const COMMAND_MAP: Record<string, PlayerAction> = {
  'jump': 'jump', 'jumped': 'jump', 'jumping': 'jump',
  'up': 'jump', 'skip': 'jump', 'skipped': 'jump',
  '跳': 'jump', '跳跃': 'jump', '跳过': 'jump', '跳起': 'jump',
  '跳个': 'jump', '跳一下': 'jump', '跳过去': 'jump', '跃': 'jump', '弹': 'jump', '起': 'jump',
  'slide': 'slide', 'slid': 'slide', 'sliding': 'slide',
  'down': 'slide', 'crouch': 'slide', 'crouched': 'slide', 'duck': 'slide',
  '滑': 'slide', '滑铲': 'slide', '下滑': 'slide', '躲避': 'slide',
  '蹲': 'slide', '躲': 'slide', '下': 'slide', '蹲下': 'slide',
  'run': 'run', 'ran': 'run', 'running': 'run',
  'go': 'run', 'goes': 'run', 'going': 'run', 'start': 'run', 'continue': 'run',
  '跑': 'run', '继续': 'run', '前进': 'run', '开始': 'run'
}

const SINGLE_WORD_PRIORITY: Record<string, PlayerAction> = {
  '跳': 'jump', '跃': 'jump', '弹': 'jump', '起': 'jump',
  '滑': 'slide', '蹲': 'slide', '下': 'slide', '躲': 'slide',
  '跑': 'run', 'go': 'run'
}

const CONFUSION_MATRIX: Record<string, { action: PlayerAction, correct: string }> = {
  '倒': { action: 'jump', correct: '跳' },
  '到': { action: 'jump', correct: '跳' },
  '道': { action: 'jump', correct: '跳' },
  '刀': { action: 'jump', correct: '跳' },
  '导': { action: 'jump', correct: '跳' },
  '岛': { action: 'jump', correct: '跳' },
  'dow': { action: 'jump', correct: 'jump' },
  'to': { action: 'jump', correct: 'jump' },
  'do': { action: 'jump', correct: 'jump' },
  '花': { action: 'slide', correct: '滑' },
  '化': { action: 'slide', correct: '滑' },
  '华': { action: 'slide', correct: '滑' },
  '画': { action: 'slide', correct: '滑' },
  '话': { action: 'slide', correct: '滑' },
  '夸': { action: 'slide', correct: '蹲' },
  'hua': { action: 'slide', correct: 'slide' },
  'sly': { action: 'slide', correct: 'slide' },
  '然': { action: 'run', correct: '跑' },
  '染': { action: 'run', correct: '跑' },
  'ran': { action: 'run', correct: 'run' },
  'one': { action: 'run', correct: 'run' },
  'won': { action: 'run', correct: 'run' }
}

export function useEnhancedBrowserSpeechRecognition() {
  const isSupported = ref(false)
  const isListening = ref(false)
  const lastRecognized = ref('')
  const lastCorrected = ref('')
  const isError = ref(false)
  const errorMessage = ref('')
  const lastConfidence = ref(0)
  let recognition: any = null
  let grammarList: any = null

  const init = () => {
    const SpeechGrammarList = (window as any).SpeechGrammarList || (window as any).webkitSpeechGrammarList
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition

    if (SpeechRecognition) {
      recognition = new SpeechRecognition()
      
      // 尝试添加语法（如果浏览器支持）
      if (SpeechGrammarList) {
        grammarList = new SpeechGrammarList()
        const grammar = generateJSGFGrammar()
        grammarList.addFromString(grammar, 1)
        recognition.grammars = grammarList
      }

      recognition.continuous = true
      recognition.interimResults = true
      recognition.lang = 'zh-CN'
      isSupported.value = true
      setupEventHandlers()
    }
  }

  const generateJSGFGrammar = () => {
    // 生成 JSGF 语法，限制识别范围
    const keywords = Object.keys(COMMAND_MAP).join(' | ')
    const singleWords = Object.keys(SINGLE_WORD_PRIORITY).join(' | ')
    return `
      #JSGF V1.0;
      grammar gameCommands;
      public <command> = (${singleWords} | ${keywords})+;
    `
  }

  const applyConfusionCorrection = (text: string) => {
    let corrected = text.toLowerCase().trim()
    let hasCorrection = false

    // 逐个检查混淆词
    for (const wrongWord in CONFUSION_MATRIX) {
      if (corrected.includes(wrongWord)) {
        const { correct } = CONFUSION_MATRIX[wrongWord]
        corrected = corrected.replace(new RegExp(wrongWord, 'g'), correct)
        hasCorrection = true
      }
    }

    return { corrected, hasCorrection }
  }

  const strictMatch = (text: string) => {
    const cleaned = text.toLowerCase().trim()

    // 1. 单字高优先级匹配
    for (const word in SINGLE_WORD_PRIORITY) {
      if (cleaned.includes(word)) {
        return {
          found: true,
          action: SINGLE_WORD_PRIORITY[word],
          confidence: 0.98,
          source: 'single_word'
        }
      }
    }

    // 2. 完整关键词匹配
    for (const keyword in COMMAND_MAP) {
      if (cleaned.includes(keyword)) {
        return {
          found: true,
          action: COMMAND_MAP[keyword],
          confidence: 0.90,
          source: 'keyword'
        }
      }
    }

    // 3. 模糊匹配（更严格）
    const words = new Set(cleaned.split(''))
    for (const keyword in COMMAND_MAP) {
      const keywordChars = new Set(keyword)
      const intersection = new Set([...words].filter(x => keywordChars.has(x)))
      if (intersection.size / keywordChars.size >= 0.7) {
        return {
          found: true,
          action: COMMAND_MAP[keyword],
          confidence: 0.75,
          source: 'fuzzy'
        }
      }
    }

    return { found: false }
  }

  const processText = (text: string, isInterim: boolean) => {
    // 1. 应用混淆修正
    const { corrected, hasCorrection } = applyConfusionCorrection(text)
    
    // 2. 严格匹配
    let match = strictMatch(corrected)
    
    // 3. 如果修正后没匹配，尝试原始文本
    if (!match.found && hasCorrection) {
      match = strictMatch(text)
    }

    if (match.found) {
      return {
        ...match,
        original_text: text,
        corrected_text: hasCorrection ? corrected : '',
        requires_confirmation: match.confidence < 0.85
      }
    }

    return null
  }

  const setupEventHandlers = () => {
    if (!recognition) return

    recognition.onstart = () => {
      isListening.value = true
      isError.value = false
    }

    recognition.onresult = (event: any) => {
      let interimTranscript = ''
      let finalTranscript = ''

      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript
        } else {
          interimTranscript += event.results[i][0].transcript
        }
      }

      const transcriptToProcess = interimTranscript || finalTranscript
      const isFinal = finalTranscript.length > 0

      if (transcriptToProcess) {
        lastRecognized.value = transcriptToProcess

        const result = processText(transcriptToProcess, !isFinal)
        if (result) {
          lastCorrected.value = result.corrected_text
          lastConfidence.value = result.confidence

          triggerCommand({
            action: result.action,
            text: transcriptToProcess,
            corrected_text: result.corrected_text,
            confidence: result.confidence,
            source: result.source,
            is_partial: !isFinal,
            is_final: isFinal,
            requires_confirmation: result.requires_confirmation,
            source_provider: 'browser'
          })
        }
      }
    }

    recognition.onerror = (event: any) => {
      isError.value = true
      errorMessage.value = event.error
      isListening.value = false
    }

    recognition.onend = () => {
      if (isListening.value && isSupported.value) {
        try {
          recognition.start()
        } catch {
          // 忽略重启错误
        }
      }
    }
  }

  const triggerCommand = (details: any) => {
    const event = new CustomEvent('voice-command', {
      detail: details
    })
    window.dispatchEvent(event)
  }

  const start = () => {
    if (!isSupported.value || isListening.value) return
    try {
      recognition.start()
    } catch (e) {
      console.error('Failed to start browser speech recognition', e)
    }
  }

  const stop = () => {
    isListening.value = false
    if (recognition) {
      try {
        recognition.stop()
      } catch {
        // 忽略
      }
    }
  }

  const setLanguage = (lang: string) => {
    if (recognition) {
      recognition.lang = lang
    }
  }

  init()

  return {
    isSupported,
    isListening,
    lastRecognized,
    lastCorrected,
    lastConfidence,
    isError,
    errorMessage,
    start,
    stop,
    setLanguage,
    applyConfusionCorrection,
    strictMatch
  }
}
