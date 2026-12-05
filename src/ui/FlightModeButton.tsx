import { useState } from 'react';
import { IconButton } from './IconButton';

export function FlightModeButton({ active, auto, disabled, toggle, toggleAuto }: {
  active: boolean; auto: boolean; disabled: boolean; toggle: () => void; toggleAuto: () => void;
}) {
  const [hover, setHover] = useState(false);
  const [pin, setPin] = useState(false);
  const open = !disabled && (hover || pin);
  return (
    <div className="flight-mode-control" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      onKeyDown={event => { if (event.key === 'Escape') { setPin(false); setHover(false); } }}>
      <IconButton icon="flight" data-scene-shortcut="5" aria-keyshortcuts="Control+5" label="Uçuş" aria-pressed={active} aria-expanded={open} disabled={disabled}
        onClick={() => { setPin(!active); toggle(); }} />
      {open && <div className="flight-mode-options">
        <IconButton icon={auto ? 'stop' : 'autoFlight'} label={auto ? 'Otomatik uçuşu durdur' : 'Otomatik uçuş'}
          aria-pressed={auto} onClick={() => { setPin(true); toggleAuto(); }} />
      </div>}
    </div>
  );
}
