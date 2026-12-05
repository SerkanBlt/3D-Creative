import { useEffect, useRef, useState } from 'react';
import { Icon } from '../IconButton';
import { previewImage, previewTarget, tourSteps } from './steps';
import './tour.css';

export const tourPreferenceKey = 'daire-planner-welcome-tour-v1';

export function shouldShowTour() {
  try { return localStorage.getItem(tourPreferenceKey) !== 'dismissed'; }
  catch { return true; }
}

export function WelcomeTour({ close }: { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const [remember, setRemember] = useState(false);
  const step = tourSteps[index];
  const last = index === tourSteps.length - 1;

  useEffect(() => {
    const panel = dialog.current;
    panel?.showModal();
    return () => panel?.close();
  }, []);

  function finish(completed = false) {
    if (remember || completed) {
      try { localStorage.setItem(tourPreferenceKey, 'dismissed'); }
      catch { /* Use the current session when storage is unavailable. */ }
    }
    close();
  }

  const target = step.target ? previewTarget(step.target) : undefined;
  const progress = (index + 1) / tourSteps.length;

  return (
    <dialog ref={dialog} className="welcome-tour" aria-labelledby="tour-title"
      onCancel={event => { event.preventDefault(); finish(); }}>
      <div className="tour-body">
        <div className="tour-preview">
          <img src={previewImage(step.preview)} alt="3D Daire Planlayıcı uygulamasının örnek sahnesi" />
          {target && <div className="tour-highlight" aria-hidden="true" style={{
            left: target[0] + '%', top: target[1] + '%',
            width: target[2] + '%', height: target[3] + '%',
          }} />}
        </div>
        <section className="tour-card">
          <div className="tour-progress" role="progressbar" aria-label="Tanıtım ilerlemesi"
            aria-valuemin={1} aria-valuemax={tourSteps.length} aria-valuenow={index + 1}>
            <span style={{ width: progress * 100 + '%' }} />
          </div>
          <p className="tour-step-count">Tanıtım <span>{index + 1} / {tourSteps.length}</span></p>
          <div className="tour-step" key={index} aria-live="polite">
            <span className="tour-icon"><Icon name={step.icon} /></span>
            <h2 id="tour-title">{step.title}</h2>
            <p>{step.detail}</p>
          </div>
        </section>
      </div>
      <footer className="tour-footer">
        <label><input type="checkbox" checked={remember} onChange={event => setRemember(event.target.checked)} /> Bir daha gösterme</label>
        <div className="tour-actions">
          <button type="button" onClick={() => finish()}>Atla</button>
          <button type="button" disabled={index === 0} onClick={() => setIndex(index - 1)}>Geri</button>
          <button type="button" className="primary" autoFocus onClick={() => last ? finish(true) : setIndex(index + 1)}>
            {last ? 'Sonlandır' : 'İlerle'} <Icon name={last ? 'apply' : 'chevron'} />
          </button>
        </div>
      </footer>
    </dialog>
  );
}
