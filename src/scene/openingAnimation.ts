export interface OpeningMotion {
  key: string;
  target: number;
  duration?: number;
  rotate?: boolean;
  apply: (value: number) => void;
}

export class OpeningAnimation {
  private values = new Map<string, number>();
  private request = 0;
  private complete?: () => void;

  constructor(private render: () => void) {}

  value(key: string) { return this.values.get(key); }

  apply(motions: OpeningMotion[], animate: boolean) {
    cancelAnimationFrame(this.request);
    this.complete = undefined;
    const previous = this.values;
    this.values = new Map();
    const transitions = motions.flatMap(motion => {
      const initial = animate ? previous.get(motion.key) ?? motion.target : motion.target;
      const difference = motion.target - initial;
      const distance = motion.rotate ? Math.atan2(Math.sin(difference), Math.cos(difference)) : difference;
      this.values.set(motion.key, initial);
      motion.apply(initial);
      return Math.abs(distance) > .0001 ? [{ motion, initial, distance }] : [];
    });
    if (!transitions.length) return;
    const started = performance.now();
    const drawAt = (elapsed: number) => {
      let running = false;
      for (const { motion, initial, distance } of transitions) {
        const progress = Math.max(0, Math.min(1, elapsed / (motion.duration ?? 380)));
        const eased = progress ** 3 * (10 + progress * (-15 + 6 * progress));
        running ||= progress < 1;
        const value = progress === 1 ? motion.target : initial + distance * eased;
        motion.apply(value);
        this.values.set(motion.key, value);
      }
      this.render();
      return running;
    };
    const draw = (now: number) => {
      if (drawAt(now - started)) this.request = requestAnimationFrame(draw);
      else this.complete = undefined;
    };
    this.complete = () => drawAt(Infinity);
    this.request = requestAnimationFrame(draw);
  }

  finish() {
    if (!this.complete) return;
    cancelAnimationFrame(this.request);
    const complete = this.complete;
    this.complete = undefined;
    complete();
  }

  dispose() {
    cancelAnimationFrame(this.request);
    this.complete = undefined;
    this.values.clear();
  }
}
