import fs from 'node:fs/promises';
const base = new URL('../',import.meta.url);
const src = new URL('public/',base);
const files = (await fs.readdir(src,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name));
if (!files.some(e=>e.name==='index.html')) throw new Error('Public index is missing.');
const assets = {};
for (const f of files) {
  if (!f.isFile() || !/^[a-z][a-z0-9-]*\.(html|css|mjs|svg)$/.test(f.name)) throw new Error('Unexpected public entry: '+f.name);
  assets['/'+f.name] = await fs.readFile(new URL(f.name,src),'utf8');
}
await fs.mkdir(new URL('dist/',base),{recursive:true});
await fs.writeFile(new URL('dist/assets.mjs',base),'// Generated from public/; do not edit.\nexport const assets = Object.freeze('+JSON.stringify(assets)+');\n');
