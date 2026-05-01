<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import GameCanvas from './components/GameCanvas.vue'
import { useWebSocket } from './composables/useWebSocket'
import { useEnhancedBrowserSpeechRecognition } from './composables/useEnhancedBrowserSpeechRecognition'

const gameState = ref({
  isRunning: false,
  score: 0,
  combo: 0,
  health: 3,
  highScore: 0,
  speed: 6,
  lastCommand: ''
})

const showInstructions = ref(false)
const connectionStatus = ref('disconnected')
const commandHistory = ref<string[]>([])
const maxHistory = 5
const useBrowserSR = ref(true)
const usePythonService = ref(true)

// 识别结果显示和确认
const pendingCommand = ref<{
  action: string
  text: string
  corrected_text?: string
  confidence: number
  source: string
} | null>(null)
const showConfirmation = ref(false)

// 增强浏览器端语音识别
const browserSR = useEnhancedBrowserSpeechRecognition()

// WebSocket 连接到 Python 服务
const { isConnected, error, connect, disconnect, onMessage } = useWebSocket('ws://localhost:8080')

let unsubscribe: (() => void) | null = null

// 指令防抖
let lastCommandTime = 0
const DEBOUNCE_MS = 200

function getConfidenceColor(confidence: number) {
  if (confidence >= 0.9) return '#2ecc71'
  if (confidence >= 0.8) return '#ffd93d'
  return '#e74c3c'
}

function getActionLabel(action: string) {
  const labels: Record<string, string> = {
    'jump': '跳跃',
    'slide': '滑铲',
    'run': '跑'
  }
  return labels[action] || action
}

const handleGameCommand = (command: string, source = 'unknown', corrected?: string) => {
  let displayText = source + ': ' + command
  if (corrected) {
    displayText += ` (修正: ${corrected})`
  }
  commandHistory.value.unshift(displayText)
  if (commandHistory.value.length > maxHistory) {
    commandHistory.value.pop()
  }
}

const handleStateChange = (state: typeof gameState.value) => {
  gameState.value = state
}

const startGame = () => {
  const event = new CustomEvent('game-start')
  window.dispatchEvent(event)
  if (useBrowserSR.value && browserSR.isSupported) {
    browserSR.start()
  }
}

const connectService = () => {
  if (usePythonService.value) {
    connect()
    connectionStatus.value = 'connecting'
  }
}

const handleKeydown = (e: KeyboardEvent) => {
  if (e.code === 'Space' && !gameState.value.isRunning) {
    startGame()
  } else if (showConfirmation.value) {
    if (e.code === 'KeyY' || e.code === 'Enter') {
      confirmPendingCommand()
    } else if (e.code === 'KeyN' || e.code === 'Escape') {
      rejectPendingCommand()
    }
  }
}

const handleVoiceCommandEvent = (event: CustomEvent) => {
  const now = Date.now()
  const detail = event.detail as any
  
  // 防抖
  if (now - lastCommandTime < DEBOUNCE_MS) {
    return
  }
  
  // 提取数据（兼容新旧格式）
  let action = detail.action || detail.command
  let text = detail.text || detail.command
  let confidence = detail.confidence || 1.0
  let source = detail.source_provider || detail.source || 'unknown'
  let requiresConfirmation = detail.requires_confirmation || false
  let correctedText = detail.corrected_text || ''

  // 检查是否需要确认
  if (requiresConfirmation && confidence < 0.9 && useBrowserSR.value) {
    pendingCommand.value = {
      action,
      text,
      corrected_text: correctedText,
      confidence,
      source
    }
    showConfirmation.value = true
    return
  }

  // 直接执行（高置信度或不启用确认）
  executeCommand(action, text, correctedText, source)
}

const executeCommand = (action: string, text: string, corrected: string, source: string) => {
  lastCommandTime = Date.now()
  handleGameCommand(action, source, corrected)
  
  // 发送给游戏
  const gameEvent = new CustomEvent('voice-command', {
    detail: { command: text }
  })
  window.dispatchEvent(gameEvent)
}

const confirmPendingCommand = () => {
  if (pendingCommand.value) {
    executeCommand(
      pendingCommand.value.action,
      pendingCommand.value.text,
      pendingCommand.value.corrected_text || '',
      '确认-' + pendingCommand.value.source
    )
  }
  clearPendingCommand()
}

const rejectPendingCommand = () => {
  clearPendingCommand()
}

const overrideCommand = (newAction: string) => {
  if (pendingCommand.value) {
    executeCommand(
      newAction,
      pendingCommand.value.text,
      '用户修改',
      '手动选择'
    )
  }
  clearPendingCommand()
}

const clearPendingCommand = () => {
  pendingCommand.value = null
  showConfirmation.value = false
}

