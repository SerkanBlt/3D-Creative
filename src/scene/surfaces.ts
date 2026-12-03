import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshPhysicalMaterial, MeshStandardMaterial,
  RepeatWrapping, RGBAFormat, SRGBColorSpace, type BoxGeometry,
} from 'three';
import { floorMaterials, materialColor } from '../project/materials';
import type { Floor } from '../project/schema';

type FloorSurface = keyof typeof floorMaterials;
const resolution = 128;
const tileBytes = new Map<FloorSurface, Uint8Array>();

function noise(x: number, y: number) {
  const sample = Math.imul(x + 1, 374761393) + Math.imul(y + 1, 668265263);
  return ((Math.imul(sample ^ (sample >>> 13), 1274126177) >>> 0) / 4294967295) - .5;
}

function surfaceTone(kind: FloorSurface, x: number, y: number) {
  const grain = noise(x, y);
  switch (kind) {
    case 'wood': {
      const board = Math.floor(y * 6 / resolution);
      const across = y * 6 % resolution;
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
    case 'carpet':
      return 218 + grain * 38 + ((x + y) % 2) * 10;
    case 'stone': {
      const vein = Math.abs(Math.sin((x + y * 2) * Math.PI / 64 + Math.sin(y * Math.PI / 32) * .7));
      return 225 + vein * 17 + grain * 23;
    }
  }
}

function floorTexture(kind: FloorSurface) {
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

export function applyFloorUV(geometry: BoxGeometry, floor: Floor) {
  const uv = geometry.getAttribute('uv');
  for (const face of [2, 3]) {
    const first = face * 4;
    for (let index = first; index < first + 4; index += 1) {
      uv.setXY(index, uv.getX(index) * floor.w, uv.getY(index) * floor.d);
    }
  }
}

export function createPlanMaterials() {
  const floors = new Map<FloorSurface, MeshStandardMaterial>();
  const solids = new Map<string, MeshStandardMaterial>();
  const glass = new Map<string, MeshPhysicalMaterial>();
  return {
    floor(surface = 'wood') {
      const kind = (Object.hasOwn(floorMaterials, surface) ? surface : 'wood') as FloorSurface;
      let material = floors.get(kind);
      if (!material) {
        material = new MeshStandardMaterial({
          color: materialColor(floorMaterials, surface, 'wood'),
          map: floorTexture(kind),
          roughness: kind === 'tile' ? .4 : kind === 'carpet' ? .98 : .67,
        });
        floors.set(kind, material);
      }
      return material;
    },
    solid(color: string) {
      let material = solids.get(color);
      if (!material) {
        material = new MeshStandardMaterial({ color, roughness: .7 });
        solids.set(color, material);
      }
      return material;
    },
    glass(color: string) {
      let material = glass.get(color);
      if (!material) {
        material = new MeshPhysicalMaterial({
          color, roughness: .16, transmission: .88, thickness: .035, ior: 1.47,
          transparent: true, depthWrite: false, attenuationColor: color, attenuationDistance: 1.2,
        });
        glass.set(color, material);
      }
      return material;
    },
  };
}
