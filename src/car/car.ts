import * as THREE from 'three';
import { Road, HALF_W } from '../world/road.ts';
import { clamp, damp, angleDiff, wrapAngle } from '../core/math.ts';
import type { InputState } from '../core/input.ts';
import { VEHICLES, buildVehicle, setVehiclePaint, setVehicleEnv, type VehicleId, type VehicleModel } from './vehicles.ts';

export interface CarStatus {
  speedKmh: number;
  rpm: number; // 0..1
  gear: string;
  onRoad: boolean;
  surface: number;
  drifting: boolean;
  slipping: boolean;
  steer: number;
  lightsOn: boolean;
  odo: number;
  lateral: number;
  roadDist: number;
  regionIndex: number;
  arcS: number;
  bank: number;
  accel: number;
}

const GEARS = [0, 0.16, 0.3, 0.46, 0.64, 0.82, 1.0];

/**
 * Drivable 4x4. Uses a grip-limited bicycle model: steering sets a target yaw rate
 * that is clamped by the available lateral grip of the surface, which gives calm,
 * predictable cornering and natural understeer at speed.
 */
export class Car {
  readonly root = new THREE.Group();
  model!: VehicleModel;
  specId: VehicleId = 'taro';
  paintHex = VEHICLES.taro.colors[0].hex;

  // planar state
  pos = new THREE.Vector3();
  yaw = 0;
  vf = 0; // forward speed m/s
  vr = 0; // lateral speed m/s (right positive)
  steer = 0; // smoothed steer input -1..1
  steerAngle = 0;
  yawRate = 0;

  // pose state
  pitch = 0;
  roll = 0;
  groundY = 0;
  bodyRoll = 0;
  bodyPitch = 0;
  bob = 0;
  bumpDist = 0;

  // status
  onRoad = true;
  surface = 0;
  lightsOn = false;
  lightsOverride: boolean | null = null;
  braking = false;
  odo = 0;
  lateral = 0;
  roadDist = 999;
  regionIndex = 0;
  arcS = 0;
  accel = 0;
  drifting = false;
  slipping = false;
  envLights = 0;
  engaged = false;
  /** scaled dimensions of the current model (updated on setVehicle) */
  wb = 2.3;
  wheelR = 0.42;
  halfW = 0.82;
  private stuckTime = 0;
  /** distance travelled off the road, used for bumps and soft limits */
  offroadTime = 0;

  // headlights
  private spots: THREE.SpotLight[] = [];
  private spotTargets: THREE.Object3D[] = [];
  private envMap: THREE.Texture | null = null;

  constructor() {
    this.root.name = 'car';
    this.root.rotation.order = 'YXZ';
  }

  setEnvironment(envMap: THREE.Texture | null): void {
    this.envMap = envMap;
    if (this.model) setVehicleEnv(this.model, envMap);
  }

  setVehicle(id: VehicleId, paintHex?: string, keepPose = true): void {
    this.specId = id;
    this.paintHex = paintHex ?? VEHICLES[id].colors[0].hex;
    if (this.model) {
      this.root.remove(this.model.root);
      for (const s of this.spots) this.root.remove(s);
      for (const t of this.spotTargets) this.root.remove(t);
      this.spots = [];
      this.spotTargets = [];
      this.model.dispose();
    }
    const m = buildVehicle(id, this.paintHex, this.envMap);
    this.model = m;
    this.wb = m.dims.wheelbase;
    this.wheelR = m.dims.wheelR;
    this.halfW = m.dims.halfW;
    this.root.add(m.root);
    // headlights: two soft spot lights
    const hl = m.headlightPos;
    for (const sx of [-0.56, 0.56]) {
      const sp = new THREE.SpotLight(0xfff0d0, 0, 75, 0.5, 0.6, 1.5);
      sp.position.set(sx, hl[1] + 0.05, hl[2] + 0.1);
      const tgt = new THREE.Object3D();
      tgt.position.set(sx * 1.3, 0.0, hl[2] + 26);
      this.root.add(tgt);
      sp.target = tgt;
      this.root.add(sp);
      this.spots.push(sp);
      this.spotTargets.push(tgt);
    }
    if (keepPose) this.applyPose(0);
  }

