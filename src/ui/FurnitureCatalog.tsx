import { furnitureCatalog, type FurnitureModel } from '../project/furnitureCatalog';
import { Icon, type IconName } from './IconButton';

const groups: { title: string; icon: IconName; models: FurnitureModel[] }[] = [
  { title: 'Mobilya kataloğu', icon: 'furniture', models: ['sofa', 'table', 'chair', 'bed', 'cabinet', 'shelf'] },
  { title: 'Beyaz eşya ve elektronik', icon: 'cube',
    models: ['fridge', 'washer', 'dryer', 'oven', 'microwave', 'dishwasher', 'coffee', 'tv', 'monitor', 'laptop', 'tablet'] },
  { title: 'Banyo kataloğu', icon: 'windows', models: ['toilet', 'basin', 'shower', 'tray', 'tub'] },
];
const icons: Partial<Record<FurnitureModel, IconName>> = {
  sofa: 'furniture', table: 'table', chair: 'chair', bed: 'bed', cabinet: 'cabinet', shelf: 'cabinet',
};

export function FurnitureCatalog({ full, add }: { full: boolean; add: (model: FurnitureModel) => void }) {
  return (
    <>
      {groups.map(group => (
        <details className="catalog" key={group.title}>
          <summary><Icon name="chevron" /><span>{group.title}</span></summary>
          <div className="catalog-models">
            {group.models.map(model => {
              const item = furnitureCatalog[model];
              return (
                <button key={model} type="button" disabled={full} aria-label={item.label + ' ekle'}
                  title={item.label + ' ekle'} onClick={() => add(model)}>
                  <Icon name={icons[model] ?? group.icon} /><span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </details>
      ))}
    </>
  );
}
