import { useState, type FormEvent, type ReactNode } from 'react';
import { Icon, IconButton, type IconName } from './IconButton';

const labels: Record<string, string> = {
  x: 'X konumu (m)', y: 'Y konumu (m)', z: 'Z konumu (m)',
  w: 'Genişlik (m)', d: 'Derinlik (m)', h: 'Yükseklik (m)', a: 'Dönüş (°)',
  len: 'Kapı kanadı (m)', closed: 'Kapalı açı (°)', open: 'Açık açı (°)',
  width: 'Pencere açıklığı (m)', offset: 'Duvar boyunca mesafe (m)',
  sill: 'Denizlik yüksekliği (m)', height: 'Pencere yüksekliği (m)', isOpen: 'Kapı açık', windowOpen: 'Pencere açık',
};
const transformFields = new Set(['x', 'y', 'z', 'a', 'closed', 'open', 'offset', 'isOpen', 'windowOpen']);
const toggles = new Set(['isOpen', 'windowOpen']);

function PropertyGroup({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) {
  return (
    <details open className="property-group">
      <summary><Icon name="chevron" /><Icon name={icon} />{title}</summary>
      <div className="property-rows">{children}</div>
    </details>
  );
}

interface Props {
  title: string;
  icon: IconName;
  values: Record<string, number | undefined>;
  material: ReactNode;
  modelSettings?: ReactNode;
  opening?: { isOpen: boolean; label: string; toggle: () => void };
  snap: boolean;
  setSnap: (value: boolean) => void;
  apply: (fields: Record<string, number>, data: FormData) => void;
  remove: () => void;
  removeLabel: string;
}

export function PropertyPanel({ title, icon, values, material, modelSettings, opening, snap, setSnap, apply, remove, removeLabel }: Props) {
  const [error, setError] = useState('');
  const fields = Object.entries(values);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      apply(Object.fromEntries(fields.map(([key]) => [
        key, toggles.has(key) ? Number(data.has(key)) : Number(data.get(key)),
      ])), data);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Öğe güncellenemedi.');
    }
  }

  const row = ([key, value]: [string, number | undefined]) => (
    <label className="property-row" key={key}>
      <span>{labels[key]}</span>
      {toggles.has(key)
        ? <input type="checkbox" name={key} defaultChecked={value === 1} />
        : <input type="number" name={key} step="any" required defaultValue={value} />}
    </label>
  );

  return (
    <form className="properties" onSubmit={submit}>
      <div className="property-heading">
        <Icon name={icon} /><h3>{title}</h3>
        <div className="actions">
          {opening && <IconButton icon={opening.isOpen ? 'close' : 'play'} label={opening.label} onClick={opening.toggle} />}
          <IconButton icon="apply" label="Uygula" type="submit" className="primary" />
          <IconButton icon="trash" label={removeLabel} className="delete-button" onClick={remove} />
        </div>
      </div>
      <PropertyGroup icon="transform" title="Dönüşüm">
        {fields.filter(([key]) => transformFields.has(key)).map(row)}
        <label className="property-row">
          <span>5 cm konum ızgarası</span>
          <input type="checkbox" checked={snap} onChange={event => setSnap(event.target.checked)} />
        </label>
      </PropertyGroup>
      <PropertyGroup icon="dimensions" title="Boyutlar">
        {fields.filter(([key]) => !transformFields.has(key)).map(row)}
      </PropertyGroup>
      {modelSettings && <PropertyGroup icon="cube" title="Model ayarları">{modelSettings}</PropertyGroup>}
      <PropertyGroup icon="material" title="Malzeme">{material}</PropertyGroup>
      {error && <p className="message" role="alert">{error}</p>}
    </form>
  );
}
