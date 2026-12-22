from PIL import Image,ImageDraw,ImageFont,ImageFilter
import textwrap
f=lambda w,s: ImageFont.truetype('/mnt/project-files/ads/tools/mona%d.ttf'%w,s)
W,H=1920,901
R='/home/user/tailjosh-site/public/assets/receipts/'
A='/mnt/project-files/tailjosh-instagram/results/wins-carousel-2026-12-17/'
B='/mnt/project-files/tailjosh-instagram/results/wins-carousel-2026-12-20/'
# banner, avatar
b=Image.open('/mnt/project-files/whop-banner/option-B-wordmark-front.png').convert('RGB').resize((1920,640),Image.LANCZOS)
c=Image.new('RGB',(W,H),(7,8,11));e=b.crop((0,0,2,640)).resize((90,640));c.paste(e,(0,130));c.paste(b,(90,130));c.save('out/banner.png')
a=Image.open('/mnt/project-files/brand/avatar/tailjosh-avatar-FINAL-1080.png').convert('RGB').resize((901,901),Image.LANCZOS)
c=Image.new('RGB',(W,H),(255,255,255));c.paste(a,((W-901)//2,0));c.save('out/avatar.png')
base=Image.new('RGB',(W,H),(6,9,9))
g=Image.new('L',(W//4,H//4),0);ImageDraw.Draw(g).ellipse((180,-20,520,250),fill=120);g=g.filter(ImageFilter.GaussianBlur(45)).resize((W,H))
base.paste(Image.new('RGB',(W,H),(20,92,48)),(0,0),g)
def card(name,league,title,odds,sub,img,box=None,blur=None,tag=None):
    im=base.copy();d=ImageDraw.Draw(im)
    d.text((80,70),'TAIL',font=f(900,40),fill=(255,194,74));d.text((190,70),'JOSH',font=f(600,40),fill=(235,235,235))
    d.rounded_rectangle((80,150,470,250),16,fill=(61,220,122))
    d.line([(108,202),(128,222),(162,180)],fill=(5,15,8),width=11)
    d.text((182,200),'WINNER',font=f(900,64),fill=(5,15,8),anchor='lm')
    d.text((80,300),league,font=f(700,34),fill=(255,194,74))
    y=350;sz=72 if len(title)<30 else 58
    for l in (title.split('|') if '|' in title else textwrap.wrap(title,20 if sz==72 else 25)): d.text((80,y),l,font=f(900,sz),fill='white');y+=sz+12
    d.text((80,y+18),odds,font=f(900,84),fill=(61,220,122));y+=125
    d.text((80,y+10),sub,font=f(700,40),fill=(225,228,230))
    d.text((80,815),'tailjosh.com  ·  21+  ·  Not a guarantee  ·  1-800-GAMBLER',font=f(600,26),fill=(160,166,172))
    s=Image.open(img).convert('RGB')
    if blur:
        r=s.crop(blur).filter(ImageFilter.GaussianBlur(7));s.paste(r,blur[:2])
    if box: s=s.crop(box)
    mw,mh=880,790;k=min(mw/s.width,mh/s.height);s=s.resize((int(s.width*k),int(s.height*k)),Image.LANCZOS)
    x=1000+(mw-s.width)//2;y0=(H-s.height)//2
    if tag: d.text((x,y0-48),tag,font=f(600,30),fill=(190,196,200))
    m=Image.new('L',s.size,0);ImageDraw.Draw(m).rounded_rectangle((0,0,s.width-1,s.height-1),26,fill=255)
    d.rounded_rectangle((x-3,y0-3,x+s.width+2,y0+s.height+2),28,outline=(61,220,122),width=3)
    im.paste(s,(x,y0),m);im.save(f'out/{name}.png')
T='Posted in the members chat before the game:'
card('eagles','NFL · EAGLES vs COMMANDERS','3-leg combo','+761','$1K paid $8.61K',R+'eagles-commanders.png')
card('vikings','NFL · VIKINGS vs PATRIOTS','5-leg combo','+536','$500 paid $3.18K',R+'vikings-patriots.png')
card('nba3','NBA · 3 GAMES, 3 LEGS','3-leg combo','+356','$500 paid $2.28K',R+'nba-3leg.png')
card('corum','NFL · BILLS vs RAMS','Blake Corum 1+ TD','+313','$300 paid $1,238',R+'corum-td.png')
card('niners','NFL · 49ERS vs SEAHAWKS','49ers ML','+145','$362 paid $887',R+'49ers-ml.png')
card('raiders','NFL · RAIDERS vs JETS','Raiders ML','+111','$400 paid $843',R+'raiders-ml.png')
card('seahawks','NFL · SEAHAWKS vs RAMS','4-leg same game parlay','+899','$50 paid $499.70',R+'rb-seahawks-sgp.png',blur=(14,385,200,408))
card('bellingham','WORLD CUP · MEXICO vs ENGLAND','Bellingham to score','+375','$211 paid $1,002',R+'rb-bellingham.png',blur=(14,136,200,158))
card('norway','WORLD CUP · BRAZIL vs NORWAY','Norway to qualify','+200','$348 paid $1,044',R+'rb-norway.png',blur=(14,136,200,158))
card('athletics','MLB · A\'s vs ANGELS','Athletics -2','+134','$300 paid $701',R+'rb-athletics.png',blur=(14,136,200,158))
def sl(p,n,y1,y2):return dict(img=p+n,box=(52,y1,1028,y2),tag=T)
card('bucs3','NFL · SUN, DEC 13','Bucs/Ravens OVER 40.5|London 5+ rec|Panthers -4.5','+505','All 3 legs hit',**sl(A,'s02.jpg',630,1045))
card('love','NFL · SUN, DEC 13','Jordan Love UNDER 0.5 INT','+122','3 TD, 0 INT',**sl(A,'s04.jpg',566,922))
card('tkachuk','NHL · TUE, DEC 15','Brady Tkachuk to score','+186','Goal in the 3rd',**sl(A,'s08.jpg',552,930))
card('ad','NBA · WED, DEC 16','Anthony Davis 10+ rebounds','-150','Finished with 19',**sl(A,'s10.jpg',563,908))
card('luka','NBA · WED, DEC 16','Luka 30+ pts + LaMelo 6+ ast','+130','Both hit by halftime',**sl(A,'s11.jpg',575,895))
card('oilers','NHL · THU, DEC 17','Oilers ML','+104','Oilers 5, Stars 1',**sl(B,'s02.jpg',502,982))
card('byu','CFB · FRI, DEC 18','BYU ML','+108','BYU 31, Indiana 21',**sl(B,'s03.jpg',568,1052))
card('sdsu','CBB · SAT, DEC 19','San Diego State +6.5','-113','Won outright, 70-69',**sl(B,'s05.jpg',571,911))
card('nfl20','NFL · SUN, DEC 20','Lions +4.5 (-108)|Titans ML (-110)|Golden U80 yds (+104)','3 hits','Lions 27-24 · Titans 20-14 · Golden 38 yds',**sl(B,'s06.jpg',649,1122))
import glob
fs=sorted(glob.glob('out/*.png'));S=Image.new('RGB',(4*480,6*226))
for i,p in enumerate(fs): S.paste(Image.open(p).resize((476,223)),(i%4*480,i//4*226))
S.save('sheet.jpg',quality=88);print(len(fs))
