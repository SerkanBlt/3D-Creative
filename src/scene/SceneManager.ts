import {
  Box3, Color, DirectionalLight, HemisphereLight, OrthographicCamera,
  EdgesGeometry, LineBasicMaterial, LineSegments, Mesh, PCFShadowMap, PerspectiveCamera, Plane, Raycaster, Scene, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Project } from '../project/schema';
import { sameSelection, type Selection } from '../project/architecture';
import { isMovedTogether, placementDelta, type PlanDelta } from '../project/movement';
import { createPlan, disposePlan } from './geometry';

interface Drag {
  pointerId: number;
  selected: Exclude<Selection, null>;
  start: Vector2;
  point: Vector3;
  plane: Plane;
  meshes: { mesh: Mesh; origin: Vector3 }[];
  raw?: PlanDelta;
}

export class SceneManager {
  private readonly scene = new Scene();
  private readonly sunlight = new DirectionalLight('#fff1df', 2.2);
  private readonly renderer = new WebGLRenderer({ antialias: true });
  private readonly camera = new PerspectiveCamera(42);
  private readonly top = new OrthographicCamera();
  private readonly controls = new OrbitControls(this.camera, this.renderer.domElement);
  private readonly observer: ResizeObserver;
  private readonly bounds = new Box3();
  private plan?: ReturnType<typeof createPlan>;
  private project?: Project;
  private mode: 'plan' | 'orbit' = 'orbit';
  private extent = 1;
  private readonly raycaster = new Raycaster();
  private readonly outlineMaterial = new LineBasicMaterial({ color: '#5fda84', toneMapped: false });
  private outlines: LineSegments<EdgesGeometry, LineBasicMaterial>[] = [];
  private pointerStart?: Vector2;
  private drag?: Drag;
  private moveTool = false;
  private snap = true;
  private shadows = true;

  constructor(private readonly host: HTMLElement, private readonly onSelect: (id: Selection) => void,
    private readonly onMove: (id: Selection, delta: PlanDelta, snap: boolean) => void) {
    this.sunlight.castShadow = true;
    this.sunlight.shadow.mapSize.set(1024, 1024);
    this.sunlight.shadow.bias = -.0002;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.scene.add(new HemisphereLight('#edf3ff', '#7c6856', 1.55), this.sunlight, this.sunlight.target);
    this.renderer.domElement.setAttribute('aria-label', '3D sahne');
    this.renderer.domElement.addEventListener('webglcontextrestored', this.draw);
    this.host.append(this.renderer.domElement);
    this.renderer.domElement.addEventListener('pointerdown', this.beginPick, true);
    this.renderer.domElement.addEventListener('pointerup', this.endPick);
    this.renderer.domElement.addEventListener('pointermove', this.previewMove);
    this.renderer.domElement.addEventListener('pointercancel', this.cancelPointer);
    this.renderer.domElement.addEventListener('lostpointercapture', this.cancelPointer);
    window.addEventListener('keydown', this.cancelByKey);
    this.controls.maxPolarAngle = Math.PI / 2 - .015;
    this.controls.minPolarAngle = .015;
    this.controls.addEventListener('change', this.draw);
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(host);
  }

  setProject(project: Project, resetView: boolean) {
    this.clearDrag();
    const next = createPlan(project);
    this.clearOutlines();
    if (this.plan) {
      this.scene.remove(this.plan);
      disposePlan(this.plan);
    }
    this.scene.add(next);
    this.plan = next;
    this.project = project;
    this.bounds.setFromObject(next);
    if (this.bounds.isEmpty()) this.bounds.set(new Vector3(-2, 0, -2), new Vector3(2, 1, 2));
    this.scene.background = new Color(project.view.darkScene ? '#202731' : '#deded6');
    this.fitLight(this.bounds);
    if (resetView) this.setMode(project.view.is2D ? 'plan' : 'orbit');
    else this.draw();
  }

