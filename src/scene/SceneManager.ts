import { SceneMeasurement } from './SceneMeasurement';
import { viewportRenderer,restoreViewport } from './viewportRenderer';
import {
  MeshStandardMaterial, MeshPhysicalMaterial, Box3, BoxGeometry, BufferGeometry, Color, DirectionalLight, HemisphereLight, OrthographicCamera,
  EdgesGeometry, LineBasicNodeMaterial, LineSegments, Matrix4, Mesh, PCFShadowMap, PerspectiveCamera, Plane, Raycaster, Scene, Vector2, Vector3,
} from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { isItemLocked } from '../project/itemLock';
import { floorContains } from '../project/floorAppearance';
import { defaultSceneBackground, type Project } from '../project/schema';
import { isFurnitureModel } from '../project/furnitureCatalog';
import { sameSelection, type Selection } from '../project/architecture';
import { dragSnap, type Snap } from '../project/precision';
import { groupPlacement, isMovedTogether, type PlanDelta } from '../project/movement';
import { createPlan, disposePlan } from './geometry';
import { alignEdges, type Edges, type AlignmentGuide } from '../project/alignment';
import { planAutoFlight } from './autoFlight';
import { GroundGrid } from './GroundGrid';
import { RoomLens } from './RoomLens';
import { SceneBake, type BakeStatus } from './SceneBake';
import { isBake, RenderLevels, type RenderLevel } from './RenderLevels';
import { RenderBatches } from './RenderBatches';
import type { PhotoRenderer, PhotoSettings, PhotoProgress } from './PhotoRenderer';
import { FlightControls, movementSpeed, navigationBoost, type FlightState } from './FlightControls';
import { isClear, type FlightCollider } from './flightCollision';
import { OpeningAnimation, type OpeningMotion } from './openingAnimation';
import { canRebindBake, openingPoses } from './openingPose';

import type { Pose, Target } from '../project/motion';
import type { CameraView } from '../project/cameraTrack';
import { transformTarget } from '../project/transforms';
import { motionMatrix } from './motionMatrix';

interface Drag {
  pointerId: number;
  selected: Exclude<Selection, null>;
  group: Selection[];
  leaf?: number;
  start: Vector2;
  point: Vector3;
  plane: Plane;
  meshes: { mesh: Mesh; origin: Vector3 }[];
  raw?: PlanDelta;
  neighbors?: Edges[];
}

export class SceneManager {
  private readonly scene = new Scene();
  private readonly grid = new GroundGrid();
  private readonly sunlight = new DirectionalLight('#fff1df', 2.2);
  private readonly sky = new HemisphereLight('#edf3ff', '#7c6856', 1.55);
  private renderer = viewportRenderer();
  private measurement:SceneMeasurement;
  private measuring=false;
  private recovering=false;
  private disposed=false;
  private renderReport?:(status:BakeStatus)=>void;
  private gpuError?:EventListener;
  private readonly originalBatches = new RenderBatches(true);
  private readonly detailedBatches = new RenderBatches(true);
  private get batches(){
    return this.levels.level==='realistic'||this.levels.level==='photorealistic'
      ? this.detailedBatches:this.originalBatches;
  }
  private releaseBatches(){
    this.originalBatches.dispose();
    this.detailedBatches.dispose();
  }
  private readonly camera = new PerspectiveCamera(42);
  private levels = new RenderLevels(this.renderer,this.scene,this.camera);
  private bake?: SceneBake;
  private photo?: PhotoRenderer;
  private photoSettings?: PhotoSettings;
  private photoRevision=0;
  private readonly top = new OrthographicCamera();
  private readonly controls = new OrbitControls(this.camera, this.renderer.domElement);
  private roomLens?: RoomLens;
  private readonly observer: ResizeObserver;
  private readonly bounds = new Box3();
  private plan?: ReturnType<typeof createPlan>;
  private project?: Project;
  private mode: 'plan' | 'orbit' | 'flight' = 'orbit';
  readonly flight: FlightControls;
  private colliders: FlightCollider[] = [];
  private readonly openings: OpeningAnimation;
  private extent = 1;
  private planZoom = 1;
  private readonly planTouches = new Map<number, Vector2>();
  private readonly raycaster = new Raycaster();
  private readonly viewRay = new Raycaster();
  private readonly viewCenter = new Vector2();
  private readonly outlineMaterial = new LineBasicNodeMaterial({ color: '#5fda84', toneMapped: false });
  private outlines: LineSegments<EdgesGeometry, LineBasicNodeMaterial>[] = [];
  private pointerStart?: Vector2;
  private drag?: Drag;
  private moveTool = false;
  private outlinedPlan?:ReturnType<typeof createPlan>;
  private selectionGroup: Selection[] = [];
  private snap = true;
  private cling = false;
  private sunAzimuth = -49;
  private sunElevation = 54;
  private backgroundColor?: string;
  private alignmentLines?: LineSegments<BufferGeometry, LineBasicNodeMaterial>;
  private readonly alignmentMaterial = new LineBasicNodeMaterial({ color: '#ffbe65', depthTest: false, toneMapped: false });
  private shadows = true;
  private focusFrame = 0;
  private navigationKeys=new Set<string>();
  private fastNavigation=false;
  private navigationFrame=0;
  private lastNavigation=0;
  private projectionListener?: () => void;

  constructor(private readonly host: HTMLElement, private readonly onSelect: (id: Selection, extend?: boolean, preserve?: boolean) => void,
    private readonly onMove: (id: Selection, delta: PlanDelta, snap: Snap, cling: boolean, group: Selection[]) => void,
    onFlightState: (state: FlightState) => void, onFlightExit: () => void,
    private readonly onToggleOpening: (id: Selection, leaf?: number) => void, private readonly onAlignment: (axes: string) => void) {
    this.measurement=new SceneMeasurement(host);
    this.flight = new FlightControls(this.camera, this.renderer.domElement, this.draw, onFlightState, onFlightExit,
      ()=>this.surfaceDistance());
    this.openings = new OpeningAnimation(() => {
      if (this.mode === 'flight') this.updateColliders();
      this.refreshShadows();
      this.draw();
    });
    this.sunlight.castShadow = true;
    this.sunlight.shadow.mapSize.set(2048, 2048);
    this.sunlight.shadow.bias = -.0002;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.sunlight.shadow.autoUpdate = false;
    this.scene.add(this.sky, this.sunlight, this.sunlight.target, this.grid);
    this.bindCanvas();
    this.watchGpu();
    window.addEventListener('keydown', this.cancelByKey);
    window.addEventListener('keyup', this.releaseNavigation);
    window.addEventListener('focusin', this.stopNavigation);
    window.addEventListener('wheel', this.zoomWheel, { passive: false });
    this.controls.maxPolarAngle = Math.PI / 2 - .015;
    this.controls.minPolarAngle = .015;
    this.controls.addEventListener('start', this.stopFocus);
    this.controls.zoomToCursor=true;
    this.controls.zoomSpeed=1.7;
    this.controls.addEventListener('change', this.orbitChanged);
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(host);
  }

  private bindCanvas(){
    this.renderer.domElement.dataset.renderer='device' in this.renderer.backend?'webgpu':'webgl2';
    this.renderer.domElement.setAttribute('aria-label', '3D sahne');
    this.renderer.domElement.addEventListener('webglcontextlost', this.contextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.contextRestored);
    this.host.append(this.renderer.domElement);
    this.renderer.domElement.addEventListener('dblclick', this.toggleAtPointer);
    this.renderer.domElement.addEventListener('pointerdown', this.beginPick, true);
    this.renderer.domElement.addEventListener('pointerup', this.endPick);
    this.renderer.domElement.addEventListener('pointermove', this.previewMove);
    this.renderer.domElement.addEventListener('pointercancel', this.cancelPointer);
    this.renderer.domElement.addEventListener('lostpointercapture', this.cancelPointer);
    this.renderer.domElement.addEventListener('wheel',this.focusWheelDepth,{capture:true,passive:true});
  }

