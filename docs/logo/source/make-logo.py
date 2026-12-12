import math, sys
sys.path.insert(0,__import__('os').path.dirname(__file__))
from shapes import Band, poly, cap, svg, gapmask, circ, hsl, hue
def P(p): return f"{p[0]:.1f},{p[1]:.1f}"
def spike(b,u,du,h,sweep,curve):
    a,c=max(0,u-du/2),min(1,u+du/2)
    b0=b.edge(a,1); b1=b.edge(c,1)
    # outward normal at u
    x,y=b.c(u); ex,ey=b.edge(u,1); w=b.w(u); nx,ny=(ex-x)/w,(ey-y)/w
    tu=min(1,max(0,u+sweep*du)); tx,ty=b.edge(tu,1); tip=(tx+nx*h,ty+ny*h)
    inner=lambda p:(p[0]-nx*2,p[1]-ny*2)
    if curve:
        m1=((b0[0]+tip[0])/2+nx*h*0.15-(tip[0]-b0[0])*0.0,(b0[1]+tip[1])/2+ny*h*0.15)
        return f'M{P(inner(b0))} L{P(b0)} Q{P(m1)} {P(tip)} Q{P(((b1[0]+tip[0])/2,(b1[1]+tip[1])/2))} {P(b1)} L{P(inner(b1))}Z'
    return f'M{P(inner(b0))} L{P(b0)} L{P(tip)} L{P(b1)} L{P(inner(b1))}Z'
def make(wmax=30,wmin=6,expo=0.85,R=158,n=24,hk=0.7,hmin=0,sweep=0,curve=False,fill=0.7,alt=False,fade=False,start=0.07,col=None):
    col0=col or (lambda u:hsl(hue(u)))
    k=start*1.3
    col=lambda u:col0(max(0.0,u-k)/(1-k))
    b=Band(circ(R,-80,-372),lambda u:wmin+wmax*(1-u)**expo,col)
    spikes=[];under_sp=[]
    for i in range(n):
        u=start+(i+0.5)/n*(0.97-start)
        du=fill/n*(0.97-start)
        h=hk*b.w(u)+hmin
        if alt and i%2: h*=0.5
        if fade: h*=max(0,1-u*1.1)
        if h<1: continue
        d=f'<path d="{spike(b,u,du,h,sweep,curve)}" fill="{col(u)}"/>'
        (under_sp if u>0.9 else spikes).append(d)
    over=b.quads(0,start); under=b.quads(0.9,1); rest=b.quads(start,0.9)
    body=['<defs>']+gapmask("g",over,14)+['</defs>']+spikes
    body+=[poly(p,f) for p,f in rest]+['<g mask="url(#g)">']+under_sp+[poly(p,f) for p,f in under]+[cap(b,1,col(1))]+['</g>']
    body+=[cap(b,0,col(0))]+[poly(p,f) for p,f in over]
    return body

def grad(h0,h1,s0=95,s1=95,l0=60,l1=60):
    return lambda u:hsl(h0+(h1-h0)*u, round(s0+(s1-s0)*u), round(l0+(l1-l0)*u))
G={
 "g1-original":grad(300,40),
 "g2-full-rainbow":grad(300,-60),
 "g3-fire":grad(320,410,l1=58),
 "g4-ocean":grad(300,175),
 "g5-acid":grad(190,60),
 "g6-sunset":grad(260,395,l0=58,l1=62),
 "g7-reverse":grad(40,300),
 "g8-neon-fade":grad(300,200,l0=62,l1=30,s1=90),
}
BASE=dict(wmax=56,wmin=3,expo=1.4,R=140,n=20,hk=0.55,hmin=3,sweep=1.0,curve=True,fill=0.9)
S={
 "s1-base":{},
 "s2-more-fins":dict(n=32,hk=0.45,fill=0.95),
 "s3-few-big-fins":dict(n=11,hk=0.85,hmin=5,fill=0.8),
 "s4-long-sweep":dict(sweep=1.8,hk=1.0,n=12,fill=0.95),
 "s5-heavier":dict(wmax=70,R=135,expo=1.6),
 "s6-slimmer":dict(wmax=40,R=150,expo=1.2,hk=0.7),
 "s7-straight-fins":dict(curve=False,sweep=1.3),
 "s8-fins-fade":dict(fade=True,hk=0.8,n=18),
}
if __name__=="__main__":
    kind,name=sys.argv[1],sys.argv[2]; bg=sys.argv[3] if len(sys.argv)>3 else None
    if kind=="c": g,sh=name.split("+"); kw=dict(BASE,**S[sh],col=G[g])
    elif kind=="g": kw=dict(BASE,col=G[name])
    else: kw=dict(BASE,**S[name])
    print(svg(make(**kw),bg))
