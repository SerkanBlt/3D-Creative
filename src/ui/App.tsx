import { askConfirm } from './messages';
import mark from './brand/mark.svg';
import wordmark from './brand/wordmark.svg';
import {lazy,Suspense} from 'react';
import type {Furniture} from '../project/schema';
import {loadModel} from '../project/studioCatalog';
const MaterialStudio=lazy(()=>import('./MaterialStudio'));
const LibraryPanel=lazy(()=>import('./LibraryPanel').then(module=>({default:module.LibraryPanel})));
import {ModelImport} from './ModelImport';
import {useModelImport} from './useModelImport';
import {ModelPack} from './ModelPack';
import {ModelSites} from './ModelSites';
import {desktopSites} from './desktopSites';
import {pageAddress} from '../library/modelSites';
import './library.css';
import {AboutDialog} from './AboutDialog';
import {LibraryStatus} from './LibraryStatus';
import {libraryDragType,readLibraryDrag} from './libraryDrag';
import {useLibraryModels} from './useLibraryModels';
import {cacheKey} from '../library/sources';
import type { BakeStatus } from '../scene/SceneBake';
import { PhotoPanel } from './PhotoPanel';
import { MotionTimeline } from './MotionTimeline';
import { MotionPanelContext, type MotionSlots } from './PropertyPanel';
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { newProject, serializeProject } from '../project/project';
import { SceneManager } from '../scene/SceneManager';
import { isBake, renderLevels, type RenderLevel } from '../scene/RenderLevels';
import { createEditor, editFurniture, updateEditor } from '../project/editor';
import { FurnitureProperties } from './FurnitureProperties';
import { copyItems, type SceneClipboard } from '../project/clipboard';
import { isFurnitureModel } from '../project/furnitureCatalog';
import { WelcomeTour, shouldShowTour } from './tour/WelcomeTour';
import { editFloorAppearance } from '../project/floorAppearance';
import { GroupProperties } from './GroupProperties';
import { nextPaint } from './nextPaint';
import { LockButton, SceneContent, VisibilityButton } from './SceneContent';
import { FurnitureCatalog, catalogDragType } from './FurnitureCatalog';
import { FlightTimeline } from './FlightTimeline';
import { FlightModeButton } from './FlightModeButton';
import { emptyFlight } from '../scene/FlightControls';
import { ArchitectureProperties } from './ArchitectureProperties';
import { Icon, IconButton } from './IconButton';
import { TransformHandles } from './TransformHandles';
import { SceneProperties, sceneSettings } from './SceneProperties';
import { applyDoorMotion, applyFurnitureOptions } from '../project/openingState';
import { useProjectFiles } from './useProjectFiles';
import { isItemLocked } from '../project/itemLock';
import { applyCovering } from '../project/coverings';
import { applyWindowOptions } from '../project/windowLayout';
import { architectureKinds, architectureNames, architectureTitle, editArchitecture, type Selection } from '../project/architecture';

