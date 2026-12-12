// Wraps the drawing in a <g> that centres its bounding box (and scales it to `fit` of 512) in the 512 viewBox.
const {chromium}=require('playwright');const fs=require('fs');
(async()=>{const [src,out,fit,bg]=process.argv.slice(2);const svg=fs.readFileSync(src,'utf8');
const b=await chromium.launch();const p=await b.newPage();await p.setContent(svg);
const box=await p.evaluate(()=>{const s=document.querySelector('svg');const g=document.createElementNS('http://www.w3.org/2000/svg','g');
[...s.children].filter(e=>!['title','defs'].includes(e.tagName)).forEach(e=>g.appendChild(e));s.appendChild(g);const r=g.getBBox();return {x:r.x,y:r.y,w:r.width,h:r.height}});
await b.close();const k=(+fit*512)/Math.max(box.w,box.h);const tx=256-k*(box.x+box.w/2),ty=256-k*(box.y+box.h/2);
const m=svg.match(/^(<svg[^>]*>)(\s*<title>.*?<\/title>)?([\s\S]*)<\/svg>\s*$/);
let inner=m[3];const defs=(inner.match(/<defs>[\s\S]*?<\/defs>/)||[''])[0];inner=inner.replace(defs,'');
const rect=bg?`<rect width="512" height="512" rx="96" fill="${bg}"/>`:'';
fs.writeFileSync(out,`${m[1]}${m[2]||''}\n${defs}\n${rect}<g transform="translate(${tx.toFixed(1)} ${ty.toFixed(1)}) scale(${k.toFixed(4)})">${inner}</g></svg>\n`);
console.log(out,box,k.toFixed(3))})();
