export function roundMeasurement(value: number) {
  if (!Number.isFinite(value) || Math.abs(value) >= 1e13) return value;
  const magnitude = Math.abs(value) * 100;
  const hundredths = Math.round(magnitude + magnitude * Number.EPSILON);
  return hundredths === 0 ? 0 : Math.sign(value) * hundredths / 100;
}

export function formatMeasurement(value: number | undefined) {
  return value === undefined ? '' : roundMeasurement(value).toFixed(2);
}
