import type { FloorSurfaceVariant } from './materials';
import type { FloorShape } from './floorAppearance';
import type { basinTypes, chairTypes, fridgeTypes, sofaTypes, tableTypes, toiletTypes } from './modelVariants';

export interface Footprint {
  motionTrack?: import('./motion').Motion;
  x: number;
  y: number;
  w: number;
  d: number;
}

export interface Floor extends Footprint {
  name?: string;
  hidden?: boolean;
  locked?: boolean;
  color?: string;
  shape?: FloorShape;
  z: number;
  surface?: string;
  surfaceVariant?: FloorSurfaceVariant;
  covering?: string;
}

export interface Wall extends Footprint {
  name?: string;
  hidden?: boolean;
  locked?: boolean;
  id: number;
  z: number;
  h?: number;
  color?: string;
  covering?: string;
}

export interface Furniture extends Footprint {
  studioParts?: {base:number | "box" | "cylinder";group?:number}[];
  components?: Record<number,import('./configuration').Component>;
  rules?: import('./configuration').Rule[];
  asset?: import('./modelAsset').ModelAsset;
  // Where the asset comes from. A library item without an asset is waiting for its download.
  library?: import('../library/sources').LibraryRef;
  // Library models that parts of this item were taken from.
  credits?: import('../library/sources').LibraryRef[];
  // Pages of the downloaded models that this item or its parts were taken from.
  origins?: import('../library/modelSites').ModelOrigin[];
  hidden?: boolean;
  locked?: boolean;
  id: number;
  z: number;
  h: number;
  a: number;
  name: string;
  color: string;
  shape?: string;
  model?: string;
  cabinetDoors?: number;
  cabinetOpen?: boolean;
  cabinetLeaves?: boolean[];
  applianceLeaves?: boolean[];
  shelfRows?: number;
  shelfColumns?: number;
  bedSize?: 'single' | 'double';
  tvStand?: boolean;
  showerType?: 'square' | 'oval';
  showerSlide?: 'left' | 'right';
  fridgeType?: keyof typeof fridgeTypes;
  fridgeHinge?: 'left' | 'right';
  washerHinge?: 'left' | 'right';
  toiletType?: keyof typeof toiletTypes;
  basinType?: keyof typeof basinTypes;
  chairType?: keyof typeof chairTypes;
  tableType?: keyof typeof tableTypes;
  sofaType?: keyof typeof sofaTypes;
  showerFace?: 'front' | 'right' | 'back' | 'left';
  showerHinge?: 'left' | 'right';
  showerSwing?: 'out' | 'in';
  covering?: string;
}

export interface Aperture {
  motionTrack?: import('./motion').Motion;
  id: string;
  name: string;
  hidden?: boolean;
  locked?: boolean;
  covering?: string;
}

export interface WindowOpening extends Footprint, Aperture {
  sill: number;
  height: number;
  hostId?: number;
  width?: number;
  offset?: number;
  isOpen?: boolean;
  motion?: 'hinged' | 'sliding';
  grid?: { rows: number[]; columns: number[] };
  panes?: { row: number; column: number; side: 'left' | 'right'; open?: boolean }[];
}

export interface Door extends Aperture {
  x: number;
  y: number;
  len: number;
  hostId?: number;
  offset?: number;
  motion?: 'hinged' | 'sliding';
  openingDirection?: 'in' | 'out';
  openingSide?: 'left' | 'right';
  z?: number;
  h?: number;
  closed: number;
  open: number;
  isOpen?: boolean;
  glass?: boolean;
  finish?: string;
}

export const defaultSceneBackground = '#2c2c2c';

export interface ProjectView {
  yaw: number;
  pitch: number;
  is2D: boolean;
  wh: number;
  zoom: number;
  darkScene: boolean;
  sunAzimuth?: number;
  sunElevation?: number;
  backgroundColor?: string;
  lightColor?: string;
  shadows?: boolean;
  snap?: boolean;
  cling?: boolean;
}

export interface Project {
  cameraTrack?: import('./motion').Motion;
  format: 'daire-project';
  version: 7;
  units: 'm';
  floors: Floor[];
  walls: Wall[];
  objects: Furniture[];
  windows: WindowOpening[];
  doors: Door[];
  labels: [number, number, string][];
  view: ProjectView;
  // Library models are saved as references unless this is set.
  embedModels?: boolean;
  colors: string[];
}

