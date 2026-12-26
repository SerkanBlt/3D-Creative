import { errorText } from './messages';
import { createDesktopPicker } from './desktopProjectFiles';
import { useEffect, useRef, useState } from 'react';
import { nextPaint } from './nextPaint';
import { readProject } from '../project/readProject';
import type { Project } from '../project/schema';

interface Handle {
  name: string;
  release?: () => void;
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void>; abort(): Promise<void> }>;
}
const types = [{ description: 'Proje JSON', accept: { 'application/json': ['.json'] } }];
interface PickerWindow {
  showOpenFilePicker?: (options: { types: typeof types }) => Promise<Handle[]>;
  showSaveFilePicker?: (options: { types: typeof types; suggestedName: string }) => Promise<Handle | undefined>;
}
const basename = (name: string) => name.trim().replace(/\.json$/i, '');
const aborted = (cause: unknown) => cause instanceof DOMException && cause.name === 'AbortError';

function download(contents: string, name: string) {
  const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function useProjectFiles(open: (project: Project) => void, contents: () => string) {
  const input = useRef<HTMLInputElement>(null);
  const handle = useRef<Handle | null>(null);
  const remembered = useRef('');
  const revision = useRef(0);
  const saving = useRef(false);
  const [pendingSave, setPendingSave] = useState<'save' | 'saveAs' | null>(null);
  const [name, setName] = useState('Yeni proje');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState({ text: '', id: 0 });
  function setStatus(text: string) {
    setNotice(current => ({ text, id: current.id + 1 }));
  }
  useEffect(() => {
    if (!notice.text) return;
    const timeout = window.setTimeout(() => setNotice(current =>
      current === notice ? { ...current, text: '' } : current), 5000);
    return () => window.clearTimeout(timeout);
  }, [notice]);
  const [saveName, setSaveName] = useState<string | null>(null);
  const native: PickerWindow = createDesktopPicker() ?? window as unknown as PickerWindow;

  function replaceHandle(next: Handle | null) {
    if (handle.current !== next) handle.current?.release?.();
    handle.current = next;
  }

  function report(message: string) {
    setError(message);
    setStatus('');
  }

  async function read(file: File, connection: Handle | null, ticket: number) {
    try {
      const project = await readProject(file);
      if (ticket !== revision.current) return;
      replaceHandle(connection);
      remembered.current = '';
      open(project);
      setName(basename(file.name));
      setError('');
      setStatus('Proje açıldı.');
    } catch (cause) {
      if (ticket === revision.current) report('Proje açılamadı. ' + errorText(cause, 'Dosya bozuk veya okunamıyor.'));
    } finally {
      if (connection !== handle.current) connection?.release?.();
    }
  }

  async function choose() {
    if (!native.showOpenFilePicker) {
      input.current?.click();
      return;
    }
    const ticket = ++revision.current;
    try {
      const [connection] = await native.showOpenFilePicker({ types });
      if (connection) await read(await connection.getFile(), connection, ticket);
    } catch (cause) {
      if (aborted(cause) || ticket !== revision.current) return;
      if (cause instanceof DOMException && cause.name === 'SecurityError') input.current?.click();
      else report('Proje dosyası açılamadı.' + (typeof cause === 'string' ? ' ' + cause : ''));
    }
  }

  function openInput(file?: File) {
    if (file) void read(file, null, ++revision.current);
  }

  function finishSave() {
    saving.current = false;
    setPendingSave(null);
  }

  function cancelName() {
    setSaveName(null);
    finishSave();
  }

  function startNew(project: Project) {
    revision.current += 1;
    replaceHandle(null);
    remembered.current = '';
    cancelName();
    setName('Yeni proje');
    setError('');
    setStatus('Yeni sahne oluşturuldu.');
    open(project);
  }

  function suggestion() {
    return remembered.current || name.replace(/-v7$/, '') + '-v7.json';
  }

  function finishDownload(file: string) {
    download(contents(), file);
    remembered.current = file;
    setName(basename(file));
    setError('');
    setStatus('Proje indirildi.');
  }

  async function save(as: boolean) {
    if (saving.current) return;
    saving.current = true;
    setPendingSave(as ? 'saveAs' : 'save');
    const ticket = revision.current;
    let waitingForName = false;
    let target: Handle | undefined;
    function askForName() {
      waitingForName = true;
      setSaveName(suggestion());
    }

    try {
      if (!native.showSaveFilePicker && (as || !handle.current)) {
        if (as || !remembered.current) askForName();
        else finishDownload(remembered.current);
        return;
      }
      const snapshot = contents();
      target = !as && handle.current ? handle.current
        : await native.showSaveFilePicker?.({ types, suggestedName: suggestion() });
      if (!target || ticket !== revision.current) return;
      const stream = await target.createWritable();
      try {
        await stream.write(snapshot);
        await stream.close();
      } catch (cause) {
        await stream.abort().catch(() => {});
        throw cause;
      }
      if (ticket !== revision.current) return;
      replaceHandle(target);
      setName(basename(target.name));
      setError('');
      setStatus('Proje kaydedildi.');
    } catch (cause) {
      if (aborted(cause) || ticket !== revision.current) return;
      if (cause instanceof DOMException && cause.name === 'SecurityError') askForName();
      else report('Proje kaydedilemedi.' + (typeof cause === 'string' ? ' ' + cause : ''));
    } finally {
      if (target !== handle.current) target?.release?.();
      if (!waitingForName) {
        await nextPaint();
        finishSave();
      }
    }
  }

  function confirmName() {
    const clean = basename(saveName ?? '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').trim();
    if (!clean) return;
    try {
      finishDownload(clean + '.json');
      cancelName();
    } catch {
      report('Proje indirilemedi.');
      cancelName();
    }
  }

  return { input, name, error, status: notice.text, noticeId: notice.id, setStatus, pendingSave, saveName, setSaveName, cancelName, confirmName, openInput, choose, save, startNew };
}
