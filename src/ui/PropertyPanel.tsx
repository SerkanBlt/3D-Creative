import { errorText } from './messages';
import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { formatLength, formatMeasurement } from '../project/precision';
import { useLiveProperties } from './liveProperties';
import { Icon, IconButton, type IconName } from './IconButton';

export const propertyLabels: Record<string, string> = {
  x: 'X konumu (m)', y: 'Y konumu (m)', z: 'Z konumu (m)',
  w: 'Genişlik (m)', d: 'Derinlik (m)', h: 'Yükseklik (m)', a: 'Dönüş (°)',
  len: 'Kapı kanadı (m)', closed: 'Kapalı açı (°)', open: 'Açık açı (°)',
  width: 'Pencere açıklığı (m)', offset: 'Duvar boyunca mesafe (m)',
  sill: 'Denizlik yüksekliği (m)', height: 'Pencere yüksekliği (m)', isOpen: 'Kapı açık', windowOpen: 'Pencere açık',
};
const transformFields = new Set(['x', 'y', 'z', 'a', 'closed', 'open', 'offset', 'isOpen', 'windowOpen']);
export const angles = new Set(['a', 'closed', 'open']);
const toggles = new Set(['isOpen', 'windowOpen']);
export interface MotionSlots {
  transform: HTMLDivElement;
  dimensions: HTMLDivElement;
  animation: HTMLDivElement;
  clock: HTMLSpanElement;
}
export const MotionPanelContext = createContext<((slots: MotionSlots|null)=>void)|null>(null);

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
  locked: boolean;
  rename: (name: string) => void;
  itemActions: ReactNode;
  icon: IconName;
  values: Record<string, number | undefined>;
  material: ReactNode;
  modelSettings?: ReactNode;
  opening?: { isOpen: boolean; label: string; toggle: () => void };
  apply: (fields: Record<string, number>, data: FormData, field: string) => void;
  remove: () => void;
  removeLabel: string;
}

export function PropertyPanel({ title, locked, rename, itemActions, icon, values, material, modelSettings, opening, apply, remove, removeLabel }: Props) {
  const [error, setError] = useState('');
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const nameButton = useRef<HTMLButtonElement>(null);
  const fields = Object.entries(values);
  const register = useContext(MotionPanelContext);
  const transform = useRef<HTMLDivElement>(null);
  const dimensions = useRef<HTMLDivElement>(null);
  const animation = useRef<HTMLDivElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  useLayoutEffect(()=>{
    if (!register) return;
    register({transform:transform.current!, dimensions:dimensions.current!, animation:animation.current!, clock:clock.current!});
    return ()=>register(null);
  },[register]);

  function finishName(value?: string, restoreFocus = false) {
    setNameDraft(null);
    if (value?.trim() && value.trim() !== title) rename(value);
    if (restoreFocus) requestAnimationFrame(() => nameButton.current?.focus());
  }

  function save(form: HTMLFormElement, field: string) {
    // checkValidity would show a message for another field while this one is edited.
    if (form.matches(':invalid')) return;
    const data = new FormData(form);
    try {
      apply(Object.fromEntries(fields.map(([key]) => [
        key, toggles.has(key) ? Number(data.has(key)) : Number(data.get(key)),
      ])), data, field);
      setError('');
    } catch (cause) {
      setError(errorText(cause, 'Öğe güncellenemedi.'));
    }
  }

  const form = useLiveProperties(save, locked);
  const shown = (key: string, value: number | undefined) => (angles.has(key) ? formatMeasurement : formatLength)(value);
  const row = ([key, value]: [string, number | undefined]) => (
    register && ['x','y','z','w','d','h','a','len','width','height','sill'].includes(key)
      ? <input key={key} type="hidden" name={key} value={value ?? ''} /> :
    <label className="property-row" key={key}>
      <span>{propertyLabels[key]}</span>
      {toggles.has(key)
        ? <input type="checkbox" name={key} defaultChecked={value === 1} />
        : <input type="number" name={key} step="any" required defaultValue={shown(key, value)} data-saved-value={shown(key, value)} />}
    </label>
  );

  return (
    <form className="properties" {...form}>
      <div className="property-heading">
        <Icon name={icon} />
        <h3 className="property-name">{locked ? title : nameDraft === null ? (
          <button type="button" ref={nameButton} className="property-name-label" aria-label={title + ' · Adı düzenle'} title="Öğe adını düzenle"
            onClick={() => setNameDraft(title)}>{title}</button>
        ) : (
          <input type="text" aria-label="Öğe adı" value={nameDraft} autoFocus onFocus={event => event.currentTarget.select()}
            onChange={event => setNameDraft(event.currentTarget.value)} onBlur={event => finishName(event.currentTarget.value)}
            onKeyDown={event => {
              if (event.nativeEvent.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return;
              event.preventDefault();
              finishName(event.key === 'Enter' ? event.currentTarget.value : undefined, true);
            }} />
        )}</h3>
        <div className="actions" role="group" aria-label="Öğe görünürlüğü ve kilidi">
          {opening && <IconButton icon={opening.isOpen ? 'close' : 'play'} label={opening.label} disabled={locked} onClick={opening.toggle} />}
          {itemActions}
          <IconButton icon="trash" label={removeLabel} className="delete-button" disabled={locked} onClick={remove} />
        </div>
      </div>
      <fieldset className="property-fields" disabled={locked}>
        <PropertyGroup icon="transform" title="Dönüşüm">
          <div ref={transform} />
          {fields.filter(([key]) => transformFields.has(key)).map(row)}
        </PropertyGroup>
        <PropertyGroup icon="dimensions" title="Boyutlar">
          <div ref={dimensions} />
          {fields.filter(([key]) => !transformFields.has(key)).map(row)}
        </PropertyGroup>
        {register && <details open className="property-group motion-sidebar">
          <summary><Icon name="chevron" /><Icon name="animation" />Animasyon <span ref={clock} /></summary>
          <div className="property-rows" ref={animation} />
        </details>}
        {modelSettings && <PropertyGroup icon="cube" title="Model ayarları">{modelSettings}</PropertyGroup>}
        <PropertyGroup icon="material" title="Malzeme">{material}</PropertyGroup>
      </fieldset>
      {error && <p className="message" role="alert">{error}</p>}
    </form>
  );
}