const toggleBrowserSR = () => {
  useBrowserSR.value = !useBrowserSR.value
  if (useBrowserSR.value && browserSR.isSupported && gameState.value.isRunning) {
    browserSR.start()
  } else if (!useBrowserSR.value) {
    browserSR.stop()
  }
}

const togglePythonService = () => {
  usePythonService.value = !usePythonService.value
  if (usePythonService.value) {
    connect()
  } else {
    disconnect()
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
  window.addEventListener('voice-command', handleVoiceCommandEvent as EventListener)

  unsubscribe = onMessage((message) => {
    try {
      const data = JSON.parse(message)
      if (data.type === 'command' && data.text && usePythonService.value) {
        const event = new CustomEvent('voice-command', {
          detail: {
            action: data.action || data.text,
            text: data.text,
            corrected_text: data.corrected_text || '',
            confidence: data.confidence || 0.8,
            source: data.source || 'python',
            source_provider: 'python',
            is_partial: !data.is_final,
            is_final: data.is_final,
            requires_confirmation: data.requires_confirmation || false
          }
        })
        window.dispatchEvent(event)
      } else if (data.type === 'status') {
        connectionStatus.value = data.connected ? 'connected' : 'disconnected'
      }
    } catch {
      if (usePythonService.value) {
        const event = new CustomEvent('voice-command', {
          detail: {
            action: message,
            text: message,
            confidence: 0.5,
            source_provider: 'python',
            requires_confirmation: true
          }
        })
        window.dispatchEvent(event)
      }
    }
  })

  connectService()
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('voice-command', handleVoiceCommandEvent as EventListener)
  if (unsubscribe) {
    unsubscribe()
  }
  disconnect()
  browserSR.stop()
})
</script>

<template>
  <div class="game-container">
    <header class="game-header">
      <h1>🎮 语音跑酷（增强版）</h1>
      <div class="status-container">
        <div class="connection-status" :class="connectionStatus">
          <span class="status-dot"></span>
          <span>Python: {{ connectionStatus === 'connected' ? '已连接' : connectionStatus === 'connecting' ? '连接中...' : '未连接' }}</span>
        </div>
        <div class="connection-status" :class="browserSR.isSupported && browserSR.isListening ? 'connected' : 'disconnected'">
          <span class="status-dot"></span>
          <span>浏览器: {{ browserSR.isSupported ? (browserSR.isListening ? '正在监听' : '可用') : '不支持' }}</span>
        </div>
      </div>
    </header>

    <!-- 识别结果显示 -->
    <div v-if="browserSR.lastRecognized" class="recognition-display">
      <span class="label">识别结果:</span>
      <span class="text">{{ browserSR.lastRecognized }}</span>
      <span v-if="browserSR.lastCorrected" class="corrected">(修正: {{ browserSR.lastCorrected }})</span>
      <span class="confidence" :style="{ color: getConfidenceColor(browserSR.lastConfidence) }">
        置信度: {{ (browserSR.lastConfidence * 100).toFixed(0) }}%
      </span>
    </div>

    <!-- 二次确认弹窗 -->
    <Transition name="fade">
      <div v-if="showConfirmation && pendingCommand" class="confirmation-overlay">
        <div class="confirmation-modal">
          <h3>⚠️ 确认识别结果</h3>
          <p class="recognized-text">"{{ pendingCommand.text }}"</p>
          <p v-if="pendingCommand.corrected_text" class="corrected-text">修正: "{{ pendingCommand.corrected_text }}"</p>
          <p class="intended-action">识别为: <strong>{{ getActionLabel(pendingCommand.action) }}</strong></p>
          <p class="confidence">置信度: {{ (pendingCommand.confidence * 100).toFixed(0) }}%</p>
          
          <div class="confirmation-buttons">
            <button class="confirm-btn" @click="confirmPendingCommand">
              ✓ 确认执行
            </button>
            <button class="reject-btn" @click="rejectPendingCommand">
              ✗ 忽略
            </button>
          </div>

          <div class="override-buttons">
            <p class="override-label">或者手动选择:</p>
            <button class="override-jump" @click="overrideCommand('jump')">
              跳跃
            </button>
            <button class="override-slide" @click="overrideCommand('slide')">
              滑铲
            </button>
            <button class="override-run" @click="overrideCommand('run')">
              跑
            </button>
          </div>
        </div>
      </div>
    </Transition>

    <GameCanvas
      :game-state="gameState"
      @state-change="handleStateChange"
      @command="(cmd: string) => handleGameCommand(cmd, 'Game')"
    />

    <div class="game-controls">
      <button
        v-if="!gameState.isRunning"
        class="start-btn"
        @click="startGame"
      >
        开始游戏
      </button>

      <button
        class="toggle-btn"
        :class="{ active: useBrowserSR }"
        @click="toggleBrowserSR"
        :disabled="!browserSR.isSupported"
      >
        浏览器SR {{ useBrowserSR ? '✓' : '✗' }}
      </button>

      <button
        class="toggle-btn"
        :class="{ active: usePythonService }"
        @click="togglePythonService"
      >
        Python服务 {{ usePythonService ? '✓' : '✗' }}
      </button>

      <button
        class="instruction-btn"
        @click="showInstructions = !showInstructions"
      >
        {{ showInstructions ? '隐藏指令' : '查看指令' }}
      </button>
    </div>

    <div v-if="showInstructions" class="instructions-panel">
      <h3>🎤 语音指令</h3>
      <div class="instruction-section">
        <h4>跳跃指令:</h4>
        <p>中文: 跳、跳跃、跳过、跃、弹</p>
        <p>英文: jump, up, skip</p>
      </div>
      <div class="instruction-section">
        <h4>滑铲指令:</h4>
        <p>中文: 滑、滑铲、下滑、躲避、蹲、下、躲</p>
        <p>英文: slide, down, crouch, duck</p>
      </div>
      <div class="instruction-section">
        <h4>继续指令:</h4>
        <p>中文: 跑、继续、前进、开始</p>
        <p>英文: run, go, start, resume</p>
      </div>
      <div class="obstacle-guide">
        <h4>障碍物说明:</h4>
        <div class="obstacle-item">
          <span class="obstacle-color low-bar"></span>
          <span>低栏 - 需要跳跃</span>
        </div>
        <div class="obstacle-item">
          <span class="obstacle-color high-bar"></span>
          <span>高栏 - 需要滑铲</span>
        </div>
        <div class="obstacle-item">
          <span class="obstacle-color pit"></span>
          <span>坑 - 需要跳跃</span>
        </div>
      </div>
      <div class="enhancements-section">
        <h4>🚀 本次优化:</h4>
        <ul>
          <li>混淆矩阵修正（"倒"→"跳"）</li>
          <li>严格关键词匹配</li>
          <li>置信度阈值过滤</li>
          <li>低置信度二次确认</li>
          <li>连续多次识别验证</li>
        </ul>
      </div>
    </div>

    <div class="command-history" v-if="commandHistory.length > 0">
      <h4>最近指令:</h4>
      <div class="history-items">
        <span
          v-for="(cmd, index) in commandHistory"
          :key="index"
          class="history-item"
        >
          {{ cmd }}
        </span>
      </div>
    </div>

    <div class="footer-info">
      <p>按 空格键 或 点击"开始游戏" 开始</p>
      <p v-if="showConfirmation">确认弹窗: Y=确认, N=忽略, ESC=取消</p>
      <p v-if="error" class="error-text">{{ error }}</p>
    </div>
  </div>
