function fibonacci(x) {
  return x <= 1 ? x : fibonacci(x - 1) + fibonacci(x - 2);
}
global.x = /** @eval */ fibonacci(15) /** @endeval */;
