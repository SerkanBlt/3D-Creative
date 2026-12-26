import { dragSnap, formatLength } from '../project/precision';
import { handleLayout } from './handleLayout';
import { snapResize } from '../project/alignment';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Selection } from '../project/architecture';
import type { Project } from '../project/schema';
import { transformSelection, transformTarget, type TransformHandle, type TransformTarget } from '../project/transforms';
import type { SceneManager } from '../scene/SceneManager';
import { IconButton, type IconName } from './IconButton';

const labels: Record<TransformHandle, string> = {
  left: 'Sol kenarı boyutlandır', right: 'Sağ kenarı boyutlandır',
  front: 'Ön kenarı boyutlandır', back: 'Arka kenarı boyutlandır',
  rotate: 'Döndür', elevate: 'Yukarı veya aşağı taşı', height: 'Yüksekliği boyutlandır',
};
const edges = new Set<TransformHandle>(['left', 'right', 'front', 'back']);
const icons: Record<TransformHandle, IconName> = {
  left: 'dimensions', right: 'dimensions', front: 'dimensions', back: 'dimensions',
  rotate: 'rotate', elevate: 'vertical', height: 'dimensions',
};

interface Props {
  scene: SceneManager;
  project: Project;
  selection: Selection;
  snap: boolean;
  cling: boolean;
  onlyRotation?: boolean;
  apply: (project: Project) => void;
}

interface Drag {
  id: number;
  handle: TransformHandle;
  target: TransformTarget;
  x: number;
  y: number;
  project: Project;
  selection: Selection;
  origin?: { x: number; y: number };
  meters: number;
  frame?: number;
}