  setSelection(id: Selection) {
    this.clearOutlines();
    if (id !== null) {
      for (const object of this.plan?.children ?? []) {
        if (object instanceof Mesh && sameSelection(object.userData.selection ?? null, id)) {
          const outline = new LineSegments(new EdgesGeometry(object.geometry), this.outlineMaterial);
          object.add(outline);
          this.outlines.push(outline);
        }
      }
    }
    this.draw();
  }

  private clearOutlines() {
    for (const outline of this.outlines) {
      outline.removeFromParent();
      outline.geometry.dispose();
    }
    this.outlines = [];
  }

  setShadows(enabled: boolean) {
    this.shadows = enabled;
    this.refreshShadows();
    this.draw();
  }

  setMoveTool(enabled: boolean, snap: boolean) {
    if (!enabled) this.clearDrag();
    this.moveTool = enabled;
    this.snap = snap;
  }

  private setPointerRay(event: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    const pointer = new Vector2(
      (event.clientX - rect.left) / rect.width * 2 - 1,
      -(event.clientY - rect.top) / rect.height * 2 + 1,
    );
    this.raycaster.setFromCamera(pointer, this.mode === 'orbit' ? this.camera : this.top);
    return true;
  }

  private hitAt(event: PointerEvent) {
    if (!this.plan || !this.setPointerRay(event)) return undefined;
    return this.raycaster.intersectObjects(this.plan.children, false)[0];
  }

  private beginPick = (event: PointerEvent) => {
    if (!event.isPrimary || this.drag) return;
    this.pointerStart = event.button === 0 ? new Vector2(event.clientX, event.clientY) : undefined;
    const project = this.project;
    if (!this.pointerStart || !this.moveTool || !project || !this.plan) return;
    const hit = this.hitAt(event);
    const selected: Selection = hit?.object.userData.selection ?? null;
    if (!hit || selected === null || Math.abs(this.raycaster.ray.direction.y) < .04) return;

    const meshes = this.plan.children.flatMap(mesh =>
      mesh instanceof Mesh && isMovedTogether(project, selected, mesh.userData.selection ?? null)
        ? [{ mesh, origin: mesh.position.clone() }] : []);
    this.drag = {
      pointerId: event.pointerId, selected, start: this.pointerStart, point: hit.point,
      plane: new Plane(new Vector3(0, 1, 0), -hit.point.y), meshes,
    };
    this.pointerStart = undefined;
    this.renderer.domElement.setPointerCapture(event.pointerId);
    this.renderer.domElement.dataset.dragging = 'true';
    event.stopImmediatePropagation();
    this.onSelect(selected);
  };

  private previewMove = (event: PointerEvent) => {
    const { drag, project } = this;
    if (!drag || drag.pointerId !== event.pointerId || !project) return;
    if (drag.start.distanceTo(new Vector2(event.clientX, event.clientY)) <= 4) {
      if (drag.raw) {
        drag.raw = undefined;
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
    const delta = placementDelta(project, drag.selected, drag.raw, this.snap && !event.ctrlKey);
    for (const { mesh, origin } of drag.meshes) {
      mesh.position.set(origin.x + delta.x, origin.y, origin.z + delta.y);
    }
    this.refreshShadows();
    this.draw();
  };

  private endPick = (event: PointerEvent) => {
    if (this.drag) {
      if (this.drag.pointerId !== event.pointerId || event.button !== 0) return;
      this.previewMove(event);
      const { selected, raw } = this.drag;
      this.clearDrag();
      if (raw) this.onMove(selected, raw, this.snap && !event.ctrlKey);
      return;
    }
    const start = this.pointerStart;
    this.pointerStart = undefined;
    if (!event.isPrimary || event.button !== 0 || !start ||
        start.distanceTo(new Vector2(event.clientX, event.clientY)) > 4) return;
    this.onSelect(this.hitAt(event)?.object.userData.selection ?? null);
  };

  private clearDrag() {
    const drag = this.drag;
    if (!drag) return;
    this.drag = undefined;
    for (const { mesh, origin } of drag.meshes) mesh.position.copy(origin);
    const canvas = this.renderer.domElement;
    delete canvas.dataset.dragging;
    if (canvas.hasPointerCapture(drag.pointerId)) canvas.releasePointerCapture(drag.pointerId);
    this.refreshShadows();
    this.draw();
  }

  private cancelPointer = (event: PointerEvent) => {
    if (event.pointerId === this.drag?.pointerId) this.clearDrag();
    if (event.isPrimary) this.pointerStart = undefined;
  };

  private cancelByKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && this.drag) {
      event.preventDefault();
      this.clearDrag();
    }
  };

