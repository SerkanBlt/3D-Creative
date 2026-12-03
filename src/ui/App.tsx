import { useEffect, useReducer, useRef, useState } from 'react';
import { newProject, serializeProject } from '../project/project';
import { SceneManager } from '../scene/SceneManager';
import { createEditor, editFurniture, furnitureFields, updateEditor } from '../project/editor';
import { FurnitureProperties } from './FurnitureProperties';
import { FurnitureCatalog } from './FurnitureCatalog';
import { FlightTimeline } from './FlightTimeline';
import { emptyFlight } from '../scene/FlightControls';
import { ArchitectureProperties, currentMaterial } from './ArchitectureProperties';
import { Icon, IconButton } from './IconButton';
import { TransformHandles } from './TransformHandles';
import { useProjectFiles } from './useProjectFiles';
import { applyCovering } from '../project/coverings';
import { architectureFields, architectureKinds, architectureNames, architectureTitle, editArchitecture, sameSelection } from '../project/architecture';

export function App() {
  const [editor, dispatch] = useReducer(updateEditor, undefined, () => createEditor(newProject()));
  const { project, selected } = editor.current;
  const furniture = project.objects.find(item => item.id === selected);
  const architecture = typeof selected === 'object' ? selected : null;
  const [snap, setSnap] = useState(true);
  const [moveTool, setMoveTool] = useState(false);
  const [transformTool, setTransformTool] = useState(false);
  const [shadows, setShadows] = useState(true);
  const [flightState, setFlightState] = useState(emptyFlight);
  const [openRevision, setOpenRevision] = useState(0);
  const appliedRevision = useRef(-1);
  const [mode, setMode] = useState<'plan' | 'orbit' | 'flight'>(project.view.is2D ? 'plan' : 'orbit');
  const [sceneError, setSceneError] = useState('');
  const viewport = useRef<HTMLDivElement>(null);
  const scene = useRef<SceneManager | null>(null);
  const files = useProjectFiles(next => {
    dispatch({ type: 'open', project: next });
    setOpenRevision(revision => revision + 1);
    setMode(next.view.is2D ? 'plan' : 'orbit');
  }, () => serializeProject({ ...project, view: { ...project.view, is2D: mode === 'plan' } }));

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
  useEffect(() => { scene.current?.setMoveTool(moveTool && !transformTool, snap); }, [moveTool, transformTool, snap]);
  useEffect(() => { scene.current?.setShadows(shadows); }, [shadows]);

  useEffect(() => {
    function shortcuts(event: KeyboardEvent) {
      if ((!event.ctrlKey && !event.metaKey) || event.altKey || event.defaultPrevented) return;
      const key = event.key.toLowerCase();
      if (key === 's') {
        event.preventDefault();
        if (!event.repeat) void files.save(event.shiftKey);
        return;
      }
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'))) return;
      if (key === 'z' || key === 'y') {
        event.preventDefault();
        dispatch({ type: key === 'y' || event.shiftKey ? 'redo' : 'undo' });
      }
    }
    window.addEventListener('keydown', shortcuts);
    return () => window.removeEventListener('keydown', shortcuts);
  }, [files.save]);

  return (
    <main className="workspace">
      <header>
        <h1>3D Daire Planlayıcı <small>V7.3</small></h1>
        <div className="actions">
          <input ref={files.input} type="file" accept=".json,application/json" aria-label="Proje dosyası" hidden
            onChange={event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              files.openInput(file);
            }} />
          <IconButton icon="folder" label="JSON aç" onClick={() => void files.choose()} />
          <IconButton icon="save" label="Kaydet" className="primary" onClick={() => void files.save(false)} />
          <IconButton icon="saveAs" label="Farklı Kaydet" onClick={() => void files.save(true)} />
          <IconButton icon="download" label="V7 JSON indir" onClick={files.exportJSON} />
        </div>
      </header>
      {files.error && <p className="message" role="alert">{files.error}</p>}
      {files.status && <p className="file-status" role="status">{files.status}</p>}
      {files.saveName !== null && (
        <dialog open className="save-dialog" aria-label="Proje dosya adı" onKeyDown={event => {
          if (event.key === 'Escape') files.setSaveName(null);
        }}>
          <form onSubmit={event => { event.preventDefault(); files.confirmName(); }}>
            <label>Dosya adı<input autoFocus required value={files.saveName}
              onChange={event => files.setSaveName(event.target.value)} /></label>
            <div className="actions">
              <button type="button" onClick={() => files.setSaveName(null)}>İptal</button>
              <button type="submit" className="primary">İndir</button>
            </div>
          </form>
        </dialog>
      )}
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
            <IconButton icon="move" label="Taşı" aria-pressed={moveTool && !transformTool && mode !== 'flight'} disabled={mode === 'flight'}
              onClick={() => { setMoveTool(transformTool || !moveTool); setTransformTool(false); }} />
            <IconButton icon="transform" label="Dönüştür" aria-pressed={transformTool && mode !== 'flight'} disabled={mode === 'flight'}
              onClick={() => { setTransformTool(!transformTool); setMoveTool(false); }} />
            <IconButton icon="undo" label="Geri al" disabled={!editor.past.length} onClick={() => dispatch({ type: 'undo' })} />
            <IconButton icon="redo" label="Yinele" disabled={!editor.future.length} onClick={() => dispatch({ type: 'redo' })} />
          </div>
          <div className="viewport" data-move-tool={moveTool && mode !== 'flight'} data-flight={mode === 'flight'} ref={viewport} />
          {transformTool && mode !== 'flight' && scene.current && selected !== null && (
            <TransformHandles scene={scene.current} project={project} selection={selected} snap={snap}
              apply={next => dispatch({ type: 'edit', project: next })} />
          )}
          {transformTool && mode !== 'flight' && <p className="move-hint">
            {selected === null ? 'Dönüştürmek için bir öğe seçin.' : 'Tutamacı sürükle veya ok tuşlarını kullan · Esc iptal et'}
          </p>}
          {mode === 'flight' && scene.current && <FlightTimeline controls={scene.current.flight} state={flightState} />}
          {moveTool && mode !== 'flight' && <p className="move-hint">Öğeyi sürükle · Ctrl ile hizalamayı geçici kapat · Esc ile iptal et</p>}
          {sceneError && <p className="message scene-error" role="alert">{sceneError}</p>}
        </section>
        <aside aria-label="Proje özeti">
          <h2>{files.name}</h2>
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
              key={JSON.stringify([architecture, architectureFields(project, architecture), currentMaterial(project, architecture), project[architecture.kind][architecture.index]?.covering])}
              project={project} selection={architecture} snap={snap} setSnap={setSnap}
              apply={(fields, material, covering) => dispatch({ type: 'edit',
                project: applyCovering(editArchitecture(project, architecture, fields, snap, material), architecture, covering) })}
              remove={() => dispatch({ type: 'delete' })}
            />
          )}
          {furniture && (
            <FurnitureProperties
              key={[furniture.id, furniture.color, furniture.covering, ...furnitureFields.map(field => furniture[field])].join('/')}
              furniture={furniture} snap={snap} setSnap={setSnap}
              apply={(fields, color, covering) => dispatch({ type: 'edit',
                project: applyCovering(editFurniture(project, furniture.id, fields, snap, color), furniture.id, covering) })}
              remove={() => dispatch({ type: 'delete' })}
            />
          )}
        </aside>
      </div>
    </main>
  );
}
