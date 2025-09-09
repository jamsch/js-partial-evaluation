async function greet(name) {
  return `Hello, ${name}!`;
}
const name = 'world';
const msg = /** @evalAsync */ greet(name) /** @endeval */;
