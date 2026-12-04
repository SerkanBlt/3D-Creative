import { furnitureCatalog, type FurnitureModel } from '../project/furnitureCatalog';
import { Icon, type IconName } from './IconButton';

const groups: { title: string; icon: IconName; models: FurnitureModel[] }[] = [
  { title: 'Mobilya kataloğu', icon: 'furniture', models: ['sofa', 'table', 'chair', 'bed', 'cabinet', 'shelf'] },
  { title: 'Beyaz eşya ve elektronik', icon: 'fridge',
    models: ['fridge', 'washer', 'dryer', 'oven', 'microwave', 'dishwasher', 'coffee', 'tv', 'monitor', 'laptop', 'tablet'] },
  { title: 'Banyo kataloğu', icon: 'tub', models: ['toilet', 'basin', 'shower', 'tray', 'tub'] },
];
export const catalogDragType = 'application/x-daire-model';

export function FurnitureCatalog({ full, addWithKeyboard }: { full: boolean; addWithKeyboard: (model: FurnitureModel) => void }) {
  return (
    <>
      {groups.map(group => (
        <details className="catalog" key={group.title}>
          <summary><Icon name={group.icon} /><span>{group.title}</span><Icon name="chevron" /></summary>
          <div className="catalog-models">
            {group.models.map(model => {
              const item = furnitureCatalog[model];
              return (
                <button key={model} type="button" disabled={full} aria-label={item.label + ' ekle'}
                  title={`${item.label} · ${item.w} × ${item.d} × ${item.h} m · Sahneye sürükleyin`} draggable={!full}
                  onDragStart={event => {
                    event.dataTransfer.setData(catalogDragType, model);
                    event.dataTransfer.effectAllowed = 'copy';
                  }} onKeyDown={event => {
                    if (event.key !== 'Enter' && event.key !== ' ') return;
                    event.preventDefault();
                    if (!event.repeat) addWithKeyboard(model);
                  }}>
                  <Icon name={model === 'sofa' ? 'furniture' : model} /><span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </details>
      ))}
    </>
  );
}
