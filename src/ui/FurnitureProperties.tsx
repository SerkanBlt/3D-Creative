import type { FurnitureFields } from '../project/editor';
import type { Furniture } from '../project/schema';
import { PropertyPanel } from './PropertyPanel';
import { CoveringPicker } from './CoveringPicker';
import { cabinetDoorCount, furnitureDoorCount, furnitureLeafOpen, type FurnitureOptions } from '../project/openingState';

interface Props {
  furniture: Furniture;
  apply: (fields: FurnitureFields, color: string, covering: string, options: FurnitureOptions) => void;
  toggleOpening: () => void;
  remove: () => void;
}

function parseFace(value: FormDataEntryValue | null) {
  return value === 'right' || value === 'back' || value === 'left' ? value : 'front';
}

export function FurnitureProperties({ furniture, apply, remove, toggleOpening }: Props) {
  const { x, y, z, w, d, h, a } = furniture;
  const cabinet = furniture.model === 'cabinet';
  const bed = furniture.model === 'bed';
  const shelf = furniture.model === 'shelf';
  const tv = furniture.model === 'tv';
  const shower = furniture.model === 'shower';
  const doors = furnitureDoorCount(furniture);
  const openLeaves = Array.from({ length: doors }, (_, index) => index)
    .filter(index => furnitureLeafOpen(furniture, index)).length;
  return (
    <PropertyPanel title={furniture.name} icon="furniture" values={{ x, y, z, w, d, h, a }}
      remove={remove} removeLabel="Mobilyayı sil"
      apply={(values, data) => apply({
        x: values.x, y: values.y, z: values.z, w: values.w, d: values.d, h: values.h, a: values.a,
      }, String(data.get('color')), String(data.get('covering')), {
        tvStand: tv ? data.get('tvStand') === 'stand' : undefined,
        showerType: shower && data.get('showerType') === 'curved' ? 'curved' : 'square',
        showerFace: shower ? parseFace(data.get('showerFace')) : undefined,
        showerHinge: data.get('showerHinge') === 'right' ? 'right' : 'left',
        showerSwing: data.get('showerSwing') === 'in' ? 'in' : 'out',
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
      </> : tv ? <label className="property-row"><span>TV ayağı</span>
        <select name="tvStand" defaultValue={furniture.tvStand === false ? 'wall' : 'stand'}>
          <option value="stand">Ayaklı</option><option value="wall">Ayaksız</option>
        </select>
      </label> : shower ? <>
        <label className="property-row"><span>Duşakabin tipi</span>
          <select name="showerType" defaultValue={furniture.showerType ?? 'square'}>
            <option value="square">Düz kapı yüzü</option><option value="curved">Dairesel kapı yüzü</option>
          </select>
        </label>
        <label className="property-row"><span>Kapı yüzeyi</span>
          <select name="showerFace" defaultValue={furniture.showerFace ?? 'front'}>
            <option value="front">Ön</option><option value="right">Sağ</option>
            <option value="back">Arka</option><option value="left">Sol</option>
          </select>
        </label>
        <label className="property-row"><span>Menteşe tarafı</span>
          <select name="showerHinge" defaultValue={furniture.showerHinge ?? 'left'}>
            <option value="left">Sol</option><option value="right">Sağ</option>
          </select>
        </label>
        <label className="property-row"><span>Kapı açılma yönü</span>
          <select name="showerSwing" defaultValue={furniture.showerSwing ?? 'out'}>
            <option value="out">Dışa</option><option value="in">İçe</option>
          </select>
        </label>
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
