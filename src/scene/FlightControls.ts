import { PerspectiveCamera, Vector3 } from 'three';
import { maxFlightDuration, sampleFlight, type FlightFrame, type FlightPose, type FlightRecording } from '../project/flight';
import { flyWithCollision, type FlightCollider } from './flightCollision';

export interface FlightState { status: 'idle' | 'recording' | 'playing' | 'auto'; time: number; duration: number }
export const emptyFlight: FlightState = { status: 'idle', time: 0, duration: 0 };
const keys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
const maxPitch = Math.PI / 2 - .025;
const walkingSpeed=2.15;
export const navigationBoost = (fast:boolean) => fast ? 5/walkingSpeed : 1;

// Translation scales with visible depth. In orbit the pivot also limits
// speed over empty space. In flight leave room to back away from walls.
export function movementSpeed(surfaceDistance:number, orbitRadius?:number){
  if(orbitRadius===undefined)return Math.min(walkingSpeed,.4+surfaceDistance*.8);
  const cruise=Math.max(walkingSpeed,orbitRadius*.45);
  return Math.max(.025,Math.min(cruise,orbitRadius*.8,surfaceDistance*.8));
}

export class FlightControls {
  private active = false;
  private keys = new Set<string>();
  private pointer?: { id: number; x: number; y: number };
  private yaw = 0;
  private pitch = 0;
  private frames: FlightFrame[] = [];
  private time = 0;
  private recordStart: number | null = null;
  private playing = false;
  private auto: FlightFrame[] | null = null;
  private autoTime = 0;
  roomLens = 0;
  private normalFov = 42;
  private raf = 0;
  private lastTick = 0;
  private lastUpdate = 0;
  private colliders: FlightCollider[] = [];

  constructor(private camera: PerspectiveCamera, private canvas: HTMLCanvasElement,
    private render: () => void, private publish: (state: FlightState) => void, private exit: () => void,
    private surfaceDistance: () => number) {
    this.bindCanvas(canvas);
    window.addEventListener('keyup', this.up);
    window.addEventListener('blur', this.clearInput);
  }

  bindCanvas(canvas:HTMLCanvasElement){
    this.unbindCanvas();
    this.clearInput();
    this.canvas=canvas;
    canvas.tabIndex = 0;
    canvas.addEventListener('keydown', this.down);
    canvas.addEventListener('blur', this.clearInput);
    canvas.addEventListener('pointerdown', this.beginLook);
    canvas.addEventListener('pointermove', this.look);
    canvas.addEventListener('pointerup', this.endLook);
    canvas.addEventListener('pointercancel', this.endLook);
    canvas.addEventListener('lostpointercapture', this.endLook);
  }

  setColliders(colliders: FlightCollider[]) {
    this.colliders = colliders;
  }

  enter(pose: FlightPose) {
    if (this.active) return;
    this.active = true;
    this.lastTick = performance.now();
    this.setPose(pose);
    this.notify();
    this.canvas.focus({ preventScroll: true });
    this.raf = requestAnimationFrame(this.tick);
  }

  leave() {
    if (!this.active) return;
    this.stopRecording();
    this.pause();
    this.stopAuto();
    this.active = false;
    this.clearInput();
    cancelAnimationFrame(this.raf);
  }

  reset(pose: FlightPose) {
    if (!this.active) return;
    this.pause();
    this.stopAuto();
    this.setPose(pose);
    this.canvas.focus({ preventScroll: true });
  }

  // Follows the camera track. Recorded and automatic flights keep their own route.
  place(pose: FlightPose) {
    if (this.active && !this.auto && !this.playing) this.setPose(pose);
  }

  private setPose({ x, y, z, yaw, pitch }: FlightPose) {
    this.camera.position.set(x, y, z);
    this.yaw = yaw;
    this.pitch = pitch;
    this.aim();
  }

  private aim() {
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    this.render();
  }

  currentPose(): FlightPose {
    const { x, y, z } = this.camera.position;
    return { x, y, z, yaw: this.yaw, pitch: this.pitch };
  }

