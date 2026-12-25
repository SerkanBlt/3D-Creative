import {compressedTile} from './textures';
import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial,
  RepeatWrapping, RGBAFormat, SRGBColorSpace, type BoxGeometry,
} from 'three/webgpu';
import { floorMaterials, materialColor, readFloorVariant, type FloorSurfaceVariant } from '../project/materials';

type FloorSurface = keyof typeof floorMaterials;
type Pattern = FloorSurface | FloorSurfaceVariant | 'metal' | 'smooth' | 'brick' | 'plaster' | 'leather';
const resolution = 128;
const tileBytes = new Map<Pattern, Uint8Array>();

function noise(x: number, y: number) {
  const sample = Math.imul(x + 1, 374761393) + Math.imul(y + 1, 668265263);
  return ((Math.imul(sample ^ (sample >>> 13), 1274126177) >>> 0) / 4294967295) - .5;
}

function surfaceTone(kind: Pattern, x: number, y: number): number {
  const grain = noise(x, y);
  switch (kind) {
    case 'smooth': return 255;
    case 'metal': return 227 + noise(Math.floor(x/32),y)*36 + grain*12;
    case 'wood':
    case 'widePlank': {
      const rows = kind === 'widePlank' ? 3 : 6;
      const board = Math.floor(y * rows / resolution);
      const across = y * rows % resolution;
      const along = (x + board * 53) % resolution;
      if (across < 5 || along === 0) return 137;
      const line = Math.sin(y * 2.4 + Math.sin(x * .12) * .32 + board);
      return 229 + 16 * noise(board, 3) + 12 * line + grain * 17;
    }
    case 'tile': {
      const joint = resolution / 2;
      if (x % joint < 2 || y % joint < 2) return 145 + grain * 12;
      const tile = noise(Math.floor(x / joint), Math.floor(y / joint));
      return 239 + tile * 14 + grain * 8;
    }
    case 'herringbone': {
      const lane = Math.floor(x / 32);
      const local = x % 32;
      const diagonal = y + (lane % 2 ? local : 31 - local);
      if (local === 0 || diagonal % 16 < 1) return 143;
      return 224 + 17 * noise(lane, Math.floor(diagonal / 16)) + Math.sin(diagonal * 2.4) * 14 + grain * 11;
    }
    case 'rectangularTile': {
      const row = Math.floor(y / 32);
      const shifted = x + (row % 2) * 32;
      return y % 32 < 2 || shifted % 64 < 2 ? 145 : 237 + noise(Math.floor(shifted / 64), row) * 23 + grain * 8;
    }
    case 'hexTile': {
      const ax = x / 32;
      const ay = y / 64;
      const centered = (value: number) => Math.abs(value - Math.round(value));
      const first = [centered(ax), centered(ay)];
      const second = [centered(ax - .5), centered(ay - .5)];
      const [u, v] = first[0] ** 2 + 3 * first[1] ** 2 < second[0] ** 2 + 3 * second[1] ** 2 ? first : second;
      return Math.max(u, u / 2 + v * 1.5) > .47 ? 142 : 236 + grain * 12;
    }
    case 'loopPile': return 210 + grain * 25 + Math.sin(x * Math.PI / 4) * 24;
    case 'stoneBlocks': return surfaceTone('brick', x * .5, y * .5) + grain * 15;
    case 'brushedConcrete': return surfaceTone('concrete', x, y) + Math.sin(x * Math.PI / 4) * 16;
    case 'strongVeins': return surfaceTone('marble', x, y) * .72 + surfaceTone('marble', y, x) * .28 - Math.abs(Math.sin((x + y) * Math.PI / 64)) ** 16 * 45;
    case 'carpet':
      return 218 + grain * 38 + ((x + y) % 2) * 10;
    case 'brick': {
      const course = Math.floor(y / 16);
      const joint = (x + (course % 2) * 16) % 32;
      if (y % 16 < 2 || joint < 2) return 143 + grain * 14;
      return 215 + noise(Math.floor((x + (course % 2) * 16) / 32), course) * 32 + grain * 18;
    }
    case 'plaster': return 242 + grain * 18 + noise(Math.floor(x / 4), Math.floor(y / 4)) * 10;
    case 'leather': return 228 + grain * 16 + noise(Math.floor(x / 2), Math.floor(y / 2)) * 20;
    case 'concrete': return 225 + grain * 30 + noise(Math.floor(x / 5), Math.floor(y / 5)) * 18;
    case 'marble': {
      const vein = Math.abs(Math.sin((x + 2 * y) * Math.PI / 64 + Math.sin(y * Math.PI / 32) * .8));
      return 244 - 65 * Math.pow(1 - vein, 9) + grain * 7;
    }
    case 'stone': {
      const vein = Math.abs(Math.sin((x + y * 2) * Math.PI / 64 + Math.sin(y * Math.PI / 32) * .7));
      return 225 + vein * 17 + grain * 23;
    }
  }
}