  setProject(project: Project, resetView: boolean, animate = true) {
    this.clearEdit();
    const sceneChanged=resetView || project!==this.project;
    if (resetView) {this.stopFocus();this.measurement.clear();}
    this.clearDrag();
    if(this.bake && !resetView && this.plan && this.project && project!==this.project){
      const poses=openingPoses(this.plan,this.project,project);
      if(poses){
        this.project=project;
        this.openings.apply(poses,animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        if(this.mode==='flight')this.updateColliders();
        this.refreshShadows();
        this.draw();
        return;
      }
    }
    const display = this.mode === 'flight' ? { ...project, view: { ...project.view, wh: 2.6 } } : project;
    const next = createPlan(display);
    this.clearOutlines();
    if (this.plan) {
      this.releaseBatches();
      this.levels.restore();
      this.scene.remove(this.plan);
      this.bake?.restoreSurfaces();
      disposePlan(this.plan);
    }
    this.scene.add(next);
    this.plan = next;
    this.levels.apply(next);
    if(this.bake){
      if(!sceneChanged || (!resetView && this.project && canRebindBake(this.project,project)))
        this.bake.apply(next);
      else this.bake.clear('Sahne değişti. Işığı yeniden hesaplayın.');
    }
    this.project = project;
    const motions = next.children.flatMap(mesh => mesh.userData.opening ? [mesh.userData.opening as OpeningMotion] : []);
    this.bounds.setFromObject(next);
    this.openings.apply(motions, animate && !resetView && !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (this.mode === 'flight') this.updateColliders();
    if (this.bounds.isEmpty()) this.bounds.set(new Vector3(-2, 0, -2), new Vector3(2, 1, 2));
    this.scene.background = new Color(this.backgroundColor ?? project.view.backgroundColor ?? (project.view.darkScene ? '#202731' : defaultSceneBackground));
    this.grid.fit(this.bounds);
    this.grid.setBackground(this.scene.background);
    this.fitLight(this.bounds);
    if (resetView) this.setMode(project.view.is2D ? 'plan' : 'orbit');
    else this.draw();
    if(sceneChanged)this.preparePhoto();
  }

  setSelection(id: Selection, group: Selection[] = id === null ? [] : [id]) {
    if(this.outlinedPlan===this.plan && this.selectionGroup.length===group.length &&
      group.every((member,i)=>sameSelection(member,this.selectionGroup[i])))return;
    this.flushEdit();
    this.outlinedPlan=this.plan;
    this.selectionGroup = group;
    this.clearOutlines();
    for (const member of group) {
      if (member === null) continue;
      const meshes = this.plan?.children.filter((object): object is Mesh =>
        object instanceof Mesh && sameSelection(object.userData.selection ?? null, member)) ?? [];
      const item = this.project?.objects.find(object => object.id === member);
      const anchor = meshes[0];
      if (item && anchor && (item.asset || isFurnitureModel(item.model))) {
        const bounds = new BoxGeometry(item.w, item.h, item.d);
        const outline = this.addOutline(anchor, new EdgesGeometry(bounds));
        bounds.dispose();
        outline.position.copy(anchor.worldToLocal(new Vector3(item.x, item.z + item.h / 2, item.y)));
      } else {
        // Ignore shallow facet boundaries along the cylinder, keeping both rims.
        const threshold = item?.shape === 'cylinder' ? 15 : 1;
        for (const mesh of meshes) this.addOutline(mesh, new EdgesGeometry(mesh.geometry, threshold));
      }
    }
    this.draw();
  }

  private addOutline(mesh: Mesh, geometry: EdgesGeometry) {
    const outline = new LineSegments(geometry, this.outlineMaterial);
    mesh.add(outline);
    this.outlines.push(outline);
    return outline;
  }

  private clearOutlines() {
    for (const outline of this.outlines) {
      outline.removeFromParent();
      outline.geometry.dispose();
    }
    this.outlines = [];
  }

  runBake(cancel=false){
    if(cancel)this.bake?.clear('Hesaplama iptal edildi.');
    else void this.bake?.start(()=>this.plan);
    this.draw();
  }

  setRenderLevel(level:RenderLevel, report?:(status:BakeStatus)=>void) {
    this.renderReport=report;
    if(this.recovering)return;
    this.flushEdit();
    // Reuse the same GPU matrices and shadow casters when toggling display modes.
    if(this.bake?.hasMap)this.releaseBatches();
    else if(level!==this.levels.level)this.detailedBatches.dispose();
    const keepSolidFrame=this.levels.level==='solid' && this.plan?.children.length;
    this.bake?.clear();
    this.bake=undefined;
    if(level!=='photorealistic'){
      this.photoRevision++;
      this.photo?.dispose();
      this.photo=undefined;
    }
    try{this.levels.set(level,this.plan);}catch(error){
      if('device' in this.renderer.backend){void this.fallbackToWebGL();return;}
      throw error;
    }
    this.renderer.toneMappingExposure=level==='photorealistic' ? this.photoSettings?.exposure??1 : 1;
    this.sky.intensity=level==='photorealistic' ? .9 : level==='realistic' ? 1.12 : 1.55;
    const shadow=this.sunlight.shadow;
    shadow.radius=isBake(level) ? 4 : level==='realistic'||level==='photorealistic' ? 3 : 1;
    this.refreshShadows();
    delete this.renderer.domElement.dataset.hybrid;
    if(level==='photorealistic' && 'device' in this.renderer.backend){
      this.bake=new SceneBake(this.renderer,this.sunlight,this.sky,status=>{
        this.renderer.domElement.dataset.hybrid=status.ready?'ready':status.busy?'working':'error';
        report?.(status);
      },()=>{this.detailedBatches.dispose();this.drawPreparedFrame();},true);
      if(keepSolidFrame)return;
    }
    if(isBake(level) && report){
      this.bake=new SceneBake(this.renderer,this.sunlight,this.sky,status=>{
        if(status.fallback && 'device' in this.renderer.backend)void this.fallbackToWebGL();
        else report(status);
      },this.draw);
      // Keep the current solid image until the preview arrives. Rendering
      // the intermediate unbaked materials would compile a throwaway pass.
      void this.bake.start(()=>this.plan);
      if(keepSolidFrame)return;
    }
    this.draw();
  }

  async configurePhoto(settings:PhotoSettings,report:(p:PhotoProgress)=>void) {
    const id=++this.photoRevision;
    const previous=this.photoSettings;
    this.photoSettings=settings;
    if(this.levels.level!=='photorealistic')return;
    this.renderer.toneMappingExposure=settings.exposure;
    this.levels.reflectionScale=settings.scale;
    if(this.photo && previous && previous.sky===settings.sky && previous.hdr===settings.hdr){
      this.draw();
      return;
    }
    try {
      const {PhotoRenderer}=await import('./PhotoRenderer');
      if(id!==this.photoRevision || this.levels.level!=='photorealistic')return;
      this.photo??=new PhotoRenderer(this.renderer,this.scene,this.draw,report);
      this.preparePhoto();
    } catch {
      if(id===this.photoRevision)report({label:'Render motoru yüklenemedi',error:true,samples:0,exporting:false});
    }
  }

  private preparePhoto(){
    if(this.photoSettings)this.photo?.prepare(()=>this.plan,this.photoSettings,this.bake);
  }

  renderPhoto(edge=0,pass:import("./PathFrame").OutputPass="PNG"){
    if(!edge){this.photo?.stopExport();return;}
    if(this.plan && this.photoSettings)void this.photo?.exportImage(this.plan,this.mode==='plan'?this.top:this.camera,
      this.sunlight,this.photoSettings,edge,pass);
  }

  setShadows(enabled: boolean) {
    this.shadows = enabled;
    this.refreshShadows();
    this.draw();
  }

  setSceneColors(background: string, light: string) {
    const changed=!this.sunlight.color.equals(new Color(light));
    this.backgroundColor = background;
    this.scene.background = new Color(background);
    this.grid.setBackground(this.scene.background);
    this.sunlight.color.set(light);
    if(changed){
      this.bake?.clear('Işık değişti. Yeniden hesaplayın.');
      this.preparePhoto();
    }
    this.draw();
  }

  setSunAngles(azimuth: number, elevation: number) {
    if(this.sunAzimuth!==azimuth || this.sunElevation!==elevation)
      this.bake?.clear('Güneş değişti. Yeniden hesaplayın.');
    this.sunAzimuth = azimuth;
    this.sunElevation = elevation;
    this.fitLight(this.bounds);
    this.draw();
    this.preparePhoto();
  }

  setMoveTool(enabled: boolean, snap: boolean, cling: boolean) {
    if (!enabled) this.clearDrag();
    this.moveTool = enabled;
    this.snap = snap;
    this.cling = cling;
  }

  private setPointerRay(event: MouseEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    const pointer = new Vector2(
      (event.clientX - rect.left) / rect.width * 2 - 1,
      -(event.clientY - rect.top) / rect.height * 2 + 1,
    );
    if (this.mode === 'flight' && this.flight.roomLens > 0) {
      this.roomLens?.pointerToScene(pointer, rect.width / rect.height, this.flight.roomLens);
    }
    this.raycaster.setFromCamera(pointer, this.mode === 'plan' ? this.top : this.camera);
    return true;
  }

  private hitAt(event: MouseEvent) {
    if (!this.plan || !this.setPointerRay(event)) return undefined;
    return this.raycaster.intersectObjects(this.plan.children, false)[0];
  }

  private toggleAtPointer = (event: MouseEvent) => {
    if (this.measuring || this.motionDrag || event.button !== 0 || event.shiftKey) return;
    const hit = this.hitAt(event)?.object.userData;
    const id: Selection = hit?.selection ?? null;
    if (typeof id === 'object' && id) this.onToggleOpening(id, hit?.windowPane);
    else if (this.mode === 'flight' && typeof hit?.furnitureLeaf === 'number') this.onToggleOpening(id, hit.furnitureLeaf);
  };

  private beginPick = (event: PointerEvent) => {
    if(this.measuring && event.isPrimary && event.button===0){
      this.pointerStart=new Vector2(event.clientX,event.clientY);
      event.stopImmediatePropagation();
      return;
    }
    this.flushEdit();
    this.stopFocus();
    if (this.mode === 'plan' && event.pointerType === 'touch') {
      this.planTouches.set(event.pointerId, new Vector2(event.clientX, event.clientY));
      this.renderer.domElement.setPointerCapture(event.pointerId);
      if (this.planTouches.size > 1) {
        this.pointerStart = undefined;
        if (this.drag) {
          this.motionDrag?.(this.drag.selected, 0, 0, false);
          this.clearDrag(true);
        }
        return;
      }
    }
    if (this.mode === 'flight' || !event.isPrimary || this.drag) return;
    this.pointerStart = event.button === 0 ? new Vector2(event.clientX, event.clientY) : undefined;
    const project = this.project;
    if (!this.pointerStart || !this.moveTool || !project || !this.plan || event.shiftKey) return;
    this.openings.finish();
    const hit = this.hitAt(event);
    const selected: Selection = hit?.object.userData.selection ?? null;
    if (!hit || selected === null || isItemLocked(project, selected) || Math.abs(this.raycaster.ray.direction.y) < .04) return;

    const group = !this.motionDrag && this.selectionGroup.some(item => sameSelection(item, selected))
      ? this.selectionGroup.filter(item => !isItemLocked(project, item)) : [selected];
    const meshes = this.plan.children.flatMap(mesh =>
      mesh instanceof Mesh && group.some(item => isMovedTogether(project, item, mesh.userData.selection ?? null))
        ? [{ mesh, origin: mesh.position.clone() }] : []);
    this.drag = {
      pointerId: event.pointerId, selected, group, leaf: hit.object.userData.furnitureLeaf, start: this.pointerStart, point: hit.point,
      plane: new Plane(new Vector3(0, 1, 0), -hit.point.y), meshes,
    };
    this.pointerStart = undefined;
    this.renderer.domElement.setPointerCapture(event.pointerId);
    this.renderer.domElement.dataset.dragging = 'true';
    event.stopImmediatePropagation();
    this.onSelect(selected, false, true);
  };

  private navigatePlan(event: PointerEvent, point: Vector2) {
    const next = new Vector2(event.clientX, event.clientY);
    if (this.pointerStart && this.pointerStart.distanceTo(next) <= 6) return;
    this.pointerStart = undefined;
    const fingers = [...this.planTouches.values()];
    if (fingers.length > 2) {
      point.copy(next);
      return;
    }
    const other = fingers.find(p => p !== point);
    const center = other ? point.clone().lerp(other, .5) : point;
    const anchor = this.planPointAt(center.x, center.y, 0);
    if (other) {
      const ratio = Math.max(1, next.distanceTo(other)) / Math.max(1, point.distanceTo(other));
      this.scalePlan(ratio);
      this.updatePlanProjection(this.aspect());
    }
    point.copy(next);
    if (other) next.lerp(other, .5);
    const after = this.planPointAt(next.x, next.y, 0);
    if (anchor && after) {
      this.top.position.x += anchor.x - after.x;
      this.top.position.z += anchor.y - after.y;
    }
    this.draw();
  }

  private previewMove = (event: PointerEvent) => {
    const { drag, project } = this;
    const finger = this.planTouches.get(event.pointerId);
    if (finger && !drag) return this.navigatePlan(event, finger);
    if (!drag || drag.pointerId !== event.pointerId || !project) return;
    if (drag.start.distanceTo(new Vector2(event.clientX, event.clientY)) <= 4) {
      if (drag.raw) {
        drag.raw = undefined;
        this.motionDrag?.(drag.selected,0,0,false);
        this.drawAlignment();
        for (const { mesh, origin } of drag.meshes) mesh.position.copy(origin);
        this.refreshShadows();
        this.draw();
      }
      return;
    }
    if (!this.setPointerRay(event) || Math.abs(this.raycaster.ray.direction.y) < .04) return;
    const point = this.raycaster.ray.intersectPlane(drag.plane, new Vector3());
    if (!point) return;
    drag.raw = { x: point.x - drag.point.x, y: point.z - drag.point.z };
    if(this.motionDrag) {
      this.motionDrag(drag.selected,drag.raw.x,drag.raw.y,false,event.ctrlKey);
      return;
    }
    const { delta, guide } = groupPlacement(project, drag.group, drag.selected, drag.raw,
      dragSnap(this.snap, event.ctrlKey), this.cling && !event.ctrlKey);
    this.drawAlignment(guide);
    for (const { mesh, origin } of drag.meshes) {
      mesh.position.set(origin.x + delta.x, origin.y, origin.z + delta.y);
    }
    this.refreshShadows();
    this.draw();
  };

  private endPick = (event: PointerEvent) => {
    if(this.measuring && event.isPrimary && event.button===0){
      const start=this.pointerStart;
      this.pointerStart=undefined;
      if(start && start.distanceTo(new Vector2(event.clientX,event.clientY))<=6 && this.setPointerRay(event)){
        this.scene.updateMatrixWorld(true);
        const hit=this.plan&&this.raycaster.intersectObjects(this.plan.children.filter(mesh=>mesh.visible),false)[0];
        const point=hit?.point.clone()??this.raycaster.ray.intersectPlane(new Plane(new Vector3(0,1,0),0),new Vector3());
        if(point){if(this.mode==='plan')point.y=0;this.measurement.add(point);this.draw();}
      }
      return;
    }
    this.planTouches.delete(event.pointerId);
    if (this.mode === 'flight') return;
    if (this.drag) {
      if (this.drag.pointerId !== event.pointerId || event.button !== 0) return;
      this.previewMove(event);
      const { selected, group, raw, leaf } = this.drag;
      this.clearDrag();
      if (this.motionDrag) {
        if(raw) this.motionDrag(selected,raw.x,raw.y,true,event.ctrlKey);
        else this.motionDrag(selected,0,0,false);
      } else if (raw) this.onMove(selected, raw, dragSnap(this.snap, event.ctrlKey), this.cling && !event.ctrlKey, group);
      else if (leaf !== undefined && group.length === 1) this.onToggleOpening(selected, leaf);
      return;
    }
    const start = this.pointerStart;
    this.pointerStart = undefined;
    if (!event.isPrimary || event.button !== 0 || !start ||
        start.distanceTo(new Vector2(event.clientX, event.clientY)) > (event.pointerType === 'touch' ? 6 : 4)) return;
    const hit = this.hitAt(event)?.object.userData;
    const id: Selection = hit?.selection ?? null;
    this.onSelect(id, event.shiftKey);
    if (!this.motionDrag && !event.shiftKey && typeof hit?.furnitureLeaf === 'number') this.onToggleOpening(id, hit.furnitureLeaf);
  };

  private drawAlignment(guide?: AlignmentGuide) {
    if (this.alignmentLines) {
      this.alignmentLines.removeFromParent();
      this.alignmentLines.geometry.dispose();
      this.alignmentLines = undefined;
    }
    this.onAlignment(guide ? [guide.x !== undefined ? 'X' : '', guide.y !== undefined ? 'Y' : ''].filter(Boolean).join(' / ') : '');
    if (!guide) return;
    const { x, y, z } = guide;
    const points: Vector3[] = [];
    if (x !== undefined) points.push(new Vector3(x, z, this.bounds.min.z - .5), new Vector3(x, z, this.bounds.max.z + .5));
    if (y !== undefined) points.push(new Vector3(this.bounds.min.x - .5, z, y), new Vector3(this.bounds.max.x + .5, z, y));
    this.alignmentLines = new LineSegments(new BufferGeometry().setFromPoints(points), this.alignmentMaterial);
    this.alignmentLines.renderOrder = 8;
    this.scene.add(this.alignmentLines);
  }

  private clearDrag(keepCapture = false) {
    const drag = this.drag;
    if (!drag) return;
    this.drag = undefined;
    this.drawAlignment();
    for (const { mesh, origin } of drag.meshes) mesh.position.copy(origin);
    const canvas = this.renderer.domElement;
    delete canvas.dataset.dragging;
    if (!keepCapture && canvas.hasPointerCapture(drag.pointerId)) canvas.releasePointerCapture(drag.pointerId);
    this.refreshShadows();
    this.draw();
  }

  private cancelPointer = (event: PointerEvent) => {
    this.planTouches.delete(event.pointerId);
    if (event.pointerId === this.drag?.pointerId) {
      this.motionDrag?.(this.drag.selected,0,0,false);
      this.clearDrag();
    }
    if (event.isPrimary) this.pointerStart = undefined;
  };

  setMeasurement(enabled:boolean){
    this.measuring=enabled;
    this.clearDrag();this.pointerStart=undefined;
    this.measurement.setEnabled(enabled);
    this.draw();
  }

  clearMeasurement(){this.measurement.clear();this.draw();}

  private cancelByKey = (event: KeyboardEvent) => {
    if(event.key==='Escape' && this.measuring){this.clearMeasurement();event.preventDefault();return;}
    if (event.key === 'Escape' && this.drag) {
      event.preventDefault();
      this.motionDrag?.(this.drag.selected,0,0,false);
      this.clearDrag();
    }
  };

  private updateColliders() {
    const restoreOpenings=this.poseOpenings();
    this.colliders = this.plan?.children.flatMap(mesh => {
      if (!(mesh instanceof Mesh)) return [];
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const bounds = mesh.geometry.boundingBox;
      if (!bounds) return [];
      mesh.updateWorldMatrix(true, false);
      // Collide with animated items where they are drawn, not where they were designed.
      const world = mesh.matrixWorld.clone();
      const motion = this.transforms.get(this.motionId(mesh.userData.selection));
      if (motion && mesh.matrixAutoUpdate) world.premultiply(motion);
      const inverse = world.clone().invert();
      const scale = new Vector3().setFromMatrixScale(world);
      return [{
        bounds, scale, worldBounds: bounds.clone().applyMatrix4(world),
        worldToLocal: (point: Vector3) => point.applyMatrix4(inverse),
      }];
    }) ?? [];
    restoreOpenings();
    this.flight.setColliders(this.colliders);
  }

  private flightSpawn() {
    const floor = this.project?.floors.find(item => !item.hidden);
    const center = this.bounds.getCenter(new Vector3());
    const x = floor ? floor.x + floor.w / 2 : center.x;
    const y = (floor?.z ?? 0) + 1.6;
    const z = floor ? floor.y + floor.d / 2 : center.z;
    const candidates = [new Vector3(x, y, z)];
    if (floor) {
      for (const u of [.2, .5, .8]) {
        for (const v of [.2, .5, .8]) candidates.push(new Vector3(floor.x + floor.w * u, y, floor.y + floor.d * v));
      }
    }
    const point = candidates.find(candidate => isClear(candidate, this.colliders))
      ?? new Vector3(center.x, y, this.bounds.max.z + 1);
    return { x: point.x, y: point.y, z: point.z, yaw: 0, pitch: 0 };
  }

  startAutoFlight() {
    if (!this.project) return;
    const position = this.camera.position.clone();
    const direction = this.camera.getWorldDirection(new Vector3());
    const useOrbitPose = this.mode === 'orbit';
    this.setMode('flight');
    if (useOrbitPose && isClear(position, this.colliders)) {
      this.flight.reset({ x: position.x, y: position.y, z: position.z,
        yaw: Math.atan2(-direction.x, -direction.z), pitch: Math.asin(Math.max(-1, Math.min(1, direction.y))) });
    }
    this.flight.startAuto(planAutoFlight(this.project, this.flight.currentPose(), this.bounds, this.colliders));
  }

  setMode(mode: 'plan' | 'orbit' | 'flight') {
    this.flushEdit();
    this.stopNavigation();
    this.planTouches.clear();
    this.stopFocus();
    if (mode === 'flight' && mode === this.mode) return;
    this.clearDrag();
    this.pointerStart = undefined;
    const wasFlying = this.mode === 'flight';
    if (wasFlying) this.flight.leave();
    this.mode = mode;
    this.grid.visible = mode !== 'flight';
    this.grid.setHorizonFade(mode === 'orbit');
    if (this.project && (wasFlying || mode === 'flight')) {
      this.setProject(this.project, false, false);
      const group = this.selectionGroup;
      this.setSelection(group[0] ?? null, group);
    }
    this.refreshShadows();
    this.controls.enabled = mode === 'orbit';
    if (mode === 'flight') {
      this.updateColliders();
      this.camera.near = .045;
      this.camera.updateProjectionMatrix();
      this.flight.enter(this.flightSpawn());
    } else this.frame();
  }

  frame() {
    this.stopNavigation();
    this.controls.maxPolarAngle=Math.PI/2-.015;
    this.stopFocus();
    if (this.mode === 'flight') {
      this.flight.reset(this.flightSpawn());
      return;
    }
    const center = this.bounds.getCenter(new Vector3());
    const radius = Math.max(this.bounds.getSize(new Vector3()).length() / 2, 1);
    const zoom = this.project?.view.zoom ?? 1;
    const aspect = this.aspect();
    const pitch = Math.min(this.project?.view.pitch ?? .87, Math.PI / 2 - .02);
    const yaw = this.project?.view.yaw ?? -.55;
    const halfVertical = this.camera.fov * Math.PI / 360;
    const halfFov = Math.min(halfVertical, Math.atan(Math.tan(halfVertical) * aspect));
    const distance = radius * 1.05 / Math.sin(halfFov) / zoom;
    this.extent = radius * 1.13 / zoom;
    this.planZoom = 1;
    this.camera.near = .002;
    this.camera.far = Math.max(radius * 100, distance * 3);
    this.controls.minDistance = .001;
    this.controls.maxDistance = this.camera.far * .8;
    this.controls.target.copy(center);
    this.camera.position.copy(center).add(new Vector3(
      -Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(yaw) * Math.cos(pitch),
    ).multiplyScalar(distance));
    this.top.up.set(0, 0, -1);
    this.top.position.set(center.x, this.bounds.max.y + radius + 1, center.z);
    this.top.near = .01;
    this.top.far = radius * 5 + 10;
    this.top.lookAt(center);
    this.controls.update();
    this.resize();
  }

  private stopFocus = () => {
    cancelAnimationFrame(this.focusFrame);
    this.focusFrame = 0;
  };

  focusItem(id: Selection) {
    if (!this.plan || this.mode === 'flight' || id === null) return;
    const bounds = new Box3();
    for (const mesh of this.plan.children) {
      if (sameSelection(mesh.userData.selection, id)) bounds.expandByObject(mesh);
    }
    if (bounds.isEmpty()) return;
    this.stopNavigation();
    this.stopFocus();
    const plan = this.mode === 'plan';
    const destination = bounds.getCenter(new Vector3());
    const start = plan ? this.top.position.clone() : this.controls.target.clone();
    if (plan) destination.y = start.y;
    const arm = this.camera.position.clone().sub(start);
    const vertical = new Vector3(0, 1, 0);
    // Keep the arc visible even when the orbit radius is short after close-up navigation.
    const travel = destination.clone().sub(start);
    const arc = new Vector3().crossVectors(vertical, travel).normalize();
    arc.y = .65;
    arc.normalize().multiplyScalar(Math.min(travel.length() * .15, arm.length() * .3, .65));
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const started = performance.now();
    const step = (now: number) => {
      const t = reducedMotion ? 1 : Math.min(1, Math.max(0, (now - started) / 850));
      const eased = t * t * t * (t * (6 * t - 15) + 10);
      if (plan) {
        this.top.position.lerpVectors(start, destination, eased);
      } else {
        this.controls.target.lerpVectors(start, destination, eased)
          .addScaledVector(arc, 4 * eased * (1 - eased));
        this.camera.position.copy(arm).applyAxisAngle(vertical, .23 * eased).add(this.controls.target);
      }
      if (plan || !this.controls.update()) this.draw();
      this.focusFrame = t < 1 ? requestAnimationFrame(step) : 0;
    };
    step(started);
  }

  placementAt(clientX: number, clientY: number) {
    if (this.mode === 'flight') return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return;
    const floors = this.project?.floors.flatMap(floor => {
      if (floor.hidden) return [];
      const point = this.planPointAt(clientX, clientY, floor.z);
      if (!point || !floorContains(floor, point.x, point.y)) return [];
      return [{ ...point, z: floor.z }];
    });
    const floor = floors?.reduce<(typeof floors)[number] | undefined>((highest, item) =>
      !highest || item.z > highest.z ? item : highest, undefined);
    if (floor) return floor;
    const point = this.planPointAt(clientX, clientY, 0);
    return point && { ...point, z: 0 };
  }

  private fitLight(bounds: Box3) {
    const center = bounds.getCenter(new Vector3());
    const radius = Math.max(bounds.getSize(new Vector3()).length() / 2, 1);
    const shadowCamera = this.sunlight.shadow.camera;
    const extent = radius * 1.12;
    this.sunlight.target.position.copy(center);
    const azimuth = this.sunAzimuth * Math.PI / 180;
    const elevation = this.sunElevation * Math.PI / 180;
    const horizontal = Math.cos(elevation);
    this.sunlight.position.copy(center).add(new Vector3(Math.sin(azimuth) * horizontal,
      Math.sin(elevation), Math.cos(azimuth) * horizontal).multiplyScalar(radius * 2.5));
    shadowCamera.left = shadowCamera.bottom = -extent;
    shadowCamera.right = shadowCamera.top = extent;
    shadowCamera.near = radius * .1;
    shadowCamera.far = radius * 4;
    shadowCamera.updateProjectionMatrix();
    this.sunlight.shadow.normalBias = Math.max(.003, radius / 1000);
    this.refreshShadows();
  }

  private refreshShadows() {
    const enabled = this.levels.level!=='wireframe' && this.shadows && this.mode !== 'plan';
    // Keep the shadow node alive across cached render passes.
    this.renderer.shadowMap.enabled = true;
    this.sunlight.shadow.intensity = enabled ? 1 : 0;
    this.sunlight.shadow.needsUpdate = true;
  }

  // The perspective view as a camera point. The flat plan has none.
  viewPose(): CameraView|undefined {
    if(this.mode==='plan') return;
    const {x,y,z}=this.camera.position;
    const direction=this.camera.getWorldDirection(new Vector3());
    const degrees=(radians:number)=>Math.round(radians*180000/Math.PI)/1000;
    const metres=(value:number)=>Math.round(value*1000)/1000;
    return {x:metres(x),y:metres(z),z:metres(y),
      rx:degrees(Math.asin(Math.max(-1,Math.min(1,direction.y)))),
      rz:degrees(Math.atan2(-direction.x,-direction.z))};
  }

  showCamera(view: CameraView) {
    if(this.mode==='plan') return;
    this.stopFocus();
    const pitch=view.rx*Math.PI/180, yaw=view.rz*Math.PI/180;
    if(this.mode==='flight') {
      this.flight.place({x:view.x,y:view.z,z:view.y,yaw,pitch});
      return;
    }
    // Keep the orbit distance, so that dragging continues from the shown view.
    const distance=this.camera.position.distanceTo(this.controls.target);
    this.camera.position.set(view.x,view.z,view.y);
    this.camera.rotation.set(pitch,yaw,0,'YXZ');
    this.controls.target.copy(this.camera.position)
      .addScaledVector(this.camera.getWorldDirection(new Vector3()),distance);
    this.draw();
  }

  private frameListener?: (canvas: HTMLCanvasElement) => void;

  // Hands every drawn frame to the listener, without the selection outline.
  captureFrames(listener: (canvas: HTMLCanvasElement) => void) {
    this.frameListener=listener;
    this.outlineMaterial.visible=false;
    this.draw();
    return ()=>{
      this.frameListener=undefined;
      this.outlineMaterial.visible=true;
      this.draw();
    };
  }

  watchProjection(listener: () => void) {
    this.projectionListener = listener;
    return () => {
      if (this.projectionListener === listener) this.projectionListener = undefined;
    };
  }

  get viewportWidth() { return this.host.clientWidth; }

  get viewportHeight() { return this.host.clientHeight; }

  projectPlanPoint(x: number, y: number, elevation: number, allowOutside=false) {
    const camera = this.mode === 'plan' ? this.top : this.camera;
    const point = new Vector3(x, elevation, y).project(camera);
    if (point.z < -1 || point.z > 1 || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
    if (!allowOutside && (Math.abs(point.x) > 1.1 || Math.abs(point.y) > 1.1)) return;
    return { x: (point.x + 1) * this.host.clientWidth / 2, y: (1 - point.y) * this.host.clientHeight / 2 };
  }

  planPointAt(clientX: number, clientY: number, elevation: number) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const pointer = new Vector2((clientX - rect.left) / rect.width * 2 - 1, 1 - (clientY - rect.top) / rect.height * 2);
    const raycaster = new Raycaster();
    raycaster.setFromCamera(pointer, this.mode === 'plan' ? this.top : this.camera);
    if (Math.abs(raycaster.ray.direction.y) < .04) return;
    const hit = raycaster.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -elevation), new Vector3());
    return hit ? { x: hit.x, y: hit.z } : undefined;
  }

