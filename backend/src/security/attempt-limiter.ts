import { ApiError } from '../http/errors.js'

interface Window {
  count: number
  endsAt: number
}

/** Allows a number of attempts per key and time. Kept in memory, so a restart forgets them. */
export class AttemptLimiter {
  private readonly windows = new Map<string, Window>()

  constructor(
    private readonly maximum: number,
    private readonly milliseconds: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** Counts an attempt before it is made, so that many at the same time cannot slip through. */
  take(key: string): void {
    this.forgetEnded()
    const window = this.windows.get(key) ?? { count: 0, endsAt: this.now() + this.milliseconds }
    if (window.count >= this.maximum) {
      const minutes = Math.ceil((window.endsAt - this.now()) / 60_000)
      const wait = minutes === 1 ? 'a minute' : `${minutes} minutes`
      throw new ApiError(429, 'TOO_MANY_ATTEMPTS', `Too many attempts. Try again in ${wait}.`)
    }
    window.count++
    this.windows.set(key, window)
  }

  /** Takes an attempt back that turned out to be fine. */
  giveBack(key: string): void {
    const window = this.windows.get(key)
    if (window) window.count--
  }

  private forgetEnded(): void {
    for (const [key, { endsAt }] of this.windows) {
      if (endsAt <= this.now()) this.windows.delete(key)
    }
  }
}
