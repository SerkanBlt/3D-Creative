import { useState } from 'react';
import { architectureKinds, architectureNames, architectureTitle, sameSelection, type ArchitectureSelection, type Selection } from '../project/architecture';
import { doorMaterials, floorMaterials, materialColor } from '../project/materials';
import { furnitureCatalog, isFurnitureModel } from '../project/furnitureCatalog';
import type { Project } from '../project/schema';
import { furnitureIcon } from './FurnitureCatalog';
import { Icon, IconButton } from './IconButton';
import { PanelSearch, emptyFilter, searchText } from './PanelSearch';

function architectureColor(project: Project, { kind, index }: ArchitectureSelection) {
  switch (kind) {
    case 'walls': return project.walls[index].color ?? '#f6f3eb';
    case 'floors': return project.floors[index].color ?? materialColor(floorMaterials, project.floors[index].surface ?? 'wood', 'wood');
    case 'windows': return project.windows[index].covering === 'tinted' ? '#648f9c' : '#b4dbe7';
    case 'doors': {
      const door = project.doors[index];
      return materialColor(doorMaterials, door.finish ?? (door.glass ? 'glass' : 'oak'), 'oak');
    }
  }
}

function VisibilityButton({ name, hidden, toggle }: { name: string; hidden?: boolean; toggle: () => void }) {
  return <IconButton className="scene-item-action" icon={hidden ? 'eyeOff' : 'eye'}
    label={name + (hidden ? ' · Göster' : ' · Gizle')} onClick={toggle} />;
}

function LockButton({ name, locked, toggle }: { name: string; locked?: boolean; toggle: () => void }) {
  return <IconButton className="scene-item-action" icon={locked ? 'lock' : 'unlock'}
    label={name + (locked ? ' · Kilidi aç' : ' · Kilitle')} onClick={toggle} />;
}

interface Props {
  project: Project;
  group: Selection[];
  onToggleLock: (id: Selection) => void;
  onToggleVisibility: (id: Selection) => void;
  onSelect: (id: Selection, extend: boolean) => void;
}

export function SceneContent({ project, group, onSelect, onToggleVisibility, onToggleLock }: Props) {
  const [filter, setFilter] = useState(emptyFilter);
  const query = searchText(filter.query);
  const matches = (...terms: string[]) => terms.some(term => searchText(term).includes(query));
  const showObjects = !filter.category || filter.category === 'objects';
  const showArchitecture = filter.category !== 'objects';
  const objects = showObjects ? project.objects.filter(object => matches(object.name, 'Mobilyalar',
    isFurnitureModel(object.model) ? furnitureCatalog[object.model].label : object.shape === 'cylinder' ? 'Silindir' : 'Kutu')) : [];
  const architecture = showArchitecture ? architectureKinds
    .filter(kind => !filter.category || filter.category === 'architecture' || filter.category === kind)
    .flatMap(kind => project[kind].map((_, index) => ({ kind, index })))
    .map(item => ({ item, title: architectureTitle(project, item) }))
    .filter(({ item, title }) => matches(title, architectureNames[item.kind], 'Mimari öğeler')) : [];
  const filtering = !!(query || filter.category);

  return (
    <>
      <PanelSearch filter={filter} onChange={setFilter} label="Sahnede ara"
        categories={[[ 'objects', 'Mobilyalar' ], [ 'architecture', 'Mimari öğeler' ],
          ...architectureKinds.map(kind => [kind, architectureNames[kind]] as const)]} />
      {showObjects && (!filtering || objects.length > 0) && <details className="catalog scene-group" key={'objects-' + filtering} open>
        <summary><Icon name="furniture" /><h3>Mobilyalar <span>{objects.length}</span></h3><Icon name="chevron" /></summary>
        <ul>{objects.map(object => (
          <li key={object.id} data-hidden={!!object.hidden}>
            <button disabled={object.locked} aria-pressed={group.includes(object.id)} onClick={event => onSelect(object.id, event.shiftKey)}>
              <span className="scene-item-icon" style={{ color: object.color }}><Icon name={furnitureIcon(object.model, object.shape)} /></span>
              <span className="item-title" title={object.name}>{object.name}</span>
            </button>
            <VisibilityButton name={object.name} hidden={object.hidden} toggle={() => onToggleVisibility(object.id)} />
            <LockButton name={object.name} locked={object.locked} toggle={() => onToggleLock(object.id)} />
          </li>
        ))}</ul>
      </details>}
      {showArchitecture && (!filtering || architecture.length > 0) && <details className="catalog scene-group" key={'architecture-' + filtering} open>
        <summary><Icon name="walls" /><h3>Mimari öğeler</h3><Icon name="chevron" /></summary>
        <ul>{architecture.map(({ item, title }) => (
          <li key={item.kind + ':' + item.index} data-hidden={!!project[item.kind][item.index].hidden}>
            <button disabled={project[item.kind][item.index].locked} aria-pressed={group.some(member => sameSelection(item, member))}
              onClick={event => onSelect(item, event.shiftKey)}>
              <span className="scene-item-icon" style={{ color: architectureColor(project, item) }}><Icon name={item.kind} /></span>
              <span className="item-title" title={title}>{title}</span>
            </button>
            <VisibilityButton name={title} hidden={project[item.kind][item.index].hidden} toggle={() => onToggleVisibility(item)} />
            <LockButton name={title} locked={project[item.kind][item.index].locked} toggle={() => onToggleLock(item)} />
          </li>
        ))}</ul>
      </details>}
      {!objects.length && !architecture.length && <p>{filtering ? 'Sahnede eşleşme yok.' : 'Sahne boş.'}</p>}
    </>
  );
}