  planMetersPerPixel(x: number, y: number, elevation: number) {
    const height = Math.max(1, this.host.clientHeight);
    if (this.mode === 'plan') return (this.top.top - this.top.bottom) / height;
    const distance = this.camera.position.distanceTo(new Vector3(x, elevation, y));
    return 2 * Math.tan(this.camera.fov * Math.PI / 360) * Math.max(.1, distance) / height;
  }

  private edit?: {key:string;matrix:Matrix4};
  private pendingEdit?:Project;
  private editTimer=0;
  private editFrame=0;
  private tints=new Map<Mesh,MeshStandardMaterial>();

  private clearEdit(){
    cancelAnimationFrame(this.editFrame);
    clearTimeout(this.editTimer);
    this.pendingEdit=undefined;
    this.edit=undefined;
    for(const [mesh,original] of this.tints){
      if(!Array.isArray(mesh.material))mesh.material.dispose();
      mesh.material=original;
    }
    this.tints.clear();
  }

  cancelPreview(){
    if(this.pendingEdit)this.flushEdit();
    else if(this.edit){this.edit=undefined;this.refreshShadows();this.draw();}
  }

  flushEdit(){
    if(!this.pendingEdit)return;
    this.setProject(this.pendingEdit,false,false);
    this.setSelection(this.selectionGroup[0]??null,this.selectionGroup);
  }

