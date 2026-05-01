<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch } from 'vue'
import { Game } from '../game/Game'
import type { GameState } from '../game/types'

const props = defineProps<{
  gameState: GameState
}>()

const emit = defineEmits<{
  (e: 'stateChange', state: GameState): void
  (e: 'command', command: string): void
}>()

const canvasRef = ref<HTMLCanvasElement | null>(null)
const isGameStarted = ref(false)
let game: Game | null = null

const handleGameStart = () => {
  if (game) {
    game.start()
    isGameStarted.value = true
  }
}

const handleVoiceCommand = (event: CustomEvent) => {
  if (game && isGameStarted.value) {
    game.handleVoiceCommand(event.detail.command)
  }
}

const handleStateChange = (state: GameState) => {
  emit('stateChange', state)
  if (!state.isRunning && isGameStarted.value) {
    isGameStarted.value = false
  }
}

const handleCommand = (command: string) => {
  emit('command', command)
}

onMounted(() => {
  if (canvasRef.value) {
    game = new Game(canvasRef.value, handleStateChange, handleCommand)
  }

  window.addEventListener('game-start', handleGameStart)
  window.addEventListener('voice-command', handleVoiceCommand as EventListener)
})

onUnmounted(() => {
  window.removeEventListener('game-start', handleGameStart)
  window.removeEventListener('voice-command', handleVoiceCommand as EventListener)
  if (game) {
    game.stop()
  }
})

watch(() => props.gameState.isRunning, (running) => {
  if (!running && game) {
    isGameStarted.value = false
  }
})
</script>

<template>
  <div class="canvas-container">
    <canvas ref="canvasRef" class="game-canvas"></canvas>
    <div v-if="!isGameStarted && !gameState.isRunning" class="overlay">
      <div class="overlay-content">
        <h2>语音跑酷</h2>
        <p>说出指令控制角色跳跃或滑铲</p>
        <p class="sub-text">低栏/坑 → 跳跃 | 高栏 → 滑铲</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.canvas-container {
  position: relative;
  border-radius: 15px;
  overflow: hidden;
  box-shadow: 0 10px 40px rgba(0, 0, 0, 0.5);
}

.game-canvas {
  display: block;
  border-radius: 15px;
}

.overlay {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: rgba(0, 0, 0, 0.7);
  display: flex;
  justify-content: center;
  align-items: center;
  border-radius: 15px;
}

.overlay-content {
  text-align: center;
  color: white;
}

.overlay-content h2 {
  font-size: 48px;
  margin-bottom: 20px;
  color: #4ecdc4;
  text-shadow: 2px 2px 8px rgba(0, 0, 0, 0.5);
}

.overlay-content p {
  font-size: 20px;
  margin-bottom: 10px;
}

.sub-text {
  font-size: 16px !important;
  color: #ffd93d !important;
}
</style>
