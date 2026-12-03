export interface OpeningMotion {
  key: string;
  target: number;
  rotate?: boolean;
  apply: (value: number) => void;
}

export class OpeningAnimation {
  private values = new Map<string, number>();
  private request = 0;
  private complete?: () => void;

  constructor(private render: () => void) {}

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
    const drawAt = (progress: number) => {
      const eased = progress * progress * (3 - 2 * progress);
      for (const { motion, initial, distance } of transitions) {
        const value = progress === 1 ? motion.target : initial + distance * eased;
        motion.apply(value);
        this.values.set(motion.key, value);
      }
      this.render();
    };
    const draw = (now: number) => {
      const progress = Math.max(0, Math.min(1, (now - started) / 380));
      drawAt(progress);
      if (progress < 1) this.request = requestAnimationFrame(draw);
      else this.complete = undefined;
    };
    this.complete = () => drawAt(1);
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
