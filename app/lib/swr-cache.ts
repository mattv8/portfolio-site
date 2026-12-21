export class SwrCache<T> {
  private value?: T;
  private hasValue = false;
  private updatedAt = 0;
  private inFlight?: Promise<T>;
  private generation = 0;

  constructor(private readonly options: { freshTtlMs: number; staleTtlMs: number; now?: () => number }) {}

  async get(fetcher: () => Promise<T>): Promise<T> {
    const age = (this.options.now ?? Date.now)() - this.updatedAt;
    if (this.hasValue && age < this.options.freshTtlMs) return this.value as T;
    if (this.hasValue && age < this.options.staleTtlMs) {
      void this.refresh(fetcher).catch(() => undefined);
      return this.value as T;
    }
    try {
      return await this.refresh(fetcher);
    } catch (error) {
      if (this.hasValue) return this.value as T;
      throw error;
    }
  }

  clear(): void {
    this.generation++;
    this.hasValue = false;
    this.value = undefined;
    this.inFlight = undefined;
  }

  private refresh(fetcher: () => Promise<T>): Promise<T> {
    if (this.inFlight) return this.inFlight;
    const generation = this.generation;
    const pending = Promise.resolve().then(fetcher).then((value) => {
      if (this.generation === generation) {
        this.value = value;
        this.hasValue = true;
        this.updatedAt = (this.options.now ?? Date.now)();
      }
      return value;
    }).finally(() => {
      if (this.inFlight === pending) this.inFlight = undefined;
    });
    this.inFlight = pending;
    return pending;
  }
}
