import sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops
SS=3; W,H=1500*SS,500*SS
INK=(7,8,11); GOLD=(255,194,74); EMBER=(255,122,47); PALE=(255,224,138)
SIL=(20,22,30); RIM=(255,170,70)
def F(w,s): return ImageFont.truetype(f"/home/user/banner/mona{w}.ttf",int(s))
def grad(w,h,vert=False):
    g=Image.new("RGB",(w,h)); d=ImageDraw.Draw(g)
    stops=[(0,PALE),(0.45,GOLD),(1,EMBER)]; n=h if vert else w
    for i in range(n):
        t=i/max(1,n-1)
        for k in range(2):
            a,ca=stops[k];b,cb=stops[k+1]
            if a<=t<=b:
                u=(t-a)/(b-a);c=tuple(int(ca[j]+(cb[j]-ca[j])*u) for j in range(3))
        if vert: d.line([(0,i),(w,i)],fill=c)
        else: d.line([(i,0),(i,h)],fill=c)
    return g
def bg():
    im=Image.new("RGB",(W,H),INK)
    gl=Image.new("RGB",(W,H),INK); d=ImageDraw.Draw(gl)
    d.ellipse((W*0.15,H*0.1,W*0.85,H*1.6),fill=(70,40,10))
    gl=gl.filter(ImageFilter.GaussianBlur(120*SS))
    return ImageChops.lighter(im,gl)