  setPaint(hex: string): void {
    this.paintHex = hex;
    if (this.model) setVehiclePaint(this.model, hex);
  }

  get maxSpeed(): number {
    return VEHICLES[this.specId].physics.maxSpeed;
  }

  /** Place the car on the road at arc length s, in the left (driving) lane. */
  resetOnRoad(road: Road, s?: number): void {
    if (s === undefined) s = this.arcS > 0 && this.onRoad ? this.arcS : 12;
    const f = road.frameAt(s);
    const lane = -HALF_W * 0.5;
    this.pos.set(f.x + f.nx * lane, f.y, f.z + f.nz * lane);
    this.yaw = Math.atan2(f.tx, f.tz);
    this.vf = 0;
    this.vr = 0;
    this.yawRate = 0;
    this.steer = 0;
    this.steerAngle = 0;
    this.pitch = 0;
    this.roll = 0;
    this.bodyRoll = 0;
    this.bodyPitch = 0;
    this.bob = 0;
    this.accel = 0;
    this.arcS = s;
    this.onRoad = true;
    this.surface = f.surf;
    this.lateral = lane;
    this.roadDist = Math.abs(lane);
    this.regionIndex = f.region;
    this.snapToGround(road, 0);
    this.root.position.copy(this.pos);
    this.applyPose(0);
  }

  private groundHeight(road: Road, x: number, z: number): { y: number; onRoad: boolean; surf: number } {
    const g = road.groundAt(x, z);
    return { y: g.y, onRoad: g.onRoad, surf: g.surf };
  }

  private snapToGround(road: Road, dt: number): void {
    const spec = VEHICLES[this.specId];
    const wb = this.wb;
    const tr = this.halfW * 0.86;
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    const fx = sy;
    const fz = cy;
    const rx = -cy;
    const rz = sy;
    const gh = (ox: number, oz: number) => this.groundHeight(road, this.pos.x + ox, this.pos.z + oz);
    const fl = gh(fx * wb * 0.5 - rx * tr, fz * wb * 0.5 - rz * tr);
    const fr = gh(fx * wb * 0.5 + rx * tr, fz * wb * 0.5 + rz * tr);
    const rl = gh(-fx * wb * 0.5 - rx * tr, -fz * wb * 0.5 - rz * tr);
    const rr = gh(-fx * wb * 0.5 + rx * tr, -fz * wb * 0.5 + rz * tr);
    const center = gh(0, 0);
    const yF = (fl.y + fr.y) / 2;
    const yR = (rl.y + rr.y) / 2;
    const yL = (fl.y + rl.y) / 2;
    const yRt = (fr.y + rr.y) / 2;
    const pitchT = Math.atan2(yF - yR, wb);
    const rollT = Math.atan2(yRt - yL, tr * 2);
    this.pitch = damp(this.pitch, pitchT, 16, dt);
    this.roll = damp(this.roll, rollT, 16, dt);
    const yT = (yF + yR) / 2;
    if (dt > 0) this.groundY = damp(this.groundY, yT, 28, dt);
    else this.groundY = yT;
    this.pos.y = this.groundY;
    this.onRoad = center.onRoad;
    this.surface = center.surf;
  }

