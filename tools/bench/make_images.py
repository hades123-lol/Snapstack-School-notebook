import json, random, math
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance
import numpy as np
random.seed(7); np.random.seed(7)
F = '/usr/share/fonts/truetype/liberation/'
def font(name, size): return ImageFont.truetype(F + name, size)
SANS='LiberationSans-Regular.ttf'; BOLD='LiberationSans-Bold.ttf'; SERIF='LiberationSerif-Regular.ttf'

PARA = ["Photosynthesis is the process by which green plants convert light energy into chemical energy.",
        "Chlorophyll absorbs sunlight and uses it to turn carbon dioxide and water into glucose and oxygen."]
SLIDE = [("H","Cell Structure"),("B","The nucleus controls cell activities"),("B","Mitochondria produce energy for the cell"),("B","Ribosomes build proteins from amino acids"),("B","The cell membrane controls what enters and leaves")]
DOC = [("H","Newton's Laws of Motion"),
       ("P","An object at rest stays at rest unless a net force acts on it. This idea is called inertia and it describes how matter resists changes in motion."),
       ("N","1. First law: an object keeps its velocity"),("N","2. Second law: force equals mass times acceleration"),("N","3. Third law: every action has an equal reaction"),
       ("P","These laws explain why seat belts protect passengers during a sudden stop.")]

def wrap(d, text, f, width):
    words=text.split(); lines=[]; cur=''
    for w in words:
        t=(cur+' '+w).strip()
        if d.textlength(t,font=f)<=width: cur=t
        else: lines.append(cur); cur=w
    if cur: lines.append(cur)
    return lines

def render(kind, W=1100, H=800, bg=(255,255,255), fg=(20,20,20), scale=1.0):
    img=Image.new('RGB',(W,H),bg); d=ImageDraw.Draw(img)
    y=60; truth=[]; layout=[]
    if kind=='para':
        f=font(SANS,int(30*scale))
        for p in PARA:
            for ln in wrap(d,p,f,W-140):
                d.text((70,y),ln,font=f,fill=fg); y+=int(44*scale)
            y+=int(20*scale)
        truth=' '.join(PARA); layout=['text','text']
    elif kind=='slide':
        fh=font(BOLD,int(54*scale)); fb=font(SANS,int(34*scale))
        for t,s in SLIDE:
            if t=='H': d.text((70,y),s,font=fh,fill=fg); y+=int(110*scale)
            else:
                d.text((70,y),'• '+s,font=fb,fill=fg); y+=int(66*scale)
        truth=' '.join(s for _,s in SLIDE); layout=['heading']+['bullet']*4
    elif kind=='doc':
        fh=font(BOLD,int(40*scale)); fb=font(SERIF,int(27*scale))
        for t,s in DOC:
            if t=='H': d.text((70,y),s,font=fh,fill=fg); y+=int(76*scale); layout.append('heading')
            elif t=='P':
                for ln in wrap(d,s,fb,W-140): d.text((70,y),ln,font=fb,fill=fg); y+=int(38*scale)
                y+=int(18*scale); layout.append('text')
            else:
                d.text((90,y),s,font=fb,fill=fg); y+=int(40*scale); layout.append('numbered')
        truth=' '.join(s for _,s in DOC)
    return img, truth, layout

def gradient(img, strength=0.55):
    a=np.asarray(img).astype(float); H,W,_=a.shape
    g=np.linspace(1-strength,1,W)[None,:,None]*np.linspace(1,1-strength*0.5,H)[:,None,None]
    return Image.fromarray(np.clip(a*g,0,255).astype('uint8'))
def noise(img, s=14):
    a=np.asarray(img).astype(float)+np.random.normal(0,s,np.asarray(img).shape)
    return Image.fromarray(np.clip(a,0,255).astype('uint8'))
