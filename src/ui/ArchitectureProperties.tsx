import type { ReactNode } from 'react';
import { architectureFields, architectureTitle, type ArchitectureSelection } from '../project/architecture';
import { doorMaterials, floorMaterials, floorVariantOptions, materialColor } from '../project/materials';
import type { Project } from '../project/schema';
import { PropertyPanel } from './PropertyPanel';
import { CoveringPicker } from './CoveringPicker';
import { openingIsOpen } from '../project/openingState';
import { type WindowLayout, type WindowPane } from '../project/windowLayout';
import { WindowSettings, readWindowGrid, readWindowPanes } from './WindowSettings';

export function currentMaterial(project: Project, { kind, index }: ArchitectureSelection) {
  switch (kind) {
    case 'floors': return project.floors[index]?.surface ?? 'wood';
    case 'walls': return project.walls[index]?.color ?? '#f6f3eb';
    case 'doors': {
      const door = project.doors[index];
      return door?.finish ?? (door?.glass ? 'glass' : 'oak');
    }
    case 'windows': return undefined;
  }
}

interface Props {
  project: Project;
  locked: boolean;
  rename: (name: string) => void;
  itemActions: ReactNode;
  selection: ArchitectureSelection;
  apply: (fields: Record<string, number>, material?: string, covering?: string, motion?: string, grid?: WindowLayout, side?: string, panes?: WindowPane[], floor?: { color?: string | null; variant?: string }, direction?: string) => void;
  toggleOpening: () => void;
  remove: () => void;
}

export function ArchitectureProperties({ project, selection, locked, rename, itemActions, apply, remove, toggleOpening }: Props) {
  const { kind } = selection;
  const open = openingIsOpen(project, selection);
  const openingLabel = kind === 'doors' ? 'Kapıyı ' : 'Pencereyi ';
  const motion = kind === 'doors' ? project.doors[selection.index]?.motion === 'sliding' ? 'sliding' : 'hinged' : undefined;
  const selectedMaterial = currentMaterial(project, selection);
  const floor = kind === 'floors' ? project.floors[selection.index] : undefined;
  const customFloorColor = floor?.color;
  const floorVariant = floor && floorVariantOptions(floor.surface);
  const choices = kind === 'floors' ? floorMaterials : doorMaterials;
  const material = kind === 'windows'
    ? <div className="property-row"><span>Yüzey</span><span>Cam</span></div>
    : kind === 'walls'
      ? <label className="property-row"><span>Renk</span>
        <input type="color" name="material" defaultValue={selectedMaterial} />
      </label>
      : <label className="property-row"><span>Yüzey</span>
        <select name="material" aria-label="Yüzey" defaultValue={selectedMaterial}>
          {selectedMaterial && !Object.hasOwn(choices, selectedMaterial) && (
            <option value={selectedMaterial}>{selectedMaterial}</option>
          )}
          {Object.entries(choices).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
        </select>
      </label>;

  return (
    <PropertyPanel locked={locked} rename={rename} itemActions={itemActions} title={architectureTitle(project, selection)} icon={kind}
      values={architectureFields(project, selection)} material={<>
        {kind !== 'floors' && <CoveringPicker kind={kind} value={project[kind][selection.index]?.covering} />}
        {material}
        {floorVariant && <label className="property-row"><span>{floorVariant.label}</span>
        <select name="floorVariant" value={floor?.surfaceVariant ?? ''} onChange={() => {}}>
          <option value="">Varsayılan{floor?.surface === 'tile' ? ' (Kare)' : !floor?.surface || floor.surface === 'wood' ? ' (Düz plank)' : ''}</option>
          {Object.entries(floorVariant.options).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>}
        {floor && <label className="property-row"><span>Renk</span>
          <input type="color" aria-label="Zemin rengi" name="floorColor" value={customFloorColor ?? materialColor(floorMaterials, floor.surface ?? 'wood', 'wood')}
            onChange={() => {}} />
        </label>}
        {floor && customFloorColor && <button type="button" onClick={() => apply(architectureFields(project, selection) as Record<string, number>, selectedMaterial, undefined, undefined, undefined, undefined, undefined, { color: null })}>Varsayılan yüzey rengini kullan</button>}
      </>}
      remove={remove} removeLabel="Öğeyi sil"
      opening={open === undefined ? undefined : { isOpen: open, label: openingLabel + (open ? 'kapat' : 'aç'), toggle: toggleOpening }}
      modelSettings={kind === 'windows' ? <WindowSettings window={project.windows[selection.index]} /> : motion && <><label className="property-row"><span>Açılma biçimi</span>
        <select name="motion" aria-label="Açılma biçimi" defaultValue={motion}>
          <option value="sliding">Sürgülü</option><option value="hinged">Menteşeli</option>
        </select>
      </label><label className="property-row"><span>Açılma tarafı</span>
        <select name="openingSide" aria-label="Kapı açılma tarafı"
          defaultValue={project.doors[selection.index].openingSide ?? (motion === 'sliding' ? 'right' : 'left')}>
          <option value="left">Sol</option><option value="right">Sağ</option>
        </select>
      </label>{motion==='hinged'&&<label className="property-row"><span>Açılma yönü</span>
        <select name="openingDirection" defaultValue={project.doors[selection.index].openingDirection??'in'}>
          <option value="out">Dışa</option><option value="in">İçeri</option>
        </select>
      </label>}</>}
      apply={(fields, data, field) => {
        const value = data.get('material');
        const covering = data.get('covering');
        const nextMotion = data.get('motion');
        const side = data.get('openingSide');
        apply(fields, typeof value === 'string' ? value : undefined, typeof covering === 'string' ? covering : undefined,
          typeof nextMotion === 'string' ? nextMotion : undefined, kind === 'windows' ? readWindowGrid(data) : undefined, typeof side === 'string' ? side : undefined,
          kind === 'windows' ? readWindowPanes(data) : undefined, floor ? { color: field === 'floorColor' ? String(data.get('floorColor')) : undefined, variant: field === 'floorVariant' ? String(data.get('floorVariant')) : undefined } : undefined, data.get('openingDirection')?.toString());
      }}
    />
  );
}
