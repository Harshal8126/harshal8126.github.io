import json, numpy as np, math, sys
S=[s for s in json.load(open('breaths.json')) if s['source']=='own']
F=['len','inDur','outDur','inMm','outMm']   # per-breath measures (all positive)
def rows(s):
    B=s['breaths']; out=[]
    for i,b in enumerate(B):
        d=dict(len=b['tEnd']-b['t'],inDur=b['tTop']-b['t'],outDur=b['tEnd']-b['tTop'],inMm=max(b['inMm'],0.02),outMm=max(b['outMm'],0.02),
               part=b['part'],t=b['t'],tEnd=b['tEnd'],end=b['end'],moved=b['moved'],guide=b['guide'],phase=b['phase'])
        out.append(d)
    return out
NH=3; W=8
X=[];Y=[];G=[];REF=[];INFO=[]
for si,s in enumerate(S):
    R=rows(s)
    for i in range(len(R)):
        # history: NH breaths before i, back to back, same part; running median over up to W earlier breaths (same part, causal)
        if i<NH: continue
        h=R[i-NH:i]; tgt=R[i]
        if any(x['part']!=tgt['part'] for x in h): continue
        if any(abs(h[k+1]['t']-h[k]['tEnd'])>1.0 for k in range(NH-1)) or abs(tgt['t']-h[-1]['tEnd'])>1.0: continue
        prev=[x for x in R[max(0,i-W):i] if x['part']==tgt['part']]
        if len(prev)<NH: continue
        ref={f:float(np.median([x[f] for x in prev])) for f in F}
        feat=[]
        for x in h: feat+= [math.log(x[f]/ref[f]) for f in F]
        rv=(h[-1]['end']-h[-2]['end'])/ref['inMm']
        gp=tgt['guide']; gfeat=[0.0,0.0]
        if gp: gfeat=[1.0, math.log((60.0/gp)/ref['len'])]
        X.append(feat+[rv]+gfeat); Y.append([math.log(tgt[f]/ref[f]) for f in F]+[(tgt['end']-h[-1]['end'])/ref['inMm']])
        G.append(si); REF.append(ref); INFO.append((s['file'][:8], tgt['t'], gp))
X=np.array(X);Y=np.array(Y);G=np.array(G)
names=[f'{f}[-{NH-k}]' for k in range(NH) for f in F]
names=names+['restStep[-1]','guided','guide_vs_usual']
print('examples',len(X),'sessions',len(S), 'guided', int(X[:,-2].sum()))
TN=['len','inDur','outDur','inMm','outMm','restVL']
LAM=float(sys.argv[1]) if len(sys.argv)>1 else 10.0
def ridge(Xt,Yt,lam=None):
    lam=LAM if lam is None else lam
    Xt=np.clip(Xt,-2,2); Yt=np.clip(Yt,-1.5,1.5)
    mu=Xt.mean(0); sd=Xt.std(0)+1e-9; Z=(Xt-mu)/sd; Z=np.c_[np.ones(len(Z)),Z]
    I=np.eye(Z.shape[1]); I[0,0]=0
    Wt=np.linalg.solve(Z.T@Z+lam*I, Z.T@Yt)
    for it in range(5):   # Huber: big misses count less (a few breaths are odd ones)
        Rr=Yt-Z@Wt; c=1.0*np.median(abs(Rr),0)+1e-6; w=np.minimum(1,1.5*c/np.maximum(abs(Rr),1e-9))
        for k in range(Yt.shape[1]): Zw=Z*w[:,k:k+1]; Wt[:,k]=np.linalg.solve(Z.T@Zw+lam*I, Zw.T@Yt[:,k])
    return mu,sd,Wt
def pred(m,Xs): mu,sd,Wt=m; Z=np.c_[np.ones(len(Xs)),(np.clip(Xs,-2,2)-mu)/sd]; return Z@Wt
# leave one session out; errors in real units
def real(k,yv,ref):
    f=TN[k]
    if f=='restVL': return yv*ref['inMm']
    return math.exp(yv)*ref[f]
