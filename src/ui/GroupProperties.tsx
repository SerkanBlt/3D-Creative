import { errorText } from './messages';
import { useState } from 'react';
import { architectureFields, editArchitecture, type Selection } from '../project/architecture';
import { applyCovering, coverings, type CoveringKind } from '../project/coverings';
import { editFloorAppearance } from '../project/floorAppearance';
import { editFurniture, furnitureFields, type FurnitureFields } from '../project/editor';
import { doorMaterials, floorVariantOptions } from '../project/materials';
import { basinTypes, chairTypes, fridgeTypes, sofaTypes, tableTypes, toiletTypes } from '../project/modelVariants';
import { applyDoorMotion, applyFurnitureOptions } from '../project/openingState';
import { applyWindowOptions } from '../project/windowLayout';
import type { Furniture, Project } from '../project/schema';
import { currentMaterial } from './ArchitectureProperties';
import { formatLength, formatMeasurement } from '../project/precision';
import { isItemLocked } from '../project/itemLock';
import { useLiveProperties } from './liveProperties';
import { angles, propertyLabels } from './PropertyPanel';

const coveringDefaults: Record<CoveringKind, string> = {
  objects: 'smooth', floors: 'wood', walls: 'smooth', doors: 'smooth', windows: 'clear',
};
const booleanFields = new Set(['isOpen', 'windowOpen']);
const positionFields = new Set(['x', 'y', 'z', 'offset']);
const common = <T,>(values: T[]): T | undefined => values.every(value => value === values[0]) ? values[0] : undefined;

const variants = {
  chair: ['chairType', 'Sandalye tipi', chairTypes, 'dining'],
  table: ['tableType', 'Masa tipi', tableTypes, 'square'],
  sofa: ['sofaType', 'Koltuk tipi', sofaTypes, 'triple'],
  fridge: ['fridgeType', 'Buzdolabı tipi', fridgeTypes, 'top'],
  toilet: ['toiletType', 'Klozet tipi', toiletTypes, 'classic'],
  basin: ['basinType', 'Lavabo tipi', basinTypes, 'pedestal'],
} as const;

type Option = readonly [string | number | boolean, string];
type Setting = readonly [keyof Furniture, string, readonly Option[], Option[0]];
const sides = [['left', 'Sol'], ['right', 'Sağ']] as const;
const countOptions = (count: number): Option[] => Array.from({ length: count }, (_, index) => [index + 1, String(index + 1)]);
const extraSettings: Record<string, readonly Setting[]> = {
  bed: [['bedSize', 'Yatak türü', [['single', 'Tek kişilik'], ['double', 'Çift kişilik']], 'double']],
  cabinet: [['cabinetDoors', 'Kapı sayısı', countOptions(4), 2]],
  shelf: [['shelfRows', 'Raf satır sayısı', countOptions(8), 3], ['shelfColumns', 'Raf sütun sayısı', countOptions(8), 2]],
  tv: [['tvStand', 'TV ayağı', [[true, 'Ayaklı'], [false, 'Ayaksız']], true]],
  fridge: [['fridgeHinge', 'Buzdolabı menteşe tarafı', sides, 'right']],
  washer: [['washerHinge', 'Çamaşır makinesi menteşe tarafı', sides, 'left']],
  shower: [['showerType', 'Duşakabin tipi', [['square', 'Düz kapı yüzü'], ['oval', 'Oval Tip']], 'square'],
    ['showerSlide', 'Raylı kapı yönü', sides, 'right'],
    ['showerFace', 'Kapı yüzeyi', [['front', 'Ön'], ['right', 'Sağ'], ['back', 'Arka'], ['left', 'Sol']], 'front'],
    ['showerHinge', 'Menteşe tarafı', sides, 'left'],
    ['showerSwing', 'Kapı açılma yönü', [['out', 'Dışa'], ['in', 'İçe']], 'out']],
};

function membersOf(project: Project, group: Selection[]) {
  return group.flatMap(id => {
    if (id === null) return [];
    const item = typeof id === 'number' ? project.objects.find(object => object.id === id) : project[id.kind][id.index];
    if (!item) return [];
    const kind: CoveringKind = typeof id === 'number' ? 'objects' : id.kind;
    const fields: Record<string, number | undefined> = typeof id === 'number'
      ? Object.fromEntries(furnitureFields.map(key => [key, (item as Furniture)[key]]))
      : architectureFields(project, id);
    return [{ id, kind, item, fields }];
  });
}

