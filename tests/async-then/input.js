function makePromise(x) {
  return Promise.resolve(x * 3);
}

const r = /** @evalAsync */ makePromise(5).then(v => v + 1) /** @endeval */;
