// @ts-check
"use strict";

import fs from "node:fs";
import vm from "node:vm";
import { parse } from "acorn-loose";

/**
 * Read entire stdin as UTF-8 text.
 * @returns {Promise<string>}
 */
function readStdin() {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) {
      resolve("");
      return;
    }
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => (data += chunk));
    process.stdin.on("end", () => resolve(data));
  });
}

/**
 * Create a console with no-op methods for sandboxed evaluation.
 * @returns {{log:(...args:any[])=>void,error:(...args:any[])=>void,warn:(...args:any[])=>void,info:(...args:any[])=>void,debug:(...args:any[])=>void}}
 */
function createSilentConsole() {
  const noop = () => {};
  return { log: noop, error: noop, warn: noop, info: noop, debug: noop };
}

/**
 * Serialize a JS value into inline JavaScript source.
 * @param {any} value
 * @returns {string}
 */
function serializeValue(value) {
  const type = typeof value;
  if (value === null) return "null";
  if (type === "number" || type === "boolean") return String(value);
  if (type === "string") return JSON.stringify(value);
  if (Array.isArray(value)) return JSON.stringify(value);
  if (type === "object") return JSON.stringify(value);
  if (type === "undefined") return "undefined";
  // functions / symbols / others
  try {
    return String(value);
  } catch {
    return "undefined";
  }
}

/**
 * extract callable definitions appearing before a given position.
 * Includes function declarations and variable declarations initialized
 * to function/arrow expressions.
 * @param {string} code
 * @param {number} position
 * @returns {string}
 */
function extractHoistablePrelude(code, position) {
  try {
    const ast = parse(code, {
      ecmaVersion: "latest",
      allowAwaitOutsideFunction: true,
      allowReturnOutsideFunction: true,
      sourceType: "script",
      locations: false,
      ranges: true,
    });
    const chunks = [];
    const seen = new Set();

    /**
     * push a slice of code to the chunks array
     *
     * @param {number} start
     * @param {number} end
     */
    function pushSlice(start, end) {
      if (typeof start !== "number" || typeof end !== "number") return;
      // Only include nodes that finish strictly before the marker position,
      // to avoid slicing incomplete declarations like `const x =`.
      if (end >= position) return;
      const key = `${start}:${end}`;
      if (seen.has(key)) return;
      seen.add(key);
      chunks.push(code.slice(start, end));
    }

    function visit(node) {
      if (!node || typeof node.type !== "string") return;
      if (typeof node.start === "number" && node.start >= position) return;
      if (node.type === "FunctionDeclaration") {
        pushSlice(node.start, node.end);
      } else if (node.type === "VariableDeclaration") {
        // Include all variable declarations so that constants and values
        // defined prior to the marker are in scope for evaluation
        pushSlice(node.start, node.end);
      }
      for (const key of Object.keys(node)) {
        const val = node[key];
        if (!val) continue;
        if (Array.isArray(val)) {
          for (const item of val) visit(item);
        } else if (typeof val === "object" && typeof val.type === "string") {
          visit(val);
        }
      }
    }

    visit(ast);
    return chunks.join("\n\n");
  } catch (_) {
    return "";
  }
}
/**
 * Evaluate all inline expressions and replace them.
 * Supports markers:
 *  - /** @eval *\/ ... /** @endeval *\/ (sync expression)
 *  - /** @evalAsync *\/ ... /** @endeval *\/ (awaited expression)
 * @param {string} source
 * @returns {Promise<string>}
 */
async function evaluateBlocks(source) {
  const evalOpen = /\/\*\*\s*@eval\s*\*\//;
  const evalAsyncOpen = /\/\*\*\s*@evalAsync\s*\*\//;
  const evalClose = /\/\*\*\s*@endeval\s*\*\//;
  const blockRegex = new RegExp(
    String.raw`(${evalOpen.source}|${evalAsyncOpen.source})([\s\S]*?)${evalClose.source}`,
    "g"
  );

  let working = source;
  let match;
  while ((match = blockRegex.exec(working))) {
    const blockStart = match.index;
    const blockEnd = blockStart + match[0].length;
    const fullBefore = working.slice(0, blockStart);
    const contextCode = extractHoistablePrelude(fullBefore, blockStart);
    let beforeCode = fullBefore;
    const isAsync = new RegExp(`^${evalAsyncOpen.source}$`).test(match[1]);
    const exprRaw = match[2].trim();

    const sandbox = { console: createSilentConsole(), module: {}, exports: {} };
    vm.createContext(sandbox);
    sandbox.globalThis = sandbox;
    sandbox.global = sandbox;
    // Provide timers for async expressions
    // eslint-disable-next-line no-undef
    sandbox.setTimeout =
      typeof setTimeout !== "undefined" ? setTimeout : undefined;
    // eslint-disable-next-line no-undef
    sandbox.clearTimeout =
      typeof clearTimeout !== "undefined" ? clearTimeout : undefined;
    // eslint-disable-next-line no-undef
    sandbox.setInterval =
      typeof setInterval !== "undefined" ? setInterval : undefined;
    // eslint-disable-next-line no-undef
    sandbox.clearInterval =
      typeof clearInterval !== "undefined" ? clearInterval : undefined;

    try {
      vm.runInContext(contextCode, sandbox, { timeout: 1000 });
    } catch (e) {
      console.error(`Failed to prepare context for block: ${e}`);
      continue;
    }

    let value;
    try {
      value = vm.runInContext(`(${exprRaw})`, sandbox, { timeout: 2000 });
    } catch (_) {
      value = vm.runInContext(exprRaw, sandbox, { timeout: 2000 });
    }
    if (isAsync) {
      value = await value;
    }
    const serialized = serializeValue(value);
    let afterSegment = working.slice(blockEnd);
    const punctMatch = afterSegment.match(/^\s*([;,\)\}\]])/);
    if (punctMatch) {
      afterSegment = afterSegment.replace(/^\s*([;,\)\}\]])/, "$1");
    }
    working = `${beforeCode}${serialized}${afterSegment}`;
    blockRegex.lastIndex = beforeCode.length + String(serialized).length;
  }
  return working;
}

/**
 * CLI entrypoint.
 * @returns {Promise<void>}
 */
async function main() {
  const stdinPath = (await readStdin()).trim();
  const pathArg = process.argv[2] ? String(process.argv[2]) : "";
  const targetPath = stdinPath || pathArg;
  if (!targetPath) {
    console.error(
      "No file path provided. Pipe a path via stdin or pass as argv: node compile.js <path>"
    );
    process.exit(1);
  }

  let source;
  try {
    source = fs.readFileSync(targetPath, "utf8");
  } catch (e) {
    console.error(`Failed to read file: ${targetPath}`);
    console.error(e && e.message ? e.message : String(e));
    process.exit(1);
  }

  const compiled = await evaluateBlocks(source);
  // Output the full compiled file
  process.stdout.write(compiled);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
