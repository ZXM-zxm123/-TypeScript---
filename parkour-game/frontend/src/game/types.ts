export type ObstacleType = 'low_bar' | 'high_bar' | 'pit'

export type PlayerAction = 'jump' | 'slide' | 'run'

export interface Obstacle {
  x: number
  type: ObstacleType
  width: number
  height: number
  y: number
  passed: boolean
}

export interface Player {
  x: number
  y: number
  width: number
  height: number
  velocityY: number
  isJumping: boolean
  isSliding: boolean
  groundY: number
}

export interface GameState {
  isRunning: boolean
  score: number
  combo: number
  health: number
  highScore: number
  speed: number
  lastCommand: string
}

export interface VoiceCommand {
  command: string
  action: PlayerAction | null
  success: boolean
}

export const COMMAND_MAP: Record<string, PlayerAction> = {
  'jump': 'jump',
  '跳': 'jump',
  '跳跃': 'jump',
  '跳过': 'jump',
  'up': 'jump',
  'skip': 'jump',
  'slide': 'slide',
  '滑': 'slide',
  '滑铲': 'slide',
  '下滑': 'slide',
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

export const OBSTACLE_CONFIGS = {
  low_bar: { width: 80, height: 40, y: 280, action: 'jump' as PlayerAction },
  high_bar: { width: 80, height: 80, y: 220, action: 'slide' as PlayerAction },
  pit: { width: 100, height: 60, y: 320, action: 'jump' as PlayerAction }
}
