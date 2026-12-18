import { BoxGeometry, Color, CylinderGeometry, LatheGeometry, Mesh, Vector2, Group, type MeshStandardNodeMaterial } from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { FurnitureModel } from '../project/furnitureCatalog';
import type { Furniture } from '../project/schema';
import { cabinetDoorCount, furnitureLeafOpen } from '../project/openingState';
import type { OpeningMotion } from './openingAnimation';

// Sizes and centers are relative to the piece's overall width, height and depth.
type Part = [width: number, height: number, depth: number, x: number, y: number, z: number, shade: number, style?: boolean | 'round' | 'disc' | 'glass' | 'bowl' | 'quadrant'];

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
  fridge: [[1, 1, .06, 0, .5, -.47, .83, true]],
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
  toilet: [],
  basin: [],
  tray: shell,
  shower: [],

  sofa: [],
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

function sofaParts(count: number): Part[] {
  const span = .74 / count;
  const cushions = Array.from({ length: count }, (_, index) => -.37 + span * (index + .5));
  return [
    ...legs(.07 / (count === 1 ? .65 : 1), .1, .12, .4, .36, .35),
    [1, .19, 1, 0, .2, 0, .65, true],
    [.97, .55, .19, 0, .725, -.405, .8, true],
    [.13, .44, .92, -.435, .49, .025, .86, true],
    [.13, .44, .92, .435, .49, .025, .86, true],
    ...cushions.flatMap<Part>(x => [
      [span * .96, .16, .71, x, .355, .11, 1.04, true],
      [span * .94, .37, .165, x, .65, -.24, 1.12, true],
    ]),
  ];
}

function chairParts(type: Furniture['chairType']): Part[] {
  if (type === 'armchair') return [
    ...legs(.065, .08, .18, .37, .36, .54),
    [.90, .20, .91, 0, .30, 0, .78, true],
    [.77, .16, .69, 0, .43, .08, 1.08, true],
    [.85, .58, .23, 0, .71, -.34, 1.02, true],
    ...[-.43, .43].map<Part>(x => [.14, .37, .88, x, .51, .02, .89, true]),
  ];
  if (type === 'office') return [
    [.82, .055, .10, 0, .078, 0, .45, true],
    [.10, .055, .82, 0, .078, 0, .45, true],
    [.13, .40, .13, 0, .25, 0, .57, 'round'],
    [.86, .105, .78, 0, .47, .06, .92, true],
    [.74, .51, .145, 0, .745, -.30, .68, true],
    ...[[-.40, 0], [.40, 0], [0, -.40], [0, .40]].map<Part>(([x, z]) =>
      [.12, .09, .09, x, .05, z, .39, 'disc']),
    ...[-.42, .42].flatMap<Part>(x => [
      [.055, .22, .065, x, .55, .07, .59],
      [.13, .052, .51, x, .67, .04, .68, true],
    ]),
  ];
  if (type === 'bar' || type === 'island') {
    const seat = type === 'bar' ? .735 : .707;
    return [
      ...legs(.065, .073, seat - .04, .36, .35, .62),
      [.95, .085, .94, 0, seat - .04, 0, 1.05, true],
      [.84, 1 - seat, .105, 0, (1 + seat) / 2, -.39, .87, true],
      [.76, .035, .05, 0, .31, .35, .54],
      ...[-.36, .36].map<Part>(x => [.05, .035, .69, x, .30, 0, .59]),
    ];
  }
  return models.chair;
}

const roundTable: Part[] = [
  [1, .09, 1, 0, .955, 0, 1.07, 'round'],
  [.16, .87, .16, 0, .49, 0, .72, 'round'],
  [.67, .065, .67, 0, .033, 0, .79, 'round'],
];

function toiletParts(item: Furniture): Part[] {
  const type = item.toiletType ?? 'classic';
  const bowlY = type === 'suspended' || type === 'flush' ? .74 : .44;
  const bowl: Part[] = [
    [.94, type === 'suspended' || type === 'flush' ? .48 : .28, .68, 0, bowlY, .135, 1, 'bowl'],
    [.92, .05, .65, 0, bowlY + (type === 'suspended' || type === 'flush' ? .25 : .16), .135, 1.05, 'round'],
  ];
  switch (type) {
    case 'suspended': return [...bowl, [.76, .63, .34, 0, .555, -.32, .95, true]];
    case 'flush': return [...bowl, [.74, .55, .57, 0, .275, -.20, .92, true]];
    case 'monoblock': return [...bowl, [.89, .52, .80, 0, .26, -.09, .94, true], [.89, .55, .32, 0, .71, -.32, .98, true]];
    default: return [...bowl, [.54, .35, .50, 0, .175, .06, .91, 'round'], [.92, .45, .35, 0, .775, -.325, 1, true]];
  }
}

