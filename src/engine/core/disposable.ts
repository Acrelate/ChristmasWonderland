/** LIFO, idempotent cleanup for scene resources and listeners. */
export class DisposableBag {
  private stack: Array<() => void> = [];
  private disposed = false;

  get isDisposed() { return this.disposed; }

  add<T>(resource: T, dispose?: (resource: T) => void): T {
    if (this.disposed) {
      dispose?.(resource);
      return resource;
    }
    if (dispose) this.stack.push(() => dispose(resource));
    return resource;
  }

  onDispose(callback: () => void) {
    if (this.disposed) callback();
    else this.stack.push(callback);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const callback of this.stack.reverse()) {
      try {
        callback();
      } catch (error) {
        console.error('[wonderland] dispose error', error);
      }
    }
    this.stack = [];
  }
}