  // The editor already owns the latest values. Only defer the expensive
  // geometry tessellation and lighting while a property is being scrubbed.
  private openingFrame=false;
  private replaceStudioObject(next:Project,item:Project['objects'][number]){
    const plan=this.plan!;
    const removed=new Set(plan.children.filter((o):o is Mesh=>o instanceof Mesh&&o.userData.selection===item.id));
    if(!removed.size)return false;
    const replacement=createPlan({...next,objects:[item],walls:[],floors:[],windows:[],doors:[]});
    this.clearOutlines();
    this.outlinedPlan=undefined;
    this.releaseBatches();
    const retained=this.levels.detach(removed);
    const materials=new Set([...removed].map(m=>m.material as MeshStandardMaterial));
    const index=plan.children.indexOf([...removed][0]);
    for(const m of removed){plan.remove(m);m.geometry.dispose();}
    // The original plan can share a material or texture across multiple items.
    const live=new Set([...retained,...plan.children.flatMap(o=>o instanceof Mesh?[o.material]:[])]);
    const maps=new Set([...live].map(m=>m.map));
    for(const m of materials)if(!live.has(m)){
      if(m.map&&!maps.has(m.map))m.map.dispose();
      m.dispose();
    }
    this.levels.apply(replacement);
    const children=[...replacement.children];
    for(const child of children)plan.add(child);
    plan.children.splice(index,0,...plan.children.splice(plan.children.length-children.length));
    this.project=next;
    this.bounds.setFromObject(plan);
    this.fitLight(this.bounds);
    this.refreshShadows();
    this.openings.apply(plan.children.flatMap(m=>m.userData.opening?[m.userData.opening as OpeningMotion]:[]),false);
    if(this.bake)void this.bake.start(()=>this.plan,true);
    return true;
  }

