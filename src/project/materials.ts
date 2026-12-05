export const floorMaterials = {
  wood: { label: 'Parke', color: '#bc986d' },
  tile: { label: 'Seramik', color: '#aebbbd' },
  carpet: { label: 'Halı', color: '#8f9d91' },
  stone: { label: 'Taş', color: '#c1b7a6' },
  concrete: { label: 'Beton', color: '#a6a6a0' },
  marble: { label: 'Mermer', color: '#e2ded6' },
};

export const doorMaterials = {
  oak: { label: 'Meşe', color: '#b88b5e' },
  walnut: { label: 'Ceviz', color: '#785039' },
  white: { label: 'Beyaz', color: '#f2f0e9' },
  gray: { label: 'Gri', color: '#92999f' },
  glass: { label: 'Cam', color: '#a8ceda' },
};

export function isMaterialColor(value: string) {
  return /^#[0-9a-f]{6}$/i.test(value);
}

export function materialColor(
  choices: Record<string, { color: string }>, value: string, fallback: string,
) {
  return Object.hasOwn(choices, value) ? choices[value].color : choices[fallback].color;
}
