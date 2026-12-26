export function roundMeasurement(value: number) {
  if (!Number.isFinite(value) || Math.abs(value) >= 1e13) return value;
  const magnitude = Math.abs(value) * 100;
  const hundredths = Math.round(magnitude + magnitude * Number.EPSILON);
  return hundredths === 0 ? 0 : Math.sign(value) * hundredths / 100;
}

// Smallest side of an object in metres. Rugs and picture frames can be a few millimetres thick.
export const minSize = .001;

// Centimetres would erase thin sides, so those keep millimetres.
export function roundSize(value: number) {
  return value > 0 && value < .05 ? Math.round(value * 1000) / 1000 : roundMeasurement(value);
}

// true moves in 5 cm steps, false in centimetres and 'fine' in millimetres.
export type Snap = boolean | 'fine';
// Ctrl always asks for the finer step: centimetres with Snap on, millimetres with Snap off.
export const dragSnap = (snap: boolean, ctrl: boolean): Snap => ctrl ? snap ? false : 'fine' : snap;
export function toStep(value: number, snap: Snap) {
  return snap === 'fine' ? Math.round(value * 1000) / 1000 + 0 : roundMeasurement(snap ? Math.round(value * 20) / 20 : value);
}
// Resizing by one millimetre moves the centre by half of it.
export function roundStored(value: number, snap: Snap) {
  return snap === 'fine' ? Math.round(value * 10000) / 10000 + 0 : roundMeasurement(value);
}

// Millimetres appear only when a length has them.
export function formatLength(value: number | undefined) {
  if (value === undefined) return '';
  const millimetres = Math.round(value * 1000) / 1000;
  return millimetres === roundMeasurement(value) ? formatMeasurement(value) : millimetres.toFixed(3);
}
// Fields show rounded values. A field that was not edited must keep the exact one.
export const isUnchanged = (field: number, value: number) =>
  field === value || field === Number(formatLength(value));

export function formatMeasurement(value: number | undefined) {
  return value === undefined ? '' : roundMeasurement(value).toFixed(2);
}