  setEditorProject(next:Project,reset:boolean){
    if(reset && !this.openingFrame){
      // Project, camera, selection and lighting effects run in one React commit.
      // Submit one complete frame instead of several intermediate GPU passes.
      this.openingFrame=true;
      queueMicrotask(()=>{
        if(!this.openingFrame)return;
        this.openingFrame=false;
        this.draw();
      });
    }
    const prev=this.project,id=this.selectionGroup[0];
    // Rules affect validation only. Preserve an existing light map on rule edits.
    if(!reset && prev && !this.pendingEdit && prev.objects.length===next.objects.length &&
      prev.objects.some((o,i)=>o.rules!==next.objects[i].rules) &&
      Object.keys(prev).every(k=>k==='objects'||prev[k as keyof Project]===next[k as keyof Project]) &&
      prev.objects.every((o,i)=>{
        const other=next.objects[i];
        return o===other || [...Object.keys(o),...Object.keys(other)].every(k=>k==='rules'||
          o[k as keyof typeof o]===other[k as keyof typeof other]);
      })){
      this.project=next;
      return;
    }
    if(!reset && prev && this.plan && typeof id==='number' && this.selectionGroup.length===1 &&
      !this.transforms.size && this.mode!=='flight' && this.levels.level!=='wireframe' &&
      prev.view===next.view && prev.walls===next.walls && prev.floors===next.floors &&
      prev.windows===next.windows && prev.doors===next.doors && prev.objects.length===next.objects.length){
      const before=prev.objects.find(o=>o.id===id),after=next.objects.find(o=>o.id===id);
      if(before&&after&&!after.hidden&&!this.pendingEdit&&this.levels.level!=='webgpu'&&
        (!this.bake||this.bake.hasMap)&&(before.components!==after.components||before.studioParts!==after.studioParts)&&
        prev.objects.every((o,i)=>o===before?next.objects[i]===after:o===next.objects[i])&&
        this.replaceStudioObject(next,after))return;
      const shape=({x,y,z,w,h,d,a,color,asset,components,...rest}:Project['objects'][number])=>JSON.stringify(rest);
      if(before && after && before!==after && before.asset===after.asset && before.components===after.components && shape(before)===shape(after) &&
        prev.objects.every((o,i)=>o.id===id?next.objects[i]===after:o===next.objects[i])){
        if(before.color!==after.color || this.tints.size){
          for(const mesh of this.plan.children){
            if(!(mesh instanceof Mesh) || mesh.userData.selection!==id || mesh.userData.partColor || !mesh.material.isMeshStandardMaterial)continue;
            if(!this.tints.has(mesh)){
              // Materials may be shared by other chairs. Preserve PBR fields
              // that NodeMaterial.clone() alone does not copy.
              const source=mesh.material;
              const tint=source.clone();
              const proto=source.isMeshPhysicalMaterial?MeshPhysicalMaterial.prototype:MeshStandardMaterial.prototype;
              proto.copy.call(tint,source);
              this.tints.set(mesh,source);
              mesh.material=tint;
            }
            mesh.material.color.set(after.color).multiplyScalar(mesh.userData.shade??1);
            if(mesh.userData.assetColor)mesh.material.color.multiply(new Color(mesh.userData.assetColor));
          }
        }
        this.pendingEdit=next;
        clearTimeout(this.editTimer);
        cancelAnimationFrame(this.editFrame);
        this.previewTransform(next,id);
        // First use of a new material may compile a GPU pipeline. Start
        // measuring inactivity only after the preview has reached a frame.
        this.editFrame=requestAnimationFrame(()=>{
          this.editTimer=window.setTimeout(()=>this.flushEdit(),300);
        });
        return;
      }
    }
    this.setProject(next,reset);
  }

