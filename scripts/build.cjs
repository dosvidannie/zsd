const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
let html=fs.readFileSync(path.join(root,'index.html'),'utf8');
html=html.replace(/\s*<link[^>]+data-web-app>/g,'');
const substitutions=[['<link rel="stylesheet" href="style.css">',`<style>\n${fs.readFileSync(path.join(root,'style.css'),'utf8')}\n</style>`],
  ...['data.js','engine.js','app.js','pwa.js'].map(file=>[`<script defer src="${file}"></script>`,`<script>\n${fs.readFileSync(path.join(root,file),'utf8').replace(/<\/script/gi,'<\\/script')}\n</script>`])];
// Keep source scripts deferred until the body exists when embedding them.
for(const [needle,value] of substitutions){
  if(!html.includes(needle))throw new Error('Missing expected source tag: '+needle);
  if(needle.startsWith('<script'))html=html.replace(needle,'').replace('</body>',value+'\n</body>');
  else html=html.replace(needle,value);
}
const output=path.join(root,'зсд.html');
fs.writeFileSync(output,html);
const assets=['index.html','style.css','data.js','engine.js','app.js','pwa.js','manifest.webmanifest','icons/icon.svg','icons/icon-192.png','icons/icon-512.png','icons/apple-touch-icon.png','guide/poster.jpg','guide/index.html','guide/guide.vtt','guide/guide.srt'];
const hash=crypto.createHash('sha256');
for(const file of assets){hash.update(file);hash.update(fs.readFileSync(path.join(root,file)));}
const template=fs.readFileSync(path.join(root,'scripts/sw-template.js'),'utf8');
fs.writeFileSync(path.join(root,'sw.js'),template.replace('__VERSION__',hash.digest('hex').slice(0,16)).replace('__FILES__',JSON.stringify(assets)));
console.log(`готово: ${output} (${Buffer.byteLength(html)} байт)`);
