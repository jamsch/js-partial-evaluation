(function () {
  function test(x) {
    return `Hello, ${x}`;
  }
  global.x = "Hello, world";
})();
