import { useEffect, useReducer, useRef, useState } from 'react';
import { newProject, serializeProject } from '../project/project';
import { SceneManager } from '../scene/SceneManager';
import { createEditor, editFurniture, furnitureFields, updateEditor } from '../project/editor';
import { FurnitureProperties } from './FurnitureProperties';
import { copyItems, type SceneClipboard } from '../project/clipboard';
import { isFurnitureModel } from '../project/furnitureCatalog';
import { FurnitureCatalog, catalogDragType } from './FurnitureCatalog';
import { FlightTimeline } from './FlightTimeline';
import { FlightModeButton } from './FlightModeButton';
import { emptyFlight } from '../scene/FlightControls';
import { ArchitectureProperties, currentMaterial } from './ArchitectureProperties';
import { Icon, IconButton } from './IconButton';
import { TransformHandles } from './TransformHandles';
import { SunControl } from './SunControl';
import { applyDoorMotion, applyFurnitureOptions } from '../project/openingState';
import { useProjectFiles } from './useProjectFiles';
import { applyCovering } from '../project/coverings';
import { applyWindowOptions } from '../project/windowLayout';
import { architectureFields, architectureKinds, architectureNames, architectureTitle, editArchitecture, sameSelection, type Selection } from '../project/architecture';

export function App() {
  const [editor, dispatch] = useReducer(updateEditor, undefined, () => createEditor(newProject()));
  const { project, selected, group } = editor.current;
  const furniture = group.length <= 1 ? project.objects.find(item => item.id === selected) : undefined;
  const architecture = group.length <= 1 && typeof selected === 'object' ? selected : null;
  const [snap, setSnap] = useState(true);
  const [cling, setCling] = useState(false);
  const [alignment, setAlignment] = useState('');
  const [openPanel, setOpenPanel] = useState<'new' | 'content' | null>(null);
  const newMaterialButton = useRef<HTMLButtonElement>(null);
  const sceneContentButton = useRef<HTMLButtonElement>(null);
  const [panelVisible, setPanelVisible] = useState(true);
  const [sunAzimuth, setSunAzimuth] = useState(-49);
  const [sunElevation, setSunElevation] = useState(54);
  const [moveTool, setMoveTool] = useState(false);
  const [transformTool, setTransformTool] = useState(false);
  const [shadows, setShadows] = useState(true);
  const [flightState, setFlightState] = useState(emptyFlight);
  const [openRevision, setOpenRevision] = useState(0);
  const appliedRevision = useRef(-1);
  const [mode, setMode] = useState<'plan' | 'orbit' | 'flight'>(project.view.is2D ? 'plan' : 'orbit');
  const [sceneError, setSceneError] = useState('');
  const stage = useRef<HTMLElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState('');
  const viewport = useRef<HTMLDivElement>(null);
  const scene = useRef<SceneManager | null>(null);
  const clipboard = useRef<{ items: SceneClipboard; offset: number } | null>(null);
  const [canPaste, setCanPaste] = useState(false);

  function copy() {
    if (!group.length) return;
    clipboard.current = { items: copyItems(project, group), offset: .25 };
    setCanPaste(true);
  }

  function paste() {
    const data = clipboard.current;
    if (!data) return;
    dispatch({ type: 'paste', items: data.items, offset: data.offset });
    data.offset += .25;
  }

  function selectFromMenu(id: Selection, extend: boolean) {
    dispatch({ type: 'select', id, extend });
    if (!extend) scene.current?.focusItem(id);
  }

  const files = useProjectFiles(next => {
    dispatch({ type: 'open', project: next });
    setOpenRevision(revision => revision + 1);
    setMode(next.view.is2D ? 'plan' : 'orbit');
    setSunAzimuth(next.view.sunAzimuth ?? -49);
    setSunElevation(next.view.sunElevation ?? 54);
  }, () => serializeProject({ ...project, view: { ...project.view, is2D: mode === 'plan', sunAzimuth, sunElevation } }));

  function startNewScene() {
    if ((editor.past.length || editor.future.length || project.objects.length || project.labels.length
      || architectureKinds.some(kind => project[kind].length))
      && !window.confirm('Yeni sahne açılsın mı? Kaydedilmemiş değişiklikler kaybolacak.')) return;
    setOpenPanel(null);
    setAlignment('');
    setFullscreenError('');
    files.startNew(newProject());
  }

  async function toggleFullscreen() {
    setFullscreenError('');
    try {
      if (document.fullscreenElement === stage.current) await document.exitFullscreen();
      else if (stage.current?.requestFullscreen) await stage.current.requestFullscreen();
      else setFullscreenError('Tarayıcı tam ekranı desteklemiyor.');
    } catch {
      setFullscreenError('Tam ekran değiştirilemedi.');
    }
  }

  useEffect(() => {
    function updateFullscreen() {
      setFullscreen(document.fullscreenElement === stage.current);
    }
    document.addEventListener('fullscreenchange', updateFullscreen);
    return () => document.removeEventListener('fullscreenchange', updateFullscreen);
  }, []);

  useEffect(() => {
    try {
      scene.current = new SceneManager(viewport.current!, (id, extend, preserve) => dispatch({ type: 'select', id, extend, preserve }),
        (id, delta, snapMove, clingMove, group) => dispatch({ type: 'move', id, delta, snap: snapMove, cling: clingMove, group }),
        setFlightState, () => setMode('orbit'), (id, leaf) => dispatch({ type: 'toggleOpening', id, leaf }), setAlignment);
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
  useEffect(() => { scene.current?.setSelection(selected, group); }, [project, selected, group]);
  useEffect(() => { scene.current?.setMode(mode); }, [mode]);
  useEffect(() => { scene.current?.setMoveTool(moveTool, snap, cling); }, [moveTool, snap, cling]);
  useEffect(() => { scene.current?.setSunAngles(sunAzimuth, sunElevation); }, [sunAzimuth, sunElevation]);
  useEffect(() => { scene.current?.setShadows(shadows); }, [shadows]);

  useEffect(() => {
    if (!openPanel) return;
    document.getElementById(openPanel === 'new' ? 'new-material-panel' : 'scene-content-panel')?.focus();
    function dismissOutside(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Element) || target.closest('.scene-popup')
        || newMaterialButton.current?.contains(target) || sceneContentButton.current?.contains(target)) return;
      setOpenPanel(null);
    }
    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      setOpenPanel(null);
      (openPanel === 'new' ? newMaterialButton : sceneContentButton).current?.focus();
    }
    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('keydown', dismissOnEscape);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside);
      document.removeEventListener('keydown', dismissOnEscape);
    };
  }, [openPanel]);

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
      if ((key === 'c' && group.length) || (key === 'v' && clipboard.current)) {
        event.preventDefault();
        if (!event.repeat) (key === 'c' ? copy : paste)();
      }
      if (key === 'z' || key === 'y') {
        event.preventDefault();
        dispatch({ type: key === 'y' || event.shiftKey ? 'redo' : 'undo' });
      }
    }
    window.addEventListener('keydown', shortcuts);
    return () => window.removeEventListener('keydown', shortcuts);
  }, [files.save, group, project]);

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
          <IconButton icon="newScene" label="Yeni sahne" onClick={startNewScene} />
          <IconButton icon="folder" label="JSON aç" onClick={() => void files.choose()} />
          <IconButton icon="save" label="Kaydet" className="primary" onClick={() => void files.save(false)} />
          <IconButton icon="saveAs" label="Farklı Kaydet" onClick={() => void files.save(true)} />
          <IconButton icon="download" label="V7 JSON indir" onClick={files.exportJSON} />
          <IconButton icon="panel" label={panelVisible ? 'Sağ paneli gizle' : 'Sağ paneli göster'}
            aria-pressed={panelVisible} aria-controls="project-panel" onClick={() => setPanelVisible(!panelVisible)} />
        </div>
      </header>
      <div className="content" data-panel-visible={panelVisible}>
        <section className="stage" aria-label="Görünüm" ref={stage}>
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
          <IconButton className="fullscreen-button" icon={fullscreen ? 'exitFullscreen' : 'fullscreen'}
            label={fullscreen ? 'Tam ekrandan çık' : 'Tam ekran'} onClick={() => void toggleFullscreen()} />
          <div className="toolbar-stack">
            <div className="toolbar" role="group" aria-label="Görünüm araçları">
              <IconButton ref={newMaterialButton} icon="furniture" label="Yeni Malzeme" aria-expanded={openPanel === 'new'}
                aria-controls="new-material-panel" onClick={() => setOpenPanel(openPanel === 'new' ? null : 'new')} />
              <IconButton ref={sceneContentButton} icon="sceneList" label="Sahne İçeriği" aria-expanded={openPanel === 'content'}
                aria-controls="scene-content-panel" onClick={() => setOpenPanel(openPanel === 'content' ? null : 'content')} />
              <span className="toolbar-divider" aria-hidden="true" />
              <IconButton icon="plan" label="2D Plan" aria-pressed={mode === 'plan'} onClick={() => setMode('plan')} />
              <IconButton icon="cube" label="3D Orbit" aria-pressed={mode === 'orbit'} onClick={() => setMode('orbit')} />
              <FlightModeButton active={mode === 'flight'} auto={flightState.status === 'auto'} disabled={!!sceneError}
                toggle={() => setMode(mode === 'flight' ? 'orbit' : 'flight')} toggleAuto={() => {
                  if (flightState.status === 'auto') scene.current?.flight.stopAuto();
                  else {
                    scene.current?.startAutoFlight();
                    setMode('flight');
                  }
                }} />
              <IconButton icon="frame" label="Ortala" onClick={() => scene.current?.frame()} />
              <SunControl enabled={shadows} disabled={mode === 'plan'} azimuth={sunAzimuth} elevation={sunElevation}
                toggle={() => setShadows(!shadows)} setAngles={(azimuth, elevation) => {
                  setSunAzimuth(azimuth); setSunElevation(elevation);
                }} />
              <span className="toolbar-divider" aria-hidden="true" />
              <IconButton icon="move" label="Taşı" aria-pressed={moveTool && mode !== 'flight'} disabled={mode === 'flight'}
                onClick={() => { setMoveTool(!moveTool); setTransformTool(false); }} />
              <IconButton icon="transform" label="Dönüştür" aria-pressed={transformTool && mode !== 'flight'} disabled={mode === 'flight'}
                onClick={() => { setTransformTool(!transformTool); setMoveTool(true); }} />
              <IconButton icon="copy" label="Kopyala" disabled={!group.length} onClick={copy} />
              <IconButton icon="paste" label="Yapıştır" disabled={!canPaste} onClick={paste} />
              <IconButton icon="undo" label="Geri al" disabled={!editor.past.length} onClick={() => dispatch({ type: 'undo' })} />
              <IconButton icon="redo" label="Yinele" disabled={!editor.future.length} onClick={() => dispatch({ type: 'redo' })} />
            </div>
            <aside id="new-material-panel" className="scene-popup" tabIndex={-1} aria-label="Yeni Malzeme" hidden={openPanel !== 'new'}>
              <h2>Yeni Malzeme</h2>
              <FurnitureCatalog full={project.objects.length >= 500}
                addWithKeyboard={model => { if (mode !== 'flight') dispatch({ type: 'add', model }); }} />
              <div className="actions quick-add" role="group" aria-label="Temel öğeler">
                <IconButton icon="furniture" label="Mobilya ekle" disabled={project.objects.length >= 500} onClick={() => dispatch({ type: 'add' })} />
                {architectureKinds.map(kind => (
                  <IconButton key={kind} icon={kind} label={architectureNames[kind] + ' ekle'} disabled={project[kind].length >= 500}
                    onClick={() => dispatch({ type: 'addArchitecture', kind })} />
                ))}
              </div>
            </aside>
            <aside id="scene-content-panel" className="scene-popup" tabIndex={-1} aria-label="Sahne İçeriği" hidden={openPanel !== 'content'}>
              <h2>Sahne İçeriği</h2>
              <h3>Mobilyalar <span>{project.objects.length}</span></h3>
              <ul>{project.objects.map(object => (
                <li key={object.id}>
                  <button aria-pressed={group.includes(object.id)} onClick={event => selectFromMenu(object.id, event.shiftKey)}>
                    <i style={{ backgroundColor: object.color }} />{object.name}
                  </button>
                </li>
              ))}</ul>
              <section aria-label="Mimari öğeler">
                <h3>Mimari öğeler</h3>
                <ul>{architectureKinds.flatMap(kind => project[kind].map((_, index) => {
                  const item = { kind, index };
                  return (
                    <li key={kind + ':' + index}>
                      <button aria-pressed={group.some(member => sameSelection(item, member))}
                        onClick={event => selectFromMenu(item, event.shiftKey)}>
                        <Icon name={kind} />{architectureTitle(project, item)}
                      </button>
                    </li>
                  );
                }))}</ul>
              </section>
              {!project.objects.length && architectureKinds.every(kind => !project[kind].length) && <p>Sahne boş.</p>}
            </aside>
          </div>
          <div className="viewport" data-move-tool={moveTool && mode !== 'flight'} data-flight={mode === 'flight'} ref={viewport}
            onDragOver={event => {
              if (mode !== 'flight' && event.dataTransfer.types.includes(catalogDragType)) {
                event.preventDefault();
                event.dataTransfer.dropEffect = 'copy';
              }
            }} onDrop={event => {
              if (!event.dataTransfer.types.includes(catalogDragType)) return;
              event.preventDefault();
              const model = event.dataTransfer.getData(catalogDragType);
              const position = scene.current?.placementAt(event.clientX, event.clientY);
              if (mode !== 'flight' && position && isFurnitureModel(model)) dispatch({ type: 'add', model, position });
            }} />
          {moveTool && mode !== 'flight' && scene.current && selected !== null && group.length <= 1 && (
            <TransformHandles scene={scene.current} project={project} selection={selected} snap={snap} onlyRotation={!transformTool}
              apply={next => dispatch({ type: 'edit', project: next })} />
          )}
          {mode !== 'flight' && <div className="alignment-controls" role="group" aria-label="Hizalama">
            <IconButton icon="snap" label="Snap 5 cm" aria-pressed={snap} onClick={() => setSnap(!snap)} />
            <IconButton icon="cling" label="Cling" aria-pressed={cling} onClick={() => setCling(!cling)} />
          </div>}
          <div className="stage-messages" data-flight={mode === 'flight'}>
            {files.error && <p className="stage-message stage-message-error" role="alert">{files.error}</p>}
            {fullscreenError && <p className="stage-message stage-message-error" role="alert">{fullscreenError}</p>}
            {files.status && <p className="stage-message" role="status">{files.status}</p>}
            {mode === 'flight' && scene.current && <FlightTimeline controls={scene.current.flight} state={flightState} />}
            {moveTool && mode !== 'flight' && <p className="stage-message">
              {alignment ? 'Cling · ' + alignment :
                selected === null ? 'Öğe seçin · Çoklu seçim için Shift + tıklama' : group.length > 1 ? 'Grubu sürükle · Shift + tıklama ile seçimi değiştir' :
                  transformTool ? 'Tutamacı sürükle veya ok tuşlarını kullan · Ctrl serbest boyutlandırır · Esc iptal eder' :
                    'Sürükle veya döndür · Ctrl hizalamayı kapatır · Esc iptal eder'}
            </p>}
          </div>
          {sceneError && <p className="message scene-error" role="alert">{sceneError}</p>}
        </section>
        {panelVisible && <aside id="project-panel" aria-label="Proje özeti">
          <h2>{files.name}</h2>
          {group.length > 1 && <p className="group-count" role="status">{group.length} öğe seçili</p>}
          <dl>
            <div><dt>Zemin</dt><dd>{project.floors.length}</dd></div>
            <div><dt>Duvar</dt><dd>{project.walls.length}</dd></div>
            <div><dt>Pencere</dt><dd>{project.windows.length}</dd></div>
            <div><dt>Kapı</dt><dd>{project.doors.length}</dd></div>
          </dl>
          {architecture && (
            <ArchitectureProperties
              key={JSON.stringify([architecture, architectureFields(project, architecture), currentMaterial(project, architecture), project[architecture.kind][architecture.index]?.covering,
                architecture.kind === 'doors' ? [project.doors[architecture.index]?.motion, project.doors[architecture.index]?.openingSide]
                  : architecture.kind === 'windows' ? [project.windows[architecture.index]?.grid, project.windows[architecture.index]?.panes?.map(pane => [pane.row, pane.column, pane.side])] : undefined])}
              project={project} selection={architecture} snap={snap} setSnap={setSnap}
              apply={(fields, material, covering, motion, grid, side, panes) => {
                const edited = editArchitecture(project, architecture, fields, snap, material);
                dispatch({ type: 'edit', project: applyWindowOptions(applyDoorMotion(applyCovering(edited, architecture, covering), architecture, motion, side), architecture, motion, grid, panes) });
              }}
              toggleOpening={() => dispatch({ type: 'toggleOpening', id: architecture })}
              remove={() => dispatch({ type: 'delete' })}
            />
          )}
          {furniture && (
            <FurnitureProperties
              key={[furniture.id, furniture.color, furniture.covering, furniture.bedSize, furniture.cabinetDoors, furniture.shelfRows, furniture.shelfColumns, ...furnitureFields.map(field => furniture[field])].join('/')}
              furniture={furniture} snap={snap} setSnap={setSnap}
              apply={(fields, color, covering, options) => {
                const edited = editFurniture(project, furniture.id, fields, snap, color);
                dispatch({ type: 'edit', project: applyFurnitureOptions(applyCovering(edited, furniture.id, covering), furniture.id, options) });
              }}
              toggleOpening={() => dispatch({ type: 'toggleOpening', id: furniture.id })}
              remove={() => dispatch({ type: 'delete' })}
            />
          )}
        </aside>}
      </div>
    </main>
  );
}
