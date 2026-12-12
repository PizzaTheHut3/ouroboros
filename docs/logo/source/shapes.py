import math, sys
TAU=math.tau
def hsl(h,s=95,l=60): return f"hsl({h%360:.0f},{s}%,{l}%)"
def hue(u): return 300-260*u
class Band:
    """A band along centre curve c(u) with half-width w(u); colour col(u). u in [0,1]."""
    def __init__(s,c,w,col,n=400): s.c,s.w,s.col,s.n=c,w,col,n
    def edge(s,u,side):
        e=1e-4; x0,y0=s.c(max(0,u-e)); x1,y1=s.c(min(1,u+e))
        tx,ty=x1-x0,y1-y0; L=math.hypot(tx,ty) or 1; nx,ny=-ty/L,tx/L
        x,y=s.c(u); w=s.w(u)*side; return (x+nx*w,y+ny*w)
    def quads(s,u0=0,u1=1,grow=0):
        out=[]; k0=int(u0*s.n); k1=int(u1*s.n)
        for i in range(k0,k1):
            a=i/s.n; b=min(1,(i+1.7)/s.n)
            P=[s.edge(a,1),s.edge(b,1),s.edge(b,-1),s.edge(a,-1)]
            out.append((P,s.col(a)))
        return out
def poly(P,fill,extra=""):
    return f'<path d="M{" L".join(f"{x:.1f},{y:.1f}" for x,y in P)}Z" fill="{fill}"{extra}/>'
def cap(b,u,fill):
    x,y=b.c(u); return f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{b.w(u):.1f}" fill="{fill}"/>'
def svg(body,bg):
    s=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512"><title>Ouroboros</title>']
    if bg: s.append(f'<rect width="512" height="512" rx="96" fill="{bg}"/>')
    return "\n".join(s+body+['</svg>'])
def gapmask(mid,quads,gap):
    # black = hidden: the over part, widened by `gap`
    m=[f'<mask id="{mid}" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><rect width="512" height="512" fill="#fff"/>']
    for P,_ in quads: m.append(poly(P,"#000",f' stroke="#000" stroke-width="{gap}" stroke-linejoin="round"'))
    m.append('</mask>'); return m
C=256
def circ(R,a0,span,dr=0):
    return lambda u:(C+(R+dr*u)*math.cos(math.radians(a0+span*u)),C+(R+dr*u)*math.sin(math.radians(a0+span*u)))

def tapered():   # A: thick head end with round cap, thin tail tucks under it
    b=Band(circ(168,-80,-372),lambda u:6+30*(1-u)**0.85,lambda u:hsl(hue(u)))
    over=b.quads(0,0.07); under=b.quads(0.9,1); rest=b.quads(0.07,0.9)
    body=['<defs>']+gapmask("g",over,14)+['</defs>']
    body+= [poly(P,f) for P,f in rest]+[f'<g mask="url(#g)">']+[poly(P,f) for P,f in under]+[cap(b,1,hsl(hue(1)))]+['</g>']
    body+= [cap(b,0,hsl(hue(0)))]+[poly(P,f) for P,f in over]
    return body
def seam():      # B: even ring, the end passes over the start with a gap
    b=Band(circ(160,-90,-375),lambda u:34,lambda u:hsl(hue(u)))
    over=b.quads(0.94,1); under=b.quads(0,0.05); rest=b.quads(0.05,0.94)
    body=['<defs>']+gapmask("g",over+[([b.edge(1,1),b.edge(1,-1),b.edge(1,-1),b.edge(1,1)],0)],14)+['</defs>']
    body+=[f'<g mask="url(#g)">']+[poly(P,f) for P,f in under]+['</g>']+[poly(P,f) for P,f in rest]
    body+=[poly(P,f) for P,f in over]
    return body
def mobius():    # C: ribbon with one half twist; back face darker
    N=500; R=160; W=46; out=[]
    def e(t,s): r=R+s*W*math.cos(t/2); a=-math.pi/2+t; return (C+r*math.cos(a),C+r*math.sin(a))
    segs=[]
    for i in range(N):
        t0=TAU*i/N; t1=TAU*(i+1.7)/N; u=i/N
        front=math.sin(t0/2)>=0  # twist flips side
        l=60 if math.cos(t0/2)*math.cos(t0/2)>0.0 else 60
        shade=60-14*(1-abs(math.cos(t0/2)))  # darker near edge-on
        segs.append(([e(t0,1),e(t1,1),e(t1,-1),e(t0,-1)],hsl(300-360*u,95,shade)))
    # gap at twist so it reads as crossing: draw second half over first half
    return [poly(P,f) for P,f in segs]
def stripes():   # D: tapered ring cut into bands, like osc() stripes
    b=Band(circ(168,-90,-342),lambda u:8+30*(1-u)**0.8,lambda u:hsl(hue(u)),n=360)
    out=[]; k=28
    for j in range(k):
        q=b.quads(j/k,(j+0.72)/k); out+= [poly(P,f) for P,f in q]
    return out
def spiral():    # E: one and a half turns, thick outside to thin inside
    b=Band(circ(186,-90,-520,-118),lambda u:5+26*(1-u)**0.9,lambda u:hsl(hue(u)),n=600)
    return [cap(b,0,hsl(hue(0)))]+[poly(P,f) for P,f in b.quads()]+[cap(b,1,hsl(hue(1)))]
def infinity():  # F: a figure-eight loop, crossing with a gap
    def c(u):
        t=TAU*u+math.pi/2; d=1+math.sin(t)**2; return (C+190*math.cos(t)/d, C+190*math.sin(t)*math.cos(t)/d)
    full=lambda u:hsl(300-360*u)
    b=Band(c,lambda u:22,full,n=600)
    # crossing at centre happens at u=.25 and u=.75; put u near .75 over
    over=b.quads(0.42,0.58); under=b.quads(0,0.08)+b.quads(0.92,1)
    body=['<defs>']+gapmask("g",over,22)+['</defs>']
    body+=[poly(P,f) for P,f in b.quads(0.08,0.42)+b.quads(0.58,0.92)]
    body+=['<g mask="url(#g)">']+[poly(P,f) for P,f in under]+['</g>']+[poly(P,f) for P,f in over]
    return body
D={"a-taper":tapered,"b-seam":seam,"c-twist":mobius,"d-stripes":stripes,"e-spiral":spiral,"f-infinity":infinity}
if __name__=="__main__":
    name=sys.argv[1]; bg=sys.argv[2] if len(sys.argv)>2 else None
    print(svg(D[name](),bg))
