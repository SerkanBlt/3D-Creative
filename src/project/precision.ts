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

export function formatSize(value: number | undefined) {
  return value && value < .05 ? String(roundSize(value)) : formatMeasurement(value);
}

export function formatMeasurement(value: number | undefined) {
  return value === undefined ? '' : roundMeasurement(value).toFixed(2);
}
