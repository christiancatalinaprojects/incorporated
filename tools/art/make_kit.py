"""Generates the art template kit (D-078): one transparent PNG per body part with a faint
outline guide and a red pivot crosshair at the exact pixel the game anchors on.
Draw over these at the same size. Also writes a crude demo set used only to test the
pipeline (never shipped). Run: python3 tools/art/make_kit.py"""
import json, os
from PIL import Image, ImageDraw
ROOT=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
T=os.path.join(ROOT,'art-kit','templates'); D=os.path.join(ROOT,'art-kit','demo')
os.makedirs(T,exist_ok=True); os.makedirs(D,exist_ok=True)
PARTS={
 # key: (size, pivot, guide shape)
 'head/default':((64,64),(32,32),'circle'),
 'hair/short':((72,72),(36,40),'cap'),
 'torso/default':((40,48),(20,44),'rect'),
 'outfit/OUT-001':((44,52),(22,48),'rect'),
 'arm/default':((16,40),(8,4),'limb'),
 'leg/default':((20,46),(10,4),'limb'),
 'weapon/WPN-001':((64,64),(16,48),'stick'),
 'accessory/ACC-001':((32,32),(16,16),'circle'),
 'boss/BOSS-HUSTLE-BRO':((80,80),(40,40),'circle'),
}
def guide(d,size,shape,color,fill=None,w=2):
    W,H=size
    if shape=='circle': d.ellipse((4,4,W-5,H-5),outline=color,fill=fill,width=w)
    elif shape=='cap': d.pieslice((6,6,W-7,H-7),180,360,outline=color,fill=fill,width=w)
    elif shape=='rect': d.rounded_rectangle((3,3,W-4,H-4),6,outline=color,fill=fill,width=w)
    elif shape=='limb': d.rounded_rectangle((W//2-5,2,W//2+5,H-3),5,outline=color,fill=fill,width=w)
    elif shape=='stick': d.line((16,48,52,8),fill=color if fill is None else fill,width=6)
for key,(size,pivot,shape) in PARTS.items():
    name=key.replace('/','__')+'.png'
    im=Image.new('RGBA',size,(0,0,0,0)); d=ImageDraw.Draw(im)
    guide(d,size,shape,(120,120,120,110))
    px,py=pivot; d.line((px-5,py,px+5,py),fill=(220,0,0,255)); d.line((px,py-5,px,py+5),fill=(220,0,0,255))
    im.save(os.path.join(T,name))
    demo=Image.new('RGBA',size,(0,0,0,0)); dd=ImageDraw.Draw(demo)
    colors={'head':(241,211,179,255),'hair':(70,40,20,255),'torso':(46,90,160,255),'outfit':(30,30,30,255),'arm':(60,60,60,255),'leg':(40,40,40,255),'weapon':(140,100,60,255),'accessory':(240,200,40,255),'boss':(255,170,120,255)}
    guide(dd,size,shape,(0,0,0,255),fill=colors[key.split('/')[0]],w=3)
    demo.save(os.path.join(D,name))
man={k:{"file":f"art/{k.replace('/','__')}.png","pivot":list(v[1])} for k,v in PARTS.items()}
json.dump({"parts":man},open(os.path.join(ROOT,'art-kit','demo','manifest-demo.json'),'w'),indent=1)
print('templates', len(PARTS))
