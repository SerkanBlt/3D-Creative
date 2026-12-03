import {
  Box3, Color, DirectionalLight, HemisphereLight, OrthographicCamera,
  Mesh, MeshStandardMaterial, PerspectiveCamera, Raycaster, Scene, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Project } from '../project/schema';
import { sameSelection, type Selection } from '../project/architecture';
import { createPlan, disposePlan } from './geometry';

export class SceneManager {
  private readonly scene = new Scene();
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
  private pointerStart?: Vector2;

  constructor(private readonly host: HTMLElement, private readonly onSelect: (id: Selection) => void) {
    const sunlight = new DirectionalLight('#fff1df', 2.25);
    sunlight.position.set(-5, 10, 6);
    this.scene.add(new HemisphereLight('#f7f5ff', '#8c7b68', 2), sunlight);
    this.renderer.domElement.setAttribute('aria-label', '3D sahne');
    this.renderer.domElement.addEventListener('webglcontextrestored', this.draw);
    this.host.append(this.renderer.domElement);
    this.renderer.domElement.addEventListener('pointerdown', this.beginPick);
    this.renderer.domElement.addEventListener('pointerup', this.endPick);
    this.controls.maxPolarAngle = Math.PI / 2 - .015;
    this.controls.minPolarAngle = .015;
    this.controls.addEventListener('change', this.draw);
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(host);
  }

  setProject(project: Project, resetView: boolean) {
    const next = createPlan(project);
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
    if (resetView) this.setMode(project.view.is2D ? 'plan' : 'orbit');
    else this.draw();
  }

  setSelection(id: Selection) {
    for (const object of this.plan?.children ?? []) {
      if (object instanceof Mesh && object.material instanceof MeshStandardMaterial) {
        object.material.emissive.set(id !== null && sameSelection(object.userData.selection ?? null, id) ? '#177a43' : '#000000');
      }
    }
    this.draw();
  }

  private beginPick = (event: PointerEvent) => {
    this.pointerStart = event.button === 0 ? new Vector2(event.clientX, event.clientY) : undefined;
  };

  private endPick = (event: PointerEvent) => {
    const start = this.pointerStart;
    this.pointerStart = undefined;
    if (event.button !== 0 || !start || start.distanceTo(new Vector2(event.clientX, event.clientY)) > 4 || !this.plan) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const pointer = new Vector2(
      (event.clientX - rect.left) / rect.width * 2 - 1,
      -(event.clientY - rect.top) / rect.height * 2 + 1,
    );
    this.raycaster.setFromCamera(pointer, this.mode === 'orbit' ? this.camera : this.top);
    const hit = this.raycaster.intersectObjects(this.plan.children, false)[0];
    this.onSelect(hit?.object.userData.selection ?? null);
  };

  setMode(mode: 'plan' | 'orbit') {
    this.mode = mode;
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
    this.observer.disconnect();
    this.controls.removeEventListener('change', this.draw);
    this.controls.dispose();
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.draw);
    if (this.plan) disposePlan(this.plan);
    this.renderer.domElement.removeEventListener('pointerdown', this.beginPick);
    this.renderer.domElement.removeEventListener('pointerup', this.endPick);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
