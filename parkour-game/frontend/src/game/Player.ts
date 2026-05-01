import type { Player } from './types'

export class PlayerEntity implements Player {
  x: number
  y: number
  width: number
  height: number
  velocityY: number
  isJumping: boolean
  isSliding: boolean
  groundY: number

  private jumpForce = -15
  private gravity = 0.8
  private slideDuration = 500
  private slideTimer: number | null = null

  constructor(x: number, groundY: number) {
    this.x = x
    this.groundY = groundY
    this.y = groundY
    this.width = 50
    this.height = 80
    this.velocityY = 0
    this.isJumping = false
    this.isSliding = false
  }

  jump() {
    if (!this.isJumping && !this.isSliding) {
      this.velocityY = this.jumpForce
      this.isJumping = true
      this.height = 80
    }
  }

  slide() {
    if (!this.isJumping) {
      this.isSliding = true
      this.height = 40
      if (this.slideTimer) {
        clearTimeout(this.slideTimer)
      }
      this.slideTimer = window.setTimeout(() => {
        this.isSliding = false
        this.height = 80
        this.y = this.groundY
      }, this.slideDuration)
    }
  }

  update() {
    if (this.isJumping) {
      this.velocityY += this.gravity
      this.y += this.velocityY

      if (this.y >= this.groundY) {
        this.y = this.groundY
        this.isJumping = false
        this.velocityY = 0
      }
    }

    if (this.isSliding) {
      this.y = this.groundY + 40
    }
  }

  reset(groundY: number) {
    this.groundY = groundY
    this.y = groundY
    this.velocityY = 0
    this.isJumping = false
    this.isSliding = false
    this.height = 80
    if (this.slideTimer) {
      clearTimeout(this.slideTimer)
      this.slideTimer = null
    }
  }

  getHitbox(): { x: number; y: number; width: number; height: number } {
    if (this.isSliding) {
      return {
        x: this.x + 5,
        y: this.y,
        width: this.width - 10,
        height: 35
      }
    }
    return {
      x: this.x + 5,
      y: this.y,
      width: this.width - 10,
      height: this.height - 5
    }
  }
}
