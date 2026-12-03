import { furnitureCatalog, type FurnitureModel } from '../project/furnitureCatalog';
import { Icon, type IconName } from './IconButton';

const icons: Record<FurnitureModel, IconName> = {
  sofa: 'furniture', table: 'table', chair: 'chair', bed: 'bed', cabinet: 'cabinet',
};
const models = Object.keys(furnitureCatalog) as FurnitureModel[];

export function FurnitureCatalog({ full, add }: { full: boolean; add: (model: FurnitureModel) => void }) {
  return (
    <details className="catalog">
      <summary><Icon name="chevron" /><span>Mobilya kataloğu</span></summary>
      <div className="catalog-models">
        {models.map(model => {
          const item = furnitureCatalog[model];
          return (
            <button key={model} type="button" disabled={full} aria-label={item.label + ' ekle'}
              title={item.label + ' ekle'} onClick={() => add(model)}>
              <Icon name={icons[model]} /><span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </details>
  );
}
