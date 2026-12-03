import {
  Box3, Color, DirectionalLight, HemisphereLight, OrthographicCamera,
  PerspectiveCamera, Scene, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Project } from '../project/schema';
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

  constructor(private readonly host: HTMLElement) {
    const sunlight = new DirectionalLight('#fff1df', 2.25);
    sunlight.position.set(-5, 10, 6);
    this.scene.add(new HemisphereLight('#f7f5ff', '#8c7b68', 2), sunlight);
    this.renderer.domElement.setAttribute('aria-label', '3D sahne');
    this.renderer.domElement.addEventListener('webglcontextrestored', this.draw);
    this.host.append(this.renderer.domElement);
    this.controls.maxPolarAngle = Math.PI / 2 - .015;
    this.controls.minPolarAngle = .015;
    this.controls.addEventListener('change', this.draw);
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(host);
  }

  setProject(project: Project) {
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
    this.setMode(project.view.is2D ? 'plan' : 'orbit');
  }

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
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

