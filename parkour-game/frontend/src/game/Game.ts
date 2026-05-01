import type { GameState, PlayerAction } from './types'
import { PlayerEntity } from './Player'
import { ObstacleEntity } from './Obstacle'
import { COMMAND_MAP } from './types'

export class Game {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private player: PlayerEntity
  private obstacles: ObstacleEntity[]
  private state: GameState
  private animationId: number | null = null
  private lastObstacleX: number = 0
  private readonly GROUND_Y = 320
  private readonly CANVAS_WIDTH = 900
  private readonly CANVAS_HEIGHT = 400
  private onStateChange: (state: GameState) => void
  private onCommand: (command: string) => void

  constructor(
    canvas: HTMLCanvasElement,
    onStateChange: (state: GameState) => void,
    onCommand: (command: string) => void
  ) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')!
    this.canvas.width = this.CANVAS_WIDTH
    this.canvas.height = this.CANVAS_HEIGHT
    this.player = new PlayerEntity(100, this.GROUND_Y)
    this.obstacles = []
    this.onStateChange = onStateChange
    this.onCommand = onCommand
    this.state = {
      isRunning: false,
      score: 0,
      combo: 0,
      health: 3,
      highScore: this.loadHighScore(),
      speed: 6,
      lastCommand: ''
    }
  }

  private loadHighScore(): number {
    const saved = localStorage.getItem('parkour_high_score')
    return saved ? parseInt(saved, 10) : 0
  }

  private saveHighScore(score: number) {
    if (score > this.state.highScore) {
      this.state.highScore = score
      localStorage.setItem('parkour_high_score', score.toString())
    }
  }

  start() {
    this.state.isRunning = true
    this.state.score = 0
    this.state.combo = 0
    this.state.health = 3
    this.state.speed = 6
    this.obstacles = []
    this.player.reset(this.GROUND_Y)
    this.lastObstacleX = this.CANVAS_WIDTH
    this.gameLoop()
  }

  stop() {
    this.state.isRunning = false
    if (this.animationId) {
      cancelAnimationFrame(this.animationId)
      this.animationId = null
    }
    this.saveHighScore(this.state.score)
    this.notifyStateChange()
  }

  handleVoiceCommand(command: string) {
    if (!this.state.isRunning) return

    this.state.lastCommand = command
    this.onCommand(command)

    const normalizedCommand = command.toLowerCase().trim()
    const action = COMMAND_MAP[normalizedCommand]

    if (!action) return

    if (action === 'jump') {
      this.player.jump()
    } else if (action === 'slide') {
      this.player.slide()
    }

    this.checkObstacleCollision()
  }

  private checkObstacleCollision() {
    const playerHitbox = this.player.getHitbox()

    for (const obstacle of this.obstacles) {
      if (obstacle.passed) continue

      const obstacleHitbox = obstacle.getHitbox()

      if (this.isColliding(playerHitbox, obstacleHitbox)) {
        const requiredAction = obstacle.getRequiredAction()
        const playerAction = this.player.isJumping ? 'jump' : this.player.isSliding ? 'slide' : 'run'

        if (playerAction === requiredAction) {
          obstacle.passed = true
          this.state.combo++
          const comboMultiplier = Math.min(this.state.combo, 10)
          this.state.score += 10 * comboMultiplier
          this.notifyStateChange()
        } else {
          this.handleCollision()
        }
        break
      }
    }
  }

  private isColliding(
    a: { x: number; y: number; width: number; height: number },
    b: { x: number; y: number; width: number; height: number }
  ): boolean {
    return (
      a.x < b.x + b.width &&
      a.x + a.width > b.x &&
      a.y < b.y + b.height &&
      a.y + a.height > b.y
    )
  }

  private handleCollision() {
    this.state.health--
    this.state.combo = 0
    this.state.speed = Math.max(3, this.state.speed - 0.5)
    this.notifyStateChange()

    if (this.state.health <= 0) {
      this.stop()
    }
  }

  private gameLoop() {
    if (!this.state.isRunning) return

    this.update()
    this.render()
    this.animationId = requestAnimationFrame(() => this.gameLoop())
  }

  private update() {
    this.player.update()

    for (const obstacle of this.obstacles) {
      obstacle.update(this.state.speed)
    }

    this.obstacles = this.obstacles.filter(o => o.x + o.width > -50)

    for (const obstacle of this.obstacles) {
      if (!obstacle.passed && obstacle.x + obstacle.width < this.player.x) {
        obstacle.passed = true
      }
    }

    const activeObstacles = this.obstacles.filter(o => !o.passed)
    const lastActive = activeObstacles.length > 0
      ? activeObstacles[activeObstacles.length - 1]
      : null

    if (!lastActive || lastActive.x < this.CANVAS_WIDTH - 250) {
      this.obstacles.push(ObstacleEntity.generateRandom(this.CANVAS_WIDTH))
    }

    this.checkObstacleCollision()
  }

  private render() {
    this.ctx.fillStyle = '#1a1a2e'
    this.ctx.fillRect(0, 0, this.CANVAS_WIDTH, this.CANVAS_HEIGHT)

    this.ctx.fillStyle = '#2d4a3e'
    this.ctx.fillRect(0, this.GROUND_Y + 80, this.CANVAS_WIDTH, 100)

    this.ctx.strokeStyle = '#3d5a4e'
    this.ctx.lineWidth = 2
    this.ctx.beginPath()
    this.ctx.moveTo(0, this.GROUND_Y + 80)
    this.ctx.lineTo(this.CANVAS_WIDTH, this.GROUND_Y + 80)
    this.ctx.stroke()

    this.ctx.fillStyle = '#4a90d9'
    this.ctx.fillRect(this.player.x, this.player.y, this.player.width, this.player.height)

    this.ctx.fillStyle = '#5a5aaa'
    this.ctx.fillRect(this.player.x + 35, this.player.y + 5, 15, 15)

    for (const obstacle of this.obstacles) {
      this.renderObstacle(obstacle)
    }

    this.ctx.fillStyle = '#ffffff'
    this.ctx.font = 'bold 24px Arial'
    this.ctx.fillText(`分数: ${this.state.score}`, 20, 40)
    this.ctx.fillText(`连击: x${this.state.combo}`, 20, 70)

    this.ctx.fillStyle = '#ff6b6b'
    for (let i = 0; i < this.state.health; i++) {
      this.ctx.fillText('❤', 750 + i * 30, 40)
    }

    if (this.state.lastCommand) {
      this.ctx.fillStyle = '#4ecdc4'
      this.ctx.font = '18px Arial'
      this.ctx.fillText(`指令: ${this.state.lastCommand}`, 750, 70)
    }

    this.ctx.fillStyle = '#ffd93d'
    this.ctx.font = '18px Arial'
    this.ctx.fillText(`最高分: ${this.state.highScore}`, 20, 100)
  }

  private renderObstacle(obstacle: ObstacleEntity) {
    if (obstacle.type === 'low_bar') {
      this.ctx.fillStyle = '#e74c3c'
      this.ctx.fillRect(obstacle.x, obstacle.y, obstacle.width, obstacle.height)
      this.ctx.fillStyle = '#c0392b'
      this.ctx.fillRect(obstacle.x, obstacle.y, obstacle.width, 8)
    } else if (obstacle.type === 'high_bar') {
      this.ctx.fillStyle = '#3498db'
      this.ctx.fillRect(obstacle.x, obstacle.y, obstacle.width, obstacle.height)
      this.ctx.fillStyle = '#2980b9'
      this.ctx.fillRect(obstacle.x, obstacle.y, 10, obstacle.height)
      this.ctx.fillRect(obstacle.x + obstacle.width - 10, obstacle.y, 10, obstacle.height)
    } else if (obstacle.type === 'pit') {
      this.ctx.fillStyle = '#2c3e50'
      this.ctx.fillRect(obstacle.x, obstacle.y, obstacle.width, obstacle.height)
      this.ctx.fillStyle = '#1a252f'
      this.ctx.fillRect(obstacle.x + 10, obstacle.y + 10, obstacle.width - 20, obstacle.height - 10)
    }
  }

  private notifyStateChange() {
    this.onStateChange({ ...this.state })
  }

  getState(): GameState {
    return { ...this.state }
  }
}