  /** Simulate one step. */
  update(dt: number, input: InputState, road: Road): void {
    const spec = VEHICLES[this.specId];
    const ph = spec.physics;
    const speedAbs = Math.abs(this.vf);
    const moving = speedAbs > 0.2;
    if (input.throttle > 0.05 || input.brake > 0.05 || Math.abs(input.steer) > 0.05) this.engaged = true;

    // ── steering: gentle at speed, self-centring ───────────────────────────
    const steerSens = 1 / (1 + Math.pow(speedAbs / 14, 1.3) * 0.55);
    const steerTarget = input.steer * steerSens;
    this.steer = damp(this.steer, steerTarget, input.steer !== 0 ? 4.6 : 8.0, dt);
    this.steerAngle = this.steer * 0.52;

    // ── surface grip ───────────────────────────────────────────────────────
    const gravel = this.surface === 1 && this.onRoad;
    const off = !this.onRoad;
    const hand = input.handbrake;
    // lateral acceleration budget (m/s²) before the tyres let go
    const gripLat = (off ? 4.4 : gravel ? 5.8 : 8.7) * ph.grip * (hand ? 0.82 : 1);
    const maxV = ph.maxSpeed * (off ? 0.5 : gravel ? 0.86 : 1.0);

    // ── throttle / brake ───────────────────────────────────────────────────
    let a = 0;
    const throttle = input.throttle;
    const brake = input.brake;
    this.braking = false;
    if (throttle > 0.01) {
      if (this.vf < -0.4) {
        a += throttle * ph.brake;
        this.braking = true;
      } else {
        const x = clamp(this.vf / maxV, 0, 1);
        // torquey low end that tapers toward top speed
        a += throttle * ph.accel * (0.4 + 0.6 * Math.pow(1 - x, 0.55)) * (off ? 0.72 : 1);
      }
    }
    if (brake > 0.01) {
      if (this.vf > 0.4) {
        a -= brake * ph.brake;
        this.braking = true;
      } else if (this.vf > -maxV * 0.3) {
        a -= brake * ph.accel * 0.65;
      }
    }
    if (hand) {
      a -= clamp(this.vf * 4.2, -ph.brake, ph.brake);
      if (this.vf > 0.5) this.braking = true;
    }
    if (throttle < 0.01 && brake < 0.01) {
      // engine braking + rolling resistance
      a -= this.vf * 0.38 + Math.sign(this.vf) * 0.35;
    }
    // ── yaw rate: target from steering, limited by grip ────────────────────
    // positive steer = turn right = clockwise seen from above = decreasing yaw
    const yawDesired = -(this.vf / this.wb) * Math.tan(this.steerAngle);
    const yawLimit = gripLat / Math.max(2.4, speedAbs);
    this.yawRate = clamp(yawDesired, -yawLimit, yawLimit) * (hand ? 1.12 : 1.0);
    // smooth the yaw response a little so quick key taps never snap the car
    const dyaw = this.yawRate * dt;
    this.yaw = wrapAngle(this.yaw + dyaw);
    // rotate the velocity into the new heading frame; tyres damp the lateral part
    const gripRate = (off ? 5.0 : gravel ? 6.4 : 9.0) * ph.grip * (hand ? 0.3 : 1);
    // side slope: gravity pulls the car downhill across the track
    const rxp = -Math.cos(this.yaw);
    const rzp = Math.sin(this.yaw);
    const gRt = this.groundHeight(road, this.pos.x + rxp * 1.2, this.pos.z + rzp * 1.2).y;
    const gLt = this.groundHeight(road, this.pos.x - rxp * 1.2, this.pos.z - rzp * 1.2).y;
    const gradeLat = (gRt - gLt) / 2.4;
    const vfOld = this.vf;
    const vrRot = (this.vr - vfOld * dyaw) - 9.81 * gradeLat * 0.62 * dt;
    this.vr = vrRot * Math.exp(-gripRate * dt);
    this.vf = vfOld + this.vr * dyaw * 0.5;
    // never let lateral speed build into a spin
    this.vr = clamp(this.vr, -6, 6);

    // ── slope + resistance along forward ───────────────────────────────────
    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    const gF = this.groundHeight(road, this.pos.x + fwdX * 2.4, this.pos.z + fwdZ * 2.4).y;
    const gR = this.groundHeight(road, this.pos.x - fwdX * 2.4, this.pos.z - fwdZ * 2.4).y;
    const grade = (gF - gR) / 4.8;
    // gravity along the slope: climbs cost real speed, descents pull you down
    a -= 9.81 * (grade / Math.sqrt(1 + grade * grade)) * 0.85;
    // loose surfaces lose traction on climbs
    if (grade > 0.3 && (off || gravel)) a -= Math.max(0, throttle) * ph.accel * 0.22 * Math.min(1, (grade - 0.3) * 3);
    // rolling drag (only when actually rolling, so holding brake at a standstill can reverse)
    const drag = off ? 0.9 : gravel ? 0.42 : 0.2;
    const rolling = Math.abs(this.vf) > 0.25 || (throttle < 0.01 && brake < 0.01) ? 1 : 0.12;
    a -= this.vf * 0.045 + this.vf * Math.abs(this.vf) * 0.0016 + Math.sign(this.vf) * drag * 0.45 * rolling;
    if (grade > 0.6 && this.vf > 0) a -= 12;
    this.vf += a * dt;
    if (Math.abs(this.vf) < 0.07 && throttle < 0.01 && brake < 0.01) this.vf = 0;
    // clamp to surface top speed (soft)
    const cap = maxV * 1.04;
    if (this.vf > cap && a > 0) this.vf = Math.min(this.vf, cap);
    if (this.vf < -maxV * 0.32) this.vf = -maxV * 0.32;

    this.accel = damp(this.accel, (this.vf - vfOld) / Math.max(dt, 1e-4), 9, dt);
    this.drifting = Math.abs(this.vr) > 1.6 && speedAbs > 4;
    this.slipping = (throttle > 0.45 && this.vf >= 0 && this.vf < maxV * 0.42 && (off || gravel)) || (throttle > 0.6 && this.vf < 2.5) || Math.abs(this.vr) > 2.2;

    // ── integrate position ─────────────────────────────────────────────────
    const rightX = -Math.cos(this.yaw);
    const rightZ = Math.sin(this.yaw);
    this.pos.x += (fwdX * this.vf + rightX * this.vr) * dt;
    this.pos.z += (fwdZ * this.vf + rightZ * this.vr) * dt;
    this.odo += Math.abs(this.vf) * dt;
    this.offroadTime = off ? this.offroadTime + dt : 0;

    // ── bridge rails: keep the car on the deck ─────────────────────────────
    const hit = road.nearest(this.pos.x, this.pos.z, 14);
    const hx = hit as (typeof hit & { bridgeType?: number; nx?: number; nz?: number; halfW?: number }) | null;
    if (hx && hx.bridgeType && hx.bridgeType > 0 && hit!.bridge > 0.35) {
      const limit = (hx.halfW ?? HALF_W) - 0.28;
      if (Math.abs(hit!.lateral) > limit) {
        const over = hit!.lateral - Math.sign(hit!.lateral) * limit;
        this.pos.x -= (hx.nx ?? 0) * over;
        this.pos.z -= (hx.nz ?? 0) * over;
        this.vf *= 1 - clamp(dt * 3.5, 0, 0.3);
        this.vr *= 0.5;
        const ryaw = Math.atan2(road.samples[hit!.index].tx, road.samples[hit!.index].tz);
        this.yaw += angleDiff(this.yaw, ryaw) * clamp(dt * 2.0, 0, 0.16);
      }
    }

    // ── ground follow ──────────────────────────────────────────────────────
    const before = this.groundY;
    this.snapToGround(road, dt);
    const climb = (this.groundY - before) / Math.max(dt, 1e-3);
    if (Math.abs(climb) > 7 && Math.abs(this.vf) > 2) this.vf *= Math.exp(-dt * 4);

    // off-road bumps
    this.bumpDist += Math.abs(this.vf) * dt;
    if (off) {
      const v = clamp(speedAbs / 10, 0, 1);
      this.bob = (Math.sin(this.bumpDist * 5.1) * 0.6 + Math.sin(this.bumpDist * 9.3 + 1.3) * 0.4) * 0.03 * v;
      this.bodyRoll = Math.sin(this.bumpDist * 3.1 + 0.5) * 0.014 * v;
    } else {
      this.bob = damp(this.bob, 0, 10, dt);
      this.bodyRoll = damp(this.bodyRoll, 0, 8, dt);
    }

    // road tracking info
    if (hit) {
      this.roadDist = hit.dist;
      this.lateral = hit.lateral;
      this.arcS = road.samples[hit.index].s;
      this.regionIndex = road.samples[hit.index].region;
    } else {
      this.roadDist = 999;
    }

    if (speedAbs < 0.35 && throttle > 0.5) this.stuckTime += dt;
    else this.stuckTime = 0;
    void moving;

    if (this.lightsOverride === null) this.lightsOn = this.envLights > 0.45;
    else this.lightsOn = this.lightsOverride;

    this.applyPose(dt);
  }

