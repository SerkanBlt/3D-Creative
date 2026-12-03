import { useState } from 'react';
import type { WindowOpening } from '../project/schema';
import { maxWindowDivisions, windowLayout, type WindowLayout } from '../project/windowLayout';

export function readWindowGrid(data: FormData): WindowLayout {
  const values = (key: string) => Array.from({ length: Number(data.get(key)) },
    (_, index) => Number(data.get(key + '-' + index)));
  return { rows: values('rows'), columns: values('columns') };
}

export function WindowSettings({ window }: { window: WindowOpening }) {
  const initial = windowLayout(window);
  const [rows, setRows] = useState(initial.rows.length);
  const [columns, setColumns] = useState(initial.columns.length);
  const counts = Array.from({ length: maxWindowDivisions }, (_, index) => index + 1);
  const division = (key: 'rows' | 'columns', title: string, count: number, setCount: (n: number) => void) => (
    <>
      <label className="property-row"><span>{title} sayısı</span>
        <select aria-label={title + ' sayısı'} name={key} value={count} onChange={event => setCount(Number(event.target.value))}>
          {counts.map(value => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
      {Array.from({ length: count }, (_, index) => (
        <label className="property-row" key={key + '-' + index}><span>{title} {index + 1} oranı</span>
          <input type="number" name={key + '-' + index} min=".01" max="1000" step="any" required
            defaultValue={initial[key][index] ?? 1} />
        </label>
      ))}
    </>
  );
  return (
    <>
      <label className="property-row"><span>Açılma biçimi</span>
        <select aria-label="Açılma biçimi" name="motion" defaultValue={window.motion === 'hinged' ? 'hinged' : 'sliding'}>
          <option value="sliding">Sürgülü</option><option value="hinged">Menteşeli</option>
        </select>
      </label>
      {division('rows', 'Satır', rows, setRows)}
      {division('columns', 'Sütun', columns, setColumns)}
    </>
  );
}
