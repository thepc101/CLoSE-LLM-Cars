import * as THREE from 'three';
import { clamp, damp, lerp } from '../core/math.ts';
import type { Car } from './car.ts';
import { VEHICLES } from './vehicles.ts';

export type CameraMode = 'chase' | 'cockpit';

/** Chase + cockpit cameras with spring damping, mouse orbit and terrain avoidance. */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  mode: CameraMode = 'chase';
  // user orbit offsets (radians)
  orbitYaw = 0;
  orbitPitch = 0;
  zoom = 1;
  private yawOff = 0;
  private pitchOff = 0;
  private zoomCur = 1;
  private curPos = new THREE.Vector3();
  private curLook = new THREE.Vector3();
  private fov = 54;
  private shake = 0;
  private tmp = new THREE.Vector3();
  private tmpQ = new THREE.Quaternion();
  private cockpitLookYaw = 0;
  private cockpitLookPitch = 0;
  private inited = false;

  constructor() {
    this.camera = new THREE.PerspectiveCamera(54, 16 / 9, 0.08, 16000);
    this.camera.rotation.order = 'YXZ';
  }

  setMode(mode: CameraMode): void {
    this.mode = mode;
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    this.cockpitLookYaw = 0;
    this.cockpitLookPitch = 0;
    if (mode === 'cockpit') this.camera.fov = 66;
  }

  /** Skip smoothing (after teleport / reset). */
  snap(car: Car): void {
    this.inited = false;
    this.update(0.016, car, (x, z) => 0);
  }

  resetLook(): void {
    this.orbitYaw = 0;
    this.orbitPitch = 0;
  }

  update(dt: number, car: Car, groundH: (x: number, z: number) => number): void {
    const cam = this.camera;
    const speed = Math.abs(car.vf);
    const speedN = clamp(speed / VEHICLES[car.specId].physics.maxSpeed, 0, 1);
    if (this.mode === 'chase') {
      // smooth orbit
      this.yawOff = damp(this.yawOff, this.orbitYaw, 8, dt);
      this.pitchOff = damp(this.pitchOff, this.orbitPitch, 8, dt);
      this.zoomCur = damp(this.zoomCur, this.zoom, 8, dt);
      const dist = lerp(6.6, 8.3, speedN) * this.zoomCur;
      const height = lerp(2.55, 2.9, speedN) * Math.sqrt(this.zoomCur) + this.pitchOff * 5.2;
      const yaw = car.yaw + Math.PI + this.yawOff;
      const tx = car.pos.x + Math.sin(yaw) * dist;
      const tz = car.pos.z + Math.cos(yaw) * dist;
      const ty = car.groundY + height;
      // terrain avoidance
      const gh = groundH(tx, tz);
      const minY = Math.max(gh, 0.2) + 0.85;
      const desiredY = Math.max(ty, minY);
      this.tmp.set(tx, desiredY, tz);
      const lookX = car.pos.x + Math.sin(car.yaw) * 2.2;
      const lookZ = car.pos.z + Math.cos(car.yaw) * 2.2;
      const lookY = car.groundY + 1.35 - this.pitchOff * 1.2;
      this.tmp.set(tx, desiredY, tz);
      if (!this.inited) {
        this.curPos.copy(this.tmp);
        this.curLook.set(lookX, lookY, lookZ);
        this.inited = true;
      } else {
        const k = 1 - Math.exp(-7.5 * dt);
        const k2 = 1 - Math.exp(-11 * dt);
        this.curPos.lerp(this.tmp, k);
        // never let the smoothed camera sink below ground
        const gh2 = groundH(this.curPos.x, this.curPos.z) + 0.7;
        if (this.curPos.y < gh2) this.curPos.y = gh2;
        this.curLook.x = lerp(this.curLook.x, lookX, k2);
        this.curLook.y = lerp(this.curLook.y, lookY, k2);
        this.curLook.z = lerp(this.curLook.z, lookZ, k2);
      }
      cam.position.copy(this.curPos);
      // subtle shake off-road / at speed
      this.shake = damp(this.shake, (car.onRoad ? 0 : 0.5) * clamp(speed / 10, 0, 1) + speedN * 0.25, 4, dt);
      if (this.shake > 0.001) {
        const t = performance.now() * 0.001;
        cam.position.x += Math.sin(t * 31.0) * 0.012 * this.shake;
        cam.position.y += Math.sin(t * 37.0 + 1.0) * 0.016 * this.shake;
      }
      cam.lookAt(this.curLook);
      const fovT = 52 + speedN * 9 + (car.onRoad ? 0 : 1.5);
      this.fov = damp(this.fov, fovT, 3.5, dt);
      if (Math.abs(cam.fov - this.fov) > 0.01) {
        cam.fov = this.fov;
        cam.updateProjectionMatrix();
      }
    } else {
      // cockpit camera - the driver's eye inside the fitted interior
      const I = car.model.spec.interior;
      const body = car.model.body;
      body.updateWorldMatrix(true, false);
      const eye = this.tmp.set(I.eyeX, I.eyeY, I.eyeZ);
      body.localToWorld(eye);
      cam.position.copy(eye);
      body.getWorldQuaternion(this.tmpQ);
      // smooth look offsets
      this.cockpitLookYaw = damp(this.cockpitLookYaw, this.orbitYaw, 10, dt);
      this.cockpitLookPitch = damp(this.cockpitLookPitch, this.orbitPitch, 10, dt);
      const qy = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI - this.cockpitLookYaw);
      const qx = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.075 - this.cockpitLookPitch * 0.6);
      this.tmpQ.multiply(qy).multiply(qx);
      cam.quaternion.copy(this.tmpQ);
      if (this.shake > 0.001) {
        const t = performance.now() * 0.001;
        cam.position.y += Math.sin(t * 29.0) * 0.006 * this.shake * 0.5;
      }
      this.shake = damp(this.shake, (car.onRoad ? 0 : 0.55) * clamp(speed / 10, 0, 1) + speedN * 0.2, 4, dt);
      cam.fov = 76;
      if (Math.abs(cam.fov - 76) > 0.01) {
        cam.fov = 76;
        cam.updateProjectionMatrix();
      }
    }
  }
}