def photo(img, rot=0, blur=0, light=0, nz=0, shrink=1.0, bgfill=(60,55,50), jpeg=70):
    if shrink!=1.0: img=img.resize((int(img.width*shrink),int(img.height*shrink)),Image.LANCZOS)
    if light: img=gradient(img,light)
    if rot: img=img.rotate(rot,expand=True,fillcolor=bgfill,resample=Image.BICUBIC)
    if blur: img=img.filter(ImageFilter.GaussianBlur(blur))
    if nz: img=noise(img,nz)
    return img

cases=[]
def add(name,img,truth,layout,jpeg=72):
    p=f'img/{name}.jpg'; img.save(p,quality=jpeg); cases.append({'name':name,'file':p,'truth':truth,'layout':layout})

im,t,l=render('para'); add('clean_para',im,t,l,92)
im,t,l=render('para',scale=1.0); add('small_text',photo(im,shrink=0.42,blur=0.6,nz=6),t,l)
im,t,l=render('para'); add('uneven_light',photo(im,light=0.6,nz=10),t,l)
im,t,l=render('para'); add('skew_blur',photo(im,rot=4.5,blur=1.4,nz=8,bgfill=(255,255,255)),t,l)
im,t,l=render('slide',bg=(18,32,74),fg=(240,240,250)); add('dark_slide',photo(im,blur=0.8,nz=8),t,l)
im,t,l=render('slide',bg=(236,196,52),fg=(30,40,90)); add('color_slide',photo(im,light=0.3,blur=0.8,nz=8),t,l)
im,t,l=render('doc'); add('doc_layout',im,t,l,90)
im,t,l=render('doc'); add('doc_photo',photo(im,rot=-2.5,light=0.5,blur=1.0,nz=10,shrink=0.7,bgfill=(230,230,230)),t,l)
json.dump(cases,open('cases.json','w'),indent=1)
print(len(cases),'cases')

# ---- harder cases ----
def shadow(img, x0=0.45, dark=0.45):
    a=np.asarray(img).astype(float); W=a.shape[1]
    m=np.ones(a.shape[:2]); cut=int(W*x0)
    m[:,cut:]=dark; m=np.asarray(Image.fromarray((m*255).astype('uint8')).filter(ImageFilter.GaussianBlur(30))).astype(float)/255
    return Image.fromarray(np.clip(a*m[...,None],0,255).astype('uint8'))
def glare(img):
    a=np.asarray(img).astype(float); H,W,_=a.shape
    yy,xx=np.mgrid[0:H,0:W]; g=np.exp(-(((xx-W*0.7)/(W*0.18))**2+((yy-H*0.35)/(H*0.2))**2))
    return Image.fromarray(np.clip(a+g[...,None]*140,0,255).astype('uint8'))
