# partial-evaluation

A tiny compiler that partially evaluates inline JavaScript expressions in simple source files. It takes _partial_ inspiration from Facebook's [Prepack](https://github.com/facebook/prepack) and Google's [Closure Compiler](https://github.com/google/closure-compiler), however is directed for simple projects

## Inline Markers

### Standard evaluation

Syntax: `/** @eval */ <expr> /** @endeval */`

Evaluates a synchronous expression, e.g:

```js
function fibonacci(x) {
  return x <= 1 ? x : fibonacci(x - 1) + fibonacci(x - 2);
}
const x = /** @eval */ fibonacci(15); /** @endeval */
```

Outputs to

```js
function fibonacci(x) {
  return x <= 1 ? x : fibonacci(x - 1) + fibonacci(x - 2);
}
const x = 610;
```

### Async evaluation

Syntax: `/** @evalAsync */ <expr> /** @endeval */`

Evaluates and awaits an async expression (Promise), e.g.:

```js
async function fetchValue() {
  return new Promise((resolve) => setTimeout(() => resolve(7), 1));
}

const v = /** @evalAsync */ fetchValue(); /** @endeval */
```

Outputs to:

```js
async function fetchValue() {
  return new Promise((resolve) => setTimeout(() => resolve(7), 1));
}

const v = 7;
```

## Running the compiler

Compile a file by passing the absolute or relative path on argv, or via stdin:

```bash
node compile.js path/to/file.js > out.js
```

The compiler scans the file for inline markers and replaces them with the computed values. Only code prior to a marker is evaluated to seed the context (function declarations and variable declarations). Code after a marker is not visible to the evaluation of that marker.

## Notes & limitations

- Only inline expressions are supported. Side-effect blocks are intentionally not part of the spec.
- Serialization favors JSON-safe output; functions and Symbols will serialize via `String(value)` and may not be re-executable.
- The sandbox intentionally has a limited global context. Timers (`setTimeout`, `setInterval`) are exposed for async expressions but not much aside from that.
- Context is per-file and per-marker; later code does not affect earlier markers.

## Testing

A lightweight test runner is included.

```bash
npm test
```

Each test lives under `tests/<case>/` with `input.js` and `expected.js`. The runner compiles `input.js` via `compile.js` and diffs the result against `expected.js`.