  private get duration() { return this.frames.at(-1)?.time ?? 0; }

  private notify() {
    this.publish({
      status: this.auto ? 'auto' : this.recordStart !== null ? 'recording' : this.playing ? 'playing' : 'idle',
      time: this.auto ? this.autoTime : this.time, duration: this.auto ? this.auto.at(-1)!.time : this.duration,
    });
  }

  startAuto(frames: FlightFrame[]) {
    if (!this.active || frames.length < 2) return;
    this.stopRecording();
    this.pause();
    this.clearInput();
    this.normalFov = this.camera.fov;
    this.auto = frames;
    this.autoTime = 0;
    this.canvas.focus({ preventScroll: true });
    this.notify();
  }

  stopAuto() {
    if (!this.auto) return;
    this.auto = null;
    this.setRoomLens(0);
    this.render();
    this.notify();
  }

  record() {
    if (!this.active || this.auto || this.recordStart !== null) return;
    this.pause();
    this.recordStart = performance.now();
    this.frames = [{ time: 0, ...this.currentPose() }];
    this.time = 0;
    this.notify();
    this.canvas.focus({ preventScroll: true });
  }

  stopRecording() {
    if (this.recordStart === null) return;
    this.time = Math.max(1, Math.min(maxFlightDuration, Math.round(performance.now() - this.recordStart)));
    if (this.time > this.duration) this.frames.push({ time: this.time, ...this.currentPose() });
    this.recordStart = null;
    this.notify();
  }

  recording(): FlightRecording | undefined {
    if (this.frames.length < 2 || this.recordStart !== null) return undefined;
    return { format: 'daire-camera-route', version: 1, frames: this.frames };
  }

  load(recording: FlightRecording) {
    this.stopRecording();
    this.pause();
    this.frames = recording.frames;
    this.seek(0);
  }

  seek(time: number) {
    if (!this.active || this.auto || this.recordStart !== null || !this.frames.length) return;
    this.playing = false;
    this.time = Math.max(0, Math.min(this.duration, time));
    this.setPose(sampleFlight(this.frames, this.time));
    this.notify();
  }

  play() {
    if (!this.active || this.auto || this.recordStart !== null || this.frames.length < 2 || this.playing) return;
    if (this.time >= this.duration) this.time = 0;
    this.clearInput();
    this.setPose(sampleFlight(this.frames, this.time));
    this.playing = true;
    this.notify();
  }

  pause() {
    if (!this.playing) return;
    this.playing = false;
    this.notify();
  }

  private down = (event: KeyboardEvent) => {
    if (!this.active) return;
    if (event.code === 'Escape') {
      event.preventDefault();
      if (this.auto) this.stopAuto();
      else this.exit();
      return;
    }
    if (!this.auto && !this.playing && keys.has(event.code) && !event.altKey && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      this.keys.add(event.code);
    }
  };
  private up = (event: KeyboardEvent) => { this.keys.delete(event.code); };

  private clearInput = () => {
    this.keys.clear();
    const pointer = this.pointer;
    this.pointer = undefined;
    if (pointer && this.canvas.hasPointerCapture(pointer.id)) this.canvas.releasePointerCapture(pointer.id);
  };

  private beginLook = (event: PointerEvent) => {
    if (!this.active || this.auto || this.playing || !event.isPrimary || event.button !== 0) return;
    this.canvas.focus({ preventScroll: true });
    this.pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    this.canvas.setPointerCapture(event.pointerId);
  };

  private look = (event: PointerEvent) => {
    const pointer = this.pointer;
    if (!pointer || pointer.id !== event.pointerId) return;
    this.yaw -= (event.clientX - pointer.x) * .004;
    this.pitch = Math.max(-maxPitch, Math.min(maxPitch, this.pitch - (event.clientY - pointer.y) * .004));
    this.pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    this.aim();
  };

  private endLook = (event: PointerEvent) => {
    if (this.pointer?.id === event.pointerId) this.pointer = undefined;
  };

