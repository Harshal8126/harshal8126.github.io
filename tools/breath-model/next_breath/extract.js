// pull every breath out of Breathe CSVs, read the same way as Breath detail ("read from the signal", normal), plus the guide at that moment
const fs=require('fs'); const html=fs.readFileSync(require('path').join(__dirname,'../../../breath-view.html'),'utf8');
const js=html.slice(html.indexOf("<script>\n'use strict';")+8, html.lastIndexOf('</script>'));
const g=new Proxy({},{get:(o,k)=>k in o?o[k]:()=>({width:10}),set:(o,k,v)=>(o[k]=v,true)});
const els={}; const mk=id=>({id,innerHTML:'',textContent:'',value:'',style:{},dataset:{},_a:{height:'100'},getAttribute(k){return this._a[k]},set height(v){this._a.height=String(v)},get height(){return +this._a.height},getContext:()=>g,addEventListener(){},getBoundingClientRect:()=>({left:0,width:700,top:0}),parentNode:{style:{}},setPointerCapture(){},scrollIntoView(){},clientWidth:700});
global.document={getElementById:id=>els[id]||(els[id]=mk(id)),querySelectorAll:()=>[],querySelector:()=>null,documentElement:{}};
global.window={addEventListener(){},devicePixelRatio:1}; window.parent=window; global.requestAnimationFrame=f=>f();
global.getComputedStyle=()=>({getPropertyValue:()=>'#000'}); global.location={search:'',origin:'x'};
const api=new Function(js+';return {load,sections,sec,get D(){return D}};')();
const out=[];
for (const f of process.argv.slice(2)) {
  const txt=fs.readFileSync(f,'utf8'); api.load(txt,f); const D=api.D; if(!D) continue;
  const S=api.sections(txt), per=(api.sec(S,'each second')||[]).map(r=>({t:+r.time_s,phase:r.phase,src:r.sound_source,guide:r.guide_rate===''?null:+r.guide_rate}));
  const ctx=t=>{const p=per[Math.max(0,Math.min(per.length-1,Math.round(t)))]||{};return p;};
  for (const key of Object.keys(D.srcs)) {
    const rows=D.srcs[key].rows.map(r=>{const c=ctx(r.t);return {part:r.w,t:+r.t.toFixed(3),tTop:+r.tTop.toFixed(3),tEnd:+r.tEnd.toFixed(3),inMm:+r.inMm.toFixed(4),outMm:+r.outMm.toFixed(4),end:+r.end.toFixed(4),moved:r.moved?1:0,phase:c.phase||'',src:c.src||'',guide:c.guide??null};});
    out.push({file:f.split('/').pop(),date:txt.slice(28,52),source:key,jitter:null,breaths:rows});
  }
}
fs.writeFileSync('breaths.json',JSON.stringify(out));
for(const s of out) console.log(s.file.slice(0,8),s.date,s.source,s.breaths.length, 'guided '+s.breaths.filter(b=>b.guide).length);
