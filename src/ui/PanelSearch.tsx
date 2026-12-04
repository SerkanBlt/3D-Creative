export interface PanelFilter {
  query: string;
  category: string;
}

export const emptyFilter: PanelFilter = { query: '', category: '' };

export function searchText(value: string) {
  return value.trim().toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replaceAll('ı', 'i');
}

interface Props {
  filter: PanelFilter;
  categories: readonly (readonly [string, string])[];
  onChange: (filter: PanelFilter) => void;
  label: string;
}

export function PanelSearch({ filter, categories, onChange, label }: Props) {
  return (
    <div className="panel-search">
      <input type="search" aria-label={label} placeholder="Ara…" value={filter.query}
        onChange={event => onChange({ ...filter, query: event.target.value })} />
      <select aria-label={label + ' için kategori'} value={filter.category}
        onChange={event => onChange({ ...filter, category: event.target.value })}>
        <option value="">Tümü</option>
        {categories.map(([value, title]) => <option key={value} value={value}>{title}</option>)}
      </select>
    </div>
  );
}
