function hello() {
  return "hello";
}
function world() {
  return "world";
}
global.s = /** @eval */ hello() + " " + world() /** @endeval */;
