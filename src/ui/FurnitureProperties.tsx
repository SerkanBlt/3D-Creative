import type { FurnitureFields } from '../project/editor';
import type { Furniture } from '../project/schema';
import { PropertyPanel } from './PropertyPanel';
import { CoveringPicker } from './CoveringPicker';
import { cabinetDoorCount, furnitureDoorCount, furnitureLeafOpen, type FurnitureOptions } from '../project/openingState';

interface Props {
  furniture: Furniture;
  snap: boolean;
  setSnap: (value: boolean) => void;
  apply: (fields: FurnitureFields, color: string, covering: string, options: FurnitureOptions) => void;
  toggleOpening: () => void;
  remove: () => void;
}

export function FurnitureProperties({ furniture, snap, setSnap, apply, remove, toggleOpening }: Props) {
  const { x, y, z, w, d, h, a } = furniture;
  const cabinet = furniture.model === 'cabinet';
  const bed = furniture.model === 'bed';
  const shelf = furniture.model === 'shelf';
  const doors = furnitureDoorCount(furniture);
  const openLeaves = Array.from({ length: doors }, (_, index) => index)
    .filter(index => furnitureLeafOpen(furniture, index)).length;
  return (
    <PropertyPanel title={furniture.name} icon="furniture" values={{ x, y, z, w, d, h, a }}
      snap={snap} setSnap={setSnap} remove={remove} removeLabel="Mobilyayı sil"
      apply={(values, data) => apply({
        x: values.x, y: values.y, z: values.z, w: values.w, d: values.d, h: values.h, a: values.a,
      }, String(data.get('color')), String(data.get('covering')), {
        cabinetDoors: cabinet ? Number(data.get('cabinetDoors')) : undefined,
        shelfRows: shelf ? Number(data.get('shelfRows')) : undefined,
        shelfColumns: shelf ? Number(data.get('shelfColumns')) : undefined,
        bedSize: bed ? data.get('bedSize') === 'single' ? 'single' : 'double' : undefined,
      })}
      opening={doors ? { isOpen: openLeaves > 0,
        label: (cabinet ? 'Dolap kapılarını ' : 'Kapakları ') + (openLeaves > 0 ? 'kapat' : 'aç'), toggle: toggleOpening } : undefined}
      modelSettings={cabinet ? <><label className="property-row"><span>Kapı sayısı</span>
        <select name="cabinetDoors" aria-label="Dolap kapı sayısı" defaultValue={cabinetDoorCount(furniture)}>
          {[1, 2, 3, 4].map(count => <option key={count} value={count}>{count}</option>)}
        </select>
      </label><div className="property-row"><span>Açık kapak</span><span>{openLeaves} / {cabinetDoorCount(furniture)}</span></div></> : bed ? <label className="property-row"><span>Yatak türü</span>
        <select name="bedSize" aria-label="Yatak türü" defaultValue={furniture.bedSize === 'single' ? 'single' : 'double'}>
          <option value="single">Tek kişilik</option><option value="double">Çift kişilik</option>
        </select>
      </label> : shelf ? <>
        {(['shelfRows', 'shelfColumns'] as const).map((key, index) => (
          <label className="property-row" key={key}><span>{index ? 'Raf sütun sayısı' : 'Raf satır sayısı'}</span>
            <input type="number" min="1" max="8" step="1" required name={key} defaultValue={furniture[key] ?? (index ? 2 : 3)} />
          </label>
        ))}
      </> : undefined}
      material={<>
        <CoveringPicker kind="objects" value={furniture.covering} />
        <label className="property-row"><span>Renk</span>
          <input type="color" name="color" defaultValue={furniture.color} />
        </label>
      </>}
    />
  );
}
