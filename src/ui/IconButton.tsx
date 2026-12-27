import type { ComponentPropsWithRef } from 'react';

const paths = {
  measure:'M3 17 17 3l4 4L7 21zM8 12l3 3m1-7 3 3m1-7 3 3',
  edit: 'M4 20l1-5L16 4l4 4L9 19l-5 1ZM14 6l4 4',
  ruleAdd: 'M12 5v14M5 12h14',
  importModel: 'M12 15V3m-5 5 5-5 5 5M4 14v6h16v-6',
  webgpu: 'M5 5h14v14H5zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3M12 8l1.2 2.8L16 12l-2.8 1.2L12 16l-1.2-2.8L8 12l2.8-1.2Z',
  photorealistic: 'M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM18 10h.5',
  wireframe: 'M12 2 3 7v10l9 5 9-5V7L12 2ZM3 7l9 5 9-5m-9 5v10M3 17l9-5 9 5M12 2v10',
  solid: 'M12 2 3 7v10l9 5 9-5V7L12 2ZM3 7l9 5 9-5m-9 5v10',
  realistic: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM7 10a5.5 5.5 0 0 1 4-3.5M8 19a11 11 0 0 0 11-11M13 20l7-7',
  animation: 'M8 3l10 6-10 6ZM3 19h6m6 0h6M12 16l3 3-3 3-3-3Z',
  rewind: 'M5 5v14M19 5 8 12l11 7Z',
  addCamera: 'M3 7h4l2-3h6l2 3h4v13H3zM12 10v7m-3.5-3.5h7',
  followCamera: 'M3 7h12v10H3zM15 10l6-3v10l-6-3',
  addTrack: 'M4 3l11 7-11 7ZM17 13v8m-4-4h8',
  addKey: 'M10 3l7 7-7 7-7-7ZM18 14v8m-4-4h8',
  removeKey: 'M10 3l7 7-7 7-7-7ZM14 18h8',
  coverImage:'M3 4h18v16H3zM3 17l6-7 5 6 3-3 4 5M15 8h2v2h-2z',
  folder: 'M3 19V6a2 2 0 0 1 2-2h4l3 3h7a2 2 0 0 1 2 2v1M3 19l4-9h14l-4 9H3Z',
  save: 'M5 3h12l4 4v14H3V3h2Zm2 0v6h9V3M7 21v-7h10v7',
  multiPart:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zm11 3 3 3 5-6',
  groupParts:'M3 3h18v18H3zM6 6h7v7H6zm5 7v5h7v-7h-5',
  separateParts:'M2 5h7v14H2zM15 5h7v14h-7zM12 2v3m0 3v3m0 3v3m0 3v2',
  ungroupParts:'M3 3h8v8H3zm10 10h8v8h-8zM15 3h6v6M3 15v6h6',
  viewOrbit:'M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5m-9 5v10',
  viewTop:'M3 7l9-5 9 5-9 5ZM3 7v10l9 5 9-5V7M8 7h8m-4-2v4',
  viewFront:'M3 6h14v15H3zM3 6l4-4h14v15l-4 4M17 6l4-4M6 10h8m-8 4h8m-8 4h8',
  viewSide:'M3 6h9v15H3zM3 6l9-4h9v15l-9 4m0-15 9-4m-6 6v9m3-10v9',
  vertex:'M5 5h14v14H5zM3 3h4v4H3zM17 3h4v4h-4zM3 17h4v4H3zM17 17h4v4h-4z',
  edge:'M4 5h16v15H4zM4 3h16v4H4z',
  face:'M4 4h16v16H4zM4 10l6-6M4 16 16 4M6 20 20 6m-8 14 8-8m-2 8 2-2',
  extrude:'M4 13v6l8 3 8-3v-6M4 6l8-3 8 3-8 3zM4 6v7l8 3 8-3V6m-8 3v7',
  inset:'M3 3h18v18H3zM8 8h8v8H8zM3 3l5 5m8 0 5-5M3 21l5-5m8 0 5 5',
  bevel:'M3 21V9l6-6h12v18zM3 14 14 3m-3 18V11h10',
  loop:'M3 6h13v15H3zM3 6l5-3h13v15l-5 3V6l5-3M9 6v15m0-15 5-3',
  sharp:'M4 21V4h17M9 21V9h12',
  edgeRound:'M4 21V13a9 9 0 019-9h8M9 21v-8a4 4 0 014-4h8',
  edgeSharp:'M4 21V4h17M9 21V9h12',
  studio: 'M3 7l8-4 8 4-8 4-8-4v10l8 4V11m8-4v5m-5 9 2-.5 6-6-2-2-6 6-.5 2.5Z',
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
  copy: 'M8 8h13v13H8zM16 8V3H3v13h5',
  paste: 'M8 4H5v17h14V4h-3M8 3h8v4H8zM8 11h8m-8 4h8',
  shelf: 'M4 3h16v18H4zm0 6h16M4 15h16m-8-6v12',
  fridge: 'M6 2h12v20H6zm0 7h12M9 5v2m0 5v3',
  washer: 'M4 3h16v18H4zm0 5h16M7 5h1m4 6a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
  dryer: 'M4 3h16v18H4zm0 5h16m-8 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm-2 5 4-2',
  oven: 'M4 3h16v18H4zm0 5h16M7 11h10v7H7ZM7 5h1m4 0h1m4 0h1',
  microwave: 'M2 6h20v12H2zm3 3h10v6H5zm13 0h1m-1 3h1',
  dishwasher: 'M4 3h16v18H4zm0 5h16M8 5h8m-9 6h10v7H7z',
  coffee: 'M5 3h14v5H5zm2 5v11m10-11v11M4 21h16m-9-13v3m-2 2h6v4H9z',
  tv: 'M2 4h20v12H2zm6 12-2 4m10-4 2 4',
  monitor: 'M3 3h18v13H3zm9 13v5m-4 0h8',
  laptop: 'M5 4h14v12H5zm0 12-3 4h20l-3-4',
  tablet: 'M6 2h12v20H6zm5 17h2',
  toilet: 'M5 3h7v9H5zm7 8h8c0 5-3 7-7 7l1 3H8l2-4c-2-1-3-2-3-5',
  basin: 'M3 11h18c0 5-3 7-9 7s-9-2-9-7Zm8 0V6a2 2 0 0 1 4 0v1m-3 11v3',
  shower: 'M5 21V3h14v18ZM12 3v18m2-10h2',
  tray: 'M3 14h18v5H3zm3-1 2-3h8l2 3m-7-1h2',
  tub: 'M2 12h20m-18 0 1 5a3 3 0 0 0 3 2h8a3 3 0 0 0 3-2l1-5M7 19l-1 2m11-2 1 2M5 12V6a2 2 0 0 1 4 0v1',
  newScene: 'M14 3H5v18h14V8l-5-5Zm0 0v5h5m-7 3v7m-3.5-3.5h7',
  snap: 'M5 4v9a7 7 0 0 0 14 0V4h-4v9a3 3 0 0 1-6 0V4H5Zm0 5h4m6 0h4',
  cling: 'M11 4v16m2-16v16M3 12h5m-2-2 2 2-2 2m15-2h-5m2-2-2 2 2 2',
  fullscreen: 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
  exitFullscreen: 'M4 9h5V4m11 5h-5V4M9 20v-5H4m11 5v-5h5',
  cylinder: 'M4 6a8 3 0 0 0 16 0 8 3 0 0 0-16 0Zm0 0v12a8 3 0 0 0 16 0V6',
  lock: 'M6 10h12v10H6zm2 0V7a4 4 0 1 1 8 0v3m-4 4v2',
  unlock: 'M6 10h12v10H6zm2 0V7a4 4 0 0 1 7-2.6m-3 9.6v2',
  eye: 'M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  eyeOff: 'm3 3 18 18M10 6.2A12 12 0 0 1 12 6c6.4 0 10 6 10 6a13 13 0 0 1-3 3.1M6.1 7.5A15 15 0 0 0 2 12s3.6 6 10 6a12 12 0 0 0 4.5-.9',
  sceneList: 'M8 5h13M8 12h13M8 19h13M3 5h1m-1 7h1m-1 7h1',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 8v5m0-8h.01',
  chevron: 'm9 6 6 6-6 6',
  copyright: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm3.2 6.6a4 4 0 1 0 0 4.8',
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name }: { name: IconName }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
    {name==='solid' && <path fill="currentColor" stroke="none" d="M12 12 21 7v10l-9 5Z"/>}
    <path d={paths[name]} /></svg>;
}

interface IconButtonProps extends ComponentPropsWithRef<'button'> {
  icon: IconName;
  label: string;
  loading?: boolean;
}

export function IconButton({ icon, label, className = '', type = 'button', title = label, loading = false, children, ...props }: IconButtonProps) {
  return (
    <button {...props} type={type} className={('icon-button ' + className).trim()} aria-label={label} title={title} aria-busy={loading || undefined}>
      {loading ? <span className="icon-spinner" aria-hidden="true" /> : <Icon name={icon} />}
      {children}
    </button>
  );
}