export function surfaceTexture(kind: Pattern) {
  let data = tileBytes.get(kind);
  if (!data) {
    data = new Uint8Array(resolution * resolution * 4);
    for (let y = 0; y < resolution; y += 1) {
      for (let x = 0; x < resolution; x += 1) {
        const pixel = (y * resolution + x) * 4;
        const tone = Math.max(0, Math.min(255, surfaceTone(kind, x, y)));
        data.set([tone, tone, tone, 255], pixel);
      }
    }
    tileBytes.set(kind, data);
  }
  const texture = new DataTexture(data, resolution, resolution, RGBAFormat);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export function applySurfaceUV(geometry: BoxGeometry, width: number, height: number, depth: number) {
  const uv = geometry.getAttribute('uv');
  const scales = [[depth, height], [depth, height], [width, depth], [width, depth], [width, height], [width, height]];
  for (const [face, [u, v]] of scales.entries()) {
    const first = face * 4;
    for (let index = first; index < first + 4; index += 1) uv.setXY(index, uv.getX(index) * u, uv.getY(index) * v);
  }
}

const variedSurfaces: Record<string, { pattern?: Pattern; roughness: number; metalness?: number }> = {
  wood: { pattern: 'wood', roughness: .55 },
  fabric: { pattern: 'carpet', roughness: .9 },
  leather: { pattern: 'leather', roughness: .44 },
  metal: { roughness: .34, metalness: .43 },
  plaster: { pattern: 'plaster', roughness: .92 },
  brick: { pattern: 'brick', roughness: .92 },
  concrete: { pattern: 'stone', roughness: .83 },
  lacquer: { roughness: .24 },
};

export function createPlanMaterials() {
  const floors = new Map<string, MeshStandardNodeMaterial>();
  const solids = new Map<string, MeshStandardNodeMaterial>();
  const glass = new Map<string, MeshPhysicalNodeMaterial>();
  const textures = new Map<Pattern, import("three").Texture>();
  function texture(pattern: Pattern) {
    let value = textures.get(pattern);
    if (!value) {
      value = compressedTile(pattern) ?? surfaceTexture(pattern);
      textures.set(pattern, value);
    }
    return value;
  }
  return {
    floor(surface = 'wood', color?: string, variant?: FloorSurfaceVariant) {
      const kind = (Object.hasOwn(floorMaterials, surface) ? surface : 'wood') as FloorSurface;
      const pattern = readFloorVariant(kind, variant) ?? kind;
      const key = pattern + ':' + (color ?? '');
      let material = floors.get(key);
      if (!material) {
        material = new MeshStandardNodeMaterial({
          color: color ?? materialColor(floorMaterials, surface, 'wood'),
          map: texture(pattern),
          roughness: kind === 'tile' || kind === 'marble' ? .4 : kind === 'carpet' ? .98 : .67,
        });
        material.userData.floor = kind;
        floors.set(key, material);
      }
      return material;
    },
    solid(color: string, covering = '') {
      const key = color + ':' + covering;
      let material = solids.get(key);
      if (!material) {
        const style = Object.hasOwn(variedSurfaces, covering) ? variedSurfaces[covering] : undefined;
        material = new MeshStandardNodeMaterial({ color, roughness: style?.roughness ?? .7,
          metalness: style?.metalness ?? 0, map: style?.pattern ? texture(style.pattern) : null });
        material.userData.covering = covering;
        solids.set(key, material);
      }
      return material;
    },
    glass(color: string, covering = 'clear') {
      const key = color + ':' + covering;
      let material = glass.get(key);
      if (!material) {
        material = new MeshPhysicalNodeMaterial({
          color: covering === 'tinted' ? '#648f9c' : color,
          roughness: covering === 'frosted' ? .68 : .16,
          transmission: covering === 'tinted' ? .68 : .88, thickness: .035, ior: 1.47,
          transparent: true, depthWrite: false, attenuationColor: color, attenuationDistance: 1.2,
        });
        glass.set(key, material);
      }
      return material;
    },
  };
}
