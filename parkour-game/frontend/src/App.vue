<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import GameCanvas from './components/GameCanvas.vue'
import { useWebSocket } from './composables/useWebSocket'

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

const { isConnected, error, connect, disconnect, onMessage } = useWebSocket('ws://localhost:8080')

let unsubscribe: (() => void) | null = null

const handleGameCommand = (command: string) => {
  commandHistory.value.unshift(command)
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
}

const connectService = () => {
  connect()
  connectionStatus.value = 'connecting'
}

const handleKeydown = (e: KeyboardEvent) => {
  if (e.code === 'Space' && !gameState.value.isRunning) {
    startGame()
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)

  unsubscribe = onMessage((message) => {
    try {
      const data = JSON.parse(message)
      if (data.type === 'command' && data.text) {
        handleGameCommand(data.text)
        const event = new CustomEvent('voice-command', {
          detail: { command: data.text }
        })
        window.dispatchEvent(event)
      } else if (data.type === 'status') {
        connectionStatus.value = data.connected ? 'connected' : 'disconnected'
      }
    } catch {
      handleGameCommand(message)
      const event = new CustomEvent('voice-command', {
        detail: { command: message }
      })
      window.dispatchEvent(event)
    }
  })

  connectService()
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
  if (unsubscribe) {
    unsubscribe()
  }
  disconnect()
})
</script>

<template>
  <div class="game-container">
    <header class="game-header">
      <h1>🎮 语音跑酷</h1>
      <div class="connection-status" :class="connectionStatus">
        <span class="status-dot"></span>
        <span>{{ connectionStatus === 'connected' ? '已连接' : connectionStatus === 'connecting' ? '连接中...' : '未连接' }}</span>
      </div>
    </header>

    <GameCanvas
      :game-state="gameState"
      @state-change="handleStateChange"
      @command="handleGameCommand"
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
        class="instruction-btn"
        @click="showInstructions = !showInstructions"
      >
        {{ showInstructions ? '隐藏指令' : '查看指令' }}
      </button>
    </div>

    <div v-if="showInstructions" class="instructions-panel">
      <h3>🎤 语音指令</h3>
      <div class="instruction-section">
        <h4>跳跃指令：</h4>
        <p>中文：跳、跳跃、跳过</p>
        <p>英文：jump、up、skip</p>
      </div>
      <div class="instruction-section">
        <h4>滑铲指令：</h4>
        <p>中文：滑、滑铲、下滑、躲避</p>
        <p>英文：slide、down、crouch</p>
      </div>
      <div class="instruction-section">
        <h4>继续指令：</h4>
        <p>中文：跑、继续、前进</p>
        <p>英文：run、go、start、resume</p>
      </div>
      <div class="obstacle-guide">
        <h4>障碍物说明：</h4>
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
    </div>

    <div class="command-history" v-if="commandHistory.length > 0">
      <h4>最近指令：</h4>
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
}

.game-header h1 {
  color: #4ecdc4;
  font-size: 32px;
  text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.3);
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

.connection-status.connecting {
  background: rgba(241, 196, 15, 0.2);
  color: #f1c40f;
}

.status-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: currentColor;
}

.connection-status.connected .status-dot {
  animation: pulse 1.5s infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}

.game-controls {
  display: flex;
  gap: 15px;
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
  color: #ddd;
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
</style>
