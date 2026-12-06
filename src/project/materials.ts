export const floorMaterials = {
  wood: { label: 'Parke', color: '#bc986d' },
  tile: { label: 'Seramik', color: '#aebbbd' },
  carpet: { label: 'Halı', color: '#8f9d91' },
  stone: { label: 'Taş', color: '#c1b7a6' },
  concrete: { label: 'Beton', color: '#a6a6a0' },
  marble: { label: 'Mermer', color: '#e2ded6' },
};

export const floorVariants = {
  wood: { label: 'Parke tipi', options: { widePlank: 'Geniş plank', herringbone: 'Balıksırtı' } },
  tile: { label: 'Seramik şekli', options: { rectangularTile: 'Dikdörtgen', hexTile: 'Altıgen' } },
  carpet: { label: 'Halı dokusu', options: { loopPile: 'İlmekli' } },
  stone: { label: 'Taş tipi', options: { stoneBlocks: 'Kesme taş' } },
  concrete: { label: 'Beton dokusu', options: { brushedConcrete: 'Fırçalanmış' } },
  marble: { label: 'Mermer deseni', options: { strongVeins: 'Belirgin damar' } },
} satisfies Record<keyof typeof floorMaterials, { label: string; options: Record<string, string> }>;

export type FloorSurfaceVariant = {
  [Surface in keyof typeof floorVariants]: keyof (typeof floorVariants)[Surface]['options'];
}[keyof typeof floorVariants];

export function floorVariantOptions(surface = 'wood'): { label: string; options: Record<string, string> } | undefined {
  return Object.hasOwn(floorVariants, surface) ? floorVariants[surface as keyof typeof floorVariants] : undefined;
}

export function readFloorVariant(surface: string | undefined, value: unknown): FloorSurfaceVariant | undefined {
  const options = floorVariantOptions(surface)?.options;
  return options && typeof value === 'string' && Object.hasOwn(options, value) ? value as FloorSurfaceVariant : undefined;
}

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
