function add(a, b) {
  return a + b;
}

const result = /** @eval */ add(1, 2) /** @endeval */;

console.log(result);
