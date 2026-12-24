const { createRequire } = require('node:module');

const loaded = createRequire(process.env.PLAYGROUND_JEST_FROM)(process.env.PLAYGROUND_JEST_ENVIRONMENT);
const Original = loaded.TestEnvironment ?? loaded.default ?? loaded;

module.exports = class extends Original {
  constructor(...args) {
    super(...args);
    const mocker = this.moduleMocker;
    const makeMock = mocker.fn.bind(mocker);
    const { global } = this;
    mocker.fn = (implementation) => {
      const mock = makeMock(implementation);
      Object.defineProperty(mock, Symbol.for('nodejs.util.inspect.custom'), { value: () => '[mock]', enumerable: false });
      const proxy = new Proxy(mock, {
        apply: (target, self, given) => {
          const run = () => Reflect.apply(target, self, given);
          return global.__callmap ? global.__callmap.callMock(proxy, self, given, run) : run();
        },
        get: (target, key, receiver) => {
          const value = Reflect.get(target, key, receiver);
          if (typeof value !== 'function' || typeof key !== 'string' || !key.startsWith('mock')) return value;
          return (...given) => {
            const result = Reflect.apply(value, target, given);
            return result === target ? proxy : result;
          };
        },
      });
      return proxy;
    };
  }
};
