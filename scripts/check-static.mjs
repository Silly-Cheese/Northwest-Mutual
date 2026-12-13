import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const root=path.resolve('docs');
function check(from,target){
 if(!target.startsWith('.'))return;
 const file=path.resolve(path.dirname(from),target.split(/[?#]/)[0]);
 assert.ok(file.startsWith(root+path.sep),'Asset outside public root: '+target);
 assert.ok(fs.statSync(file).isFile(),'Missing asset: '+target);
}
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
for(const m of html.matchAll(/(?:src|href)="([^"]+)"/g))check(path.join(root,'index.html'),m[1]);
for(const name of fs.readdirSync(root).filter(n=>n.endsWith('.js'))){
 const file=path.join(root,name);
 for(const m of fs.readFileSync(file,'utf8').matchAll(/(?:from\s*|import\s*\(\s*|import\s*)['"]([^'"]+)['"]/g))check(file,m[1]);
}
assert.ok(html.indexOf('startup-health.js')<html.indexOf('app.js?'),'Recovery must load before application');
console.log('Static assets and module imports verified');
