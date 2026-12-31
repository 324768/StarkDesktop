// Adapted from dsh-codex-effort-slider 2.0.8 (MIT).
import type { EffortSliderSettings } from "./settings";

type Feel = EffortSliderSettings["motion"];

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

export function detent(pct: number, last: number, current: number | null, feel: Feel) {
  const pos = clamp01(pct) * last;
  const nearest = Math.round(pos);
  if (current === null || feel !== "fast") return nearest;
  // The fast mode crosses the next detent earlier in the forward direction.
  if (pos >= current + 1 / 3) return Math.min(last, Math.max(current + 1, nearest));
  if (pos <= current - 2 / 3) return Math.max(0, Math.min(current - 1, nearest));
  return current;
}

const physics = {
  full:  { gain: 20, brake: 120, response: 40, maxAccel: 240, maxSpeed: 6 },
  quick: { gain: 40, brake: 300, response: 40, maxAccel: 200, maxSpeed: 7 },
  fast:  { gain: 60, brake: 500, response: 60, maxAccel: 300, maxSpeed: 10 },
};

const limit = (v: number, magnitude: number) => Math.max(-magnitude, Math.min(magnitude, v));

/** Motion is measured in fractions of the track and seconds. */
export class ManualMotion {
  private speed = 0;
  private snap?: { from: number; elapsed: number; duration: number };
  target: number;
  x: number;

  constructor(x: number) {
    this.x = this.target = x;
  }

  move(target: number, feel: Feel, release: boolean) {
    this.target = target;
    this.snap = undefined;
    // Only continuous modes need a timed return from the pointer to the detent.
    if (release && (feel === "quick" || feel === "full")) {
      this.speed = 0;
      if (this.x !== target) {
        this.snap = { from: this.x, elapsed: 0, duration: feel === "quick" ? 0.14 : 0.21 };
      }
    }
  }

  settle() {
    this.snap = undefined;
    this.speed = 0;
    this.x = this.target;
  }

  advance(dt: number, feel: Feel) {
    if (this.snap) {
      this.snap.elapsed += dt;
      const remaining = Math.max(0, 1 - this.snap.elapsed / this.snap.duration);
      this.x = this.target + (this.snap.from - this.target) * remaining ** 2;
      if (!remaining) this.settle();
      return;
    }
    const error = this.target - this.x;
    if (feel === "smooth") {
      this.x += error * (1 - Math.exp(-19 * dt));
      if (Math.abs(this.target - this.x) < 0.0004) this.settle();
      return;
    }
    const { gain, brake, response, maxAccel, maxSpeed } = physics[feel];
    const distance = Math.abs(error);
    const desired = Math.sign(error) * Math.min(gain * distance, Math.sqrt(2 * brake * distance), maxSpeed);
    const acceleration = limit(response * (desired - this.speed), maxAccel);
    this.speed = limit(this.speed + acceleration * dt, maxSpeed);
    // Clamp the last step to the target so even a delayed frame cannot overshoot.
    if (Math.abs(this.speed * dt) >= distance) return this.settle();
    this.x = clamp01(this.x + this.speed * dt);
    if (this.x === 0 || this.x === 1) this.speed = 0;
    if (Math.abs(this.target - this.x) < 0.0015 && Math.abs(this.speed) < 0.02) this.settle();
  }
}
