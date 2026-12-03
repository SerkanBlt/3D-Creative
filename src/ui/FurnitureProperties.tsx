import type { FurnitureFields } from '../project/editor';
import type { Furniture } from '../project/schema';
import { PropertyPanel } from './PropertyPanel';

interface Props {
  furniture: Furniture;
  snap: boolean;
  setSnap: (value: boolean) => void;
  apply: (fields: FurnitureFields, color: string) => void;
  remove: () => void;
}

export function FurnitureProperties({ furniture, snap, setSnap, apply, remove }: Props) {
  const { x, y, z, w, d, h, a } = furniture;
  return (
    <PropertyPanel title={furniture.name} icon="furniture" values={{ x, y, z, w, d, h, a }}
      snap={snap} setSnap={setSnap} remove={remove} removeLabel="Mobilyayı sil"
      apply={(values, data) => apply({
        x: values.x, y: values.y, z: values.z, w: values.w, d: values.d, h: values.h, a: values.a,
      }, String(data.get('color')))}
      material={<label className="property-row"><span>Renk</span>
        <input type="color" name="color" defaultValue={furniture.color} />
      </label>}
    />
  );
}
