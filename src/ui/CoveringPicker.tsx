import { coverings, type CoveringKind } from '../project/coverings';

export function CoveringPicker({ kind, value }: { kind: CoveringKind; value?: string }) {
  const choices = coverings[kind];
  return (
    <label className="property-row">
      <span>Kaplama</span>
      <select name="covering" aria-label="Kaplama" defaultValue={value ?? Object.keys(choices)[0]}>
        {value && !Object.hasOwn(choices, value) && <option value={value}>{value}</option>}
        {Object.entries(choices).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
    </label>
  );
}
