import { useState, type FormEvent } from 'react';
import { architectureFields, architectureTitle, type ArchitectureSelection } from '../project/architecture';
import type { Project } from '../project/schema';

const labels: Record<string, string> = {
  x: 'X konumu (m)', y: 'Y konumu (m)', z: 'Z konumu (m)',
  w: 'Genişlik (m)', d: 'Derinlik (m)', h: 'Yükseklik (m)',
  len: 'Kapı kanadı (m)', closed: 'Kapalı açı (°)', open: 'Açık açı (°)',
  width: 'Pencere açıklığı (m)', offset: 'Duvar boyunca mesafe (m)',
  sill: 'Denizlik yüksekliği (m)', height: 'Pencere yüksekliği (m)',
};

interface Props {
  project: Project;
  selection: ArchitectureSelection;
  snap: boolean;
  setSnap: (value: boolean) => void;
  apply: (fields: Record<string, number>) => void;
  remove: () => void;
}

export function ArchitectureProperties({ project, selection, snap, setSnap, apply, remove }: Props) {
  const [error, setError] = useState('');
  const fields = Object.entries(architectureFields(project, selection));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      apply(Object.fromEntries(fields.map(([key]) => [
        key, key === 'isOpen' ? Number(data.has(key)) : Number(data.get(key)),
      ])));
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Öğe güncellenemedi.');
    }
  }

  return (
    <form className="properties" onSubmit={submit}>
      <h3>{architectureTitle(project, selection)}</h3>
      <div className="fields">
        {fields.map(([key, value]) => key === 'isOpen'
          ? <label className="snap" key={key}><input type="checkbox" name={key} defaultChecked={value === 1} /> Kapı açık</label>
          : <label key={key}>{labels[key]}<input type="number" name={key} step="any" required defaultValue={value} /></label>)}
      </div>
      <label className="snap"><input type="checkbox" checked={snap} onChange={event => setSnap(event.target.checked)} /> 5 cm konum ızgarası</label>
      {error && <p className="message" role="alert">{error}</p>}
      <div className="actions">
        <button type="submit" className="primary">Uygula</button>
        <button type="button" onClick={remove}>Öğeyi sil</button>
      </div>
    </form>
  );
}
