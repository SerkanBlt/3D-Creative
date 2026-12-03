import { BoxGeometry, Color, Mesh, type Group, type MeshStandardMaterial } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { FurnitureModel } from '../project/furnitureCatalog';
import type { Furniture } from '../project/schema';

// Sizes and centers are relative to the piece's overall width, height and depth.
type Part = [width: number, height: number, depth: number, x: number, y: number, z: number, shade: number, rounded?: boolean];

function legs(width: number, depth: number, height: number, x: number, z: number, shade: number): Part[] {
  return [-x, x].flatMap(side => [-z, z].map<Part>(end =>
    [width, height, depth, side, height / 2, end, shade]));
}

const models: Record<FurnitureModel, Part[]> = {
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
    [.415, .095, .19, -.224, .573, -.247, 1.28, true],
    [.415, .095, .19, .224, .573, -.247, 1.28, true],
  ],
  cabinet: [
    [.92, .045, .89, 0, .0225, 0, .58],
    [1, .955, .92, 0, .5225, -.04, .77, true],
    [.475, .918, .078, -.245, .523, .459, 1.05, true],
    [.475, .918, .078, .245, .523, .459, 1.05, true],
    [.032, .096, .027, -.075, .53, .4865, .51, true],
    [.032, .096, .027, .075, .53, .4865, .51, true],
  ],
};

export function addFurnitureModel(
  plan: Group, item: Furniture, model: FurnitureModel, materialFor: (color: string) => MeshStandardMaterial,
) {
  const angle = item.a * Math.PI / 180;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const base = new Color(item.color);
  for (const [w, h, d, x, y, z, shade, rounded] of models[model]) {
    const width = w * item.w;
    const height = h * item.h;
    const depth = d * item.d;
    const geometry = rounded
      ? new RoundedBoxGeometry(width, height, depth, 2, .18 * Math.min(width, height, depth))
      : new BoxGeometry(width, height, depth);
    const material = materialFor('#' + base.clone().multiplyScalar(shade).getHexString());
    const mesh = new Mesh(geometry, material);
    const localX = x * item.w;
    const localZ = z * item.d;
    mesh.position.set(
      item.x + localX * cosine - localZ * sine,
      item.z + y * item.h,
      item.y + localX * sine + localZ * cosine,
    );
    mesh.rotation.y = -angle;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.selection = item.id;
    plan.add(mesh);
  }
}
