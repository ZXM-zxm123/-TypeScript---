import type { Obstacle, ObstacleType } from './types'
import { OBSTACLE_CONFIGS } from './types'

export class ObstacleEntity implements Obstacle {
  x: number
  type: ObstacleType
  width: number
  height: number
  y: number
  passed: boolean

  constructor(x: number, type: ObstacleType) {
    const config = OBSTACLE_CONFIGS[type]
    this.x = x
    this.type = type
    this.width = config.width
    this.height = config.height
    this.y = config.y
    this.passed = false
  }

  update(speed: number) {
    this.x -= speed
  }

  getHitbox(): { x: number; y: number; width: number; height: number } {
    if (this.type === 'pit') {
      return {
        x: this.x + 10,
        y: this.y,
        width: this.width - 20,
        height: this.height
      }
    }
    return {
      x: this.x + 5,
      y: this.y,
      width: this.width - 10,
      height: this.height
    }
  }

  getRequiredAction(): 'jump' | 'slide' {
    return OBSTACLE_CONFIGS[this.type].action
  }

  static generateRandom(canvasWidth: number, minGap: number = 300): ObstacleEntity {
    const types: ObstacleType[] = ['low_bar', 'high_bar', 'pit']
    const weights = [0.4, 0.3, 0.3]
    const random = Math.random()
    let cumulative = 0
    let selectedType: ObstacleType = 'low_bar'

    for (let i = 0; i < types.length; i++) {
      cumulative += weights[i]
      if (random <= cumulative) {
        selectedType = types[i]
        break
      }
    }

    return new ObstacleEntity(canvasWidth + minGap + Math.random() * 100, selectedType)
  }
}
