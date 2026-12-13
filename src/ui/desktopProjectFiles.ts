interface Reply {
  requestId: number;
  result: unknown;
  error?: string;
}

interface DesktopWebView extends EventTarget {
  postMessage(message: object): void;
}

let nextRequest = 0;
function invoke<T>(webView: DesktopWebView, command: string, args: object = {}): Promise<T> {
  const requestId = ++nextRequest;
  return new Promise((resolve, reject) => {
    const receive = (event: Event) => {
      const reply = (event as MessageEvent<Reply>).data;
      if (reply?.requestId !== requestId) return;
      webView.removeEventListener('message', receive);
      if (reply.error) reject(reply.error);
      else resolve(reply.result as T);
    };
    webView.addEventListener('message', receive);
    try { webView.postMessage({ requestId, command, ...args }); }
    catch (error) {
      webView.removeEventListener('message', receive);
      reject(error);
    }
  });
}

interface Target {
  id: number;
  name: string;
}

function fileHandle(webView: DesktopWebView, target: Target, contents?: string) {
  return {
    name: target.name,
    async getFile() {
      if (contents === undefined) throw new Error('Proje dosyası okunamadı.');
      return new File([contents], target.name, { type: 'application/json' });
    },
    async createWritable() {
      let snapshot = '';
      return {
        async write(data: string) { snapshot = data; },
        async close() { await invoke(webView, 'write_project', { id: target.id, contents: snapshot }); },
        async abort() {},
      };
    },
    release() { void invoke(webView, 'release_project', { id: target.id }).catch(() => {}); },
  };
}

function desktopView() {
  const host = window as Window & { daireDesktop?: boolean; chrome?: { webview?: DesktopWebView } };
  return host.daireDesktop ? host.chrome?.webview : undefined;
}

export function desktopBridge() {
  const view = desktopView();
  if (view) return <T>(command:string, args?:object) => invoke<T>(view, command, args);
}

export function createDesktopPicker() {
  const webView = desktopView();
  if (!webView) return;
  return {
    async showOpenFilePicker() {
      const result = await invoke<{ target: Target; contents: string } | null>(webView, 'pick_project');
      return result ? [fileHandle(webView, result.target, result.contents)] : [];
    },
    async showSaveFilePicker({ suggestedName }: { suggestedName: string }) {
      const target = await invoke<Target | null>(webView, 'pick_save_target', { suggestedName });
      return target ? fileHandle(webView, target) : undefined;
    },
  };
}