export function GroupProperties({ project, group, snap, apply }: {
  project: Project; group: Selection[]; snap: boolean; apply: (next: Project) => void;
}) {
  const [error, setError] = useState('');
  const editable = group.filter(id => !isItemLocked(project, id));
  const locked = editable.length === 0;
  const members = membersOf(project, locked ? group : editable);
  const keys = Object.keys(members[0]?.fields ?? {}).filter(key => members.every(member => member.fields[key] !== undefined));
  const sharedColor = members.every(({ kind }) => kind === 'objects' || kind === 'walls' || kind === 'floors');
  const sameKind = common(members.map(({ kind }) => kind));

  const sharedMaterial = sameKind === 'doors';
  const coveringOptions = Object.entries(coverings[members[0]?.kind ?? 'objects'])
    .filter(([key]) => members.every(({ kind }) => Object.hasOwn(coverings[kind], key)));
  const material = common(members.map(({ id }) => typeof id === 'number' ? undefined : currentMaterial(project, id)));
  const floorVariant = sameKind === 'floors' && material ? floorVariantOptions(material) : undefined;
  const selectedFloorVariant = common(members.map(({ item }) => 'surfaceVariant' in item ? item.surfaceVariant ?? '' : ''));
  const model = sameKind === 'objects' ? common(members.map(({ item }) => (item as Furniture).model)) : undefined;
  const variant = model && Object.hasOwn(variants, model) ? variants[model as keyof typeof variants] : undefined;
  const currentVariant = variant ? common(members.map(({ item }) => (item as Furniture)[variant[0]] ?? variant[3])) : undefined;
  const extras = model && Object.hasOwn(extraSettings, model) ? extraSettings[model] : [];
  const openingKind = sameKind === 'doors' || sameKind === 'windows' ? sameKind : undefined;
  const openingMotion = openingKind ? common(members.map(({ id }) => {
    const item = typeof id === 'object' && id !== null ? project[openingKind][id.index] : undefined;
    return item?.motion ?? (openingKind === 'doors' ? 'hinged' : 'sliding');
  })) : undefined;
  const cover = common(members.map(({ kind, item }) => kind === 'floors' && 'surface' in item
    ? item.surface ?? 'wood' : item.covering ?? coveringDefaults[kind]));
  const initialColor = common(members.map(({ item }) => 'color' in item ? item.color ?? '#f6f3eb' : undefined));
  function save(form: HTMLFormElement, field: string) {
    const data = new FormData(form);
    const chosen = (key: string) => field === key ? String(data.get(key) ?? '') || undefined : undefined;
    const changes = Object.fromEntries(keys.flatMap(key => {
      const value = chosen(key);
      const same = common(members.map(member => member.fields[key]));
      if (value === undefined || Number(value) === same) return [];
      const number = Number(value);
      return [[key, snap && positionFields.has(key) ? Math.round(number * 20) / 20 : number]];
    }));
    const options = Object.fromEntries(extras.flatMap(([key, , choices, fallback]) => {
      const value = choices.find(([value]) => String(value) === chosen(key))?.[0];
      const original = common(members.map(({ item }) => (item as Furniture)[key] ?? fallback));
      return value === undefined || value === original ? [] : [[key, value]];
    }));
    const nextColor = chosen('color'), typed = snap ? false : 'fine';
    try {
      let next = project;
      // Apply changes to supporting walls before updating their door and window positions.
      const ordered = [...members].sort((a, b) => Number(b.kind === 'walls') - Number(a.kind === 'walls'));
      for (const { id } of ordered) {
        if (typeof id === 'number') {
          const object = next.objects.find(item => item.id === id)!;
          if (Object.keys(changes).length || (nextColor && nextColor !== object.color)) {
            next = editFurniture(next, id, { ...object, ...changes } satisfies FurnitureFields, typed, nextColor);
          }
          const value = chosen('variant');
          if (variant && value && value !== currentVariant && Object.hasOwn(variant[2], value)) {
            options[variant[0]] = value;
          }
          if (Object.keys(options).length) {
            next = applyFurnitureOptions(next, id, options);
          }
        } else {
          const finish = sharedMaterial ? chosen('material') : id.kind === 'walls' && sharedColor ? nextColor : undefined;
          if (Object.keys(changes).length || (finish && finish !== currentMaterial(next, id))) {
            const fields = architectureFields(next, id);
            Object.assign(fields, changes);
            next = editArchitecture(next, id, fields as Record<string, number>, typed, finish);
          }
          if (id.kind === 'floors') {
            const variant = field === 'floorVariant' ? String(data.get(field)) : undefined;
            next = editFloorAppearance(next, id.index, { color: sharedColor ? nextColor : undefined, variant });
          }
          const motion = chosen('motion');
          if (motion && motion !== openingMotion) {
            next = openingKind === 'doors' ? applyDoorMotion(next, id, motion) : applyWindowOptions(next, id, motion);
          }
        }
        const covering = chosen('covering');
        if (covering && covering !== cover) next = applyCovering(next, id, covering);
      }
      if (next !== project) apply(next);
      setError('');
    } catch (cause) {
      setError(errorText(cause, 'Seçim güncellenemedi.'));
    }
  }

  const form = useLiveProperties(save, locked);
  return (
    <form className="properties" {...form}>
      <div className="property-heading"><h3>Ortak özellikler</h3></div>
      <fieldset className="property-fields" disabled={locked}>
        {keys.map(key => {
          const value = common(members.map(member => member.fields[key]));
          const shown = angles.has(key) ? formatMeasurement : formatLength;
          return <label className="property-row" key={key}>
            <span>{propertyLabels[key]}</span>
            {booleanFields.has(key) ? <select name={key} defaultValue={value ?? ''}>
              <option value="">Farklı değerler</option><option value="0">Kapalı</option><option value="1">Açık</option>
            </select> : <input type="number" name={key} step="any" defaultValue={shown(value)} data-saved-value={shown(value)} placeholder={value === undefined ? 'Farklı' : undefined} />}
          </label>;
        })}
        {sharedColor && <label className="property-row"><span>Renk{!initialColor ? ' · Farklı' : ''}</span>
          <input name="color" type="color" defaultValue={initialColor ?? '#808080'} />
        </label>}
        {sharedMaterial && <label className="property-row"><span>Yüzey</span>
          <select name="material" defaultValue={material ?? ''}>
            <option value="">Farklı değerler</option>
            {Object.entries(doorMaterials).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
          </select>
        </label>}
        {coveringOptions.length > 0 && <label className="property-row"><span>Kaplama</span>
          <select name="covering" defaultValue={cover ?? ''}>
            <option value="">Farklı değerler</option>
            {coveringOptions.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>}
        {variant && <label className="property-row"><span>{variant[1]}</span>
          <select name="variant" defaultValue={currentVariant ?? ''}>
            <option value="">Farklı değerler</option>
            {Object.entries(variant[2]).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>}
        {extras.map(([key, label, choices, fallback]) => <label className="property-row" key={key}>
          <span>{label}</span>
          <select name={key} defaultValue={String(common(members.map(({ item }) => (item as Furniture)[key] ?? fallback)) ?? '')}>
            <option value="">Farklı değerler</option>
            {choices.map(([value, title]) => <option key={String(value)} value={String(value)}>{title}</option>)}
          </select>
        </label>)}
        {floorVariant && <label className="property-row"><span>{floorVariant.label}</span>
          <select name="floorVariant" value={selectedFloorVariant ?? '__mixed__'} onChange={() => {}}>
            {selectedFloorVariant === undefined && <option value="__mixed__" disabled>Farklı değerler</option>}
            <option value="">Varsayılan</option>
            {Object.entries(floorVariant.options).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>}
        {openingKind && <label className="property-row"><span>Açılma biçimi</span>
          <select name="motion" defaultValue={openingMotion ?? ''}>
            <option value="">Farklı değerler</option><option value="hinged">Menteşeli</option><option value="sliding">Sürgülü</option>
          </select>
        </label>}
      </fieldset>
      {error && <p className="message" role="alert">{error}</p>}
    </form>
  );
}
