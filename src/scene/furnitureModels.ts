import { BoxGeometry, Color, CylinderGeometry, Mesh, type Group, type MeshStandardMaterial } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { FurnitureModel } from '../project/furnitureCatalog';
import type { Furniture } from '../project/schema';
import { cabinetDoorCount, furnitureLeafOpen } from '../project/openingState';
import type { OpeningMotion } from './openingAnimation';

// Sizes and centers are relative to the piece's overall width, height and depth.
type Part = [width: number, height: number, depth: number, x: number, y: number, z: number, shade: number, style?: boolean | 'round' | 'disc' | 'glass'];

function legs(width: number, depth: number, height: number, x: number, z: number, shade: number): Part[] {
  return [-x, x].flatMap(side => [-z, z].map<Part>(end =>
    [width, height, depth, side, height / 2, end, shade]));
}

function drumMachine(shade: number): Part[] {
  return [
    [1, 1, .06, 0, .5, -.47, 1, true],
    [.67, .61, .08, 0, .44, .39, shade, 'disc'],
    [.49, .44, .06, 0, .44, .45, .38, 'disc'],
    [.12, .10, .05, .28, .86, .43, .63, 'disc'],
    [.3, .05, .05, -.21, .86, .43, .67],
  ];
}

function display(stand: boolean): Part[] {
  return [
    [1, .78, .16, 0, .61, -.24, .72, true],
    [.92, .68, .05, 0, .62, -.14, .35, true],
    [.12, .19, .24, 0, .15, -.22, .69],
    [stand ? .44 : .72, .055, 1, 0, .0275, 0, .76, true],
  ];
}

const shell: Part[] = [
  [1, .75, 1, 0, .375, 0, 1, true], [.07, .25, 1, -.465, .875, 0, 1],
  [.07, .25, 1, .465, .875, 0, 1], [.86, .25, .07, 0, .875, -.465, 1],
  [.86, .25, .07, 0, .875, .465, 1], [.08, .027, .08, .27, .753, -.27, .49, 'round'],
];