function basinParts(item: Furniture): Part[] {
  const type = item.basinType ?? 'pedestal';
  const tall = type === 'pedestal' || type === 'vanity';
  const basin: Part = [type === 'vanity' ? .62 : .96, tall ? .20 : type === 'suspended' ? .46 : .88,
    .88, 0, tall ? .86 : type === 'suspended' ? .73 : .46, .045, 1, 'bowl'];
  const faucet: Part = [.07, tall ? .15 : .16, .075, .14, .92, -.37, .54, 'round'];
  switch (type) {
    case 'vessel': return [basin];
    case 'classic': return [basin, [.96, .04, .15, 0, .90, -.41, .95, true]];
    case 'vanity': return [basin, faucet, [.99, .70, .96, 0, .36, -.02, .68, true],
      [.98, .036, .83, 0, .81, -.085, .87, true], [.4, .03, .04, 0, .55, .47, .46, true]];
    case 'suspended': return [basin, faucet, [.50, .52, .37, 0, .31, -.30, .92, true]];
    default: return [basin, faucet, [.34, .77, .41, 0, .385, -.04, .91, 'round']];
  }
}

type FridgeLeaf = [x: number, y: number, w: number, h: number, freezer?: boolean, drawer?: boolean];

function fridgePanels(item: Furniture): FridgeLeaf[] {
  switch (item.fridgeType) {
    case 'bottom': return [[0, .67, .98, .64], [0, .17, .98, .33, true]];
    case 'sideBySide': return [[-.25, .51, .48, .96, true], [.25, .51, .48, .96]];
    case 'multi': return [[-.25, .69, .48, .60], [.25, .69, .48, .60], [0, .29, .98, .18, true, true], [0, .10, .98, .18, true, true]];
    case 'undercounter': return [[0, .54, .98, .90]];
    default: return [[0, .32, .98, .62], [0, .82, .98, .35, true]];
  }
}

