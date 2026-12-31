import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const loadCjs = createRequire(import.meta.url);

for (const dir of ["", "icons/"]) {
  // Node can't reliably infer named exports through tsc's CommonJS re-exports
  // (#256). Share the actual CJS instances so mixing import and require doesn't
  // create a second editor context. Older MUI versions also need CJS in Node.
  const names = Object.keys(loadCjs(`../dist/cjs/${dir}index.js`) as object);
  writeFileSync(
    `dist/cjs/${dir}entry.mjs`,
    `import pkg from "./index.js";
export default pkg;
export const { ${names.join(", ")} } = pkg;
`,
  );

  // Keep named imports tree-shakeable and support the same default import
  // during browser hydration as on the server (#429).
  const reExports = `export * from "./index.js";
export * as default from "./index.js";
`;
  writeFileSync(`dist/esm/${dir}entry.js`, reExports);
  writeFileSync(`dist/esm/${dir}entry.d.ts`, reExports);
  writeFileSync(`dist/cjs/${dir}entry.d.mts`, reExports);
}
