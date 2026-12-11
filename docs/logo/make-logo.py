import math, sys
# Ouroboros logo: tapered ring snake, hue shifting along body like Hydra's osc(), head biting tail.
CX=CY=256; R=168
N=220
head_ang = -90.0          # head at top, travelling clockwise (screen coords, deg)
span = 337.0              # body from head going backwards (counter-clockwise)
def pt(a, r):
    t=math.radians(a); return (CX+r*math.cos(t), CY+r*math.sin(t))
def width(u):             # u=0 at neck, 1 at tail tip
    return 62*(1-u)**0.8 + 6
def hue(u): return (300 - 260*max(0,u-0.03)/0.97) % 360   # magenta -> cyan -> green -> yellow
segs=[]
for i in range(N):
    u0=i/N; u1=(i+1.6)/N
    a0=head_ang - 12 - span*u0; a1=head_ang - 12 - span*min(u1,1)
    w0=width(u0)/2; w1=width(min(u1,1))/2
    p=[pt(a0,R+w0),pt(a1,R+w1),pt(a1,R-w1),pt(a0,R-w0)]
    d="M"+" L".join(f"{x:.1f},{y:.1f}" for x,y in p)+"Z"
    segs.append((d,hue(u0)))
# tail tip: rounded cap
ua=head_ang-12-span
tx,ty=pt(ua,R)
# head: teardrop shape pointing clockwise (toward +angle), mouth open around tail tip
def headpath():
    # local frame at angle head_ang: forward = tangent (clockwise), out = radial
    a=math.radians(head_ang); fx,fy=-math.sin(a)*-1, math.cos(a)  # clockwise tangent
    fx,fy=-math.sin(a),math.cos(a)
    ox,oy=math.cos(a),math.sin(a)
    hx,hy=pt(head_ang-14,R)
    def L(f,o): return (hx+fx*f+ox*o, hy+fy*f+oy*o)
    pts=[L(-14,31),L(28,40),L(62,26),L(84,12),L(70,2),L(84,-10),L(62,-24),L(28,-38),L(-14,-31)]
    # smooth via quadratic through midpoints
    s=f"M{pts[0][0]:.1f},{pts[0][1]:.1f} "
    s+=f"C{pts[1][0]:.1f},{pts[1][1]:.1f} {pts[2][0]:.1f},{pts[2][1]:.1f} {pts[3][0]:.1f},{pts[3][1]:.1f} "
    s+=f"L{pts[4][0]:.1f},{pts[4][1]:.1f} L{pts[5][0]:.1f},{pts[5][1]:.1f} "
    s+=f"C{pts[6][0]:.1f},{pts[6][1]:.1f} {pts[7][0]:.1f},{pts[7][1]:.1f} {pts[8][0]:.1f},{pts[8][1]:.1f}Z"
    eye=L(40,16)
    return s,eye
hp,eye=headpath()
bg = sys.argv[1] if len(sys.argv)>1 else "none"
out=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">',
     '<title>Ouroboros</title>']
if bg!="none": out.append(f'<rect width="512" height="512" rx="96" fill="{bg}"/>')
out.append('<g stroke-linejoin="round">')
for d,h in segs: out.append(f'<path d="{d}" fill="hsl({h:.0f},95%,60%)"/>')
out.append(f'<circle cx="{tx:.1f}" cy="{ty:.1f}" r="3" fill="hsl({hue(1):.0f},95%,60%)"/>')
out.append(f'<path d="{hp}" fill="hsl({hue(0):.0f},95%,60%)"/>')
out.append(f'<circle cx="{eye[0]:.1f}" cy="{eye[1]:.1f}" r="7" fill="#111"/>')
out.append('</g></svg>')
print("\n".join(out))
