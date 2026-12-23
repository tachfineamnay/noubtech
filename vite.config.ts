import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { copyFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({mode}) => ({
  plugins: [
    react(),
    tailwindcss(),
    {
      name:'copy-installation-assets',
      apply:'build',
      async closeBundle() {
        await mkdir('dist',{recursive:true});
        const files=['manifest.webmanifest','sw.js','offline.html','icon-192.png','icon-512.png','noubtech-logo.png','noubtech-logo.jpg','robots.txt','sitemap.xml'];
        await Promise.all(files.map(file=>copyFile(path.join('public',file),path.join('dist',file))));
      },
    },
  ],
  build:{copyPublicDir:false},
  resolve:{dedupe:['react','react-dom'],alias:{'@':path.resolve(__dirname,'.')}},
  server:{
    host:'0.0.0.0',
    port:3000,
    strictPort:true,
    allowedHosts:true,
    proxy:{'/api':{target:loadEnv(mode,process.cwd(),'VITE_').VITE_API_TARGET || 'http://127.0.0.1:3001'}},
  },
}));
