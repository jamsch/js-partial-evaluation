(function () {
  function test(x) {
    return `Hello, ${x}`;
  }
  global.x = /** @eval */ test("world") /** @endeval */;
})();
