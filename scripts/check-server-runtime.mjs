import { readFile, writeFile, mkdir, mkdtemp, rm } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { execFileSync } from "node:child_process"
import ts from "typescript"

// Exercise the emitted ESM graph with native Node, without Vite/tsx resolution.
const root = fileURLToPath(new URL("../", import.meta.url))
const parent = path.join(root, "node_modules/.tmp")
await mkdir(parent, { recursive: true })
const output = await mkdtemp(path.join(parent, "cloud-runtime-"))
const visited = new Set()
async function emit(relative) {
  if (visited.has(relative)) return
  visited.add(relative)
  const source = await readFile(path.join(root, relative), "utf8")
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 }
  }).outputText
  const ast = ts.createSourceFile(relative, compiled, ts.ScriptTarget.ES2023, true)
  for (const statement of ast.statements) {
    if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue
    const specifier = statement.moduleSpecifier?.text
    if (!specifier) continue
    if (specifier.startsWith("@/")) throw new Error(`Browser alias in server runtime: ${specifier}`)
    if (!specifier.startsWith(".")) continue
    if (!specifier.endsWith(".js")) throw new Error(`Missing ESM extension in ${relative}: ${specifier}`)
    await emit(path.normalize(path.join(path.dirname(relative), specifier.replace(/\.js$/, ".ts"))))
  }
  const destination = path.join(output, relative.replace(/\.ts$/, ".js"))
  await mkdir(path.dirname(destination), { recursive: true })
  await writeFile(destination, compiled)
}
try {
  await emit("api/cloud.ts")
  await writeFile(path.join(output, "package.json"), '{"type":"module"}')
  const probe = `
    import assert from 'node:assert/strict';
    import handler from './api/cloud.js';
    delete process.env.FIREBASE_PROJECT_ID;
    delete process.env.FIRESTORE_EMULATOR_HOST;
    let status, body;
    const res={setHeader(){},status(value){status=value;return this},json(value){body=value;return this}};
    const req={method:'POST',headers:{},query:{action:'profile.ensure'},body:{}};
    await handler(req,res);
    assert.equal(status,400);assert.equal(body.code,'unconfigured');
    process.env.FIREBASE_PROJECT_ID='runtime-test';process.env.CONTACT_INDEX_SECRET='runtime-test';
    await handler(req,res);
    assert.equal(status,401);assert.equal(body.code,'auth');
    console.log('Native Node server runtime passed: configuration and auth errors return JSON.');
  `
  execFileSync(process.execPath, ["--no-experimental-require-module", "--input-type=module", "-e", probe], { cwd: output, stdio: "inherit" })
} finally {
  await rm(output, { recursive: true, force: true })
}