def figure(kind, cx, top, h, col):
    """draws onto RGBA layer; back view, upper body (cropped by bottom edge)"""
    L=Image.new("RGBA",(W,H),(0,0,0,0)); d=ImageDraw.Draw(L)
    u=h/100.0
    def P(pts): return [(cx+x*u, top+y*u) for x,y in pts]
    hr=9  # head radius
    sh=26 if kind!="nfl" else 32   # half shoulder width
    wa=19  # half waist
    # arms (skin/silhouette) hanging
    armw=8.5
    for s in (-1,1):
        if kind=="mma":
            # upper arm out, forearm up, glove near head
            d.polygon(P([(s*(sh-4),26),(s*(sh+6),30),(s*(sh+10),52),(s*(sh+2),54),(s*(sh-6),36)]),fill=SIL)
            d.polygon(P([(s*(sh+10),52),(s*(sh+2),54),(s*(sh-2),24),(s*(sh+7),22)]),fill=SIL)
            gx=s*(sh+2); d.rounded_rectangle([cx+(gx-9)*u,top+6*u,cx+(gx+9)*u,top+26*u],radius=7*u,fill=col["glove"])
            d.rectangle([cx+(gx-7)*u,top+24*u,cx+(gx+7)*u,top+29*u],fill=(235,235,235))
        else:
            d.polygon(P([(s*(sh-5),24),(s*(sh+4),26),(s*(sh+8),62),(s*(sh+6),88),(s*(sh-2),88),(s*(sh-3),62),(s*(sh-9),34)]),fill=SIL)
    # neck + head
    d.rectangle([cx-5*u,top+10*u,cx+5*u,top+22*u],fill=SIL)
    d.ellipse([cx-hr*u,top-hr*u+2*u,cx+hr*u,top+hr*u+4*u],fill=SIL)
    if kind=="nfl":  # helmet, no logo
        HL=Image.new("RGBA",(W,H),(0,0,0,0)); hd=ImageDraw.Draw(HL)
        hd.ellipse([cx-12*u,top-8*u,cx+12*u,top+16*u],fill=(240,240,242))
        hd.rectangle([cx-2.4*u,top-9*u,cx+2.4*u,top+17*u],fill=col["base"])
        hd.rectangle([cx-0.9*u,top-9*u,cx+0.9*u,top+17*u],fill=col["trim"])
        m=Image.new("L",(W,H),0); ImageDraw.Draw(m).ellipse([cx-12*u,top-8*u,cx+12*u,top+16*u],fill=255)
        ImageDraw.Draw(m).rectangle([cx-13*u,top+12*u,cx+13*u,top+17*u],fill=0)
        HL.putalpha(ImageChops.multiply(HL.split()[3],m))
        sg=Image.new("L",(W,H),0); ImageDraw.Draw(sg).ellipse([cx-4*u,top-6*u,cx+16*u,top+18*u],fill=90)
        sg=ImageChops.multiply(sg.filter(ImageFilter.GaussianBlur(4*u)),HL.split()[3])
        dk=Image.new("RGBA",(W,H),(0,0,0,255)); dk.putalpha(sg); HL.alpha_composite(dk)
        L.alpha_composite(HL); d=ImageDraw.Draw(L)
    # torso
    torso=[(-sh,22),(sh,22),(wa+1,70),(wa+2,110),(-wa-2,110),(-wa-1,70)]
    if kind=="mma":
        d.polygon(P([(-sh+2,22),(-8,19),(8,19),(sh-2,22),(sh-3,34),(wa-2,72),(wa,110),(-wa,110),(-wa+2,72),(-sh+3,34)]),fill=SIL)
        d.line(P([(0,28),(0,80)]),fill=(12,13,18),width=int(1.2*u))
        d.arc([cx-16*u,top+26*u,cx-1*u,top+44*u],200,340,fill=(12,13,18),width=int(1*u))
        d.arc([cx+1*u,top+26*u,cx+16*u,top+44*u],200,340,fill=(12,13,18),width=int(1*u))
        d.rectangle([cx-(wa+0.5)*u,top+80*u,cx+(wa+0.5)*u,top+110*u],fill=col["base"])
        d.rectangle([cx-(wa+0.5)*u,top+80*u,cx+(wa+0.5)*u,top+84.5*u],fill=col["trim"])
        return L
    base=col["base"]
    J=Image.new("RGBA",(W,H),(0,0,0,0)); d=ImageDraw.Draw(J)
    if kind=="nba":
        d.polygon(P([(-sh+9,21),(-5,21),(5,21),(sh-9,21),(wa+2,52),(wa+2,110),(-wa-2,110),(-wa-2,52)]),fill=base)
        d.line(P([(-sh+9,21),(-wa-2,52)]),fill=col["trim"],width=int(1.6*u))
        d.line(P([(sh-9,21),(wa+2,52)]),fill=col["trim"],width=int(1.6*u))
    else:
        sl=10 if kind in("nfl","soc") else 0
        d.polygon(P(torso),fill=base)
        for s in (-1,1):
            end=46 if kind in("nfl","soc") else 82
            d.polygon(P([(s*(sh-6),22),(s*(sh+5),26),(s*(sh+9),end),(s*(sh-2),end),(s*(sh-8),36)]),fill=base)
            if kind=="nfl":
                for k,c in enumerate([col["white"],col["trim"],col["white"]]):
                    y=38+k*2.4; d.polygon(P([(s*(sh+7.2),y),(s*(sh-2.4),y+0.6),(s*(sh-2.2),y+2.2),(s*(sh+7.6),y+1.6)]),fill=c)
            if kind=="nhl":
                for y,c,t in ((60,col["white"],2.2),(62.2,col["trim"],3.5),(65.7,col["white"],2.2)):
                    d.polygon(P([(s*(sh+7.4),y),(s*(sh-2.3),y),(s*(sh-2.3),y+t),(s*(sh+7.6),y+t)]),fill=c)
        if kind=="soc":
            st=Image.new("RGBA",(W,H),(0,0,0,0)); sd=ImageDraw.Draw(st)
            for i in range(-8,9):
                if i%2==0: sd.rectangle([cx+(i*4.2-2.1)*u,top,cx+(i*4.2+2.1)*u,H],fill=col["alt"])
            mask=J.split()[3]
            J.paste(st,(0,0),ImageChops.multiply(mask,st.split()[3]))
            d=ImageDraw.Draw(J)
        if kind=="nhl":
            for y,c,t in ((92,col["white"],2.5),(94.5,col["trim"],4),(98.5,col["white"],2.5)):
                d.rectangle([cx-(wa+2.5)*u,top+y*u,cx+(wa+2.5)*u,top+(y+t)*u],fill=c)
        # collar
        d.chord([cx-7*u,top+16*u,cx+7*u,top+27*u],0,180,fill=col.get("collar",col["trim"]))
        d.chord([cx-5.5*u,top+16*u,cx+5.5*u,top+25*u],0,180,fill=SIL)
    # fabric shading: light from top-left, darker toward bottom
    a=J.split()[3]
    sh_=Image.new("L",(W,H),0); sd=ImageDraw.Draw(sh_)
    for yy in range(int(top+20*u),H,SS):
        t=max(0,min(1,(yy-top-20*u)/(85*u))); sd.line([(0,yy),(W,yy)],fill=int(150*t*t))
    dark=Image.new("RGBA",(W,H),(0,0,0,255)); dark.putalpha(ImageChops.multiply(a,sh_))
    hl=Image.new("L",(W,H),0); ImageDraw.Draw(hl).ellipse([cx-(sh+10)*u,top+14*u,cx+(sh-4)*u,top+50*u],fill=55)
    hl=hl.filter(ImageFilter.GaussianBlur(8*u))
    lite=Image.new("RGBA",(W,H),(255,255,255,255)); lite.putalpha(ImageChops.multiply(a,hl))
    # side shadow for roundness
    sd2=Image.new("L",(W,H),0); ImageDraw.Draw(sd2).rectangle([cx+(wa-2)*u,top,cx+(sh+12)*u,H],fill=70)
    sd2=sd2.filter(ImageFilter.GaussianBlur(5*u))
    side=Image.new("RGBA",(W,H),(0,0,0,255)); side.putalpha(ImageChops.multiply(a,sd2))
    L.alpha_composite(J); d=ImageDraw.Draw(L)    # number
    num=col["num"]; f=F(900,30*u)
    bb=d.textbbox((0,0),num,font=f); tw=bb[2]-bb[0]
    x=cx-tw/2-bb[0]; y=top+40*u-bb[1]
    d.text((x,y),num,font=f,fill=col["numc"],stroke_width=int(col.get("sw",1.2)*u),stroke_fill=col["nums"])
    L.alpha_composite(dark); L.alpha_composite(lite); L.alpha_composite(side)
    return L

