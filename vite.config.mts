import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = dirname(fileURLToPath(import.meta.url));
export default defineConfig({
  root: resolve(root,'src/renderer'), base:'./', plugins:[react()],
  resolve:{preserveSymlinks:true,alias:[{find:/^@tabler\/icons-react$/,replacement:resolve(root,'src/renderer/tabler-icons.mjs')}]},
  build:{outDir:resolve(root,'dist'),emptyOutDir:true}
});

