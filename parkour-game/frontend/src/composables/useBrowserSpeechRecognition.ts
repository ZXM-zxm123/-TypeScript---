import { ref } from 'vue'
import type { PlayerAction } from '../game/types'

const COMMAND_MAP: Record<string, PlayerAction> = {
  'jump': 'jump',
  '跳': 'jump',
  '跳跃': 'jump',
  '跳过': 'jump',
  '跃': 'jump',
  'up': 'jump',
  'skip': 'jump',
  'slide': 'slide',
  '滑': 'slide',
  '滑铲': 'slide',
  '下滑': 'slide',
  '蹲': 'slide',
  '下': 'slide',
  'down': 'slide',
  'crouch': 'slide',
  '躲避': 'slide',
  'run': 'run',
  '跑': 'run',
  '继续': 'run',
  '前进': 'run',
  'go': 'run',
  'start': 'run',
  'resume': 'run'
}

export function useBrowserSpeechRecognition() {
  const isSupported = ref(false)
  const isListening = ref(false)
  const lastRecognized = ref('')
  const isError = ref(false)
  const errorMessage = ref('')
  let recognition: any = null

  const init = () => {
    // 检查浏览器支持
    if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
      recognition = new SpeechRecognition()
      recognition.continuous = true
      recognition.interimResults = true
      recognition.lang = 'zh-CN'
      isSupported.value = true
      setupEventHandlers()
    } else {
      isSupported.value = false
    }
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
        const transcript = event.results[i][0].transcript
        if (event.results[i].isFinal) {
          finalTranscript += transcript
        } else {
          interimTranscript += transcript
        }
      }

      // 优先处理临时结果（更快响应）
      const textToProcess = interimTranscript || finalTranscript
      if (textToProcess) {
        lastRecognized.value = textToProcess
        const command = parseCommand(textToProcess)
        if (command) {
          triggerCommand(command, textToProcess, !!interimTranscript)
        }
      }
    }

    recognition.onerror = (event: any) => {
      isError.value = true
      errorMessage.value = event.error
      isListening.value = false
    }

    recognition.onend = () => {
      // 自动重启监听
      if (isListening.value && isSupported.value) {
        try {
          recognition.start()
        } catch {
          // 忽略重启错误
        }
      }
    }
  }

  const parseCommand = (text: string): PlayerAction | null => {
    const lowerText = text.toLowerCase().trim()
    for (const keyword in COMMAND_MAP) {
      if (lowerText.includes(keyword)) {
        return COMMAND_MAP[keyword]
      }
    }
    return null
  }

  const triggerCommand = (action: PlayerAction, text: string, isPartial: boolean) => {
    const event = new CustomEvent('voice-command', {
      detail: {
        command: action,
        text: text,
        isPartial: isPartial,
        source: 'browser',
        timestamp: Date.now()
      }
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
    isError,
    errorMessage,
    start,
    stop,
    setLanguage,
    parseCommand
  }
}
