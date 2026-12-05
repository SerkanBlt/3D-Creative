export interface FlightPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roomLens?: number;
}

export interface FlightFrame extends FlightPose { time: number }

export interface FlightRecording {
  format: 'daire-camera-route';
  version: 1;
  frames: FlightFrame[];
}

export const maxFlightDuration = 30 * 60 * 1000;
export const maxFlightFrames = 18_002;
const poseKeys = ['x', 'y', 'z', 'yaw', 'pitch'] as const;
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

function isFrame(value: unknown): value is FlightFrame {
  if (!value || typeof value !== 'object') return false;
  const frame = value as Record<string, unknown>;
  return [...poseKeys, 'time'].every(key => typeof frame[key] === 'number' && Number.isFinite(frame[key]))
    && (frame.roomLens === undefined || (typeof frame.roomLens === 'number' && frame.roomLens >= 0 && frame.roomLens <= 1))
    && Number.isSafeInteger(frame.time) && Math.abs(frame.pitch as number) < Math.PI / 2;
}

export function parseFlight(text: string): FlightRecording {
  const file: unknown = JSON.parse(text.replace(/^\uFEFF/, ''));
  if (!file || typeof file !== 'object' || !('format' in file) || file.format !== 'daire-camera-route'
    || !('version' in file) || file.version !== 1 || !('frames' in file) || !Array.isArray(file.frames)
    || file.frames.length < 2 || file.frames.length > maxFlightFrames || !file.frames.every(isFrame)) {
    throw new Error('Geçerli bir V7 uçuş kaydı seçin.');
  }
  const frames = file.frames;
  if (frames[0].time !== 0 || frames.at(-1)!.time > maxFlightDuration ||
      frames.some((frame, index) => index > 0 && frame.time <= frames[index - 1].time)) {
    throw new Error('Uçuş kaydının zaman çizelgesi geçersiz.');
  }
  return { format: 'daire-camera-route', version: 1, frames };
}

export function sampleFlight(frames: FlightFrame[], time: number): FlightPose {
  let first = 0;
  let last = frames.length - 1;
  while (last - first > 1) {
    const middle = Math.floor((first + last) / 2);
    if (frames[middle].time <= time) first = middle;
    else last = middle;
  }
  const a = frames[first];
  const b = frames[last];
  const t = a === b ? 0 : Math.max(0, Math.min(1, (time - a.time) / (b.time - a.time)));
  const lerp = (start: number, end: number) => start + (end - start) * t;
  return {
    x: lerp(a.x, b.x), y: lerp(a.y, b.y), z: lerp(a.z, b.z),
    yaw: wrap(a.yaw + wrap(b.yaw - a.yaw) * t), pitch: lerp(a.pitch, b.pitch),
    ...(a.roomLens !== undefined || b.roomLens !== undefined ? { roomLens: lerp(a.roomLens ?? 0, b.roomLens ?? 0) } : {}),
  };
}