  /** Called after a prop collision: stop the car heading into the obstacle. */
  bump(road: Road, nx: number, nz: number): void {
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const rx = -Math.cos(this.yaw);
    const rz = Math.sin(this.yaw);
    const fwdInto = -(fx * nx + fz * nz);
    const rightInto = -(rx * nx + rz * nz);
    if (fwdInto > 0) this.vf *= 1 - 0.62 * Math.min(1, fwdInto);
    if (Math.abs(rightInto) > 0.15) this.vr *= 0.25;
    if (Math.abs(this.vf) > 6 && fwdInto > 0.45) this.vf *= 0.7;
    this.snapToGround(road, 0.016);
  }

  /** Push simulation state to the scene graph. */
  applyPose(dt: number): void {
    const spec = VEHICLES[this.specId];
    this.root.position.set(this.pos.x, this.groundY + this.bob, this.pos.z);
    this.root.rotation.set(-this.pitch, this.yaw, this.roll);

    // body lean from acceleration & cornering
    const latA = this.yawRate * this.vf;
    const rollTarget = clamp(latA * -0.011, -0.085, 0.085) + this.bodyRoll;
    const pitchTarget = clamp(-this.accel * 0.006, -0.05, 0.05);
    const k = dt > 0 ? 1 - Math.exp(-8 * dt) : 1;
    this.bodyRoll += (rollTarget - this.bodyRoll) * k;
    this.bodyPitch += (pitchTarget - this.bodyPitch) * k;
    if (this.model) {
      this.model.body.rotation.set(this.bodyPitch, 0, this.bodyRoll);
      this.model.body.position.y = 0;
      for (const w of this.model.wheels) {
        w.spin.rotation.x += (this.vf / this.wheelR) * dt;
        if (w.front) w.steer.rotation.y = -this.steerAngle;
      }
      this.model.steering.rotation.z = this.steer * 2.3;
      this.updateLights();
      const st = this.status();
      this.model.cluster.draw({ speed: Math.round(st.speedKmh), gear: st.gear, rpm: st.rpm, lights: this.lightsOn, fourWd: true, odo: this.odo });
    }
  }

