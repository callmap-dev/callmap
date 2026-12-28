export interface Turns {
  /** Runs the work when a worker is free. Urgent work goes before all other work that waits. */
  readonly take: <T>(isUrgent: boolean, work: () => Promise<T>) => Promise<T>;
}

interface Waiting {
  readonly isUrgent: boolean;
  readonly start: () => void;
}

export const turnsOf = (workers: number): Turns => {
  const queue: Waiting[] = [];
  let free = workers;

  const startNext = (): void => {
    if (free === 0) return;
    const firstUrgent = queue.findIndex(({ isUrgent }) => isUrgent);
    const [next] = queue.splice(Math.max(firstUrgent, 0), 1);
    if (next === undefined) return;
    free -= 1;
    next.start();
  };

  return {
    take: (isUrgent, work) =>
      new Promise((resolve, reject) => {
        const start = (): void => {
          void work()
            .then(resolve, reject)
            .finally(() => {
              free += 1;
              startNext();
            });
        };
        queue.push({ isUrgent, start });
        startNext();
      }),
  };
};