  private move(seconds: number) {
    const axis = (positive: string, negative: string) => Number(this.keys.has(positive)) - Number(this.keys.has(negative));
    const forwards = axis('ArrowUp', 'ArrowDown');
    const tilt = axis('KeyW', 'KeyS');
    if (tilt) this.pitch = Math.max(-maxPitch, Math.min(maxPitch, this.pitch + tilt * seconds * 1.3));
    const sideways = axis('KeyD', 'KeyA');
    const rise = axis('KeyE', 'KeyQ');
    const turn = axis('ArrowLeft', 'ArrowRight');
    if (turn) this.yaw += turn * seconds * 1.6;
    if (forwards || sideways || rise) {
      const sine = Math.sin(this.yaw);
      const cosine = Math.cos(this.yaw);
      const boost = navigationBoost(this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'));
      const speed = movementSpeed(this.surfaceDistance())*boost;
      const delta = new Vector3(sideways * cosine - forwards * sine, rise, -sideways * sine - forwards * cosine)
        .normalize().multiplyScalar(seconds * speed);
      this.camera.position.copy(flyWithCollision(this.camera.position, delta, this.colliders));
    }
    if (forwards || sideways || rise || turn || tilt) this.aim();
  }

  private setRoomLens(amount: number) {
    if (this.roomLens === amount) return;
    this.roomLens = amount;
    this.camera.fov = this.normalFov + (112 - this.normalFov) * amount;
    this.camera.updateProjectionMatrix();
  }

  private tick = (now: number) => {
    const elapsed = now - this.lastTick;
    this.lastTick = now;
    if (this.auto) {
      const duration = this.auto.at(-1)!.time;
      this.autoTime = Math.min(duration, this.autoTime + Math.min(elapsed, 65));
      const pose = sampleFlight(this.auto, this.autoTime);
      this.setRoomLens(pose.roomLens ?? 0);
      const destination = new Vector3(pose.x, pose.y, pose.z);
      const delta = destination.sub(this.camera.position);
      delta.clampLength(0, Math.min(elapsed, 65) * .0018);
      const point = flyWithCollision(this.camera.position, delta, this.colliders);
      this.setPose({ ...pose, x: point.x, y: point.y, z: point.z });
      if (this.autoTime >= duration) this.stopAuto();
      else if (now - this.lastUpdate >= 100) {
        this.notify();
        this.lastUpdate = now;
      }
    } else if (this.playing) {
      this.time = Math.min(this.duration, this.time + elapsed);
      this.setPose(sampleFlight(this.frames, this.time));
      if (this.time >= this.duration) this.pause();
      else if (now - this.lastUpdate >= 75) {
        this.notify();
        this.lastUpdate = now;
      }
    } else {
      this.move(Math.min(elapsed, 64) / 1000);
      if (this.recordStart !== null) {
        this.time = Math.min(maxFlightDuration, Math.round(now - this.recordStart));
        if (this.time >= maxFlightDuration) this.stopRecording();
        else if (this.time - this.duration >= 100) {
          this.frames.push({ time: this.time, ...this.currentPose() });
          this.notify();
        }
      }
    }
    this.raf = requestAnimationFrame(this.tick);
  };

  dispose() {
    this.active = false;
    this.clearInput();
    cancelAnimationFrame(this.raf);
    this.unbindCanvas();
    window.removeEventListener('keyup', this.up);
    window.removeEventListener('blur', this.clearInput);
  }

  private unbindCanvas(){
    this.canvas.removeEventListener('keydown', this.down);
    this.canvas.removeEventListener('blur', this.clearInput);
    this.canvas.removeEventListener('pointerdown', this.beginLook);
    this.canvas.removeEventListener('pointermove', this.look);
    this.canvas.removeEventListener('pointerup', this.endLook);
    this.canvas.removeEventListener('pointercancel', this.endLook);
    this.canvas.removeEventListener('lostpointercapture', this.endLook);
  }
}
