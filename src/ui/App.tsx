import { useEffect, useReducer, useRef, useState, type ChangeEvent } from 'react';
import { newProject, parseProject, serializeProject } from '../project/project';
import { SceneManager } from '../scene/SceneManager';
import { createEditor, editFurniture, furnitureFields, updateEditor } from '../project/editor';
import { FurnitureProperties } from './FurnitureProperties';
import { ArchitectureProperties } from './ArchitectureProperties';
import { architectureFields, architectureKinds, architectureNames, architectureTitle, editArchitecture, sameSelection } from '../project/architecture';

export function App() {
  const [editor, dispatch] = useReducer(updateEditor, undefined, () => createEditor(newProject()));
  const { project, selected } = editor.current;
  const furniture = project.objects.find(item => item.id === selected);
  const architecture = typeof selected === 'object' ? selected : null;
  const [snap, setSnap] = useState(true);
  const [openRevision, setOpenRevision] = useState(0);
  const appliedRevision = useRef(-1);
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
      scene.current = new SceneManager(viewport.current!, id => dispatch({ type: 'select', id }));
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
        <h1>3D Daire Planlayıcı <small>V7.1</small></h1>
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
            <button disabled={!editor.past.length} onClick={() => dispatch({ type: 'undo' })}>Geri al</button>
            <button disabled={!editor.future.length} onClick={() => dispatch({ type: 'redo' })}>Yinele</button>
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
          <div className="furniture-list-heading">
            <h3>Mobilyalar <span>{project.objects.length}</span></h3>
            <button disabled={project.objects.length >= 500} onClick={() => dispatch({ type: 'add' })}>Mobilya ekle</button>
          </div>
          <ul>{project.objects.map(object => (
            <li key={object.id}>
              <button aria-pressed={object.id === selected} onClick={() => dispatch({ type: 'select', id: object.id })}>
                <i style={{ backgroundColor: object.color }} />{object.name}
              </button>
            </li>
          ))}</ul>
          <section aria-label="Mimari öğeler">
            <h3>Mimari öğeler</h3>
            <div className="actions">
              {architectureKinds.map(kind => (
                <button key={kind} disabled={project[kind].length >= 500}
                  onClick={() => dispatch({ type: 'addArchitecture', kind })}>{architectureNames[kind]} ekle</button>
              ))}
            </div>
            <ul>{architectureKinds.flatMap(kind => project[kind].map((_, index) => {
              const item = { kind, index };
              return (
                <li key={kind + ':' + index}>
                  <button aria-pressed={sameSelection(item, selected)}
                    onClick={() => dispatch({ type: 'select', id: item })}>{architectureTitle(project, item)}</button>
                </li>
              );
            }))}</ul>
          </section>
          {architecture && (
            <ArchitectureProperties
              key={JSON.stringify([architecture, architectureFields(project, architecture)])}
              project={project} selection={architecture} snap={snap} setSnap={setSnap}
              apply={fields => dispatch({ type: 'edit', project: editArchitecture(project, architecture, fields, snap) })}
              remove={() => dispatch({ type: 'delete' })}
            />
          )}
          {furniture && (
            <FurnitureProperties
              key={[furniture.id, ...furnitureFields.map(field => furniture[field])].join('/')}
              furniture={furniture} snap={snap} setSnap={setSnap}
              apply={fields => dispatch({ type: 'edit', project: editFurniture(project, furniture.id, fields, snap) })}
              remove={() => dispatch({ type: 'delete' })}
            />
          )}
        </aside>
      </div>
    </main>
  );
}