export function App() {
  const [showTour, setShowTour] = useState(shouldShowTour);
  const [editor, send] = useReducer(updateEditor, undefined, () => createEditor(newProject()));
  useEffect(()=>{
    if(editor.warning){
      scene.current?.cancelPreview();
      resetProperties();
    }
  },[editor]);
  const [propertyRevision, resetProperties] = useReducer((revision: number) => revision + 1, 0);
  function dispatch(action: Parameters<typeof updateEditor>[1]) {
    if (action.type !== 'select') resetProperties();
    send(action);
  }
  const applyProperties = (next: typeof editor.current.project) => send({ type: 'edit', project: next });
  const { project, selected, group } = editor.current;
  const [wallHeightDraft, setWallHeightDraft] = useState<number | null>(null);
  const tallestWall = Math.max(0, ...project.walls.map(wall => wall.h ?? 2.6));
  const wallHeight = wallHeightDraft ?? Math.min(project.view.wh, tallestWall);
  const displayProject = useMemo(() => (
    wallHeightDraft === null || wallHeightDraft === Math.min(project.view.wh, tallestWall)
      ? project
      : { ...project, view: { ...project.view, wh: wallHeightDraft } }
  ), [project, wallHeightDraft, tallestWall]);

  function commitWallHeight() {
    if (wallHeightDraft === null) return;
    dispatch({ type: 'edit', project: displayProject });
    setWallHeightDraft(null);
  }

  const furniture = group.length <= 1 ? project.objects.find(item => item.id === selected) : undefined;
  const architecture = group.length <= 1 && typeof selected === 'object' ? selected : null;
  const locked = isItemLocked(project, selected);
  const selectedItem = furniture ?? (architecture ? project[architecture.kind][architecture.index] : undefined);
  const selectionName = group.length > 1 ? group.length + ' öğe seçili'
    : furniture?.name ?? (architecture ? architectureTitle(project, architecture) : 'Malzeme seçiniz...');
  const [settings, setSettings] = useState(() => sceneSettings(project.view));
  const { snap, cling, sunAzimuth, sunElevation, shadows, backgroundColor, lightColor } = settings;
  const [alignment, setAlignment] = useState('');
  const [studio,openStudio]=useState<{item:Furniture;scene:boolean;blank?:boolean}>();
  const [catalogRevision,refreshCatalog]=useReducer((v:number)=>v+1,0);
  const [openPanel, setOpenPanel] = useState<'new' | 'content' | null>(null);
  const [newTab, setNewTab] = useState<'catalog' | 'library' | 'sites'>('catalog');
  const [modelPage, setModelPage] = useState('');
  const [libraryOpened, setLibraryOpened] = useState(false);
  const [embedModels, setEmbedModels] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const newMaterialButton = useRef<HTMLButtonElement>(null);
  const sceneContentButton = useRef<HTMLButtonElement>(null);
  const sceneContentPopup = useRef<HTMLElement>(null);
  const itemActions = selectedItem && <>
    <VisibilityButton name={selectionName} hidden={selectedItem.hidden} toggle={() => dispatch({ type: 'toggleVisibility', id: selected })} />
    <LockButton name={selectionName} locked={locked} toggle={() => dispatch({ type: 'toggleLock', id: selected })} />
  </>;
  const [panelVisible, setPanelVisible] = useState(true);
  const [moveTool, setMoveTool] = useState(false);
  const [measuring,setMeasuring]=useState(false);
  const [transformTool, setTransformTool] = useState(false);
  const [flightState, setFlightState] = useState(emptyFlight);
  const [newScenePending, setNewScenePending] = useState(false);
  const [openRevision, setOpenRevision] = useState(0);
  const library = useLibraryModels(project, openRevision,
    (imported, position) => dispatch({ type: 'add', imported, position }), assets => send({ type: 'hydrate', assets }));
  const libraryBusy = new Set(library.downloads.filter(item => !item.error).map(item => cacheKey(item.model)));
  const full = project.objects.length + libraryBusy.size >= 500;
  const imports = useModelImport({ revision: openRevision, full,
    add: (imported, notice, position) => {
      dispatch({ type: 'add', imported, position });
      setOpenPanel(null);
      setModelPage('');
      if (notice) files.setStatus(notice);
    },
    // The import button shows the message.
    failed: () => { setOpenPanel('new'); setNewTab(tab => tab === 'library' ? 'catalog' : tab); } });
  const appliedRevision = useRef(-1);
  const [mode, setMode] = useState<'plan' | 'orbit' | 'flight'>(project.view.is2D ? 'plan' : 'orbit');
  const [sceneError, setSceneError] = useState('');
  const flightKeyHeld = useRef(false);
  const stage = useRef<HTMLElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [bake,setBake]=useState<BakeStatus>({label:''});
  const [photoOpen,setPhotoOpen]=useState(false);
  const [renderLevel,setRenderLevel] = useState<RenderLevel>(() => {
    const saved = localStorage.getItem('scene-render-level');
    return renderLevels.find(level=>level===saved) ?? 'solid';
  });
  const [fullscreenError, setFullscreenError] = useState('');
  const viewport = useRef<HTMLDivElement>(null);
  const [motionOpen,setMotionOpen] = useState(false);
  const [motionSidebar,setMotionSidebar] = useState<MotionSlots|null>(null);
  const animating = motionOpen && mode !== 'flight';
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
    if (!extend) {
      setOpenPanel(null);
      sceneContentButton.current?.focus();
      scene.current?.focusItem(id);
    }
  }

  const files = useProjectFiles(next => {
    setWallHeightDraft(null);
    dispatch({ type: 'open', project: next });
    setOpenRevision(revision => revision + 1);
    setMode(next.view.is2D ? 'plan' : 'orbit');
    setSettings(sceneSettings(next.view));
    setEmbedModels(!!next.embedModels);
  }, () => serializeProject({ ...project, embedModels: embedModels || undefined, view: { ...project.view, ...settings, is2D: mode === 'plan' } }));

  async function startNewScene() {
    if (newScenePending || files.pendingSave) return;
    setNewScenePending(true);
    try {
      await nextPaint();
      if ((editor.past.length || editor.future.length || project.objects.length || project.labels.length
        || architectureKinds.some(kind => project[kind].length))
        && !await askConfirm('Yeni sahne açılsın mı? Kaydedilmemiş değişiklikler kaybolacak.', 'Yeni sahne')) return;
      setOpenPanel(null);
      setAlignment('');
      setFullscreenError('');
      files.startNew(newProject());
      await nextPaint();
    } finally {
      setNewScenePending(false);
    }
  }

  async function toggleFullscreen() {
    setFullscreenError('');
    try {
      if (document.fullscreenElement === stage.current) await document.exitFullscreen();
      else if (stage.current?.requestFullscreen) await stage.current.requestFullscreen();
      else setFullscreenError('Bu ortam tam ekranı desteklemiyor.');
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
    scene.current?.setEditorProject(displayProject, appliedRevision.current !== openRevision);
    appliedRevision.current = openRevision;
  }, [displayProject, openRevision]);
  useEffect(() => { scene.current?.setSelection(selected, group); }, [displayProject, selected, group]);
  useEffect(() => { scene.current?.setMode(mode); }, [mode]);
  useEffect(()=>{scene.current?.setMeasurement(measuring && mode!=='flight');},[measuring,mode]);
  useEffect(() => { scene.current?.setMoveTool(animating || moveTool, snap, cling); }, [animating, moveTool, snap, cling]);
  useEffect(() => { scene.current?.setSunAngles(sunAzimuth, sunElevation); }, [sunAzimuth, sunElevation]);
  useEffect(() => { scene.current?.setShadows(shadows); }, [shadows]);
  useEffect(() => {
    scene.current?.setRenderLevel(renderLevel,status=>{
      setBake(status);
      if(status.fallback)setRenderLevel('solid');
    });
    if(!isBake(renderLevel))localStorage.setItem('scene-render-level',renderLevel);
  }, [renderLevel]);
  useEffect(()=>{
    if(!bake.label || !(bake.fallback || (isBake(renderLevel) && bake.ready)))return;
    const timer=window.setTimeout(()=>setBake(current=>current===bake?{...current,label:''}:current),5000);
    return ()=>window.clearTimeout(timer);
  },[renderLevel,bake]);
  useEffect(() => { scene.current?.setSceneColors(backgroundColor, lightColor); }, [backgroundColor, lightColor]);

  useLayoutEffect(() => {
    const trigger = sceneContentButton.current;
    const popup = sceneContentPopup.current;
    if (openPanel !== 'content' || !trigger || !popup) return;

    function positionPopup() {
      if (!trigger || !popup) return;
      const { left, bottom, width } = trigger.getBoundingClientRect();
      popup.style.setProperty('--picker-top', bottom + 'px');
      popup.style.left = left + 'px';
      popup.style.width = width + 'px';
    }

    positionPopup();
    const observer = new ResizeObserver(positionPopup);
    observer.observe(trigger);
    window.addEventListener('resize', positionPopup);
    window.addEventListener('scroll', positionPopup, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', positionPopup);
      window.removeEventListener('scroll', positionPopup, true);
    };
  }, [openPanel]);

  useEffect(() => {
    if (!openPanel) return;
    document.getElementById(openPanel === 'new' ? 'new-material-panel' : 'scene-content-panel')?.focus({ preventScroll: true });
    function dismissOutside(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Element) || target.closest('.scene-popup, .library-status, dialog')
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

  const loadFiles = useRef(imports.load);
  loadFiles.current = imports.load;
  useEffect(() => desktopSites()?.listen(({ file, page }) => void loadFiles.current([file], { page })), []);

  // Dropping a file anywhere else would make the browser leave the page.
  const dropFiles = useRef<(event: DragEvent) => void>(undefined);
  dropFiles.current = event => {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    const target = event.target;
    const allowed = target instanceof Node && !!stage.current?.contains(target) && mode !== 'flight' && !studio && !full
      && !document.querySelector('dialog[open]');
    event.dataTransfer.dropEffect = allowed ? 'copy' : 'none';
    if (event.type !== 'drop' || !allowed) return;
    let page: string | undefined;
    try { if (newTab === 'sites' && modelPage.trim()) page = pageAddress(modelPage); } catch { /* The field shows the problem. */ }
    const position = viewport.current?.contains(target) ? scene.current?.placementAt(event.clientX, event.clientY) ?? undefined : undefined;
    void imports.load([...event.dataTransfer.files], { page, position });
  };
  useEffect(() => {
    const handle = (event: DragEvent) => dropFiles.current?.(event);
    window.addEventListener('dragover', handle);
    window.addEventListener('drop', handle);
    return () => {
      window.removeEventListener('dragover', handle);
      window.removeEventListener('drop', handle);
    };
  }, []);

  useEffect(() => {
    const isSceneTarget = (target: EventTarget | null) => target instanceof Node && stage.current?.contains(target);
    function releaseFlightKey(event: KeyboardEvent) {
      if (event.code === 'Digit4' || event.code === 'Numpad4') flightKeyHeld.current = false;
    }
    function clearFlightKey() { flightKeyHeld.current = false; scene.current?.stopNavigation(); }

    function shortcuts(event: KeyboardEvent) {
      if (showTour || showAbout || event.defaultPrevented) return;
      const modified = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (modified && key === 's' && !event.altKey) {
        event.preventDefault();
        if (!event.repeat && !newScenePending) void files.save(event.shiftKey);
        return;
      }
      const target = event.target;
      if (modified && !event.altKey && ['+', '=', '-', '0'].includes(key)) {
        event.preventDefault();
        if (isSceneTarget(target) && !(target instanceof HTMLElement && target.matches('input, textarea, select, [contenteditable]'))) {
          if (key === '0') scene.current?.frame();
          else scene.current?.zoomBy(key === '-' ? 1 / 1.15 : 1.15);
        }
        return;
      }
      if (target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'))) return;
      if (!modified && !event.altKey && (isSceneTarget(target) || target===document.body)
        && scene.current?.navigationKey(event)) {
        event.preventDefault();
        return;
      }
      if (!modified && isSceneTarget(target)) {
        if (event.altKey && flightKeyHeld.current && event.key.startsWith('Arrow')) {
          event.preventDefault();
          if (!event.repeat) toggleAutoFlight();
          return;
        }
        if (/^[1-7]$/.test(key) && !event.altKey && !event.shiftKey) {
          event.preventDefault();
          if (key === '4' && !event.repeat) flightKeyHeld.current = true;
          if (!event.repeat) stage.current?.querySelector<HTMLButtonElement>('[data-scene-shortcut="' + key + '"]')?.click();
          return;
        }
      }
      if (!modified || event.altKey) return;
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
    window.addEventListener('keyup', releaseFlightKey);
    window.addEventListener('blur', clearFlightKey);
    return () => {
      window.removeEventListener('keydown', shortcuts);
      window.removeEventListener('keyup', releaseFlightKey);
      window.removeEventListener('blur', clearFlightKey);
    };
  }, [files.save, group, project, showTour, showAbout, newScenePending]);

  function toggleAutoFlight() {
    if (flightState.status === 'auto') scene.current?.flight.stopAuto();
    else if (scene.current) {
      scene.current.startAutoFlight();
      setMode('flight');
    }
  }

  return (
    <main className="workspace">
      {studio&&<Suspense fallback={<p role="status" style={{position:"fixed",inset:"45% auto auto 45%",zIndex:10}}>Material Studio açılıyor…</p>}>
        <MaterialStudio blank={studio.blank} project={project} item={studio.item} close={()=>openStudio(undefined)} refresh={refreshCatalog}
          apply={studio.scene?next=>{
            if(next.name!==studio.item.name||next.components!==studio.item.components||
              next.studioParts!==studio.item.studioParts||next.rules!==studio.item.rules)
              dispatch({type:'edit',project:{...project,objects:project.objects.map(o=>o.id===next.id?next:o)}});
            openStudio(undefined);
          }:undefined}/>
      </Suspense>}
      <header>
        <div className="app-heading">
          <h1><img className="brand-mark" src={mark} alt="" /><img className="brand-name" src={wordmark} alt="Frexi" /> <small>V7.3</small></h1>
          <IconButton icon="copyright" className="tour-info" label="Hakkında" title="Hakkında · Model kaynakları ve lisanslar" onClick={() => setShowAbout(true)} />
          <IconButton icon="info" className="tour-info" label="Tanıtım turu"
            title="Uygulama kullanımı tanıtım turu için tıklayınız" onClick={() => setShowTour(true)} />
        </div>
        <h2 className="project-filename" title={files.name}>{files.name}</h2>
        <div className="actions">
          <input ref={files.input} type="file" accept=".json,application/json" aria-label="Proje dosyası" hidden
            onChange={event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              files.openInput(file);
            }} />
          <IconButton icon="newScene" label="Yeni sahne" loading={newScenePending} disabled={newScenePending || !!files.pendingSave} onClick={() => void startNewScene()} />
          <IconButton icon="folder" label="JSON aç" title="Dosya Aç" onClick={() => void files.choose()} />
          <IconButton icon="save" label="Kaydet" loading={files.pendingSave === 'save'} disabled={!!files.pendingSave || newScenePending}
            onClick={() => void files.save(false)} />
          <IconButton icon="saveAs" label="Farklı Kaydet" loading={files.pendingSave === 'saveAs'} disabled={!!files.pendingSave || newScenePending}
            onClick={() => void files.save(true)} />
          <IconButton icon="panel" label={panelVisible ? 'Sağ paneli gizle' : 'Sağ paneli göster'}
            aria-expanded={panelVisible} aria-controls="project-panel" onClick={() => {
              if (panelVisible && openPanel === 'content') setOpenPanel(null);
              setPanelVisible(!panelVisible);
            }} />
        </div>
      </header>
      <div className="content" data-panel-visible={panelVisible}>
        <section className="stage" aria-label="Görünüm" ref={stage}>
          {files.saveName !== null && (
            <dialog open className="save-dialog" aria-label="Proje dosya adı" onKeyDown={event => {
              if (event.key === 'Escape') files.cancelName();
            }}>
              <form onSubmit={event => { event.preventDefault(); files.confirmName(); }}>
                <label>Dosya adı<input autoFocus required value={files.saveName}
                  onChange={event => files.setSaveName(event.target.value)} /></label>
                <div className="actions">
                  <button type="button" onClick={() => files.cancelName()}>İptal</button>
                  <button type="submit" className="primary">İndir</button>
                </div>
              </form>
            </dialog>
          )}
          {renderLevel==='photorealistic' && <PhotoPanel scene={scene} open={photoOpen} onClose={()=>setPhotoOpen(false)} />}
          {isBake(renderLevel) && bake.label && !bake.ready && <div className="photo-panel bake-status">
            <IconButton icon="play" loading={bake.busy}
              label={bake.busy?'Hesaplamayı iptal et':'Işığı yeniden hesapla'}
              onClick={()=>scene.current?.runBake(bake.busy)}/>
            <span role="status">{bake.label}</span>
          </div>}
          <div className="render-tools">
            <div role="group" aria-label="Render modu">
              {renderLevels.map(level=><IconButton key={level} icon={level} label={level[0].toUpperCase()+level.slice(1)}
                loading={level==='photorealistic' && renderLevel===level && !!bake.busy}
                aria-pressed={renderLevel===level} aria-expanded={level==='photorealistic'?photoOpen:undefined}
                onClick={()=>{
                  setPhotoOpen(level==='photorealistic' && renderLevel===level && !photoOpen);
                  setRenderLevel(level);
                }} />)}
              <IconButton icon="webgpu" label="WebGPU Bake" aria-pressed={renderLevel==='webgpu'}
                onClick={()=>{setPhotoOpen(false);setRenderLevel('webgpu');}} />
            </div>
            <IconButton className="fullscreen-button" icon={fullscreen ? 'exitFullscreen' : 'fullscreen'}
              label={fullscreen ? 'Tam ekrandan çık' : 'Tam ekran'} onClick={() => void toggleFullscreen()} />
          </div>
          <div className="toolbar-stack">
            <div className="toolbar" role="group" aria-label="Görünüm araçları">
              <IconButton ref={newMaterialButton} data-scene-shortcut="1" aria-keyshortcuts="1" icon="furniture" label="Yeni Malzeme" aria-expanded={openPanel === 'new'}
                aria-controls="new-material-panel" onClick={() => setOpenPanel(openPanel === 'new' ? null : 'new')} />
              <span className="toolbar-divider" aria-hidden="true" />
              <IconButton icon="plan" label="2D Plan" data-scene-shortcut="2" aria-keyshortcuts="2" aria-pressed={mode === 'plan'} onClick={() => setMode('plan')} />
              <IconButton icon="cube" label="3D Orbit" data-scene-shortcut="3" aria-keyshortcuts="3" aria-pressed={mode === 'orbit'} onClick={() => setMode('orbit')} />
              <FlightModeButton active={mode === 'flight'} auto={flightState.status === 'auto'} disabled={!!sceneError}
                toggle={() => setMode(mode === 'flight' ? 'orbit' : 'flight')} toggleAuto={toggleAutoFlight} />
              <IconButton icon="frame" label="Ortala" data-scene-shortcut="5" aria-keyshortcuts="5" onClick={() => scene.current?.frame()} />
              <span className="toolbar-divider" aria-hidden="true" />
              <IconButton icon="move" label="Taşı" data-scene-shortcut="6" aria-keyshortcuts="6" aria-pressed={moveTool && mode !== 'flight'} disabled={mode === 'flight'}
                onClick={() => { setMeasuring(false); setMoveTool(!moveTool); setTransformTool(false); }} />
              <IconButton icon="transform" label="Dönüştür" data-scene-shortcut="7" aria-keyshortcuts="7" aria-pressed={transformTool && mode !== 'flight'} disabled={mode === 'flight'}
                onClick={() => { setMeasuring(false); setTransformTool(!transformTool); setMoveTool(true); }} />
              <IconButton icon="measure" label="Ölçüm" aria-pressed={measuring && mode!=='flight'} disabled={mode==='flight'}
                onClick={()=>{setMeasuring(!measuring);setMoveTool(false);setTransformTool(false);}} />
              <IconButton icon="animation" label="Animasyon" disabled={!!sceneError}
                aria-pressed={motionOpen} onClick={() => setMotionOpen(!motionOpen)} />
              <IconButton icon="copy" label="Kopyala" disabled={!group.length} onClick={copy} />
              <IconButton icon="paste" label="Yapıştır" disabled={!canPaste} onClick={paste} />
              <IconButton icon="undo" label="Geri al" disabled={!editor.past.length} onClick={() => dispatch({ type: 'undo' })} />
              <IconButton icon="redo" label="Yinele" disabled={!editor.future.length} onClick={() => dispatch({ type: 'redo' })} />
            </div>
            <aside id="new-material-panel" className="scene-popup" data-library={newTab !== 'catalog'} tabIndex={-1} aria-label="Yeni Malzeme" hidden={openPanel !== 'new'}>
              <h2>Yeni Malzeme</h2>
              <div className="panel-tabs" role="group" aria-label="Malzeme kaynağı">
                <button type="button" aria-pressed={newTab === 'catalog'} onClick={() => setNewTab('catalog')}>Katalog</button>
                <button type="button" aria-pressed={newTab === 'library'} onClick={() => { setNewTab('library'); setLibraryOpened(true); }}>Model Kütüphanesi</button>
                <button type="button" aria-pressed={newTab === 'sites'} onClick={() => setNewTab('sites')}>Model Siteleri</button>
              </div>
              {libraryOpened && <div hidden={newTab !== 'library'}><Suspense fallback={<p role="status">Kütüphane açılıyor…</p>}>
                <LibraryPanel active={openPanel === 'new' && newTab === 'library'} full={full} busy={libraryBusy} embed={embedModels} setEmbed={setEmbedModels}
                  add={model => library.start(model)} showAbout={() => setShowAbout(true)} />
              </Suspense></div>}
              {newTab === 'sites' && <ModelSites imports={imports} full={full} page={modelPage} setPage={setModelPage} />}
              <div hidden={newTab !== 'catalog'}>
              <div className="actions quick-add" role="group" aria-label="Temel öğeler">
                <IconButton icon="studio" label="Yeni Material Studio tasarımı" onClick={()=>{
                  setOpenPanel(null);
                  openStudio({scene:false,blank:true,item:{id:1,name:'Yeni malzeme',x:0,y:0,z:0,a:0,w:1,h:.75,d:.6,color:'#668975',shape:'box'}});
                }}/>
                {newTab !== 'sites' && <ModelImport imports={imports} full={project.objects.length>=500}/>}
                {architectureKinds.map(kind => (
                  <IconButton key={kind} icon={kind} label={architectureNames[kind] + ' ekle'} disabled={project[kind].length >= 500}
                    onClick={() => dispatch({ type: 'addArchitecture', kind })} />
                ))}
              </div>
              <FurnitureCatalog revision={catalogRevision} active={openPanel==='new'} useModel={async(name,edit)=>{
                const fields=await loadModel(name);
                setOpenPanel(null);
                if(edit)openStudio({scene:false,item:{...fields,id:1,x:0,y:0,z:0,a:0}});
                else dispatch({type:'add',imported:fields});
              }} full={project.objects.length >= 500}
                addShape={shape => dispatch({ type: 'add', shape })}
                addWithKeyboard={model => { if (mode !== 'flight') dispatch({ type: 'add', model }); }} />
              </div>
            </aside>
          </div>
          <div className="viewport" data-measuring={measuring && mode!=='flight'} data-move-tool={moveTool && mode !== 'flight'} data-flight={mode === 'flight'} ref={viewport}
            onDragOver={event => {
              if (mode !== 'flight' && [catalogDragType, libraryDragType].some(type => event.dataTransfer.types.includes(type))) {
                event.preventDefault();
                event.dataTransfer.dropEffect = 'copy';
              }
            }} onDrop={event => {
              if (event.dataTransfer.types.includes(libraryDragType)) {
                event.preventDefault();
                const item = readLibraryDrag(event.dataTransfer);
                const position = scene.current?.placementAt(event.clientX, event.clientY);
                if (mode !== 'flight' && position && item && !full) library.start(item, position);
                return;
              }
              if (!event.dataTransfer.types.includes(catalogDragType)) return;
              event.preventDefault();
              const model = event.dataTransfer.getData(catalogDragType);
              const position = scene.current?.placementAt(event.clientX, event.clientY);
              if (mode !== 'flight' && position && isFurnitureModel(model)) dispatch({ type: 'add', model, position });
            }} />
          {motionOpen && scene.current && <MotionTimeline flying={mode==='flight'} plan={mode==='plan'} sidebar={motionSidebar} transform={transformTool && group.length<=1} key={openRevision} scene={scene.current} project={project} selected={selected}
            select={id=>dispatch({type:'select',id})} save={applyProperties} close={()=>setMotionOpen(false)}/>}
          {!animating && moveTool && mode !== 'flight' && scene.current && selected !== null && group.length <= 1
            && !locked && !furniture?.hidden && !(architecture && project[architecture.kind][architecture.index]?.hidden) && (
            <TransformHandles scene={scene.current} project={displayProject} selection={selected} snap={snap} cling={cling} onlyRotation={!transformTool}
              apply={next => dispatch({ type: 'edit', project: next })} />
          )}
          <div className="stage-messages">
            {editor.warning&&<p className="stage-message stage-message-error" role="alert">{editor.warning}</p>}
            {files.error && <p className="stage-message stage-message-error" role="alert">{files.error}</p>}
            {fullscreenError && <p className="stage-message stage-message-error" role="alert">{fullscreenError}</p>}
            {(bake.fallback || (isBake(renderLevel) && bake.ready)) && bake.label
              ? <p key={renderLevel} className="stage-message stage-notice" role="status">{bake.label}</p>
              : files.status && <p key={files.noticeId} className="stage-message stage-notice" role="status">{files.status}</p>}
            <LibraryStatus {...library} />
            {mode === 'flight' && scene.current && <FlightTimeline controls={scene.current.flight} state={flightState} />}
            {measuring && mode!=='flight' && <p className="stage-message" role="status">İki nokta seçin · Esc ölçümü temizler</p>}
            {(animating ? !!alignment : moveTool) && mode !== 'flight' && <p className="stage-message">
              {alignment ? 'Cling · ' + alignment :
                selected === null ? 'Öğe seçin · Çoklu seçim için Shift + tıklama' : group.length > 1 ? 'Grubu sürükle · Shift + tıklama ile seçimi değiştir' :
                  transformTool ? `Tutamacı sürükle veya ok tuşlarını kullan · Ctrl ile ${snap ? 'serbest' : '1 mm hassasiyetle'} boyutlandır veya serbest döndür · Esc iptal eder` :
                    `Sürükle${snap ? '' : ' · Ctrl ile 1 mm hassasiyet'} · Döndürmek için tıkla (90°) veya Ctrl ile sürükle · Esc iptal eder`}
            </p>}
          </div>
          {sceneError && <p className="message scene-error" role="alert">{sceneError}</p>}
        </section>
        {panelVisible && <aside id="project-panel" aria-label="Proje özeti">
          <div className="scene-picker">
            <button type="button" ref={sceneContentButton} className="scene-picker-trigger" aria-label="Sahne İçeriği"
              aria-expanded={openPanel === 'content'} aria-controls="scene-content-panel"
              onClick={() => setOpenPanel(openPanel === 'content' ? null : 'content')}>
              <span className="item-title" title={selectionName}>{selectionName}</span>
              <Icon name="chevron" />
            </button>
          </div>
          {selected === null && <SceneProperties settings={settings} onChange={setSettings} shadowsAvailable={mode !== 'plan' && renderLevel !== 'wireframe'}
            wallHeight={project.walls.length > 0 && (
              <label className="scene-range">
                <span>Duvar yüksekliği <output>{wallHeight.toFixed(2)} m</output></span>
                <input type="range" min="0" max={tallestWall} step=".01" value={wallHeight}
                  aria-label="Duvar yüksekliği" aria-valuetext={wallHeight.toFixed(2) + ' m'}
                  onChange={event => setWallHeightDraft(Number(event.target.value))}
                  onPointerUp={commitWallHeight} onPointerCancel={() => setWallHeightDraft(null)}
                  onKeyUp={commitWallHeight} onBlur={commitWallHeight} />
              </label>
            )} />}
          {group.length > 1 && <GroupProperties key={JSON.stringify(group) + ':' + propertyRevision} project={project} group={group} snap={snap}
            apply={applyProperties} />}
          <MotionPanelContext.Provider value={animating && scene.current ? setMotionSidebar : null}>
          {architecture && (
            <ArchitectureProperties
              key={architecture.kind + ':' + architecture.index + ':' + propertyRevision}
              project={project} selection={architecture} locked={locked}
              itemActions={itemActions}
              rename={name => send({ type: 'rename', id: architecture, name })}
              apply={(fields, material, covering, motion, grid, side, panes, floor, direction) => {
                let edited = editArchitecture(project, architecture, fields, snap || 'fine', material);
                if (floor && architecture.kind === 'floors') edited = editFloorAppearance(edited, architecture.index, floor);
                applyProperties(applyWindowOptions(applyDoorMotion(applyCovering(edited, architecture, covering), architecture, motion, side, direction), architecture, motion, grid, panes));
              }}
              toggleOpening={() => dispatch({ type: 'toggleOpening', id: architecture })}
              remove={() => dispatch({ type: 'delete' })}
            />
          )}
          {furniture && (
            <FurnitureProperties
              key={furniture.id + ':' + propertyRevision}
              furniture={furniture} locked={locked}
              itemActions={itemActions}
              rename={name => send({ type: 'rename', id: furniture.id, name })}
              apply={(fields, color, covering, options) => {
                const edited = editFurniture(project, furniture.id, fields, snap || 'fine', color);
                applyProperties(applyFurnitureOptions(applyCovering(edited, furniture.id, covering), furniture.id, options));
              }}
              toggleOpening={() => dispatch({ type: 'toggleOpening', id: furniture.id })}
              remove={() => dispatch({ type: 'delete' })}
            />
          )}
          {furniture && !animating && <div className="actions studio-launch"><IconButton icon="studio" label="Material Studio"
            disabled={locked||!!furniture.library&&!furniture.asset} onClick={()=>openStudio({item:furniture,scene:true})}/></div>}
          </MotionPanelContext.Provider>
        </aside>}
      </div>
      <aside ref={sceneContentPopup} id="scene-content-panel" className="scene-popup scene-picker-popup" tabIndex={-1}
        aria-label="Sahne İçeriği" hidden={openPanel !== 'content'}>
        <SceneContent project={project} group={group} onSelect={selectFromMenu}
          onToggleVisibility={id => dispatch({ type: 'toggleVisibility', id })}
          onToggleLock={id => dispatch({ type: 'toggleLock', id })} />
      </aside>
      <ModelPack imports={imports} full={full} />
        {showAbout && <AboutDialog project={project} close={() => setShowAbout(false)} />}
      {showTour && <WelcomeTour close={() => setShowTour(false)} />}
    </main>
  );
}
