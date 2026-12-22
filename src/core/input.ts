/** Keyboard + gamepad input with a simple per-frame snapshot. */

export interface InputState {
  throttle: number;
  brake: number;
  steer: number; // -1 left .. +1 right
  handbrake: boolean;
}

export class Input {
  private keys = new Set<string>();
  private pressed = new Set<string>();
  state: InputState = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  /** when true, gameplay keys are ignored (menus open) */
  enabled = true;
  private touch = { throttle: 0, brake: 0, steer: 0, handbrake: false };

  constructor(private target: EventTarget = window) {
    target.addEventListener('keydown', (e) => {
      const ev = e as KeyboardEvent;
      const code = ev.code;
      if (!this.keys.has(code)) this.pressed.add(code);
      this.keys.add(code);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) ev.preventDefault();
    });
    target.addEventListener('keyup', (e) => {
      const code = (e as KeyboardEvent).code;
      this.keys.delete(code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
    });
  }

  setTouch(t: Partial<InputState>): void {
    Object.assign(this.touch, t);
  }

  /** Touch buttons only own one axis each; the other values are preserved. */
  setSteer(v: number): void {
    this.touch.steer = v;
  }

  /** true on the frame a key was first pressed */
  wasPressed(code: string): boolean {
    return this.pressed.has(code);
  }

  update(): void {
    const k = this.keys;
    const st = this.state;
    let throttle = k.has('KeyW') || k.has('ArrowUp') ? 1 : 0;
    let brake = k.has('KeyS') || k.has('ArrowDown') ? 1 : 0;
    let steer = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let handbrake = k.has('Space');
    // gamepad
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      const rt = pad.buttons[7]?.value ?? 0;
      const lt = pad.buttons[6]?.value ?? 0;
      const ax = pad.axes[0] ?? 0;
      if (rt > 0.05) throttle = Math.max(throttle, rt);
      if (lt > 0.05) brake = Math.max(brake, lt);
      if (Math.abs(ax) > 0.12) steer = Math.max(-1, Math.min(1, steer + ax));
      if (pad.buttons[0]?.pressed) handbrake = true;
      break;
    }
    // touch overrides
    if (Math.abs(this.touch.steer) > 0.01) steer = this.touch.steer;
    if (this.touch.throttle > 0) throttle = Math.max(throttle, this.touch.throttle);
    if (this.touch.brake > 0) brake = Math.max(brake, this.touch.brake);
    if (this.touch.handbrake) handbrake = true;
    if (!this.enabled) {
      throttle = 0;
      brake = 0;
      steer = 0;
      handbrake = false;
    }
    st.throttle = throttle;
    st.brake = brake;
    st.steer = steer;
    st.handbrake = handbrake;
  }

  /** call at the end of each frame */
  endFrame(): void {
    this.pressed.clear();
  }
}
