import { useState } from 'react';
import { IconButton } from './IconButton';

interface Props {
  enabled: boolean;
  disabled: boolean;
  azimuth: number;
  elevation: number;
  toggle: () => void;
  setAngles: (azimuth: number, elevation: number) => void;
}

export function SunControl({ enabled, disabled, azimuth, elevation, toggle, setAngles }: Props) {
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const expanded = !disabled && (pinned || hovered);
  return (
    <div className="sun-control" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          setPinned(false);
          setHovered(false);
        }
      }}>
      <IconButton icon="sun" label="Gölgeler" aria-pressed={enabled && !disabled} aria-expanded={expanded}
        disabled={disabled} onClick={() => { toggle(); setPinned(true); }} />
      {expanded && <div className="sun-options" role="group" aria-label="Güneş açısı">
        <label><span>Yön <output>{azimuth}°</output></span>
          <input aria-label="Güneş yönü" type="range" min={-180} max={180} value={azimuth}
            onChange={event => setAngles(event.target.valueAsNumber, elevation)} />
        </label>
        <label><span>Yükseklik <output>{elevation}°</output></span>
          <input aria-label="Güneş yüksekliği" type="range" min={10} max={85} value={elevation}
            onChange={event => setAngles(azimuth, event.target.valueAsNumber)} />
        </label>
        <div className="sun-footer">
          <label><input type="checkbox" checked={enabled} onChange={toggle} /> Gölgeleri göster</label>
          {pinned && <IconButton icon="close" label="Güneş ayarını kapat" onClick={() => { setPinned(false); setHovered(false); }} />}
        </div>
      </div>}
    </div>
  );
}
