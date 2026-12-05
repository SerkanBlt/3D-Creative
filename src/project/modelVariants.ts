export const fridgeTypes = {
  top: ['Dondurucu Üstte', .70, .68, 1.84],
  bottom: ['Dondurucu Altta', .70, .68, 1.90],
  sideBySide: ['Gardırop Tipi', .91, .71, 1.82],
  multi: ['Çok Kapılı', .90, .72, 1.86],
  undercounter: ['Tezgah Altı', .55, .58, .84],
} as const;

export const toiletTypes = {
  suspended: ['Asma', .40, .54, .42],
  flush: ['Duvara Sıfır', .40, .54, .42],
  classic: ['Klasik', .40, .68, .79],
  monoblock: ['Monoblok', .40, .68, .70],
} as const;

export const basinTypes = {
  vessel: ['Çanak', .48, .43, .18],
  classic: ['Klasik', .54, .44, .20],
  vanity: ['Etajerli', .85, .49, .87],
  pedestal: ['Ayaklı', .58, .46, .88],
  suspended: ['Asma', .60, .44, .41],
} as const;

export const chairTypes = {
  dining: ['Yemek Masası', .48, .50, .88],
  bar: ['Bar', .43, .43, 1.02],
  island: ['Ada', .43, .43, .92],
  office: ['Ofis', .60, .55, 1.02],
  armchair: ['Berjer', .76, .76, .82],
} as const;

export const tableTypes = {
  square: ['Kare', .90, .90, .75],
  round: ['Yuvarlak', 1.05, 1.05, .75],
} as const;

export const sofaTypes = {
  single: ['Tekli', .92, .86, .88],
  double: ['İkili', 1.58, .86, .88],
  triple: ['Üçlü', 2.05, .86, .88],
} as const;

export function variantKey<T extends object>(variants: T, value: unknown): Extract<keyof T, string> | undefined {
  return typeof value === 'string' && Object.hasOwn(variants, value) ? value as Extract<keyof T, string> : undefined;
}

export function fridgeLeaves(type: keyof typeof fridgeTypes) {
  switch (type) {
    case 'undercounter': return 1;
    case 'multi': return 4;
    default: return 2;
  }
}