res={n:[] for n in ['usual','last','model']}
per_s={}
for gi in sorted(set(G)):
    tr=G!=gi; te=G==gi
    if te.sum()<5: continue
    m=ridge(X[tr],Y[tr]); P=pred(m,X[te])
    idx=np.where(te)[0]
    for j,ii in enumerate(idx):
        ref=REF[ii]
        truth=[real(k,Y[ii,k],ref) for k in range(6)]
        usual=[real(k,0.0,ref) for k in range(6)]
        lastv=[real(k,X[ii,(NH-1)*5+k],ref) if k<5 else real(5,X[ii,NH*5],ref) for k in range(6)]
        mod=[real(k,P[j,k],ref) for k in range(6)]
        for nm,v in [('usual',usual),('last',lastv),('model',mod)]:
            e=[abs(a-b) for a,b in zip(v,truth)]; res[nm].append(e); per_s.setdefault((S[gi]['file'][:8],nm),[]).append(e)
print('\nMean absolute error of the next breath (leave one session out)')
print('%-8s'%'', ' '.join('%9s'%t for t in TN))
for nm in res:
    A=np.array(res[nm]).mean(0); print('%-8s'%nm,' '.join('%9.3f'%a for a in A))
A0=np.array(res['usual']).mean(0); A2=np.array(res['model']).mean(0)
print('%-8s'%'gain', ' '.join('%8.0f%%'%(100*(1-b/a)) for a,b in zip(A0,A2)))
print('\nper session, model vs usual (len s, inMm)')
for f in sorted(set(k[0] for k in per_s)):
    u=np.array(per_s[(f,'usual')]).mean(0); m_=np.array(per_s[(f,'model')]).mean(0); print(f, len(per_s[(f,'usual')]), 'len %.2f→%.2f  in %.3f→%.3f  rest %.3f→%.3f'%(u[0],m_[0],u[3],m_[3],u[5],m_[5]))
# full fit: coefficients (standardised) for len and inMm and restVL
m=ridge(X,Y); mu,sd,Wt=m
for k,t in enumerate(TN):
    c=Wt[1:,k]; o=np.argsort(-abs(c))[:4]; print(t, ', '.join('%s %+.2f'%(names[j],c[j]) for j in o))
json.dump({'NH':NH,'W':W,'features':names,'targets':TN,'mu':mu.tolist(),'sd':sd.tolist(),'W':Wt.tolist()},open('model.json','w'))
# guided breaths: does the guide's pace say more about the next breath's length than your recent breaths do?
gi_=X[:,-2]==1
L=np.array([math.exp(Y[i,0])*REF[i]['len'] for i in range(len(X))]); U=np.array([REF[i]['len'] for i in range(len(X))])
GP=np.array([60.0/INFO[i][2] if INFO[i][2] else np.nan for i in range(len(X))])
print('\nguided breaths',gi_.sum(),': MAE len usual %.2f s · guide pace %.2f s · halfway %.2f s'%(np.mean(abs(L-U)[gi_]),np.mean(abs(L-GP)[gi_]),np.mean(abs(L-(U+GP)/2)[gi_])))
print('  median guide period %.1f s, median usual %.1f s, median actual %.1f s'%(np.median(GP[gi_]),np.median(U[gi_]),np.median(L[gi_])))
# how far the length moves toward the guide: slope of log(actual/usual) on log(guide/usual)
xg=X[gi_,-1]; yg=Y[gi_,0]; b=np.polyfit(xg,yg,1); print('  pull toward the guide: %.2f (0 = ignores it, 1 = follows it exactly); corr %.2f'%(b[0],np.corrcoef(xg,yg)[0,1]))
# lag-1 autocorrelation of normalized len, inMm
for k,t in [(0,'len'),(3,'inMm')]:
    print('  corr(last breath, next breath) %s %.2f'%(t,np.corrcoef(X[:,(NH-1)*5+k],Y[:,k])[0,1]))
