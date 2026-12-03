import { useState, type FormEvent } from 'react';
import { furnitureFields, type FurnitureFields } from '../project/editor';
import type { Furniture } from '../project/schema';

const labels: Record<keyof FurnitureFields, string> = {
  x: 'X konumu (m)', y: 'Y konumu (m)', z: 'Z konumu (m)',
  w: 'Genişlik (m)', d: 'Derinlik (m)', h: 'Yükseklik (m)', a: 'Dönüş (°)',
};

interface Props {
  furniture: Furniture;
  snap: boolean;
  setSnap: (value: boolean) => void;
  apply: (fields: FurnitureFields) => void;
  remove: () => void;
}

export function FurnitureProperties({ furniture, snap, setSnap, apply, remove }: Props) {
  const [error, setError] = useState('');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (key: keyof FurnitureFields) => Number(data.get(key));
    try {
      apply({ x: value('x'), y: value('y'), z: value('z'),
        w: value('w'), d: value('d'), h: value('h'), a: value('a') });
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Mobilya güncellenemedi.');
    }
  }

  return (
    <form className="properties" onSubmit={submit}>
      <h3>{furniture.name}</h3>
      <div className="fields">
        {furnitureFields.map(key => (
          <label key={key}>{labels[key]}<input type="number" name={key} step="any" required defaultValue={furniture[key]} /></label>
        ))}
      </div>
      <label className="snap"><input type="checkbox" checked={snap} onChange={event => setSnap(event.target.checked)} /> 5 cm konum ızgarası</label>
      {error && <p className="message" role="alert">{error}</p>}
      <div className="actions">
        <button type="submit" className="primary">Uygula</button>
        <button type="button" onClick={remove}>Mobilyayı sil</button>
      </div>
    </form>
  );
}