def motion(img,k=9):
    a=np.asarray(img).astype(float); out=np.zeros_like(a)
    for i in range(k): out+=np.roll(a,i-k//2,axis=1)
    return Image.fromarray((out/k).astype('uint8'))
cases=json.load(open('cases.json'))
im,t,l=render('para',bg=(235,235,230),fg=(120,120,125)); add('low_contrast',photo(im,blur=0.8,nz=8),t,l)
im,t,l=render('para'); add('hard_shadow',photo(shadow(im),blur=0.9,nz=9),t,l,50)
im,t,l=render('para'); add('glare',photo(glare(im),blur=0.8,nz=8),t,l)
im,t,l=render('para'); add('tiny_jpeg',photo(im,shrink=0.3,blur=0.7,nz=5),t,l,35)
im,t,l=render('para'); add('motion_blur',motion(photo(im,nz=6),11),t,l)
im,t,l=render('doc'); add('doc_shadow_skew',photo(shadow(im,0.5,0.5),rot=3.5,blur=1.1,nz=10,shrink=0.55,bgfill=(190,170,140)),t,l,45)
im,t,l=render('slide',bg=(30,100,90),fg=(250,240,200)); add('teal_slide_small',photo(im,shrink=0.5,blur=1.0,nz=10),t,l,50)
json.dump(cases,open('cases.json','w'),indent=1)
print(len(cases),'cases total')

# ---- structure cases: bullets, numbered list, table, mixed ----
def structured(kind, W=1100, H=900, bg=(255,255,255), fg=(20,20,20)):
    img=Image.new('RGB',(W,H),bg); d=ImageDraw.Draw(img); y=60
    fh=font(BOLD,46); fb=font(SANS,32)
    if kind=='bullets':
        d.text((70,y),'Study Tips',font=fh,fill=fg); y+=100
        for s in ['Review notes within 24 hours','Teach the topic to a friend','Take short breaks every hour','Sleep well before the exam']:
            d.text((70,y),'•',font=fb,fill=fg); d.text((120,y),s,font=fb,fill=fg); y+=64
        return img,'Study Tips Review notes within 24 hours Teach the topic to a friend Take short breaks every hour Sleep well before the exam',['heading']+['bullet']*4
    if kind=='numbered':
        d.text((70,y),'Scientific Method',font=fh,fill=fg); y+=100
        for i,s in enumerate(['Ask a question','Do background research','Construct a hypothesis','Test with an experiment','Analyze the data'],1):
            d.text((70,y),f'{i}.',font=fb,fill=fg); d.text((130,y),s,font=fb,fill=fg); y+=64
        return img,'Scientific Method Ask a question Do background research Construct a hypothesis Test with an experiment Analyze the data',['heading']+['numbered']*5
    if kind=='table':
        d.text((70,y),'Planet Facts',font=fh,fill=fg); y+=100
        rows=[('Planet','Moons','Day (hours)'),('Earth','1','24'),('Mars','2','24.6'),('Jupiter','95','9.9'),('Saturn','146','10.7')]
        xs=[70,420,720]
        for r,row in enumerate(rows):
            for x,cell in zip(xs,row): d.text((x,y),cell,font=(font(BOLD,32) if r==0 else fb),fill=fg)
            y+=62
        for yy in range(150+0, y, 62): pass
        return img,'Planet Facts Planet Moons Day (hours) Earth 1 24 Mars 2 24.6 Jupiter 95 9.9 Saturn 146 10.7',['heading','table']
    if kind=='mixed':
        d.text((70,y),'Chapter 3: Energy',font=fh,fill=fg); y+=90
        for ln in wrap(d,'Energy cannot be created or destroyed, only transformed from one form to another.',fb,W-140):
            d.text((70,y),ln,font=fb,fill=fg); y+=46
        y+=26
        d.text((70,y),'Common forms:',font=font(BOLD,32),fill=fg); y+=60
        for s in ['Kinetic energy','Potential energy','Thermal energy']:
            d.text((70,y),'-',font=fb,fill=fg); d.text((120,y),s,font=fb,fill=fg); y+=56
        y+=20
        for i,s in enumerate(['Identify the system','Track the transfers'],1):
            d.text((70,y),f'{i}.',font=fb,fill=fg); d.text((130,y),s,font=fb,fill=fg); y+=56
        return img,'Chapter 3: Energy Energy cannot be created or destroyed, only transformed from one form to another. Common forms: Kinetic energy Potential energy Thermal energy Identify the system Track the transfers',['heading','text','subheading','bullet','bullet','bullet','numbered','numbered']
cases=json.load(open('cases.json'))
cases=[c for c in cases if not c['name'].startswith('s_')]
im,t,l=structured('bullets'); add('s_bullets',im,t,l,90)
im,t,l=structured('numbered'); add('s_numbered',photo(im,rot=-1.5,light=0.4,blur=0.8,nz=8,bgfill=(255,255,255)),t,l,70)
im,t,l=structured('table'); add('s_table',im,t,l,90)
im,t,l=structured('table'); add('s_table_photo',photo(shadow(im,0.55,0.55),rot=2,blur=0.9,nz=8,shrink=0.7,bgfill=(200,190,170)),t,l,55)
im,t,l=structured('mixed'); add('s_mixed',photo(im,rot=1.2,light=0.3,blur=0.7,nz=6,bgfill=(255,255,255)),t,l,75)
json.dump(cases,open('cases.json','w'),indent=1)
print(len(cases),'cases incl structure')
