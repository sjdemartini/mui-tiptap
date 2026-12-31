import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { createServer } from "vite";

const loadCjs = createRequire(import.meta.url);
const entryPoints = ["mui-tiptap", "mui-tiptap/icons"];
type Exports = Record<string, unknown>;

// Use Node's own resolver. Vitest can transform imports before Node gets a
// chance to apply the package conditions.
for (const id of entryPoints) {
  await test(`${id} shares its exports between import and require`, async () => {
    const cjs = loadCjs(id) as Exports;
    const esm = (await import(id)) as Exports;
    assert.equal(esm.default, cjs);
    for (const [name, value] of Object.entries(cjs)) {
      assert.equal(esm[name], value, name);
    }
  });
}

await test("Vite's module condition supports both default and named imports", async () => {
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, watch: null },
    ssr: { noExternal: ["mui-tiptap"] },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    for (const id of entryPoints) {
      const bundled = await server.ssrLoadModule(id);
      assert.ok(bundled.default, `Missing default export from ${id}`);
      for (const name of Object.keys(loadCjs(id) as Exports)) {
        assert.ok(name in bundled, name);
        assert.equal((bundled.default as Exports)[name], bundled[name], name);
      }
    }
  } finally {
    await server.close();
  }
});
