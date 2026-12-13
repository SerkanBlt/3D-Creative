import { useRef, useState, type ChangeEvent } from 'react';
import { parseFlight } from '../project/flight';
import type { FlightControls, FlightState } from '../scene/FlightControls';
import { IconButton } from './IconButton';

function timeLabel(milliseconds: number) {
  const seconds = Math.floor(milliseconds / 1000);
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
}

export function FlightTimeline({ controls, state }: { controls: FlightControls; state: FlightState }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const recording = state.status === 'recording';
  const playing = state.status === 'playing';
  const auto = state.status === 'auto';

  async function load(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    try {
      if (file.size > 8 * 1024 * 1024) throw new Error('Uçuş kaydı en fazla 8 MB olabilir.');
      controls.load(parseFlight(await file.text()));
      setError('');
    } catch {
      setError('Uçuş kaydı açılamadı. Geçerli bir V7 uçuş JSON dosyası seçin.');
    }
  }

  function download() {
    const route = controls.recording();
    if (!route) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(route)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'daire-ucus.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  return (
    <section className="flight-timeline" aria-label="Uçuş zaman çizelgesi">
      <div className="flight-controls">
        <input ref={fileInput} type="file" accept=".json,application/json" aria-label="Uçuş kayıt dosyası" hidden onChange={load} />
        <div className="actions">
          <IconButton icon={recording ? 'stop' : 'record'} label={recording ? 'Kaydı durdur' : 'Kaydı başlat'}
            disabled={auto} className={recording ? 'recording' : ''} onClick={() => recording ? controls.stopRecording() : controls.record()} />
          <IconButton icon={playing ? 'pause' : 'play'} label={playing ? 'Duraklat' : 'Oynat'}
            disabled={auto || recording || !state.duration} onClick={() => playing ? controls.pause() : controls.play()} />
          <IconButton icon="folder" label="Uçuş kaydını aç" disabled={auto || recording} onClick={() => fileInput.current?.click()} />
          <IconButton icon="download" label="Uçuş kaydını indir" disabled={auto || recording || !state.duration} onClick={download} />
        </div>
        <span className="flight-time">{timeLabel(state.time)} / {timeLabel(state.duration)}</span>
      </div>
      <input aria-label="Uçuş zaman çizelgesi" type="range" min={0} max={Math.max(1, state.duration)} step={1}
        value={Math.min(state.time, state.duration)} disabled={auto || recording || !state.duration}
        onChange={event => controls.seek(event.target.valueAsNumber)} />
      <p className="flight-keys">{auto ? 'Otomatik uçuş · Esc ile durdur' : '↑ ↓ ileri/geri · ← → dön · W/S bak · A/D yana · Q/E kot · Çift tık aç/kapat · Esc çık'}</p>
      {error && <p className="message" role="alert">{error}</p>}
    </section>
  );
}