export function addFurnitureModel(
  plan: Group, item: Furniture, model: FurnitureModel, materialFor: (color: string, glass?: boolean) => MeshStandardNodeMaterial, describe?:string[],
) {
  const angle = item.a * Math.PI / 180;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const base = new Color(item.color);
  let partNumber=0;
  // Displays are built as a chassis followed by its inset glass panel.
  const panel = model==='laptop' ? 3 : ['tv','monitor','tablet'].includes(model) ? 1 : -1;
  function build([w, h, d, x, y, z, shade, style]: Part) {
    const width = w * item.w;
    const height = h * item.h;
    const depth = d * item.d;
    if(describe){
      const n=describe.length;
      let label='Parça '+(n+1);
      if(model==='table')label=(item.tableType==='round'?['Tabla','Gövde','Taban']:
        ['Ayak 1','Ayak 2','Ayak 3','Ayak 4','Tabla','Kayıt 1','Kayıt 2'])[n]??label;
      if(model==='chair'&&item.chairType!=='office'&&n<4)label='Ayak '+(n+1);
      if(model==='cabinet'&&n>=models.cabinet.length){
        const index=n-models.cabinet.length;
        label=(index%2?'Kulp ':'Kapak ')+(1+Math.floor(index/2));
      }
      if(n===panel)label='Ekran';
      describe.push(label);
      return {mesh:new Mesh(),position:()=>{}};
    }
    const geometry = style === 'bowl'
      ? new LatheGeometry([[0, -.5], [.19, -.5], [.35, -.34], [.48, .22], [.5, .49], [.46, .5],
        [.43, .23], [.3, -.21], [.16, -.38], [0, -.38]].map(([r, y]) => new Vector2(r, y)), 36)
      : style === 'quadrant' ? new CylinderGeometry(1, 1, 1, 32, 1, false, 0, Math.PI / 2).translate(-.5, 0, -.5)
      : style === 'round' || style === 'disc'
      ? new CylinderGeometry(.5, .5, 1, 20)
      : style === true ? new RoundedBoxGeometry(width, height, depth, 2, .18 * Math.min(width, height, depth))
        : new BoxGeometry(width, height, depth);
    if (style === 'disc') geometry.rotateX(Math.PI / 2);
    if (style === 'round' || style === 'disc' || style === 'bowl' || style === 'quadrant') geometry.scale(width, height, depth);
    const material = materialFor('#' + base.clone().multiplyScalar(shade).getHexString(), style === 'glass');
    const mesh = new Mesh(geometry, material);
    mesh.userData.shade = shade;
    mesh.userData.model = model;
    mesh.userData.displayPanel = partNumber===panel;
    mesh.userData.displayCase = partNumber===panel-1;
    partNumber++;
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

  const modelParts = model === 'washer' ? [...models.washer,
    [.075, .11, .045, item.washerHinge === 'right' ? -.28 : .28, .44, .46, .53, true] satisfies Part] : model === 'chair' ? chairParts(item.chairType)
    : model === 'table' && item.tableType === 'round' ? roundTable : models[model];
  const parts = modelParts.map(build);
  if (model === 'tv') {
    if (item.tvStand !== false) display(false).forEach(build);
    else {
      build([1, 1, .23, 0, .5, 0, .72, true]);
      build([.92, .88, .05, 0, .5, .13, .35, true]);
    }
  }
  if (model === 'sofa') sofaParts(item.sofaType === 'single' ? 1 : item.sofaType === 'double' ? 2 : 3).forEach(build);
  if (model === 'toilet') toiletParts(item).forEach(build);
  if (model === 'basin') basinParts(item).forEach(build);
  if (model === 'fridge') {
    const paired = item.fridgeType === 'sideBySide' || item.fridgeType === 'multi';
    const mirror = item.fridgeHinge === 'left';
    const panels = fridgePanels(item);
    for (const [index, [x, y, width, height, freezer, drawer]] of panels.entries()) {
      const hinge = paired && x !== 0 ? (x < 0 ? 1 : -1) * (mirror ? -1 : 1) : mirror ? 1 : -1;
      const pivot = (x - hinge * width / 2) * item.w;
      const face = .40 * item.d;
      const z = .045 * item.d;
      const leaf = build([width, height, .09, x, y, .445, freezer ? .91 : 1, true]);
      const handle = drawer ? build([width * .62, .022, .06, x, y, .515, .48, true])
        : build([.035, Math.min(height * .65, .30), .06, x + hinge * (width / 2 - .075), y, .515, .48, true]);
      const apply = (amount: number) => {
        const swing = drawer ? 0 : hinge * Math.PI * .48 * amount;
        const shift = drawer ? .65 * item.d * amount : 0;
        const place = (part: typeof leaf, dx: number, dz: number) => {
          part.position(pivot + dx * Math.cos(swing) - dz * Math.sin(swing),
            face + dx * Math.sin(swing) + dz * Math.cos(swing) + shift, swing);
        };
        place(leaf, x * item.w - pivot, z);
        place(handle, (x + (drawer ? 0 : hinge * (width / 2 - .075))) * item.w - pivot, .115 * item.d);
      };
      leaf.mesh.userData.furnitureLeaf = handle.mesh.userData.furnitureLeaf = index;
      const target = Number(furnitureLeafOpen(item, index));
      leaf.mesh.userData.opening = { key: 'fridge:' + item.id + ':' + index, target, apply } satisfies OpeningMotion;
      apply(target);
    }
  }
  if (model === 'shower' && item.showerType === 'oval') {
    build([1, .045, 1, 0, .0225, 0, 1.12, 'quadrant']);
    build([.025, .92, 1, -.488, .51, 0, 1.10, 'glass']);
    build([1, .92, .025, 0, .51, -.488, 1.10, 'glass']);
    const sweep = Math.PI / 2;
    const glidesRight = item.showerSlide !== 'left';
    const point = (angle: number, radius = .978) => ({
      x: (Math.sin(angle) * radius - .5) * item.w,
      z: (Math.cos(angle) * radius - .5) * item.d,
    });
    const moving: ((value: number) => void)[] = [];
    function arc(from: number, to: number, sliding: boolean) {
      const pieces = 8;
      const span = (to - from) / pieces;
      for (let index = 0; index < pieces; index += 1) {
        const a = from + span * index;
        const b = a + span;
        const radius = sliding ? .944 : .978;
        const panel = build([1, .92, .023, 0, .51, 0, 1.12, 'glass']);
        const draw = (value: number) => {
          const angle = value * sweep * .32 * (glidesRight ? 1 : -1);
          const start = point(a + angle, radius);
          const end = point(b + angle, radius);
          panel.mesh.scale.x = (Math.hypot(end.x - start.x, end.z - start.z) + .002) / item.w;
          panel.position((start.x + end.x) / 2, (start.z + end.z) / 2, Math.atan2(end.z - start.z, end.x - start.x));
        };
        if (sliding) {
          panel.mesh.userData.furnitureLeaf = 0;
          if (!moving.length) panel.mesh.userData.opening = { key: 'shower-oval:' + item.id,
            target: Number(furnitureLeafOpen(item, 0)), apply: value => moving.forEach(place => place(value)) } satisfies OpeningMotion;
          moving.push(draw);
        }
        draw(0);
      }
    }
    for (let i = 0; i < 24; i += 1) {
      const start = point(sweep * i / 24, .96);
      const end = point(sweep * (i + 1) / 24, .96);
      for (const y of [.052, .974]) {
        const rail = build([(Math.hypot(end.x - start.x, end.z - start.z) + .002) / item.w, .023, .040, 0, y, 0, .61]);
        rail.position((start.x + end.x) / 2, (start.z + end.z) / 2, Math.atan2(end.z - start.z, end.x - start.x));
      }
    }
    arc(0, sweep * .32, false);
    arc(sweep * .68, sweep, false);
    arc(sweep * .32, sweep * .68, true);
    const handle = build([.038, .115, .04, 0, .52, 0, .54, true]);
    handle.mesh.userData.furnitureLeaf = 0;
    moving.push(value => {
      const angle = sweep * ((glidesRight ? .36 : .64) + value * .32 * (glidesRight ? 1 : -1));
      const at = point(angle);
      handle.position(at.x, at.z);
    });
    moving.forEach(draw => draw(Number(furnitureLeafOpen(item, 0))));
  }
  if (model === 'shower' && item.showerType !== 'oval') {
    build([1, .045, 1, 0, .0225, 0, 1.12, true]);
    const quarter = { front: 0, right: -1, back: 2, left: 1 }[item.showerFace ?? 'front'];
    const face = quarter * Math.PI / 2;
    const point = (u: number, v: number) => ({
      x: (u * Math.cos(face) - v * Math.sin(face)) * item.w,
      z: (u * Math.sin(face) + v * Math.cos(face)) * item.d,
    });
    const front = .48;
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
    panel(-.48, front, .48, front, true);
    const handleU = rightHinge ? -.35 : .35;
    const handlePoint = point(handleU, front + .024);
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
    washer: [{ parts: [1, 2, 5], pivot: item.washerHinge === 'right' ? .335 : -.335 }],
    dryer: [{ parts: [1, 2], pivot: -.335 }],
    microwave: [{ parts: [1], pivot: -.475 }],
    oven: [{ parts: [1, 2], pivot: .07, down: true }],
    dishwasher: [{ parts: [1, 2], pivot: .025, down: true }],
  };
  if (appliance[model] || model === 'fridge') {
    for (const x of [-.47, .47]) build([.06, 1, .88, x, .5, 0, .87]);
    for (const y of [.03, .97]) build([.88, .06, .88, 0, y, 0, .92]);
  }
  appliance[model]?.forEach(({ parts: leafParts, pivot, down }, index) => {
    const target = Number(furnitureLeafOpen(item, index));
    const apply = (value: number) => {
      const swing = Math.PI * .48 * value * (!down && pivot > 0 ? -1 : 1);
      for (const partIndex of leafParts) {
        const [, , , x, y, z] = modelParts[partIndex];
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
      handle.mesh.userData.handle = true;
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

export function describeFurniture(item:Furniture,model:FurnitureModel){
  const labels:string[]=[];
  const group=new Group();
  addFurnitureModel(group,item,model,()=>{throw Error('Parça listesi oluşturulamadı.');},labels);
  return labels;
}