const models: Record<FurnitureModel, Part[]> = {
  shelf: [],
  tub: [[.96, .30, .91, 0, .15, 0, .87, true], [1, .70, .10, 0, .65, -.45, 1, true],
    [1, .70, .10, 0, .65, .45, 1, true], [.10, .70, .82, -.45, .65, 0, 1, true],
    [.10, .70, .82, .45, .65, 0, 1, true], [.82, .075, .81, 0, .34, 0, 1, true],
    [.045, .018, .09, .28, .39, 0, .57, 'round'], [.055, .16, .07, .39, .89, -.14, .57, 'round']],
  fridge: [[1, 1, .06, 0, .5, -.47, .83, true],
    [.97, .61, .12, 0, .31, .416, 1, true], [.97, .36, .12, 0, .813, .416, 1.07, true],
    [.05, .22, .06, -.37, .38, .47, .55, true], [.05, .18, .06, -.37, .77, .47, .55, true]],
  washer: drumMachine(.64),
  dryer: drumMachine(.86),
  tv: [],
  monitor: display(true),
  oven: [[1, 1, .06, 0, .5, -.47, 1, true], [.91, .68, .12, 0, .41, .424, .31, true],
    [.78, .08, .09, 0, .74, .455, 1.12, true],
    ...[-.3, 0, .3].map<Part>(x => [.11, .1, .05, x, .9, .45, .55, 'disc'])],
  laptop: [[1, .075, 1, 0, .038, 0, .84, true], [.88, .018, .48, 0, .087, -.07, .45, true],
    [.98, .93, .10, 0, .535, -.445, .7, true], [.91, .82, .035, 0, .55, -.382, .38, true],
    [.28, .012, .23, 0, .083, .28, 1, true]],
  tablet: [[1, .82, 1, 0, .41, 0, .85, true], [.92, .18, .9, 0, .91, 0, .47, true]],
  coffee: [[1, .095, 1, 0, .0475, 0, .7, true], [.89, .84, .46, 0, .53, -.27, 1, true],
    [.92, .21, .92, 0, .895, -.01, .9, true], [.24, .16, .12, 0, .71, .24, .38, true],
    [.29, .27, .29, 0, .23, .24, 1.75, 'round']],
  microwave: [[1, 1, .06, 0, .5, -.47, 1, true], [.73, .78, .09, -.11, .49, .425, .37, true],
    [.17, .81, .075, .37, .5, .43, .7, true], [.10, .14, .05, .37, .34, .474, .49, 'disc']],
  dishwasher: [[1, 1, .06, 0, .5, -.47, .78, true], [.96, .93, .115, 0, .48, .42, 1, true],
    [.73, .052, .04, 0, .86, .48, .47, true]],
  toilet: [[.54, .34, .49, 0, .17, .07, .91, 'round'], [.93, .24, .67, 0, .42, .14, 1, 'round'],
    [.95, .055, .67, 0, .568, .14, 1.06, 'round'], [.92, .45, .35, 0, .775, -.325, 1, true]],
  basin: [[.4, .73, .51, 0, .365, -.04, .91, 'round'], [1, .15, 1, 0, .785, 0, 1, true],
    [.74, .025, .63, 0, .873, .025, .82, 'round'], [.08, .145, .075, 0, .9275, -.34, .55, 'round']],
  tray: shell,
  shower: [[1, .045, 1, 0, .0225, 0, 1.12, true]],

  sofa: [
    ...legs(.07, .1, .12, .4, .36, .35),
    [1, .19, 1, 0, .2, 0, .65, true],
    [.97, .55, .19, 0, .725, -.405, .8, true],
    [.13, .44, .92, -.435, .49, .025, .86, true],
    [.13, .44, .92, .435, .49, .025, .86, true],
    [.355, .16, .71, -.185, .355, .11, 1.04, true],
    [.355, .16, .71, .185, .355, .11, 1.04, true],
    [.34, .37, .165, -.183, .65, -.24, 1.12, true],
    [.34, .37, .165, .183, .65, -.24, 1.12, true],
  ],
  table: [
    ...legs(.075, .10, .94, .43, .39, .7),
    [1, .09, 1, 0, .955, 0, 1.07, true],
    [.85, .10, .055, 0, .866, -.365, .8],
    [.85, .10, .055, 0, .866, .365, .8],
  ],
  chair: [
    ...legs(.095, .08, .48, .36, .36, .58),
    [1, .105, 1, 0, .52, 0, 1.04, true],
    [.09, .465, .10, -.36, .7215, -.39, .62],
    [.09, .465, .10, .36, .7215, -.39, .62],
    [.89, .275, .13, 0, .8625, -.43, .92, true],
  ],
  bed: [
    ...legs(.075, .10, .14, .4, .39, .6),
    [1, .22, .96, 0, .25, .02, .64, true],
    [.99, .86, .104, 0, .57, -.448, .72, true],
    [.94, .17, .883, 0, .445, .039, 1.16, true],
    [.91, .08, .59, 0, .563, .183, .88, true],

  ],
  cabinet: [
    [.92, .045, .89, 0, .0225, 0, .58],
    [1, .055, .92, 0, .9725, -.04, .83, true],
    [1, .04, .92, 0, .065, -.04, .71],
    [.055, .86, .92, -.4725, .515, -.04, .78],
    [.055, .86, .92, .4725, .515, -.04, .78],
    [.89, .86, .045, 0, .515, -.4775, .65],
    [.89, .035, .86, 0, .49, -.045, .77],
    [.89, .035, .86, 0, .73, -.045, .77],
  ],
};