export function TransformHandles({ scene, project, selection, snap, cling, onlyRotation, apply }: Props) {
  const active = useRef<Drag | null>(null);
  const rotationGesture = useRef(false);
  const preview = useRef<Project | null>(null);
  const [positions, setPositions] = useState<{ handle: TransformHandle; x: number; y: number; size?: number }[]>([]);

  useEffect(() => {
    function arrange() {
      const target = transformTarget(preview.current ?? project, selection);
      if (!target) {
        setPositions([]);
        return;
      }
      const angle = target.a * Math.PI / 180;
      const center = scene.projectPlanPoint(target.x, target.y, target.z + target.h / 2);
      const place=handleLayout(scene.viewportWidth,scene.viewportHeight,center);
      const points = target.handles.flatMap(handle => {
        if (onlyRotation && handle !== 'rotate') return [];
        const horizontal = handle === 'left' || handle === 'right';
        const u = horizontal ? target.w / 2 * (handle === 'left' ? -1 : 1) : 0;
        const v = handle === 'front' || handle === 'back' ? target.d / 2 * (handle === 'back' ? -1 : 1) : 0;
        const atTop = handle === 'height' || handle === 'rotate';
        const point = scene.projectPlanPoint(target.x + u * Math.cos(angle) - v * Math.sin(angle),
          target.y + u * Math.sin(angle) + v * Math.cos(angle), target.z + target.h * (atTop ? 1 : .5),!!center) ?? center;
        if (!point) return [];
        let offset = { x: 0, y: 0 };
        if (edges.has(handle) && center) {
          const dx = point.x - center.x;
          const dy = point.y - center.y;
          const length = Math.hypot(dx, dy);
          const fallback = { x: horizontal ? (u < 0 ? -1 : 1) : 0, y: horizontal ? 0 : (v < 0 ? -1 : 1) };
          const direction = length < 4 ? fallback : { x: dx / length, y: dy / length };
          offset = { x: direction.x * 17, y: direction.y * 17 };
        }
        if (handle === 'rotate') offset = { x: 0, y: -47 };
        if (handle === 'height') offset = { x: 32, y: -40 };
        if (handle === 'elevate') offset = { x: -32, y: 22 };
        const size = horizontal ? target.w : edges.has(handle) ? target.d : handle === 'height' ? target.h : undefined;
        return [{ handle, ...place(point.x + offset.x, point.y + offset.y), size }];
      });
      setPositions(points);
    }

    function cancel() {
      const drag = active.current;
      active.current = null;
      preview.current = null;
      if (drag?.frame) cancelAnimationFrame(drag.frame);
      if (drag) scene.previewTransform(drag.project, drag.selection);
    }

    function escape(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape' && active.current) {
        event.preventDefault();
        cancel();
      }
    }

    const stop = scene.watchProjection(arrange);
    window.addEventListener('keydown', escape);
    arrange();
    return () => {
      stop();
      window.removeEventListener('keydown', escape);
      cancel();
    };
  }, [scene, project, selection, onlyRotation]);

  function begin(event: PointerEvent<HTMLButtonElement>, handle: TransformHandle) {
    if (handle === 'rotate') {
      rotationGesture.current = event.ctrlKey;
      if (!event.ctrlKey) return;
    }
    const target = transformTarget(project, selection);
    if (!target || event.button !== 0 || active.current) return;
    scene.flushEdit();
    const plane = target.z + target.h / 2;
    const origin = scene.planPointAt(event.clientX, event.clientY, plane);
    active.current = {
      id: event.pointerId, handle, target, x: event.clientX, y: event.clientY, project, selection, origin,
      meters: scene.planMetersPerPixel(target.x, target.y, plane),
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function result(drag: Drag, event: PointerEvent<HTMLButtonElement>) {
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (Math.hypot(dx, dy) < 3) return drag.project;
    let amount = -dy * drag.meters;
    if (drag.handle === 'rotate') amount = dx * (drag.target.orthogonal ? 2.4 : 1.35);
    if (edges.has(drag.handle)) {
      const horizontal = drag.handle === 'left' || drag.handle === 'right';
      const sign = drag.handle === 'left' || drag.handle === 'back' ? -1 : 1;
      const angle = drag.target.a * Math.PI / 180 + (horizontal ? 0 : Math.PI / 2);
      const point = scene.planPointAt(event.clientX, event.clientY, drag.target.z + drag.target.h / 2);
      const origin = drag.origin;
      amount = origin && point
        ? sign * ((point.x - origin.x) * Math.cos(angle) + (point.y - origin.y) * Math.sin(angle))
        : sign * (horizontal ? dx : dy) * drag.meters;
    }
    const shouldSnap = drag.handle !== 'rotate' && snap && !event.ctrlKey;
    const nearby = (shouldSnap || (cling && !event.ctrlKey)) ? snapResize(drag.project, drag.selection, drag.target, drag.handle, amount) : undefined;
    return transformSelection(drag.project, drag.selection, drag.handle, nearby ?? amount,
      drag.handle === 'rotate' || nearby !== undefined ? false : dragSnap(snap, event.ctrlKey));
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const drag = active.current;
    if (!drag || drag.id !== event.pointerId) return;
    if (drag.frame) cancelAnimationFrame(drag.frame);
    drag.frame = requestAnimationFrame(() => {
      drag.frame = undefined;
      if (active.current !== drag) return;
      const next = result(drag, event);
      if (next === drag.project && !preview.current) return;
      preview.current = next;
      scene.previewTransform(next, drag.selection);
    });
  }

  function end(event: PointerEvent<HTMLButtonElement>, cancelled = false) {
    const drag = active.current;
    if (!drag || drag.id !== event.pointerId) return;
    if (drag.frame) cancelAnimationFrame(drag.frame);
    active.current = null;
    preview.current = null;
    const next = cancelled ? drag.project : result(drag, event);
    if (next === drag.project) scene.previewTransform(next, drag.selection);
    else apply(next);
  }

  function key(event: KeyboardEvent<HTMLButtonElement>, handle: TransformHandle) {
    const sign = ['ArrowUp', 'ArrowRight'].includes(event.key) ? 1 : ['ArrowDown', 'ArrowLeft'].includes(event.key) ? -1 : 0;
    const target = transformTarget(project, selection);
    if (!sign || !target) return;
    event.preventDefault();
    const fine = handle !== 'rotate' && !snap && event.ctrlKey;
    const amount = handle === 'rotate' ? target.orthogonal ? 90 : 15 : fine ? .001 : .05;
    apply(transformSelection(project, selection, handle, amount * sign, fine && 'fine'));
  }

  return (
    <div className="transform-handles" role="group" aria-label="Dönüşüm tutamaçları">
      {positions.map(({ handle, x, y, size }) => (
        <IconButton key={handle} icon={icons[handle]} label={labels[handle]} className={'transform-handle ' + handle}
          style={{ left: x, top: y }} onPointerDown={event => begin(event, handle)} onPointerMove={move}
          onPointerUp={endEvent => end(endEvent)} onPointerCancel={event => end(event, true)}
          onLostPointerCapture={event => end(event, true)} onKeyDown={event => key(event, handle)}
          onClick={handle === 'rotate' ? event => {
            if (event.ctrlKey || (event.detail > 0 && rotationGesture.current)) return;
            apply(transformSelection(project, selection, 'rotate', 90, false));
          } : undefined}>
          {size !== undefined && <span className="handle-size">{formatLength(size)} m</span>}
        </IconButton>
      ))}
    </div>
  );
}
