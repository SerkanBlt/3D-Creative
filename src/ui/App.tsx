import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { newProject, parseProject, serializeProject } from '../project/project';
import { SceneManager } from '../scene/SceneManager';

export function App() {
  const [project, setProject] = useState(newProject);
  const [projectName, setProjectName] = useState('Yeni proje');
  const [mode, setMode] = useState<'plan' | 'orbit'>(project.view.is2D ? 'plan' : 'orbit');
  const [error, setError] = useState('');
  const [sceneError, setSceneError] = useState('');
  const viewport = useRef<HTMLDivElement>(null);
  const scene = useRef<SceneManager | null>(null);
  const openRequest = useRef(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      scene.current = new SceneManager(viewport.current!);
    } catch {
      setSceneError('3D görünümü başlatılamadı. Tarayıcıda WebGL 2 desteğini kontrol edin.');
    }
    return () => {
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);
  useEffect(() => { scene.current?.setProject(project); }, [project]);
  useEffect(() => { scene.current?.setMode(mode); }, [mode]);

  async function openFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const request = ++openRequest.current;
    try {
      const next = parseProject(await file.text());
      if (request !== openRequest.current) return;
      setProject(next);
      setMode(next.view.is2D ? 'plan' : 'orbit');
      setProjectName(file.name.replace(/\.json$/i, ''));
      setError('');
    } catch (cause) {
      if (request === openRequest.current) {
        setError(cause instanceof Error ? cause.message : 'Dosya açılamadı.');
      }
    }
  }

  function download() {
    const contents = serializeProject({
      ...project, view: { ...project.view, is2D: mode === 'plan' },
    });
    const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = projectName.replace(/-v7$/, '') + '-v7.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  return (
    <main className="workspace">
      <header>
        <h1>3D Daire Planlayıcı <small>V7.0</small></h1>
        <div className="actions">
          <input ref={input} type="file" accept=".json,application/json" aria-label="Proje dosyası" hidden onChange={openFile} />
          <button onClick={() => input.current?.click()}>JSON aç</button>
          <button className="primary" onClick={download}>V7 JSON indir</button>
        </div>
      </header>
      {error && <p className="message" role="alert">Proje açılamadı. {error}</p>}
      <div className="content">
        <section className="stage" aria-label="Görünüm">
          <div className="toolbar">
            <button aria-pressed={mode === 'plan'} onClick={() => setMode('plan')}>2D Plan</button>
            <button aria-pressed={mode === 'orbit'} onClick={() => setMode('orbit')}>3D Orbit</button>
            <button onClick={() => scene.current?.frame()}>Ortala</button>
          </div>
          <div className="viewport" ref={viewport} />
          {sceneError && <p className="message scene-error" role="alert">{sceneError}</p>}
        </section>
        <aside aria-label="Proje özeti">
          <h2>{projectName}</h2>
          <dl>
            <div><dt>Zemin</dt><dd>{project.floors.length}</dd></div>
            <div><dt>Duvar</dt><dd>{project.walls.length}</dd></div>
            <div><dt>Pencere</dt><dd>{project.windows.length}</dd></div>
            <div><dt>Kapı</dt><dd>{project.doors.length}</dd></div>
          </dl>
          <h3>Mobilyalar <span>{project.objects.length}</span></h3>
          <ul>{project.objects.map(object => (
            <li key={object.id}><i style={{ backgroundColor: object.color }} />{object.name}</li>
          ))}</ul>
        </aside>
      </div>
    </main>
  );
}

