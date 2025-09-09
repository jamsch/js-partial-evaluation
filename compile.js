"use strict";

const fs = require("fs");
const vm = require("vm");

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

function createSilentConsole() {
  const noop = () => {};
  return { log: noop, error: noop, warn: noop, info: noop, debug: noop };
}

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
  } catch (_) {
    return "undefined";
  }
}

function evaluateBlocks(source) {
  const evalOpen = /\/\*\*\s*@eval\s*\*\//;
  const evalClose = /\/\*\*\s*@endeval\s*\*\//;
  const blockRegex = new RegExp(
    String.raw`${evalOpen.source}([\s\S]*?)${evalClose.source}`,
    "g"
  );

  let working = source;
  let match;
  while ((match = blockRegex.exec(working))) {
    const blockStart = match.index;
    const blockEnd = blockStart + match[0].length;
    const fullBefore = working.slice(0, blockStart);
    const lastSemi = fullBefore.lastIndexOf(";");
    const lastNewline = fullBefore.lastIndexOf("\n");
    const lastBrace = fullBefore.lastIndexOf("}");
    const preludeCut = Math.max(lastSemi, lastNewline, lastBrace);
    const contextCode =
      preludeCut >= 0 ? fullBefore.slice(0, preludeCut + 1) : "";
    let beforeCode = fullBefore;
    const exprRaw = match[1].trim();

    const sandbox = { console: createSilentConsole(), module: {}, exports: {} };
    vm.createContext(sandbox);
    sandbox.globalThis = sandbox;
    sandbox.global = sandbox;

    try {
      vm.runInContext(contextCode, sandbox, { timeout: 1000 });
    } catch (e) {
      // If we cannot prepare context, skip this block
      continue;
    }

    let value;
    try {
      value = vm.runInContext(`(${exprRaw})`, sandbox, { timeout: 1000 });
    } catch (_) {
      value = vm.runInContext(exprRaw, sandbox, { timeout: 1000 });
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

  const compiled = evaluateBlocks(source);
  // Output the full compiled file
  process.stdout.write(compiled);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
