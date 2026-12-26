import type { ReactNode } from 'react';
import { defaultSceneBackground, type ProjectView } from '../project/schema';

export function sceneSettings(view: ProjectView) {
  return {
    backgroundColor: view.backgroundColor ?? (view.darkScene ? '#202731' : defaultSceneBackground),
    lightColor: view.lightColor ?? '#fff1df',
    sunAzimuth: view.sunAzimuth ?? -49,
    sunElevation: view.sunElevation ?? 54,
    shadows: view.shadows ?? true,
    snap: view.snap ?? true,
    cling: view.cling ?? false,
  };
}

type Settings = ReturnType<typeof sceneSettings>;

interface Props {
  settings: Settings;
  onChange: (settings: Settings) => void;
  wallHeight?: ReactNode;
  shadowsAvailable: boolean;
}

export function SceneProperties({ settings, onChange, wallHeight, shadowsAvailable }: Props) {
  return (
    <section className="scene-properties" aria-labelledby="scene-properties-title">
      <h3 id="scene-properties-title">Sahne</h3>
      <label className="property-row">
        <span>Arka plan rengi</span>
        <input type="color" value={settings.backgroundColor}
          onChange={event => onChange({ ...settings, backgroundColor: event.target.value })} />
      </label>
      <label className="property-row">
        <span>Işık rengi</span>
        <input type="color" value={settings.lightColor}
          onChange={event => onChange({ ...settings, lightColor: event.target.value })} />
      </label>
      <label className="property-row">
        <span>Gölgeleri göster</span>
        <input type="checkbox" checked={settings.shadows} disabled={!shadowsAvailable} title={shadowsAvailable ? undefined : "3D Solid ve Realistic modlarında kullanılabilir"}
          onChange={event => onChange({ ...settings, shadows: event.target.checked })} />
      </label>
      <label className="scene-range">
        <span>Gölge yönü <output>{settings.sunAzimuth}°</output></span>
        <input type="range" aria-label="Gölge yönü" min={-180} max={180} value={settings.sunAzimuth}
          onChange={event => onChange({ ...settings, sunAzimuth: event.target.valueAsNumber })} />
      </label>
      <label className="scene-range">
        <span>Gölge yüksekliği <output>{settings.sunElevation}°</output></span>
        <input type="range" aria-label="Gölge yüksekliği" min={10} max={85} value={settings.sunElevation}
          onChange={event => onChange({ ...settings, sunElevation: event.target.valueAsNumber })} />
      </label>
      {wallHeight}
      <label className="property-row" title="Kapalıyken 1 cm, Ctrl basılıyken 1 mm hassasiyetle çalışır.">
        <span>Snap · 5 cm</span>
        <input type="checkbox" checked={settings.snap}
          onChange={event => onChange({ ...settings, snap: event.target.checked })} />
      </label>
      <label className="property-row">
        <span>Cling</span>
        <input type="checkbox" checked={settings.cling}
          onChange={event => onChange({ ...settings, cling: event.target.checked })} />
      </label>
    </section>
  );
}
