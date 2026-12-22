// A recorded breath (belt or chest leads) through the real Coach, beep by beep, as chest distance (2 mm a breath, 0.03 mm jitter): what the live readings say.
// node through_coach.js ../../breathe.html breath.f32 out.csv ...   (breath.f32: float32, 10 a second, half a breath ≈ 1)
const fs=require('fs'),[,,H,...A]=process.argv;const m={exports:{}};new Function('module',fs.readFileSync(H,'utf8').match(/<script id="coach">([\s\S]*?)<\/script>/)[1])(m);const C=m.exports;
for(let q=0;q+1<A.length;q+=2){const b=fs.readFileSync(A[q]),x=new Float32Array(b.buffer,b.byteOffset,b.length>>2),L=Math.floor(x.length/10),every=.32,k=125,la=.0185,k2=-la/(4*Math.PI)*1000;
 const c=new C.Coach({lengthS:L+10,targetRate:6,every,gate:'guide',effortless:true,remedies:true}),live={lambda:la,every,mode:'near',tracker:{people:[]},result:{slots:[]},dist:z=>z*.0036};let nb=.05,s=1;const R=()=>{s=(s*16807)%2147483647;return s/2147483647};const out=['t,lf,lfo,flame,rn,rc'];c.lockT=0;
 for(let t=0;t<L;t+=.5){while(nb<=t){const i=nb*10,j=Math.floor(i),v=-(x[j]+(i-j)*((x[j+1]??x[j])-x[j]))*1.0+.03*(R()+R()-1),a=v/k2,g=Math.pow(10,(-20+R()-.5)/20),pr=[],pi=[];pr[k]=g*Math.cos(a);pi[k]=g*Math.sin(a);c.lockId='own';c.lockK=k;c.lockDist=k*.36;c.onCycle({t:nb,pr,pi},live);nb+=every;}
  c.tick(t);if(t%10===0&&c.stl)out.push([t,c.stl.lf??'',c.stl.lfOwn??'',c.stl.flame??'',c.rn&&c.rn.rate||'',c.rn?c.rn.conf??'':''].join(','));}
 fs.writeFileSync(A[q+1],out.join('\n'));}
