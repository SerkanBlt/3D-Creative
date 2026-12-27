const types = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];

/** MP4 where the browser can write it, otherwise WebM. */
export function videoFormat() {
  if (typeof MediaRecorder === 'undefined') return;
  const type = types.find(type => MediaRecorder.isTypeSupported(type));
  return type ? { type, extension: type.startsWith('video/mp4') ? 'mp4' : 'webm' } : undefined;
}

// Records the frames handed to `subscribe` in real time.
export function recordVideo(type: string, subscribe: (frame: (source: HTMLCanvasElement) => void) => () => void) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d')!;
  const unsubscribe = subscribe(source => {
    if (!context || !source.width || !source.height) return;
    if (!canvas.dataset.sized) {
      // Encoders need even sizes. The size stays fixed even if the window changes.
      const scale = Math.min(1, 1920 / Math.max(source.width, source.height));
      canvas.width = Math.round(source.width * scale / 2) * 2;
      canvas.height = Math.round(source.height * scale / 2) * 2;
      canvas.dataset.sized = 'true';
    }
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
  });
  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 12_000_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = event => chunks.push(event.data);
  // A still scene draws nothing new, so keep feeding the last frame to the stream.
  let request = requestAnimationFrame(function repeat() {
    context.drawImage(canvas, 0, 0);
    request = requestAnimationFrame(repeat);
  });
  recorder.start();
  let done = false;
  function release() {
    if (done) return;
    done = true;
    cancelAnimationFrame(request);
    unsubscribe();
    stream.getTracks().forEach(track => track.stop());
  }
  return {
    stop: () => new Promise<Blob>(resolve => {
      recorder.onstop = () => resolve(new Blob(chunks, { type }));
      recorder.stop();
      release();
    }),
    cancel() {
      if (done) return;
      recorder.onstop = null;
      if (recorder.state !== 'inactive') recorder.stop();
      release();
    },
  };
}
