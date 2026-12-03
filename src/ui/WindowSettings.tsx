import { useState } from 'react';
import type { WindowOpening } from '../project/schema';
import { maxWindowDivisions, windowLayout, windowPanes, type WindowLayout, type WindowPane } from '../project/windowLayout';

export function readWindowGrid(data: FormData): WindowLayout {
  const values = (key: string) => Array.from({ length: Number(data.get(key)) },
    (_, index) => Number(data.get(key + '-' + index)));
  return { rows: values('rows'), columns: values('columns') };
}

export function readWindowPanes(data: FormData): WindowPane[] {
  const panes: WindowPane[] = [];
  for (let row = 0; row < Number(data.get('rows')); row += 1) {
    for (let column = 0; column < Number(data.get('columns')); column += 1) {
      const side = data.get('pane-' + row + '-' + column);
      if (side === 'left' || side === 'right') panes.push({ row, column, side });
    }
  }
  return panes;
}

export function WindowSettings({ window }: { window: WindowOpening }) {
  const initial = windowLayout(window);
  const panes = windowPanes(window);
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
      {Array.from({ length: rows }, (_, row) => Array.from({ length: columns }, (_, column) => {
        const key = 'pane-' + row + '-' + column;
        const label = 'Kanat ' + (row + 1) + '.' + (column + 1);
        return <label className="property-row" key={key}><span>{label}</span>
          <select name={key} aria-label={label} defaultValue={panes.find(pane => pane.row === row && pane.column === column)?.side
            ?? (!window.panes && column === 0 ? 'left' : 'fixed')}>
            <option value="fixed">Sabit</option><option value="left">Soldan</option><option value="right">Sağdan</option>
          </select></label>;
      }))}
    </>
  );
}
