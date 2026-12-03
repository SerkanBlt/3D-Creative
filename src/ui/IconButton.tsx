import type { ButtonHTMLAttributes } from 'react';

const paths = {
  folder: 'M3 19V6a2 2 0 0 1 2-2h4l3 3h7a2 2 0 0 1 2 2v1M3 19l4-9h14l-4 9H3Z',
  save: 'M5 3h12l4 4v14H3V3h2Zm2 0v6h9V3M7 21v-7h10v7',
  saveAs: 'M3 3h13l4 4v5M3 3v18h8m-4-18v6h8V3m1 16h6m-3-3v6',
  rotate: 'M3 10a9 9 0 1 1 2 8M3 4v6h6',
  vertical: 'M12 3v18M8 7l4-4 4 4m-8 10 4 4 4-4',
  download: 'M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4',
  plan: 'M4 4h16v16H4zM4 11h9m0-7v7m2 2v7',
  cube: 'M12 3 3 8v8l9 5 9-5V8l-9-5ZM3 8l9 5 9-5m-9 5v8',
  frame: 'M9 4H4v5m11-5h5v5m-5 11h5v-5m-11 5H4v-5m8-6v6m-3-3h6',
  undo: 'M9 5 4 10l5 5m-5-5h10a5 5 0 0 1 0 10h-3',
  redo: 'm15 5 5 5-5 5m5-5H10a5 5 0 0 0 0 10h3',
  furniture: 'M4 18v3m16-3v3M4 18a2 2 0 0 1-2-2v-3a2 2 0 1 1 4 0v1h12v-1a2 2 0 1 1 4 0v3a2 2 0 0 1-2 2H4Zm1-7V8a3 3 0 0 1 3-3h5m6 6V9m-2-5h5m-2.5-2.5v5',
  table: 'M3 8h18v3H3zm3 3v9m12-9v9M5 20h2m10 0h2',
  chair: 'M7 12V4h10v8m-11 0h12v4H6zm1 4v4m10-4v4',
  bed: 'M3 19v-9m18 9v-5a2 2 0 0 0-2-2h-8V9H7v3H3m0 5h18',
  cabinet: 'M4 3h16v16H4zm8 0v16m-3-8v2m6-2v2M6 19v2m12-2v2',
  walls: 'M3 5h18v14H3zm0 5h18M3 14h18M8 5v5m8 0v4m-8 0v5',
  floors: 'm12 5 9 5-9 5-9-5 9-5ZM3 14l9 5 9-5',
  doors: 'M4 21h16M6 21V4h12v17m-4-9h1',
  windows: 'M4 4h16v16H4zm8 0v16M4 12h16',
  apply: 'm5 12 4 4 10-10',
  trash: 'M4 7h16m-14 0 1 13h10l1-13M9 7V4h6v3m-5 4v5m4-5v5',
  autoFlight: 'M3 13a9 9 0 1 0 3-7M3 5v8h7m1 1 6-3-3 6',
  flight: 'M12 21 9 14l-7-3 20-9-10 19ZM9 14l5-5',
  record: 'M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z',
  stop: 'M6 6h12v12H6z',
  play: 'm8 5 12 7-12 7V5Z',
  pause: 'M9 5v14m6-14v14',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0-5v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4m0-12.8L17 7M7 17l-1.4 1.4',
  move: 'M12 3v18M3 12h18M9 6l3-3 3 3M6 9l-3 3 3 3m9 3-3 3-3-3m9-3 3-3-3-3',
  transform: 'M12 4v16M4 12h16M12 4l-2 2m2-2 2 2m6 6-2-2m2 2-2 2',
  dimensions: 'M4 7h16v10H4zm4 0v4m4-4v3m4-3v4',
  panel: 'M3 4h18v16H3zm12 0v16m3-13h1m-1 4h1m-1 4h1',
  close: 'm6 6 12 12M18 6 6 18',
  material: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 0c-3 3-4 6-4 9s1 6 4 9M3 12h18',
  chevron: 'm9 6 6 6-6 6',
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name }: { name: IconName }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconName;
  label: string;
}

export function IconButton({ icon, label, className = '', type = 'button', ...props }: IconButtonProps) {
  return (
    <button {...props} type={type} className={('icon-button ' + className).trim()} aria-label={label} title={label}>
      <Icon name={icon} />
    </button>
  );
}
