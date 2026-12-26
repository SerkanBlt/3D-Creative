import { askConfirm } from './messages';
import {catalogNames,removeModel} from '../project/studioCatalog';
import {IconButton} from './IconButton';
import { useEffect,useState } from 'react';
import { PanelSearch, emptyFilter, searchText } from './PanelSearch';
import { furnitureCatalog, isFurnitureModel, type FurnitureModel } from '../project/furnitureCatalog';
import { Icon, type IconName } from './IconButton';

const groups: { title: string; icon: IconName; models: FurnitureModel[] }[] = [
  { title: 'Mobilya kataloğu', icon: 'furniture', models: ['sofa', 'table', 'chair', 'bed', 'cabinet', 'shelf'] },
  { title: 'Beyaz eşya ve elektronik', icon: 'fridge',
    models: ['fridge', 'washer', 'dryer', 'oven', 'microwave', 'dishwasher', 'coffee', 'tv', 'monitor', 'laptop', 'tablet'] },
  { title: 'Banyo kataloğu', icon: 'tub', models: ['toilet', 'basin', 'shower', 'tray', 'tub'] },
];
export const catalogDragType = 'application/x-daire-model';

export function furnitureIcon(model?: string, shape?: string): IconName {
  if (isFurnitureModel(model)) return model === 'sofa' ? 'furniture' : model;
  return shape === 'cylinder' ? 'cylinder' : 'cube';
}

const shapes = [['box', 'Kutu'], ['cylinder', 'Silindir']] as const;
type Shape = typeof shapes[number][0];

export function FurnitureCatalog({ active,revision,useModel,full, addWithKeyboard, addShape }: {
  active:boolean;revision:number;useModel:(name:string,edit:boolean)=>Promise<void>;
  full: boolean;
  addWithKeyboard: (model: FurnitureModel) => void;
  addShape: (shape: Shape) => void;
}) {
  const [filter, setFilter] = useState(emptyFilter);
  const [names,list]=useState<string[]>([]),[error,warn]=useState('');
  useEffect(()=>{
    if(!active)return;
    let live=true;
    catalogNames().then(rows=>{if(live)list(rows);}).catch(()=>{if(live)warn('Yerel katalog açılamadı.');});
    return ()=>{live=false;};
  },[active,revision]);
  const query = searchText(filter.query);
  const filtering = !!(query || filter.category);
  const matches = (name: string) => searchText(name).includes(query);
  const custom=filter.category&&filter.category!=='studio'?[]:names.filter(matches);
  const visibleShapes = filter.category && filter.category !== 'shapes' ? []
    : shapes.filter(([, title]) => matches('Şekiller') || matches(title));
  const visibleGroups = groups.filter(group => !filter.category || filter.category === group.title)
    .map(group => ({ ...group, models: group.models.filter(model => matches(group.title) || matches(furnitureCatalog[model].label)) }))
    .filter(group => group.models.length);
  return (
    <>
      <PanelSearch filter={filter} onChange={setFilter} label="Katalogda ara"
        categories={[[ 'studio','Malzemelerim' ],[ 'shapes', 'Şekiller' ], ...groups.map(group => [group.title, group.title] as const)]} />
      {error&&<p role="alert">{error}</p>}
      {custom.length>0&&<details className="catalog" open>
        <summary><Icon name="studio"/><span>Malzemelerim</span><Icon name="chevron"/></summary>
        {custom.map(name=><div className="catalog-models studio-model-row" key={name}>
          <button title={name+' ekle'} disabled={full}
            onClick={()=>useModel(name,false).catch(()=>warn('Malzeme yüklenemedi.'))}><span className="item-title">{name}</span></button>
          <IconButton icon="studio" label={name+' düzenle'} onClick={()=>useModel(name,true).catch(()=>warn('Malzeme açılamadı.'))}/>
          <IconButton icon="trash" label={name+' sil'} onClick={async()=>{
            if(!await askConfirm(name+' katalogdan silinsin mi?','Sil'))return;
            try{await removeModel(name);list(names.filter(n=>n!==name));}catch{warn('Malzeme silinemedi.');}
          }}/>
        </div>)}
      </details>}
      {visibleShapes.length > 0 && <details className="catalog" key={'shapes-' + filtering} open={filtering || undefined}>
        <summary><Icon name="cube" /><span>Şekiller</span><Icon name="chevron" /></summary>
        <div className="catalog-models shape-models">
          {visibleShapes.map(([shape, label]) => (
            <button key={shape} type="button" disabled={full} aria-label={label + ' ekle'} title={label + ' ekle'}
              onClick={() => addShape(shape)}>
              <Icon name={furnitureIcon(undefined, shape)} /><span className="item-title" title={label}>{label}</span>
            </button>
          ))}
        </div>
      </details>}
      {visibleGroups.map(group => (
        <details className="catalog" key={group.title + filtering} open={filtering || undefined}>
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
                  <Icon name={furnitureIcon(model)} /><span className="item-title" title={item.label}>{item.label}</span>
                </button>
              );
            })}
          </div>
        </details>
      ))}
      {!visibleShapes.length && !visibleGroups.length && !custom.length && <p>Katalogda eşleşme yok.</p>}
    </>
  );
}