def rim(L):
    a=L.split()[3]
    e=a.filter(ImageFilter.MaxFilter(5)); e=ImageChops.subtract(e,a)
    glow=Image.new("RGBA",(W,H),RIM+(0,)); glow.putalpha(e.point(lambda v:int(v*0.55)))
    sh=Image.new("RGBA",(W,H),(0,0,0,0)); sh.putalpha(a.filter(ImageFilter.GaussianBlur(14*SS)).point(lambda v:int(v*0.8)))
    return sh,glow

P_=[
 ("soc",{"base":(165,0,68),"alt":(0,77,152),"trim":(237,187,0),"collar":(0,40,90),"num":"10","numc":(237,187,0),"nums":(120,20,40)}),
 ("nba",{"base":(206,17,65),"trim":(245,245,245),"num":"7","numc":(250,250,250),"nums":(25,25,30),"sw":1.4}),
 ("nfl",{"base":(0,51,141),"trim":(198,12,48),"white":(245,245,245),"num":"17","numc":(250,250,250),"nums":(198,12,48),"sw":1.4}),
 ("nhl",{"base":(0,56,168),"trim":(206,17,38),"white":(245,245,245),"num":"23","numc":(250,250,250),"nums":(206,17,38),"sw":1.4}),
 ("mma",{"base":(185,22,34),"trim":(245,245,245),"glove":(200,20,30)}),
]

def wordmark(text,size,shadow=True):
    f=F(900,size); d0=ImageDraw.Draw(Image.new("L",(1,1)))
    bb=d0.textbbox((0,0),text,font=f); tw,th=bb[2]-bb[0],bb[3]-bb[1]
    m=Image.new("L",(tw+20,th+20),0); ImageDraw.Draw(m).text((10-bb[0],10-bb[1]),text,font=f,fill=255)
    g=grad(m.width,m.height).convert("RGBA"); g.putalpha(m); return g

def opt(variant,out):
    im=bg().convert("RGBA")
    if variant=="A":
        wm=wordmark("TAILJOSH",230*SS); x=(W-wm.width)//2
        im.alpha_composite(wm,(x,int(28*SS)))
        xs=[0.255,0.38,0.5,0.62,0.745]; hs=[300,300,320,300,300]; tops=[205,200,180,200,205]
    else:
        xs=[0.2,0.35,0.5,0.65,0.8]; hs=[330]*5; tops=[70,64,52,64,70]; hs[2]=345
    order=[0,1,2,3,4] if variant=="B" else [0,1,2,3,4]
    layers=[]
    for i in order:
        k,c=P_[i]; layers.append((i,figure(k,W*xs[i],tops[i]*SS,hs[i]*SS,c)))
    # draw outer first, centre last
    for i,L in sorted(layers,key=lambda t:-abs(t[0]-2)):
        s,g=rim(L); im.alpha_composite(s); im.alpha_composite(L); im.alpha_composite(g)
    if variant=="B":
        band=Image.new("RGBA",(W,H),(0,0,0,0)); bd=ImageDraw.Draw(band)
        for y in range(int(H*0.62),H):
            a=int(min(1,(y-H*0.62)/(H*0.16))*235); bd.line([(0,y),(W,y)],fill=INK+(a,))
        im.alpha_composite(band)
        wm=wordmark("TAILJOSH",150*SS); im.alpha_composite(wm,((W-wm.width)//2,int(H-wm.height-26*SS)))
    else:
        band=Image.new("RGBA",(W,H),(0,0,0,0)); bd=ImageDraw.Draw(band)
        for y in range(int(H*0.8),H):
            a=int((y-H*0.8)/(H*0.2)*200); bd.line([(0,y),(W,y)],fill=INK+(a,))
        im.alpha_composite(band)
    im.convert("RGB").resize((1500,500),Image.LANCZOS).save(out)
opt(sys.argv[1],sys.argv[2])