</template>

<style scoped>
.game-container {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 15px;
  padding: 20px;
  max-width: 950px;
  width: 100%;
}

.game-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  padding: 0 10px;
  flex-wrap: wrap;
  gap: 10px;
}

.game-header h1 {
  color: #4ecdc4;
  font-size: 32px;
  text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.3);
}

.status-container {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.connection-status {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  border-radius: 20px;
  background: rgba(255, 255, 255, 0.1);
  color: #aaa;
  font-size: 14px;
}

.connection-status.connected {
  background: rgba(46, 204, 113, 0.2);
  color: #2ecc71;
}

.status-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: currentColor;
}

.recognition-display {
  background: rgba(78, 205, 196, 0.1);
  border: 1px solid rgba(78, 205, 196, 0.3);
  border-radius: 10px;
  padding: 10px 20px;
  color: #eee;
  font-family: 'Courier New', monospace;
  font-size: 14px;
}

.recognition-display .label {
  color: #4ecdc4;
  margin-right: 10px;
}

.recognition-display .text {
  color: #fff;
  margin-right: 10px;
}

.recognition-display .corrected {
  color: #ffd93d;
  font-style: italic;
  margin-right: 10px;
}

.recognition-display .confidence {
  font-size: 12px;
}

.confirmation-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.85);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 1000;
}

