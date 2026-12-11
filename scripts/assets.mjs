// Asset pipeline: strips editor metadata, samples the palette, traces the favicon.
// Reads brand/ (never served). Writes public/img/*, public/favicon.svg, .internal/palette.json.
import fs from 'node:fs'; import sharp from 'sharp';
const SRC_T = 'brand/LOGO SLIMODIRECTORY PNG...png';   // RGBA colourType 6, 91.7% pure-black transparent
const SRC_O = 'brand/LOGO SLIMODIRECTORY PNG.png';     // opaque, used only to sample the backdrop colour
const hex = (r,g,b)=>'#'+[r,g,b].map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
fs.mkdirSync('public/img',{recursive:true}); fs.mkdirSync('.internal',{recursive:true});

// 1. Un-black the transparent region: pure-black RGB under alpha 0 would bleed into resized edges.
//    Fill fully transparent pixels with the S colour, then resize (libvips premultiplies internally).
const {data,info}=await sharp(SRC_T).ensureAlpha().raw().toBuffer({resolveWithObject:true});
let minX=1e9,minY=1e9,maxX=0,maxY=0;
for(let y=0;y<info.height;y++)for(let x=0;x<info.width;x++){const i=(y*info.width+x)*4;
  if(data[i+3]===0){data[i]=data[i+1]=data[i+2]=250;}
  else if(data[i+3]>8){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}}
const cx=(minX+maxX)/2, cy=(minY+maxY)/2, side=Math.round(Math.max(maxX-minX,maxY-minY)*1.12);
const left=Math.round(cx-side/2), top=Math.round(cy-side/2);
const base=sharp(data,{raw:{width:info.width,height:info.height,channels:4}}).extract({left,top,width:side,height:side});
const baseBuf=await base.png().toBuffer();
const out=(w,name)=>sharp(baseBuf).resize(w,w,{kernel:'lanczos3'}).png({compressionLevel:9}).toFile('public/img/'+name); // sharp drops EXIF/XMP/text by default
await out(480,'slimo-logo-480.png'); await out(64,'slimo-mark-64.png');

// 2. Palette sampling
const avg=(d,w,x,y,r=3)=>{let R=0,G=0,B=0,n=0;for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++){const k=((y+j)*w+(x+i))*4;R+=d[k];G+=d[k+1];B+=d[k+2];n++;}return [R/n,G/n,B/n];};
const o=await sharp(SRC_O).removeAlpha().raw().toBuffer({resolveWithObject:true});
const bg=avg(o.data,o.info.width,60,60,20);
// Programmatic sampling: ink = mean of near-white pixels; gradient stops = saturated pixels
// of the upper dot ordered along its diagonal axis (violet bottom-left, green top-right).
const W=o.info.width; let inkS=[0,0,0],inkN=0; const dp=[];
for(let y=0;y<o.info.height;y++)for(let x=0;x<W;x++){const k=(y*W+x)*3;const r=o.data[k],gg=o.data[k+1],bb=o.data[k+2];
  if(r>235&&gg>235&&bb>235){inkS[0]+=r;inkS[1]+=gg;inkS[2]+=bb;inkN++;}
  else if(x>1080&&y<900&&Math.max(r,gg,bb)-Math.min(r,gg,bb)>140)dp.push([x-y,r,gg,bb]);}
const s=inkS.map(v=>v/inkN); dp.sort((p,q)=>p[0]-q[0]);
const mean=(arr)=>[1,2,3].map(i=>arr.reduce((t,p)=>t+p[i],0)/arr.length);
const n=dp.length, c=Math.floor(n*0.04);
const gB=mean(dp.slice(Math.floor(n*0.02),Math.floor(n*0.02)+c)), gM=mean(dp.slice(Math.floor(n/2-c/2),Math.floor(n/2+c/2))), gA=mean(dp.slice(n-c-Math.floor(n*0.02),n-Math.floor(n*0.02)));
const palette={bg:hex(...bg),ink:hex(...s),green:hex(...gA),cyan:hex(...gM),violet:hex(...gB)};
fs.writeFileSync('.internal/palette.json',JSON.stringify(palette,null,1)); console.log(palette);

// 3. Favicon: 32x32 pixel grid of the stripped logo, composited on the backdrop, run-length rects.
const g=await sharp(baseBuf).resize(32,32,{kernel:'lanczos3'}).flatten({background:palette.bg}).raw().toBuffer();
const q=v=>Math.min(255,Math.round(v/17)*17);
const rects=[];
for(let y=0;y<32;y++){let x=0;while(x<32){const k=(y*32+x)*3;const c=hex(q(g[k]),q(g[k+1]),q(g[k+2]));let e=x+1;
  while(e<32){const k2=(y*32+e)*3;if(hex(q(g[k2]),q(g[k2+1]),q(g[k2+2]))!==c)break;e++;}
  if(c!==hex(q(bg[0]),q(bg[1]),q(bg[2])))rects.push(`<rect x="${x}" y="${y}" width="${e-x}" height="1" fill="${c}"/>`);x=e;}}
fs.writeFileSync('public/favicon.svg',`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32" shape-rendering="crispEdges"><rect width="32" height="32" rx="6" fill="${palette.bg}"/>${rects.join('')}</svg>`);
await sharp(baseBuf).resize(140,140).extend({top:20,bottom:20,left:20,right:20,background:{r:0,g:0,b:0,alpha:0}}).flatten({background:palette.bg}).png().toFile('public/img/apple-touch-icon.png');

// 4. Verify stripped output
for(const f of fs.readdirSync('public/img')){const b=fs.readFileSync('public/img/'+f);const m=await sharp(b).metadata();
  let chunks=[];let p=8;while(p<b.length){const l=b.readUInt32BE(p);chunks.push(b.slice(p+4,p+8).toString());p+=12+l;}
  console.log(f,m.width+'x'+m.height,'colourType',b[25],'exif',!!m.exif,'xmp',!!m.xmp,'chunks',[...new Set(chunks)].join(','));}
