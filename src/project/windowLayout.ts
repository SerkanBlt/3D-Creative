import type { Project, WindowOpening } from './schema';
import type { Selection } from './architecture';

export const maxWindowDivisions = 5;
export interface WindowLayout { rows: number[]; columns: number[] }

export function divide(values: unknown, fallback: number[]) {
  if (!Array.isArray(values) || !values.length || values.length > maxWindowDivisions ||
      !values.every(value => typeof value === 'number' && Number.isFinite(value) && value >= .01 && value <= 1000)) {
    return fallback;
  }
  return [...values] as number[];
}

export function windowLayout(window: WindowOpening): WindowLayout {
  return { rows: divide(window.grid?.rows, [1]), columns: divide(window.grid?.columns, [1, 1]) };
}

export function partition(weights: number[], extent: number) {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let cursor = 0;
  return weights.map((weight, index) => {
    const start = cursor;
    const size = index === weights.length - 1 ? extent - start : extent * weight / total;
    cursor += size;
    return { start, size };
  });
}

export type WindowPane = NonNullable<WindowOpening['panes']>[number];

export function windowPanes(window: WindowOpening): WindowPane[] {
  const { rows, columns } = windowLayout(window);
  if (!Array.isArray(window.panes)) return rows.map((_, row) => ({ row, column: 0,
    side: window.motion === 'hinged' ? 'left' : 'right', open: window.isOpen === true }));
  return window.panes.filter(pane => pane && Number.isInteger(pane.row) && pane.row >= 0 && pane.row < rows.length
    && Number.isInteger(pane.column) && pane.column >= 0 && pane.column < columns.length
    && (pane.side === 'left' || pane.side === 'right'));
}

export function applyWindowOptions(project: Project, selection: Selection, motion: string | undefined, grid?: WindowLayout, panes?: WindowPane[]): Project {
  if (typeof selection !== 'object' || selection?.kind !== 'windows') return project;
  const window = project.windows[selection.index];
  if (!window) return project;
  const layout = windowLayout(window);
  const nextGrid = grid && { rows: divide(grid.rows, layout.rows), columns: divide(grid.columns, layout.columns) };
  const nextMotion = motion === 'hinged' || motion === 'sliding' ? motion : window.motion;
  if (!nextGrid && nextMotion === window.motion && !panes) return project;
  const updated = { ...window, motion: nextMotion, grid: nextGrid ?? window.grid };
  if (panes) {
    const before = windowPanes(window);
    updated.panes = windowPanes({ ...updated, panes }).map(pane => ({ ...pane,
      open: (before.find(previous => previous.row === pane.row && previous.column === pane.column)?.open ?? false) }));
    if (window.isOpen === true && !updated.panes.some(pane => pane.open)) {
      updated.panes = updated.panes.map(pane => ({ ...pane, open: true }));
    }
    updated.isOpen = updated.panes.some(pane => pane.open);
  }
  return { ...project, windows: project.windows.map((item, index) => index === selection.index ? updated : item) };
}