.confirmation-modal {
  background: linear-gradient(180deg, #2a2a4a 0%, #1a1a3a 100%);
  border: 2px solid #4ecdc4;
  border-radius: 20px;
  padding: 30px;
  text-align: center;
  max-width: 400px;
  width: 90%;
  box-shadow: 0 0 30px rgba(78, 205, 196, 0.3);
}

.confirmation-modal h3 {
  color: #ffd93d;
  margin: 0 0 15px 0;
  font-size: 20px;
}

.recognized-text {
  color: #fff;
  font-size: 22px;
  margin: 10px 0;
  font-weight: bold;
}

.corrected-text {
  color: #4ecdc4;
  font-style: italic;
}

.intended-action {
  color: #aaa;
  margin: 15px 0;
}

.confidence {
  color: #ffd93d;
  margin-bottom: 20px;
}

.confirmation-buttons {
  display: flex;
  gap: 15px;
  justify-content: center;
  margin-bottom: 20px;
}

.confirm-btn {
  padding: 12px 30px;
  font-size: 16px;
  font-weight: bold;
  color: white;
  background: linear-gradient(135deg, #2ecc71 0%, #27ae60 100%);
  border: none;
  border-radius: 10px;
  cursor: pointer;
}

.reject-btn {
  padding: 12px 30px;
  font-size: 16px;
  color: white;
  background: linear-gradient(135deg, #e74c3c 0%, #c0392b 100%);
  border: none;
  border-radius: 10px;
  cursor: pointer;
}

.override-buttons {
  border-top: 1px solid rgba(255, 255, 255, 0.1);
  padding-top: 20px;
}

.override-label {
  color: #aaa;
  margin-bottom: 10px;
  font-size: 14px;
}

.override-jump, .override-slide, .override-run {
  padding: 10px 20px;
  margin: 5px;
  border-radius: 10px;
  border: none;
  cursor: pointer;
  font-weight: bold;
  color: white;
}

.override-jump {
  background: linear-gradient(135deg, #e74c3c, #c0392b);
}

.override-slide {
  background: linear-gradient(135deg, #3498db, #2980b9);
}

.override-run {
  background: linear-gradient(135deg, #2ecc71, #27ae60);
}

.game-controls {
  display: flex;
  gap: 15px;
  flex-wrap: wrap;
  justify-content: center;
}

.start-btn {
  padding: 15px 40px;
  font-size: 20px;
  font-weight: bold;
  color: white;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  border: none;
  border-radius: 30px;
  cursor: pointer;
  transition: transform 0.2s, box-shadow 0.2s;
  box-shadow: 0 4px 15px rgba(102, 126, 234, 0.4);
}

.start-btn:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 20px rgba(102, 126, 234, 0.6);
}

.toggle-btn {
  padding: 12px 20px;
  font-size: 14px;
  color: #aaa;
  background: transparent;
  border: 2px solid #555;
  border-radius: 20px;
  cursor: pointer;
  transition: all 0.2s;
}

.toggle-btn:hover:not(:disabled) {
  border-color: #777;
  color: #ccc;
}

.toggle-btn.active {
  border-color: #2ecc71;
  color: #2ecc71;
  background: rgba(46, 204, 113, 0.1);
}

.toggle-btn:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.instruction-btn {
  padding: 12px 24px;
  font-size: 16px;
  color: #4ecdc4;
  background: transparent;
  border: 2px solid #4ecdc4;
  border-radius: 25px;
  cursor: pointer;
  transition: all 0.2s;
}

.instruction-btn:hover {
  background: rgba(78, 205, 196, 0.1);
}

.instructions-panel {
  background: rgba(255, 255, 255, 0.05);
  border-radius: 15px;
  padding: 20px;
  width: 100%;
  color: #eee;
  max-height: 400px;
  overflow-y: auto;
}

.instructions-panel h3 {
  color: #4ecdc4;
  margin-bottom: 15px;
  font-size: 18px;
}

.instruction-section {
  margin-bottom: 15px;
}

.instruction-section h4 {
  color: #ffd93d;
  margin-bottom: 5px;
  font-size: 14px;
}

.instruction-section p {
  color: #aaa;
  font-size: 13px;
  line-height: 1.6;
  margin: 3px 0;
}

.enhancements-section ul {
  margin: 0;
  padding-left: 20px;
  color: #aaa;
  font-size: 13px;
  line-height: 1.8;
}

.obstacle-guide h4 {
  color: #ffd93d;
  margin-bottom: 10px;
  font-size: 14px;
}

.obstacle-item {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
  color: #aaa;
  font-size: 13px;
}

.obstacle-color {
  width: 30px;
  height: 15px;
  border-radius: 3px;
}

.obstacle-color.low-bar {
  background: #e74c3c;
}

.obstacle-color.high-bar {
  background: #3498db;
}

.obstacle-color.pit {
  background: #2c3e50;
  border: 1px solid #1a252f;
}

.command-history {
  background: rgba(255, 255, 255, 0.05);
  border-radius: 10px;
  padding: 15px;
  width: 100%;
}

.command-history h4 {
  color: #888;
  font-size: 14px;
  margin-bottom: 10px;
}

.history-items {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.history-item {
  background: rgba(78, 205, 196, 0.2);
  color: #4ecdc4;
  padding: 5px 12px;
  border-radius: 15px;
  font-size: 13px;
}

.footer-info {
  text-align: center;
  color: #666;
  font-size: 14px;
}

.error-text {
  color: #e74c3c;
  margin-top: 5px;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