  previewTransform(project: Project, selection: Selection) {
    const a=this.project && transformTarget(this.project,selection);
    const b=transformTarget(project,selection);
    if(!a || !b || !a.w || !a.d || !a.h){
      this.setProject(project,false,false);
      this.setSelection(selection);
      return;
    }
    const rad=Math.PI/180;
    const matrix=new Matrix4().makeTranslation(b.x,b.z,b.y)
      .multiply(new Matrix4().makeRotationY(-b.a*rad))
      .scale(new Vector3(b.w/a.w,b.h/a.h,b.d/a.d))
      .multiply(new Matrix4().makeRotationY(a.a*rad))
      .multiply(new Matrix4().makeTranslation(-a.x,-a.z,-a.y));
    this.edit=project===this.project?undefined:{key:this.motionId(selection),matrix};
    this.refreshShadows();
    this.draw();
  }

  private aspect() {
    return Math.max(1, this.host.clientWidth) / Math.max(1, this.host.clientHeight);
  }

  private surfaceDistance(){
    if(!this.plan)return Infinity;
    this.viewRay.setFromCamera(this.viewCenter,this.camera);
    this.viewRay.near=this.camera.near;
    return this.viewRay.intersectObjects(this.plan.children,false)[0]?.distance ?? Infinity;
  }

