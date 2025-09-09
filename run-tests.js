// @ts-check
"use strict";

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, ".");
const TESTS_DIR = path.join(ROOT, "tests");
const COMPILE = path.join(ROOT, "compile.js");

/**
 * @param {string} file
 */
function run(file) {
  const res = spawnSync("node", [COMPILE, file], { encoding: "utf8" });
  if (res.error) throw res.error;
  if (res.status !== 0) {
    throw new Error(`compile failed for ${file}:\n${res.stderr}`);
  }
  return res.stdout.replace(/\r\n/g, "\n");
}

function main() {
  const cases = fs
    .readdirSync(TESTS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name !== "_disabled")
    .map((d) => path.join(TESTS_DIR, d.name));

  let failed = 0;
  for (const dir of cases) {
    const input = path.join(dir, "input.js");
    const expected = path.join(dir, "expected.js");
    const out = run(input);
    const exp = fs.readFileSync(expected, "utf8").replace(/\r\n/g, "\n");
    if (out !== exp) {
      failed++;
      console.error(`FAIL: ${path.basename(dir)}`);
      console.error("--- expected\n" + exp + "--- got\n" + out + "---\n");
    } else {
      console.log(`PASS: ${path.basename(dir)}`);
    }
  }

  if (failed > 0) {
    process.exitCode = 1;
  }
}

main();
