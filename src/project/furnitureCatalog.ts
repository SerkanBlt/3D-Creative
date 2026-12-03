export const furnitureCatalog = {
  sofa: { label: 'Koltuk', w: 2.05, d: .86, h: .88, color: '#537764' },
  table: { label: 'Masa', w: 1.45, d: .8, h: .75, color: '#a27950' },
  chair: { label: 'Sandalye', w: .48, d: .55, h: .88, color: '#68818a' },
  bed: { label: 'Yatak', w: 1.6, d: 2.05, h: .95, color: '#8b778e' },
  shelf: { label: 'Raf', w: 1.05, d: .34, h: 1.65, color: '#a48a69' },
  tub: { label: 'Küvet', w: 1.65, d: .75, h: .58, color: '#ece8de' },
  fridge: { label: 'Buzdolabı', w: .7, d: .68, h: 1.84, color: '#c2c9cb' },
  washer: { label: 'Çamaşır makinesi', w: .6, d: .62, h: .85, color: '#e3e3dc' },
  dryer: { label: 'Kurutma makinesi', w: .6, d: .65, h: .85, color: '#dcded9' },
  tv: { label: 'TV', w: 1.24, d: .24, h: .76, color: '#424952' },
  oven: { label: 'Fırın', w: .6, d: .6, h: .64, color: '#808993' },
  laptop: { label: 'Laptop', w: .34, d: .25, h: .21, color: '#777f86' },
  tablet: { label: 'Tablet', w: .24, d: .17, h: .018, color: '#4b5865' },
  monitor: { label: 'Monitör', w: .61, d: .22, h: .46, color: '#525962' },
  coffee: { label: 'Kahve makinesi', w: .25, d: .35, h: .34, color: '#6d5150' },
  microwave: { label: 'Mikrodalga fırın', w: .48, d: .37, h: .29, color: '#a4aab1' },
  dishwasher: { label: 'Bulaşık makinesi', w: .6, d: .6, h: .84, color: '#bac0c4' },
  toilet: { label: 'Klozet', w: .40, d: .68, h: .79, color: '#eeeae2' },
  basin: { label: 'Lavabo', w: .58, d: .46, h: .88, color: '#e4e1d9' },
  shower: { label: 'Duşakabin', w: .9, d: .9, h: 2, color: '#a7c9cf' },
  tray: { label: 'Duş teknesi', w: .9, d: .9, h: .12, color: '#eae7df' },
  cabinet: { label: 'Dolap', w: 1.2, d: .54, h: 1.95, color: '#9b8266' },
} as const;

export type FurnitureModel = keyof typeof furnitureCatalog;

export function isFurnitureModel(value: unknown): value is FurnitureModel {
  return typeof value === 'string' && Object.hasOwn(furnitureCatalog, value);
}