  navigationKey({code,shiftKey}:KeyboardEvent){
    this.fastNavigation=shiftKey;
    if(this.mode==='flight' || !['KeyW','KeyS','KeyA','KeyD','KeyQ','KeyE','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(code))return false;
    this.stopFocus();
    this.navigationKeys.add(code);
    if(!this.navigationFrame){
      this.lastNavigation=performance.now()-1000/60;
      this.navigate(this.lastNavigation+1000/60);
    }
    return true;
  }

  private releaseNavigation=(event:KeyboardEvent)=>{
    this.fastNavigation=event.shiftKey;
    this.navigationKeys.delete(event.code);
    if(!this.navigationKeys.size)this.stopNavigation();
  };

  stopNavigation=()=>{
    this.fastNavigation=false;
    this.navigationKeys.clear();
    cancelAnimationFrame(this.navigationFrame);
    this.navigationFrame=0;
  };

  private navigate=(now:number)=>{
    const speedFactor=navigationBoost(this.fastNavigation);
    const dt=Math.max(0,Math.min(.05,(now-this.lastNavigation)/1000))*speedFactor;
    this.lastNavigation=now;
    this.navigationFrame=requestAnimationFrame(this.navigate);
    const axis=(a:string,b:string)=>Number(this.navigationKeys.has(a))-Number(this.navigationKeys.has(b));
    const forward=axis('ArrowUp','ArrowDown'), turn=axis('ArrowLeft','ArrowRight');
    const tilt=axis('KeyW','KeyS'), side=axis('KeyD','KeyA');
    const rise=axis('KeyE','KeyQ');
    if(this.mode==='plan'){
      if(rise){
        this.scalePlan(Math.exp(-rise*dt*1.5));
        this.updatePlanProjection(this.aspect());
      }
      const delta=new Vector3(side-turn,0,-forward-tilt).normalize();
      this.top.position.addScaledVector(delta,dt*this.top.top);
      this.draw();
      return;
    }
    const distance=this.controls.getDistance();
    const direction=this.camera.getWorldDirection(new Vector3());
    const yaw=Math.atan2(-direction.x,-direction.z)+turn*dt*1.6;
    const limit=Math.PI/2-.025;
    const pitch=Math.max(-limit,Math.min(limit,Math.asin(direction.y)+tilt*dt*1.3));
    const sin=Math.sin(yaw),cos=Math.cos(yaw);
    const movement=new Vector3(side*cos-forward*sin,rise,-side*sin-forward*cos).normalize();
    if(forward || side || rise){
      this.camera.position.addScaledVector(movement,dt*movementSpeed(this.surfaceDistance(),distance));
    }
    direction.set(-sin*Math.cos(pitch),Math.sin(pitch),-cos*Math.cos(pitch));
    this.controls.maxPolarAngle=Math.PI/2+Math.max(-.015,pitch);
    this.controls.target.copy(this.camera.position).addScaledVector(direction,distance);
    this.controls.update();
  };

  private orbitChanged = () => {
    // Keep a metre of dolly travel ahead even after passing the initial pivot.
    // Moving the pivot along the viewing ray leaves the current image unchanged.
    if(this.mode==='orbit' && this.controls.getDistance()<1){
      this.camera.getWorldDirection(this.controls.target).add(this.camera.position);
    }
    this.draw();
  };

  private scalePlan(factor:number){
    const zoom=this.planZoom*factor;
    if(Number.isFinite(zoom) && zoom>0)this.planZoom=Math.max(.1,zoom);
  }

  private focusWheelDepth = (event:WheelEvent) => {
    if(this.mode!=='orbit' || !this.controls.enabled || !this.controls.enableZoom ||
      !event.deltaY || !this.plan || !this.setPointerRay(event))return;
    // Match OrbitControls' idle check while dragging (state is absent from its typings).
    if('state' in this.controls && this.controls.state!==-1)return;
    // OrbitControls uses the pivot distance for each wheel step. Shorten
    // the arm along the viewing axis before it dollies along the cursor ray.
    const radius=this.controls.getDistance();
    const ray=this.viewRay;
    ray.ray.copy(this.raycaster.ray);
    ray.near=this.camera.near;
    ray.far=radius;
    const hit=ray.intersectObjects(this.plan.children,false)[0];
    ray.far=Infinity;
    if(!hit)return;
    const direction=this.camera.getWorldDirection(new Vector3());
    this.controls.target.copy(this.camera.position).addScaledVector(direction,hit.distance);
  };

  private zoomWheel = (event: WheelEvent) => {
    if (event.ctrlKey || event.metaKey) event.preventDefault();
    if (this.mode !== 'plan' || event.target !== this.renderer.domElement) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.host.clientHeight : 1;
    this.stopFocus();
    const anchor=this.planPointAt(event.clientX,event.clientY,0);
    this.scalePlan(Math.exp(-Math.max(-100, Math.min(100, event.deltaY * unit)) * .003));
    this.updatePlanProjection(this.aspect());
    const after=this.planPointAt(event.clientX,event.clientY,0);
    if(anchor && after){
      this.top.position.x+=anchor.x-after.x;
      this.top.position.z+=anchor.y-after.y;
    }
    this.draw();
  };

  zoomBy(factor: number) {
    if (this.mode === 'flight') return;
    this.stopFocus();
    if (this.mode === 'plan') {
      this.scalePlan(factor);
      this.updatePlanProjection(this.aspect());
      this.draw();
    } else {
      if (factor > 1) this.controls.dollyIn(1 / factor);
      else this.controls.dollyOut(factor);
      if(!this.controls.update())this.draw();
    }
  }

  private resize = () => {
    if(this.recovering||this.disposed)return;
    const width = Math.max(1, this.host.clientWidth);
    const height = Math.max(1, this.host.clientHeight);
    const aspect = this.aspect();
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.setSize(width, height, false);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.updatePlanProjection(aspect);
    this.draw();
  };

  private updatePlanProjection(aspect: number) {
    this.top.top = this.extent / (Math.min(aspect, 1) * this.planZoom);
    this.top.bottom = -this.top.top;
    this.top.right = this.top.top * aspect;
    this.top.left = -this.top.right;
    this.top.updateProjectionMatrix();
  }

  private transforms = new Map<string, Matrix4>();
  private openPoses = new Map<string, number>();
  alignMotion(target:Target,pose:Pose,all:Target[],at:(t:Target)=>Pose,x:number,y:number,free:boolean,done:boolean){
    const delta={x,y};
    if(this.snap && !free){
      if(x)delta.x=Math.round((pose.x+x)*20)/20-pose.x;
      if(y)delta.y=Math.round((pose.y+y)*20)/20-pose.y;
    }
    if(!this.cling || free){
      if(!done)this.drawAlignment();
      return delta;
    }
    // Align the animated bounds at this instant, never the saved design pose.
    const bounds=(t:Target,p:Pose):Edges=>{
      const f=t.frame;
      const matrix=motionMatrix(t,p)
        .multiply(new Matrix4().makeTranslation(f.x,f.z+f.h/2,f.y))
        .multiply(new Matrix4().makeRotationY(-f.a*Math.PI/180));
      const half=new Vector3(f.w/2,f.h/2,f.d/2);
      const {min,max}=new Box3(half.clone().negate(),half).applyMatrix4(matrix);
      return {minX:min.x,maxX:max.x,minY:min.z,maxY:max.z,z:min.y};
    };
    // Playback is paused while dragging. Reuse the neighbors until release.
    const neighbors=this.drag?.neighbors ?? all.filter(t=>t!==target && !t.item.hidden)
      .map(t=>bounds(t,at(t)));
    if(this.drag)this.drag.neighbors=neighbors;
    const placement=alignEdges(bounds(target,pose),neighbors,delta);
    if(!done)this.drawAlignment(placement.guide);
    return placement.delta;
  }

  motionDrag?: (id: NonNullable<Selection>, x:number, y:number, done:boolean, free?:boolean) => void;

  showMotion(poses: [Target,Pose][]) {
    // The bake belongs to the design geometry. Animate its existing meshes
    // and refresh only live shadows, even while a bake is still in progress.
    this.transforms.clear();
    this.openPoses.clear();
    for (const [target,p] of poses) {
      if(p.open!==undefined) this.openPoses.set(this.motionId(target.id),p.open);
      this.transforms.set(this.motionId(target.id),motionMatrix(target,p));
    }
    if(this.mode==='flight')this.updateColliders();
    this.refreshShadows();
    this.draw();
  }

  // Shows animated doors and leaves without touching the design state.
  // The returned function puts them back.
  private poseOpenings() {
    const restore:(()=>void)[]=[];
    if(this.openPoses.size) for(const mesh of this.plan?.children ?? []) {
      const opening=mesh.userData.opening as OpeningMotion|undefined;
      const value=this.openPoses.get(this.motionId(mesh.userData.selection));
      if(!opening || value===undefined) continue;
      opening.apply(value);
      restore.push(()=>opening.apply(this.openings.value(opening.key) ?? opening.target));
    }
    return ()=>restore.forEach(undo=>undo());
  }

  private motionId(id: Selection) {
    return typeof id === 'number' ? String(id) : id ? id.kind+id.index : '';
  }

  private watchGpu(){
    const device=(this.renderer.backend as unknown as {device?:GPUDevice}).device;
    if(!device)return;
    const renderer=this.renderer;
    const recover=()=>{if(!this.disposed&&this.renderer===renderer)void this.fallbackToWebGL();};
    renderer.onDeviceLost=recover;
    void device.lost.then(recover);
    this.gpuError=(event)=>{
      console.warn('WebGPU render error',(event as GPUUncapturedErrorEvent).error?.message);
      recover();
    };
    device.addEventListener('uncapturederror',this.gpuError);
  }

  private unwatchGpu(){
    const device=(this.renderer.backend as unknown as {device?:GPUDevice}).device;
    if(device&&this.gpuError)device.removeEventListener('uncapturederror',this.gpuError);
    this.gpuError=undefined;
  }

  private async fallbackToWebGL(){
    if(this.recovering||this.disposed)return;
    this.recovering=true;
    await Promise.resolve(); // leave the current draw and restore original mesh layers first
    if(this.disposed)return;
    const previous=this.renderer;
    const canvas=previous.domElement;
    this.unwatchGpu();
    this.bake?.clear();
    this.bake=undefined;
    this.photoRevision++;
    this.photo?.dispose();
    this.photo=undefined;
    this.clearEdit();
    this.clearDrag();
    this.releaseBatches();
    this.levels.dispose();
    this.roomLens?.dispose();
    this.roomLens=undefined;
    this.clearOutlines();
    if(this.plan){this.scene.remove(this.plan);disposePlan(this.plan);this.plan=undefined;}
    this.sunlight.shadow.dispose();
    this.sunlight.shadow.map=null;
    this.sunlight.shadow.mapPass=null;
    this.controls.disconnect();
    this.unbindCanvas(canvas);
    try{previous.dispose();}catch{ /* the native device is already lost */ }
    try{
      const replacement=await restoreViewport();
      if(this.disposed){replacement.dispose();return;}
      canvas.remove();
      this.renderer=replacement;
      replacement.shadowMap.type=PCFShadowMap;
      replacement.domElement.dataset.renderer='webgl2';
      this.levels=new RenderLevels(replacement,this.scene,this.camera);
      this.controls.connect(replacement.domElement);
      this.flight.bindCanvas(replacement.domElement);
      this.bindCanvas();
      this.refreshShadows();
      this.recovering=false;
      this.resize();
      if(this.project){
        this.setProject(this.project,false,false);
        this.setSelection(this.selectionGroup.at(-1)??null,this.selectionGroup);
      }
      this.renderReport?.({label:'WebGPU bağlantısı kesildi. WebGL2 üzerinden Solid görünümüne geçildi.',fallback:true});
    }catch(error){
      console.error(error);
      this.renderReport?.({label:'WebGL2 başlatılamadı. Uygulamayı yeniden açın.',fallback:true});
    }
  }

  private unbindCanvas(canvas:HTMLCanvasElement){
    canvas.removeEventListener('webglcontextlost',this.contextLost);
    canvas.removeEventListener('webglcontextrestored',this.contextRestored);
    canvas.removeEventListener('dblclick',this.toggleAtPointer);
    canvas.removeEventListener('pointerdown',this.beginPick,true);
    canvas.removeEventListener('pointerup',this.endPick);
    canvas.removeEventListener('pointermove',this.previewMove);
    canvas.removeEventListener('pointercancel',this.cancelPointer);
    canvas.removeEventListener('lostpointercapture',this.cancelPointer);
    canvas.removeEventListener('wheel',this.focusWheelDepth,true);
  }

  private contextLost = (event:Event) => {
    event.preventDefault();
    this.clearEdit();
    if(this.levels.level==='webgpu'){
      this.bake?.recover();
      this.levels.resetTargets();
    }
    // The node backend only signals device loss. Release it while the
    // context is already lost so its dispose cannot invalidate a new one.
    this.releaseBatches();
    this.levels.dispose();
    this.roomLens?.dispose();
    this.roomLens=undefined;
    this.clearOutlines();
    if(this.plan){
      this.scene.remove(this.plan);
      disposePlan(this.plan);
      this.plan=undefined;
    }
    this.renderer.dispose();
  };

  private contextRestored = async () => {
    const level=this.levels.level;
    const canvas=this.renderer.domElement;
    const renderer=await restoreViewport(canvas);
    if(!canvas.isConnected){renderer.dispose();return;}
    this.renderer=renderer;
    renderer.shadowMap.type=PCFShadowMap;
    this.levels=new RenderLevels(renderer,this.scene,this.camera);
    this.levels.set(level);
    this.refreshShadows();
    this.resize();
    if(this.project){
      this.setProject(this.project,false,false);
      const group=this.selectionGroup;
      this.setSelection(group[0]??null,group);
    }
  };

  private pixelRatio(){
    const native=Math.min(window.devicePixelRatio,2);
    // Supersample technical views on 1x screens without multiplying the cost
    // on HiDPI displays or large desktop windows.
    if(!('device' in this.renderer.backend))return native;
    const pixels=Math.max(1,this.host.clientWidth*this.host.clientHeight);
    return Math.max(native,Math.min(1.5,Math.sqrt(2400000/pixels)));
  }

  private updateResolution(){
    const {renderer}=this;
    const ratio=this.pixelRatio();
    if(renderer.getPixelRatio()!==ratio)renderer.setPixelRatio(ratio);
  }

  private drawPreparedFrame(){
    // Compile the selection line with the actual MRT and depth formats.
    // A zero-length segment has no coverage and cannot change the image.
    const geometry=new BufferGeometry().setFromPoints([new Vector3(),new Vector3()]);
    const line=new LineSegments(geometry,this.outlineMaterial);
    line.frustumCulled=false;
    this.scene.add(line);
    try{this.draw();}
    finally{line.removeFromParent();geometry.dispose();}
  }

  private draw = () => {
    if(this.openingFrame || this.recovering || this.disposed)return;
    if((this.renderer.getContext() as WebGL2RenderingContext)?.isContextLost?.())return;
    this.camera.updateMatrix();
    this.updateResolution();
    // Compose with current door/leaf poses without modifying design transforms.
    const changed = [];
    const restoreOpenings=this.poseOpenings();
    if(this.edit || this.transforms.size) for(const mesh of this.plan?.children ?? []) {
      const key=this.motionId(mesh.userData.selection);
      const matrix=this.edit?.key===key?this.edit.matrix:this.transforms.get(key);
      if(!matrix || !mesh.matrixAutoUpdate) continue;
      mesh.updateMatrix();
      mesh.matrix.premultiply(matrix);
      mesh.matrixAutoUpdate=false;
      changed.push(mesh);
    }
    try{
      if(this.plan && this.levels.level!=='wireframe' && !('device' in this.renderer.backend))this.batches.begin(this.scene,this.plan,this.tints);
      if (this.mode === 'flight' && this.flight.roomLens > 0) {
        this.roomLens ??= new RoomLens();
        this.roomLens.render(this.renderer, this.scene, this.camera, this.flight.roomLens);
      } else {
        if(this.mode==='plan')this.renderer.render(this.scene,this.top);
        else this.levels.render(this.shadows && !!this.plan?.children.length);
      }
      // Copy before the browser presents and clears the drawing buffer.
      this.frameListener?.(this.renderer.domElement);
    }catch(error){
      if('device' in this.renderer.backend){console.warn(error);void this.fallbackToWebGL();}else throw error;
    }finally{
      this.batches.end();
      for(const mesh of changed) {
        mesh.matrixAutoUpdate=true;
        mesh.updateMatrix();
      }
      restoreOpenings();
    }
    const canvas=this.renderer.domElement;
    if(canvas.hasAttribute("data-profile")){
      canvas.dataset.profile=String(this.renderer.info.render.triangles);
      canvas.dataset.frames=String(Number(canvas.dataset.frames??0)+1);
    }
    this.measurement.render(this.mode==='plan'?this.top:this.camera);
    this.projectionListener?.();
  };

  dispose() {
    this.disposed=true;
    this.unwatchGpu();
    this.measurement.dispose();
    this.openingFrame=false;
    this.clearEdit();
    this.bake?.clear();
    this.photoRevision++;
    this.photo?.dispose();
    this.photo=undefined;
    this.stopFocus();
    this.controls.removeEventListener('start', this.stopFocus);
    this.clearDrag();
    this.flight.dispose();
    this.openings.dispose();
    window.removeEventListener('keydown', this.cancelByKey);
    this.stopNavigation();
    window.removeEventListener('keyup', this.releaseNavigation);
    window.removeEventListener('focusin', this.stopNavigation);
    window.removeEventListener('wheel', this.zoomWheel);
    this.renderer.domElement.removeEventListener('wheel',this.focusWheelDepth,true);
    this.observer.disconnect();
    this.controls.removeEventListener('change', this.orbitChanged);
    this.controls.dispose();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.contextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.contextRestored);
    this.clearOutlines();
    this.outlineMaterial.dispose();
    this.alignmentMaterial.dispose();
    this.sunlight.shadow.dispose();
    this.releaseBatches();
    this.levels.dispose();
    if (this.plan) disposePlan(this.plan);
    this.renderer.domElement.removeEventListener('dblclick', this.toggleAtPointer);
    this.renderer.domElement.removeEventListener('pointerdown', this.beginPick, true);
    this.renderer.domElement.removeEventListener('pointerup', this.endPick);
    this.renderer.domElement.removeEventListener('pointermove', this.previewMove);
    this.renderer.domElement.removeEventListener('pointercancel', this.cancelPointer);
    this.renderer.domElement.removeEventListener('lostpointercapture', this.cancelPointer);
    this.grid.dispose();
    this.roomLens?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