  updateLights(): void {
    const m = this.model;
    if (!m) return;
    const on = this.lightsOn ? 1 : 0;
    m.mats.lamp.emissiveIntensity = 0.08 + on * 3.8;
    m.mats.tail.emissiveIntensity = 0.12 + on * 1.6;
    m.mats.brake.emissiveIntensity = this.braking ? 4.4 : 0.12 + on * 1.1;
    m.mats.indicator.emissiveIntensity = 0.1 + on * 0.25;
    m.mats.reverse.emissiveIntensity = this.vf < -0.3 ? 1.6 : 0.06;
    for (const sp of this.spots) sp.intensity = on ? 620 : 0;
  }

  status(): CarStatus {
    const ph = VEHICLES[this.specId].physics;
    const v = Math.abs(this.vf);
    let gear = 'N';
    let rpm = 0.12;
    if (this.vf < -0.4) {
      gear = 'R';
      rpm = clamp(0.25 + (v / (ph.maxSpeed * 0.3)) * 0.5, 0, 1);
    } else if (v < 0.25) {
      gear = 'N';
      rpm = 0.12;
    } else {
      const x = clamp(v / ph.maxSpeed, 0, 1);
      let gi = 1;
      for (let i = 1; i < GEARS.length; i++) {
        if (x > GEARS[i] * 0.86) gi = Math.min(6, i + 1);
      }
      gear = String(gi);
      const lo = GEARS[gi - 1];
      const hi = GEARS[gi];
      rpm = clamp(0.22 + ((x - lo) / (hi - lo)) * 0.7, 0.15, 0.95);
    }
    return {
      speedKmh: v * 3.6,
      rpm,
      gear,
      onRoad: this.onRoad,
      surface: this.surface,
      drifting: this.drifting,
      slipping: this.slipping,
      steer: this.steer,
      lightsOn: this.lightsOn,
      odo: this.odo,
      lateral: this.lateral,
      roadDist: this.roadDist,
      regionIndex: this.regionIndex,
      arcS: this.arcS,
      bank: this.roll,
      accel: this.accel,
    };
  }

  get forward(): THREE.Vector3 {
    return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }
  get right(): THREE.Vector3 {
    return new THREE.Vector3(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
  }
}
