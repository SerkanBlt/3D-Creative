import { BoxGeometry, Color, CylinderGeometry, Mesh, type Group, type MeshStandardMaterial } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { FurnitureModel } from '../project/furnitureCatalog';
import type { Furniture } from '../project/schema';
import { cabinetDoorCount, cabinetLeafOpen } from '../project/openingState';
import type { OpeningMotion } from './openingAnimation';

// Sizes and centers are relative to the piece's overall width, height and depth.
type Part = [width: number, height: number, depth: number, x: number, y: number, z: number, shade: number, style?: boolean | 'round' | 'disc' | 'glass'];

function legs(width: number, depth: number, height: number, x: number, z: number, shade: number): Part[] {
  return [-x, x].flatMap(side => [-z, z].map<Part>(end =>
    [width, height, depth, side, height / 2, end, shade]));
}

function drumMachine(shade: number): Part[] {
  return [
    [1, 1, .86, 0, .5, -.07, 1, true],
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
  fridge: [[1, 1, .85, 0, .5, -.075, .83, true],
    [.97, .61, .12, 0, .31, .416, 1, true], [.97, .36, .12, 0, .813, .416, 1.07, true],
    [.05, .22, .06, -.37, .38, .47, .55, true], [.05, .18, .06, -.37, .77, .47, .55, true]],
  washer: drumMachine(.64),
  dryer: drumMachine(.86),
  tv: display(false),
  monitor: display(true),
  oven: [[1, 1, .87, 0, .5, -.065, 1, true], [.91, .68, .12, 0, .41, .424, .31, true],
    [.78, .08, .09, 0, .74, .455, 1.12, true],
    ...[-.3, 0, .3].map<Part>(x => [.11, .1, .05, x, .9, .45, .55, 'disc'])],
  laptop: [[1, .075, 1, 0, .038, 0, .84, true], [.88, .018, .48, 0, .087, -.07, .45, true],
    [.98, .93, .10, 0, .535, -.445, .7, true], [.91, .82, .035, 0, .55, -.382, .38, true],
    [.28, .012, .23, 0, .083, .28, 1, true]],
  tablet: [[1, .82, 1, 0, .41, 0, .85, true], [.92, .18, .9, 0, .91, 0, .47, true]],
  coffee: [[1, .095, 1, 0, .0475, 0, .7, true], [.89, .84, .46, 0, .53, -.27, 1, true],
    [.92, .21, .92, 0, .895, -.01, .9, true], [.24, .16, .12, 0, .71, .24, .38, true],
    [.29, .27, .29, 0, .23, .24, 1.75, 'round']],
  microwave: [[1, 1, .88, 0, .5, -.06, 1, true], [.73, .78, .09, -.11, .49, .425, .37, true],
    [.17, .81, .075, .37, .5, .43, .7, true], [.10, .14, .05, .37, .34, .474, .49, 'disc']],
  dishwasher: [[1, 1, .87, 0, .5, -.065, .78, true], [.96, .93, .115, 0, .48, .42, 1, true],
    [.73, .052, .04, 0, .86, .48, .47, true]],
  toilet: [[.54, .34, .49, 0, .17, .07, .91, 'round'], [.93, .24, .67, 0, .42, .14, 1, 'round'],
    [.95, .055, .67, 0, .568, .14, 1.06, 'round'], [.92, .45, .35, 0, .775, -.325, 1, true]],
  basin: [[.4, .73, .51, 0, .365, -.04, .91, 'round'], [1, .15, 1, 0, .785, 0, 1, true],
    [.74, .025, .63, 0, .873, .025, .82, 'round'], [.08, .145, .075, 0, .9275, -.34, .55, 'round']],
  tray: shell,
  shower: [[1, .045, 1, 0, .0225, 0, 1.12, true], [.035, .93, .94, -.4825, .51, 0, 1.06, 'glass'],
    [.92, .93, .027, 0, .51, .47, 1.07, 'glass'],
    ...[-.482, .482].flatMap(x => [-.48, .48].map<Part>(z => [.036, 1, .04, x, .5, z, .57])),
    [.95, .025, .045, 0, .9875, .475, .63], [.04, .16, .043, .12, .54, .478, .61]],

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
    const position = (x: number, z: number, swing = 0) => {
      mesh.position.set(item.x + x * cosine - z * sine, item.z + y * item.h,
        item.y + x * sine + z * cosine);
      mesh.rotation.y = -(angle + swing);
    };
    position(x * item.w, z * item.d);
    mesh.castShadow = mesh.receiveShadow = !material.transparent;
    mesh.userData.selection = item.id;
    plan.add(mesh);
    return { mesh, position };
  }

  models[model].forEach(build);
  if (model === 'bed') {
    if (item.bedSize === 'single') build([.65, .095, .19, 0, .573, -.247, 1.28, true]);
    else for (const x of [-.224, .224]) build([.415, .095, .19, x, .573, -.247, 1.28, true]);
  }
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
      const target = Number(cabinetLeafOpen(item, index));
      leaf.mesh.userData.cabinetLeaf = handle.mesh.userData.cabinetLeaf = index;
      leaf.mesh.userData.opening = { key: 'cabinet:' + item.id + ':' + index, target, apply } satisfies OpeningMotion;
      apply(target);
    }
  }
}