  setMode(mode: 'plan' | 'orbit') {
    this.clearDrag();
    this.mode = mode;
    this.refreshShadows();
    this.controls.enabled = mode === 'orbit';
    this.frame();
  }

  frame() {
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
    this.camera.near = Math.max(.002, radius / 2500);
    this.camera.far = Math.max(radius * 100, distance * 3);
    this.controls.minDistance = radius * .02;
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
    this.resize();
    this.controls.update();
  }

  private fitLight(bounds: Box3) {
    const center = bounds.getCenter(new Vector3());
    const radius = Math.max(bounds.getSize(new Vector3()).length() / 2, 1);
    const shadowCamera = this.sunlight.shadow.camera;
    const extent = radius * 1.12;
    this.sunlight.target.position.copy(center);
    this.sunlight.position.copy(center).add(new Vector3(-.55, 1, .48).normalize().multiplyScalar(radius * 2.5));
    shadowCamera.left = shadowCamera.bottom = -extent;
    shadowCamera.right = shadowCamera.top = extent;
    shadowCamera.near = radius * .1;
    shadowCamera.far = radius * 4;
    shadowCamera.updateProjectionMatrix();
    this.sunlight.shadow.normalBias = Math.max(.003, radius / 1000);
    this.refreshShadows();
  }

  private refreshShadows() {
    const enabled = this.shadows && this.mode === 'orbit';
    this.sunlight.castShadow = enabled;
    this.renderer.shadowMap.enabled = enabled;
    this.sunlight.shadow.needsUpdate = true;
    this.renderer.shadowMap.needsUpdate = true;
  }

  private aspect() {
    return Math.max(1, this.host.clientWidth) / Math.max(1, this.host.clientHeight);
  }

  private resize = () => {
    const width = Math.max(1, this.host.clientWidth);
    const height = Math.max(1, this.host.clientHeight);
    const aspect = this.aspect();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.top.top = this.extent / Math.min(aspect, 1);
    this.top.bottom = -this.top.top;
    this.top.right = this.top.top * aspect;
    this.top.left = -this.top.right;
    this.top.updateProjectionMatrix();
    this.draw();
  };

  private draw = () => {
    this.renderer.render(this.scene, this.mode === 'orbit' ? this.camera : this.top);
  };

  dispose() {
    this.clearDrag();
    window.removeEventListener('keydown', this.cancelByKey);
    this.observer.disconnect();
    this.controls.removeEventListener('change', this.draw);
    this.controls.dispose();
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.draw);
    this.clearOutlines();
    this.outlineMaterial.dispose();
    this.sunlight.shadow.dispose();
    if (this.plan) disposePlan(this.plan);
    this.renderer.domElement.removeEventListener('pointerdown', this.beginPick, true);
    this.renderer.domElement.removeEventListener('pointerup', this.endPick);
    this.renderer.domElement.removeEventListener('pointermove', this.previewMove);
    this.renderer.domElement.removeEventListener('pointercancel', this.cancelPointer);
    this.renderer.domElement.removeEventListener('lostpointercapture', this.cancelPointer);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
