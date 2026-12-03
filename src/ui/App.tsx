import { useEffect, useReducer, useRef, useState, type ChangeEvent } from 'react';
import { newProject, parseProject, serializeProject } from '../project/project';
import { SceneManager } from '../scene/SceneManager';
import { createEditor, editFurniture, furnitureFields, updateEditor } from '../project/editor';
import { FurnitureProperties } from './FurnitureProperties';
import { FurnitureCatalog } from './FurnitureCatalog';
import { FlightTimeline } from './FlightTimeline';
import { emptyFlight } from '../scene/FlightControls';
import { ArchitectureProperties, currentMaterial } from './ArchitectureProperties';
import { Icon, IconButton } from './IconButton';
import { architectureFields, architectureKinds, architectureNames, architectureTitle, editArchitecture, sameSelection } from '../project/architecture';

export function App() {
  const [editor, dispatch] = useReducer(updateEditor, undefined, () => createEditor(newProject()));
  const { project, selected } = editor.current;
  const furniture = project.objects.find(item => item.id === selected);
  const architecture = typeof selected === 'object' ? selected : null;
  const [snap, setSnap] = useState(true);
  const [moveTool, setMoveTool] = useState(false);
  const [shadows, setShadows] = useState(true);
  const [flightState, setFlightState] = useState(emptyFlight);
  const [openRevision, setOpenRevision] = useState(0);
  const appliedRevision = useRef(-1);
  const [projectName, setProjectName] = useState('Yeni proje');
  const [mode, setMode] = useState<'plan' | 'orbit' | 'flight'>(project.view.is2D ? 'plan' : 'orbit');
  const [error, setError] = useState('');
  const [sceneError, setSceneError] = useState('');
  const viewport = useRef<HTMLDivElement>(null);
  const scene = useRef<SceneManager | null>(null);
  const openRequest = useRef(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      scene.current = new SceneManager(viewport.current!, id => dispatch({ type: 'select', id }),
        (id, delta, snapMove) => dispatch({ type: 'move', id, delta, snap: snapMove }),
        setFlightState, () => setMode('orbit'));
    } catch {
      setSceneError('3D görünümü başlatılamadı. Tarayıcıda WebGL 2 desteğini kontrol edin.');
    }
    return () => {
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);
  useEffect(() => {
    scene.current?.setProject(project, appliedRevision.current !== openRevision);
    appliedRevision.current = openRevision;
  }, [project, openRevision]);
  useEffect(() => { scene.current?.setSelection(selected); }, [project, selected]);
  useEffect(() => { scene.current?.setMode(mode); }, [mode]);
  useEffect(() => { scene.current?.setMoveTool(moveTool, snap); }, [moveTool, snap]);
  useEffect(() => { scene.current?.setShadows(shadows); }, [shadows]);

  async function openFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const request = ++openRequest.current;
    try {
      const next = parseProject(await file.text());
      if (request !== openRequest.current) return;
      dispatch({ type: 'open', project: next });
      setOpenRevision(revision => revision + 1);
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
        <h1>3D Daire Planlayıcı <small>V7.3</small></h1>
        <div className="actions">
          <input ref={input} type="file" accept=".json,application/json" aria-label="Proje dosyası" hidden onChange={openFile} />
          <IconButton icon="folder" label="JSON aç" onClick={() => input.current?.click()} />
          <IconButton icon="download" label="V7 JSON indir" className="primary" onClick={download} />
        </div>
      </header>
      {error && <p className="message" role="alert">Proje açılamadı. {error}</p>}
      <div className="content">
        <section className="stage" aria-label="Görünüm">
          <div className="toolbar" role="group" aria-label="Görünüm araçları">
            <IconButton icon="plan" label="2D Plan" aria-pressed={mode === 'plan'} onClick={() => setMode('plan')} />
            <IconButton icon="cube" label="3D Orbit" aria-pressed={mode === 'orbit'} onClick={() => setMode('orbit')} />
            <IconButton icon="flight" label="Uçuş" aria-pressed={mode === 'flight'} disabled={!!sceneError}
              onClick={() => setMode(mode === 'flight' ? 'orbit' : 'flight')} />
            <IconButton icon="frame" label="Ortala" onClick={() => scene.current?.frame()} />
            <IconButton icon="sun" label="Gölgeler" aria-pressed={shadows && mode !== 'plan'}
              disabled={mode === 'plan'} onClick={() => setShadows(!shadows)} />
            <span className="toolbar-divider" aria-hidden="true" />
            <IconButton icon="move" label="Taşı" aria-pressed={moveTool && mode !== 'flight'} disabled={mode === 'flight'} onClick={() => setMoveTool(!moveTool)} />
            <IconButton icon="undo" label="Geri al" disabled={!editor.past.length} onClick={() => dispatch({ type: 'undo' })} />
            <IconButton icon="redo" label="Yinele" disabled={!editor.future.length} onClick={() => dispatch({ type: 'redo' })} />
          </div>
          <div className="viewport" data-move-tool={moveTool && mode !== 'flight'} data-flight={mode === 'flight'} ref={viewport} />
          {mode === 'flight' && scene.current && <FlightTimeline controls={scene.current.flight} state={flightState} />}
          {moveTool && mode !== 'flight' && <p className="move-hint">Öğeyi sürükle · Ctrl ile hizalamayı geçici kapat · Esc ile iptal et</p>}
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
          <div className="furniture-list-heading">
            <h3>Mobilyalar <span>{project.objects.length}</span></h3>
            <IconButton icon="furniture" label="Mobilya ekle" disabled={project.objects.length >= 500} onClick={() => dispatch({ type: 'add' })} />
          </div>
          <FurnitureCatalog full={project.objects.length >= 500} add={model => dispatch({ type: 'add', model })} />
          <ul>{project.objects.map(object => (
            <li key={object.id}>
              <button aria-pressed={object.id === selected} onClick={() => dispatch({ type: 'select', id: object.id })}>
                <i style={{ backgroundColor: object.color }} />{object.name}
              </button>
            </li>
          ))}</ul>
          <section aria-label="Mimari öğeler">
            <div className="architecture-list-heading">
              <h3>Mimari öğeler</h3>
              <div className="actions">
              {architectureKinds.map(kind => (
                <IconButton key={kind} icon={kind} label={architectureNames[kind] + ' ekle'}
                  disabled={project[kind].length >= 500} onClick={() => dispatch({ type: 'addArchitecture', kind })} />
              ))}
              </div>
            </div>
            <ul>{architectureKinds.flatMap(kind => project[kind].map((_, index) => {
              const item = { kind, index };
              return (
                <li key={kind + ':' + index}>
                  <button aria-pressed={sameSelection(item, selected)}
                    onClick={() => dispatch({ type: 'select', id: item })}>
                    <Icon name={kind} />{architectureTitle(project, item)}
                  </button>
                </li>
              );
            }))}</ul>
          </section>
          {architecture && (
            <ArchitectureProperties
              key={JSON.stringify([architecture, architectureFields(project, architecture), currentMaterial(project, architecture)])}
              project={project} selection={architecture} snap={snap} setSnap={setSnap}
              apply={(fields, material) => dispatch({ type: 'edit', project: editArchitecture(project, architecture, fields, snap, material) })}
              remove={() => dispatch({ type: 'delete' })}
            />
          )}
          {furniture && (
            <FurnitureProperties
              key={[furniture.id, furniture.color, ...furnitureFields.map(field => furniture[field])].join('/')}
              furniture={furniture} snap={snap} setSnap={setSnap}
              apply={(fields, color) => dispatch({ type: 'edit', project: editFurniture(project, furniture.id, fields, snap, color) })}
              remove={() => dispatch({ type: 'delete' })}
            />
          )}
        </aside>
      </div>
    </main>
  );
}
