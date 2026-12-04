import { useState } from 'react';
import { architectureKinds, architectureNames, architectureTitle, sameSelection, type ArchitectureSelection, type Selection } from '../project/architecture';
import { doorMaterials, floorMaterials, materialColor } from '../project/materials';
import { furnitureCatalog, isFurnitureModel } from '../project/furnitureCatalog';
import type { Project } from '../project/schema';
import { furnitureIcon } from './FurnitureCatalog';
import { Icon } from './IconButton';
import { PanelSearch, emptyFilter, searchText } from './PanelSearch';

function architectureColor(project: Project, { kind, index }: ArchitectureSelection) {
  switch (kind) {
    case 'walls': return project.walls[index].color ?? '#f6f3eb';
    case 'floors': return materialColor(floorMaterials, project.floors[index].surface ?? 'wood', 'wood');
    case 'windows': return project.windows[index].covering === 'tinted' ? '#648f9c' : '#b4dbe7';
    case 'doors': {
      const door = project.doors[index];
      return materialColor(doorMaterials, door.finish ?? (door.glass ? 'glass' : 'oak'), 'oak');
    }
  }
}

interface Props {
  project: Project;
  group: Selection[];
  onSelect: (id: Selection, extend: boolean) => void;
}

export function SceneContent({ project, group, onSelect }: Props) {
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
          <li key={object.id}>
            <button aria-pressed={group.includes(object.id)} onClick={event => onSelect(object.id, event.shiftKey)}>
              <span className="scene-item-icon" style={{ color: object.color }}><Icon name={furnitureIcon(object.model, object.shape)} /></span>
              <span className="item-title" title={object.name}>{object.name}</span>
            </button>
          </li>
        ))}</ul>
      </details>}
      {showArchitecture && (!filtering || architecture.length > 0) && <details className="catalog scene-group" key={'architecture-' + filtering} open>
        <summary><Icon name="walls" /><h3>Mimari öğeler</h3><Icon name="chevron" /></summary>
        <ul>{architecture.map(({ item, title }) => (
          <li key={item.kind + ':' + item.index}>
            <button aria-pressed={group.some(member => sameSelection(item, member))}
              onClick={event => onSelect(item, event.shiftKey)}>
              <span className="scene-item-icon" style={{ color: architectureColor(project, item) }}><Icon name={item.kind} /></span>
              <span className="item-title" title={title}>{title}</span>
            </button>
          </li>
        ))}</ul>
      </details>}
      {!objects.length && !architecture.length && <p>{filtering ? 'Sahnede eşleşme yok.' : 'Sahne boş.'}</p>}
    </>
  );
}
