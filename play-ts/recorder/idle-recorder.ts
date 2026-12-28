const idleRecorder = {
  call: (_id: unknown, _names: unknown, _values: unknown, run: () => unknown): unknown => run(),
  expecting: (expect: unknown): unknown => expect,
};

// The changed code can also run outside a test, such as in a global setup and in a test environment of the repo.
Object.defineProperty(globalThis, '__callmap', { value: idleRecorder, configurable: true });
