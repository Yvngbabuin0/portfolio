// Compila los crates a WASM y copia los binarios a src/wasm.
// Los .wasm se guardan en el repo para que Vercel no necesite Rust instalado.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, statSync } from 'node:fs';

mkdirSync('src/wasm', { recursive: true });
for (const name of ['telon']) {
  const crate = `crates/${name}`;
  execFileSync(
    'cargo',
    ['build', '--release', '--target', 'wasm32-unknown-unknown', '--manifest-path', `${crate}/Cargo.toml`],
    { stdio: 'inherit' },
  );
  const out = `src/wasm/${name}.wasm`;
  copyFileSync(`${crate}/target/wasm32-unknown-unknown/release/${name}.wasm`, out);
  console.log(`${out}: ${(statSync(out).size / 1024).toFixed(1)} kB`);
}
