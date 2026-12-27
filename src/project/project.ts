import {configurationError} from './configuration';
import {validateAsset,type ModelAsset} from './modelAsset';
import {isTexture,linkTextures,textureTable} from './modelTextures';
import { validateMotion, type Motion } from './motion';
import { basinTypes, chairTypes, fridgeTypes, sofaTypes, tableTypes, toiletTypes, variantKey } from './modelVariants';
import { readFloorVariant } from './materials';
import { readFloorShape } from './floorAppearance';
import defaults from './legacy-defaults.json';
import { attachedDoor, wallOpeningArea } from './architecture';
import type { Furniture, Project } from './schema';
import { minSize } from './precision';
import { readOrigin } from '../library/modelSites';
import { readRef } from '../library/sources';
import { attributions } from '../library/credits';

type RecordValue = Record<string, unknown>;
const isRecord = (value: unknown): value is RecordValue =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const safeID = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value);
const color = (value: unknown): value is string =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

function record(value: unknown, message: string): RecordValue {
  if (!isRecord(value)) throw new Error(message);
  return value;
}

function number(value: unknown, fallback: number, min = -Infinity, max = Infinity) {
  return finite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function required(row: RecordValue, key: string, min = -Infinity, max = Infinity) {
  const value = row[key];
  if (!finite(value) || value < min || value > max) throw new Error('Geçersiz ölçü: ' + key);
  return value;
}

function name(value: unknown, fallback: string) {
  return typeof value === 'string' ? value : fallback;
}

function rows(value: unknown, key: string): unknown[] {
  if (!Array.isArray(value) || value.length > 500) throw new Error('Geçersiz proje listesi: ' + key);
  return value;
}

function unique<T extends { id: string | number }>(list: T[]) {
  if (new Set(list.map(item => item.id)).size !== list.length) throw new Error('Tekrarlanan nesne kimliği.');
  return list;
}

function footprint(row: RecordValue, minimum: number, maximum = Infinity) {
  return {
    x: required(row, 'x'), y: required(row, 'y'),
    w: required(row, 'w', minimum, maximum), d: required(row, 'd', minimum, maximum),
  };
}

function openings(data: RecordValue, kind: 'windows' | 'doors', legacy: boolean) {
  const standard = defaults[kind];
  if (legacy && data[kind] === undefined) return standard;
  const list = unique(rows(data[kind], kind).map(value => {
    const row = record(value, 'Geçersiz açıklık.');
    if (typeof row.id !== 'string' || !row.id) throw new Error('Geçersiz açıklık kimliği.');
    return { ...standard.find(item => item.id === row.id), ...row, id: row.id };
  }));
  if (legacy && data.version !== 4) return [...list, ...standard.filter(
    item => !list.some(row => row.id === item.id),
  )];
  return list;
}

function windowHeight(row: RecordValue) {
  const sill = number(row.sill, .75, 0, 2.5);
  return { sill, height: number(row.height, Math.min(1.4, 2.6 - sill), .1, 2.6 - sill) };
}

export function migrateProject(input: unknown): Project {
  const { textures, attributions: _, ...data } = record(input, 'Geçersiz proje dosyası.');
  const legacy = data.format === undefined && [1, 2, 3, 4].some(version => version === data.version);
  if (!legacy && (data.format !== 'daire-project' || data.version !== 7 || data.units !== 'm')) {
    throw new Error('Desteklenmeyen proje biçimi veya sürümü.');
  }
  const list = (key: 'floors' | 'walls' | 'objects' | 'labels') =>
    rows(legacy && key !== 'objects' ? data[key] ?? defaults[key] : data[key], key);

  const floors = list('floors').map(value => {
    const row = record(value, 'Geçersiz zemin.');
    return { ...row, ...footprint(row, .1, 50), name: name(row.name, '').trim() || undefined, z: number(row.z, 0, -10, 10),
      surface: name(row.surface, 'wood'), surfaceVariant: readFloorVariant(name(row.surface, 'wood'), row.surfaceVariant), color: color(row.color) ? row.color : undefined,
      shape: readFloorShape(row.shape) };
  });
  const walls = unique(list('walls').map(value => {
    const row = record(value, 'Geçersiz duvar.');
    if (!safeID(row.id) || row.id >= 0) throw new Error('Geçersiz duvar kimliği.');
    const area = footprint(row, .05);
    return { ...row, ...area, id: row.id, name: name(row.name, '').trim() || undefined, z: legacy ? 0 : number(row.z, 0),
      color: legacy ? '#f6f3eb' : color(row.color) ? row.color : '#f6f3eb',
      h: number(row.h, Math.min(area.w, area.d) < .09 ? .85 : 2.6, .05, 2.6) };
  }));
  const objects = unique(list('objects').map((value): Furniture => {
    const row = linkTextures(record(value, 'Geçersiz mobilya.'), textures);
    if (!safeID(row.id) || typeof row.name !== 'string' || !color(row.color)) {
      throw new Error('Geçersiz mobilya kimliği, adı veya rengi.');
    }
    if(row.asset!==undefined)validateAsset(row.asset as ModelAsset);
    return { ...row, ...footprint(row, minSize, 10), id: row.id, name: row.name, color: row.color,
      ...(row.library !== undefined && { library: readRef(row.library) }),
      ...(row.credits !== undefined && { credits: rows(row.credits, 'credits').map(readRef) }),
      ...(row.origins !== undefined && { origins: rows(row.origins, 'origins').map(readOrigin) }),
      h: required(row, 'h', minSize, 10), a: required(row, 'a'), z: number(row.z, 0, -10, 10),
      tvStand: typeof row.tvStand === 'boolean' ? row.tvStand : undefined,
      showerType: row.showerType === 'curved' || row.showerType === 'oval' ? 'oval' : row.showerType === 'square' ? 'square' : undefined,
      showerSlide: row.showerSlide === 'left' || row.showerSlide === 'right' ? row.showerSlide : undefined,
      fridgeType: variantKey(fridgeTypes, row.fridgeType), washerHinge: row.washerHinge === 'left' || row.washerHinge === 'right' ? row.washerHinge : undefined,
      fridgeHinge: row.fridgeHinge === 'left' || row.fridgeHinge === 'right' ? row.fridgeHinge : undefined,
      chairType: variantKey(chairTypes, row.chairType), tableType: variantKey(tableTypes, row.tableType), sofaType: variantKey(sofaTypes, row.sofaType),
      toiletType: variantKey(toiletTypes, row.toiletType), basinType: variantKey(basinTypes, row.basinType),
      showerFace: row.showerFace === 'front' || row.showerFace === 'right' || row.showerFace === 'back' || row.showerFace === 'left' ? row.showerFace : undefined,
      showerHinge: row.showerHinge === 'left' || row.showerHinge === 'right' ? row.showerHinge : undefined,
      showerSwing: row.showerSwing === 'out' || row.showerSwing === 'in' ? row.showerSwing : undefined };
  }));
  for(const item of objects){
    const error=configurationError(item);
    if(error)throw Error(item.name+' · '+error);
  }
  const windows = openings(data, 'windows', legacy).map(value => {
    const row = record(value, 'Geçersiz pencere.');
    const host = safeID(row.hostId) ? walls.find(wall => wall.id === row.hostId) : undefined;
    let area: ReturnType<typeof footprint>;
    if (host) {
      const length = Math.max(host.w, host.d);
      const width = Math.min(length, number(row.width, 1, .1));
      const offset = number(row.offset, 0, 0, length - width);
      area = wallOpeningArea(host, width, offset);
      return { ...row, ...area, width, offset, id: value.id, name: name(row.name, 'Pencere'),
        ...windowHeight(row) };
    } else {
      area = footprint(row, Number.MIN_VALUE);
    }
    return { ...row, ...area, id: value.id, name: name(row.name, 'Pencere'), ...windowHeight(row) };
  });
  const doors = openings(data, 'doors', legacy).map(value => {
    const row = record(value, 'Geçersiz kapı.');
    const door = { ...row, id: value.id, name: name(row.name, 'Kapı'),
      x: required(row, 'x'), y: required(row, 'y'), len: required(row, 'len', Number.MIN_VALUE),
      z: number(row.z, 0, -10, 10), h: number(row.h, 2.15, .05, 2.6),
      closed: required(row, 'closed'), open: required(row, 'open') };
    const host = walls.find(wall => wall.id === row.hostId);
    return host ? attachedDoor({ ...door, offset: number(row.offset, 0) }, host) : door;
  });
  const labels = list('labels').map((label): [number, number, string] => {
    if (!Array.isArray(label) || !finite(label[0]) || !finite(label[1]) || typeof label[2] !== 'string') {
      throw new Error('Geçersiz oda etiketi.');
    }
    return [label[0], label[1], label[2]];
  });
  for (const item of [...floors,...walls,...objects,...doors,...windows]) {
    if ('motionTrack' in item && item.motionTrack !== undefined) validateMotion(item.motionTrack as Motion);
  }
  if (data.cameraTrack !== undefined) validateMotion(data.cameraTrack as Motion);
  const view = isRecord(data.view) ? data.view : {};
  return {
    ...data, embedModels: data.embedModels === true || undefined, format: 'daire-project', version: 7, units: 'm', floors, walls, objects, windows, doors,
    labels, colors: [...new Set([
      ...(Array.isArray(data.colors) ? data.colors.filter(color) : []),
      ...objects.map(item => item.color),
    ].map(item => item.toLowerCase()))],
    view: {
      ...view, yaw: number(view.yaw, -.55), pitch: number(view.pitch, .87, .15, Math.PI / 2),
      is2D: typeof view.is2D === 'boolean' ? view.is2D : Math.abs(number(view.pitch, 0) - Math.PI / 2) < .0001,
      wh: number(view.wh, 1.2, 0, 2.6), zoom: number(view.zoom, 1, .4, 10),
      darkScene: view.darkScene === true,
      ...(finite(view.sunAzimuth) ? { sunAzimuth: number(view.sunAzimuth, -49, -180, 180) } : {}),
      backgroundColor: color(view.backgroundColor) ? view.backgroundColor : undefined,
      lightColor: color(view.lightColor) ? view.lightColor : undefined,
      shadows: typeof view.shadows === 'boolean' ? view.shadows : undefined,
      snap: typeof view.snap === 'boolean' ? view.snap : undefined,
      cling: typeof view.cling === 'boolean' ? view.cling : undefined,
      ...(finite(view.sunElevation) ? { sunElevation: number(view.sunElevation, 54, 10, 85) } : {}),
    },
  };
}

export function parseProject(text: string) {
  return migrateProject(JSON.parse(text.replace(/^\uFEFF/, '')));
}

// Changes to single parts refer to the stored geometry, so those models are always saved in full.
const byReference = (item: Furniture) => item.library && !item.components && !item.studioParts && !item.rules?.length;

export function serializeProject(project: Project) {
  const credits = attributions(project);
  const objects = project.embedModels ? project.objects
    : project.objects.map(item => byReference(item) ? { ...item, asset: undefined } : item);
  const table = textureTable();
  // JSON.stringify visits textures last, after the parts above have filled the list.
  return JSON.stringify({ ...project, objects, attributions: credits.length ? credits : undefined, textures: table.textures }, (key, value: unknown) =>
    key === 'image' && isTexture(value) ? table.index(value)
      : value === table.textures && !table.textures.length ? undefined : value, 2) + '\n';
}

export function newProject() {
  return migrateProject({ version: 4, floors: [], walls: [], objects: [], windows: [], doors: [], labels: [], view: { wh: 2.6 } });
}