export function addFurnitureModel(
  plan: Group, item: Furniture, model: FurnitureModel, materialFor: (color: string, glass?: boolean) => MeshStandardMaterial,
) {
  const angle = item.a * Math.PI / 180;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const base = new Color(item.color);
  function build([w, h, d, x, y, z, shade, style]: Part) {
    const width = w * item.w;
    const height = h * item.h;
    const depth = d * item.d;
    const geometry = style === 'round' || style === 'disc'
      ? new CylinderGeometry(.5, .5, 1, 20)
      : style === true ? new RoundedBoxGeometry(width, height, depth, 2, .18 * Math.min(width, height, depth))
        : new BoxGeometry(width, height, depth);
    if (style === 'disc') geometry.rotateX(Math.PI / 2);
    if (style === 'round' || style === 'disc') geometry.scale(width, height, depth);
    const material = materialFor('#' + base.clone().multiplyScalar(shade).getHexString(), style === 'glass');
    const mesh = new Mesh(geometry, material);
    const position = (x: number, z: number, swing = 0, elevation = y * item.h, pitch = 0) => {
      mesh.position.set(item.x + x * cosine - z * sine, item.z + elevation,
        item.y + x * sine + z * cosine);
      mesh.rotation.set(pitch, -(angle + swing), 0, 'YXZ');
    };
    position(x * item.w, z * item.d);
    mesh.castShadow = mesh.receiveShadow = !material.transparent;
    mesh.userData.selection = item.id;
    plan.add(mesh);
    return { mesh, position };
  }

  const parts = models[model].map(build);
  if (model === 'tv') {
    if (item.tvStand !== false) display(false).forEach(build);
    else {
      build([1, 1, .23, 0, .5, 0, .72, true]);
      build([.92, .88, .05, 0, .5, .13, .35, true]);
    }
  }
  if (model === 'shower') {
    const quarter = { front: 0, right: -1, back: 2, left: 1 }[item.showerFace ?? 'front'];
    const face = quarter * Math.PI / 2;
    const point = (u: number, v: number) => ({
      x: (u * Math.cos(face) - v * Math.sin(face)) * item.w,
      z: (u * Math.sin(face) + v * Math.cos(face)) * item.d,
    });
    const curved = item.showerType === 'curved';
    const front = curved ? .29 : .48;
    const rightHinge = item.showerHinge === 'right';
    const pivot = point(rightHinge ? .48 : -.48, front);
    const direction = (rightHinge ? -1 : 1) * (item.showerSwing === 'in' ? -1 : 1);
    const animated: ((swing: number) => void)[] = [];
    function panel(u: number, v: number, endU: number, endV: number, moves = false) {
      const from = point(u, v);
      const to = point(endU, endV);
      const x = (from.x + to.x) / 2;
      const z = (from.z + to.z) / 2;
      const angle = Math.atan2(to.z - from.z, to.x - from.x);
      const part = build([Math.hypot(to.x - from.x, to.z - from.z) / item.w + .003, .92, .028, 0, .51, 0, 1.13, 'glass']);
      const place = (swing: number) => {
        const dx = x - pivot.x;
        const dz = z - pivot.z;
        part.position(pivot.x + dx * Math.cos(swing) - dz * Math.sin(swing),
          pivot.z + dx * Math.sin(swing) + dz * Math.cos(swing), angle + swing);
      };
      if (moves) {
        part.mesh.userData.furnitureLeaf = 0;
        if (!animated.length) {
          const target = Number(furnitureLeafOpen(item, 0));
          part.mesh.userData.opening = { key: 'shower:' + item.id, target,
            apply: value => animated.forEach(draw => draw(direction * value * Math.PI * .43)) } satisfies OpeningMotion;
        }
        animated.push(place);
      } else place(0);
    }
    panel(-.48, front, -.48, -.48);
    panel(-.48, -.48, .48, -.48);
    panel(.48, -.48, .48, front);
    const segments = curved ? 12 : 1;
    const arc = (u: number) => curved ? front + .2 * (Math.sqrt(1 - (u / .58) ** 2) - Math.sqrt(1 - (.48 / .58) ** 2)) / (1 - Math.sqrt(1 - (.48 / .58) ** 2)) : front;
    for (let index = 0; index < segments; index += 1) {
      const u = -.48 + .96 * index / segments;
      const end = -.48 + .96 * (index + 1) / segments;
      panel(u, arc(u), end, arc(end), true);
    }
    const handleU = rightHinge ? -.35 : .35;
    const handlePoint = point(handleU, arc(handleU) + .024);
    const handle = build([.035, .115, .04, 0, .52, 0, .58, true]);
    handle.mesh.userData.furnitureLeaf = 0;
    animated.push(swing => {
      const dx = handlePoint.x - pivot.x;
      const dz = handlePoint.z - pivot.z;
      handle.position(pivot.x + dx * Math.cos(swing) - dz * Math.sin(swing),
        pivot.z + dx * Math.sin(swing) + dz * Math.cos(swing), face + swing);
    });
    animated.forEach(draw => draw(direction * Number(furnitureLeafOpen(item, 0)) * Math.PI * .43));
  }
  if (model === 'shelf') {
    const count = (value: number | undefined, fallback: number) => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 8 ? value : fallback;
    const rows = count(item.shelfRows, 3);
    const columns = count(item.shelfColumns, 2);
    for (let row = 0; row <= rows; row += 1) {
      build([1, .025, 1, 0, .0125 + row / rows * .975, 0, .96]);
    }
    for (let column = 0; column <= columns; column += 1) {
      build([.035, .95, .96, -.4825 + column / columns * .965, .5, 0, .84]);
    }
    build([.95, .95, .03, 0, .5, -.485, .67]);
  }
  if (model === 'bed') {
    if (item.bedSize === 'single') build([.65, .095, .19, 0, .573, -.247, 1.28, true]);
    else for (const x of [-.224, .224]) build([.415, .095, .19, x, .573, -.247, 1.28, true]);
  }
  const appliance: Partial<Record<FurnitureModel, { parts: number[]; pivot: number; down?: boolean }[]>> = {
    fridge: [{ parts: [1, 3], pivot: -.48 }, { parts: [2, 4], pivot: -.48 }],
    washer: [{ parts: [1, 2], pivot: -.335 }],
    dryer: [{ parts: [1, 2], pivot: -.335 }],
    microwave: [{ parts: [1], pivot: -.475 }],
    oven: [{ parts: [1, 2], pivot: .07, down: true }],
    dishwasher: [{ parts: [1, 2], pivot: .025, down: true }],
  };
  if (appliance[model]) {
    for (const x of [-.47, .47]) build([.06, 1, .88, x, .5, 0, .87]);
    for (const y of [.03, .97]) build([.88, .06, .88, 0, y, 0, .92]);
  }
  appliance[model]?.forEach(({ parts: leafParts, pivot, down }, index) => {
    const target = Number(furnitureLeafOpen(item, index));
    const apply = (value: number) => {
      const swing = Math.PI * .48 * value;
      for (const partIndex of leafParts) {
        const [, , , x, y, z] = models[model][partIndex];
        const part = parts[partIndex];
        const front = .41 * item.d;
        const dz = z * item.d - front;
        const cosine = Math.cos(swing);
        const sine = Math.sin(swing);
        if (down) {
          const base = pivot * item.h;
          const dy = y * item.h - base;
          part.position(x * item.w, front + dy * sine + dz * cosine, 0, base + dy * cosine - dz * sine, swing);
        } else {
          const base = pivot * item.w;
          const dx = x * item.w - base;
          part.position(base + dx * cosine - dz * sine, front + dx * sine + dz * cosine, swing);
        }
      }
    };
    for (const part of leafParts) parts[part].mesh.userData.furnitureLeaf = index;
    parts[leafParts[0]].mesh.userData.opening = { key: 'appliance:' + item.id + ':' + index, target, apply } satisfies OpeningMotion;
    apply(target);
  });
  if (model === 'cabinet') {
    const count = cabinetDoorCount(item);
    const span = .98 / count;
    for (let index = 0; index < count; index += 1) {
      const side = index % 2 ? -1 : 1;
      const pivot = (-.49 + span * (index + (side < 0 ? 1 : 0))) * item.w;
      const front = .42 * item.d;
      const leaf = build([span - .015, .905, .062, 0, .52, 0, 1.05, true]);
      const handle = build([.032, .096, .016, 0, .53, 0, .51, true]);
      const apply = (open: number) => {
        const swing = side * open * Math.PI * .46;
        const place = (part: typeof leaf, x: number, z: number) => part.position(
          pivot + Math.cos(swing) * x - Math.sin(swing) * z,
          front + Math.sin(swing) * x + Math.cos(swing) * z, swing,
        );
        place(leaf, side * span * item.w / 2, .031 * item.d);
        place(handle, side * (span - .055) * item.w, .072 * item.d);
      };
      const target = Number(furnitureLeafOpen(item, index));
      leaf.mesh.userData.furnitureLeaf = handle.mesh.userData.furnitureLeaf = index;
      leaf.mesh.userData.opening = { key: 'cabinet:' + item.id + ':' + index, target, apply } satisfies OpeningMotion;
      apply(target);
    }
  }
}
