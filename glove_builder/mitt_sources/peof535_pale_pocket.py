"""Transfer pale leather exposure while retaining the photographed F-Cross detail."""
from pathlib import Path

import cv2 as cv
import numpy as np
from PIL import Image

from peof535_guides import register_pocket
from zpro_leather_light import lightness, local_average

ASSETS=Path(__file__).resolve().parents[1]/'customiser/mitt-studio/assets'
STEM='peof535-cross-palm'
DONOR='peof535-standard-palm'
PADDING=24
WHITE_ANCHOR=88


def read(assets,stem,suffix):
    return np.array(Image.open(assets/(stem+suffix)))


def build(assets=ASSETS):
    white=read(assets,DONOR,'.webp')
    white_roles=read(assets,DONOR,'-id.png')[:,:,0]
    white_l=lightness(white[:,:,:3])
    source=(white_roles==1)&(white[:,:,3]>=238)&(white_l>42)
    # The reference's white clipped areas still describe the facing surface,
    # but their grain and brightness cannot be recovered from that exposure.
    support=np.where(white_l>97,.28,1).astype(np.float32)*source
    pale=local_average(support,np.minimum(white_l,96),13)
    used=np.s_[PADDING:-PADDING,PADDING:-PADDING]
    x,y=register_pocket(reverse=True)
    broad=cv.remap(pale[used],x,y,cv.INTER_LINEAR)
    confidence=cv.remap(cv.GaussianBlur(support,(0,0),13)[used],x,y,cv.INTER_LINEAR)
    broad=np.pad(broad,PADDING)
    confidence=np.pad(confidence,PADDING)
    original=read(assets,STEM,'-leather-light.webp')
    seat=read(assets,STEM,'-pocket-seat.webp')
    rim=read(assets,STEM,'-pocket-rim-light.webp')
    base=original[:,:,0].astype(np.float32)
    rim_visible=rim[:,:,0]>0
    base=np.where(rim_visible,rim[:,:,0],base)
    base=np.where((seat[:,:,0]>0)&(original[:,:,0]==0)&~rim_visible,seat[:,:,1],base)
    active=base>0
    # Photos of both webs show the same pocket under different exposure.
    # Preserve the darker curvature from this glove and limit the white
    # donor to its broad light field. Material borders come from this view.
    shift=(base-160)/2
    y=np.arange(base.shape[0],dtype=np.float32)[:,None]
    heel=np.clip((y-443)/126,0,1)
    measured=WHITE_ANCHOR+np.minimum(shift,0)*.62+np.maximum(shift,0)*(.25-.08*heel)
    source_response=WHITE_ANCHOR+np.clip((broad-91)*.82,-22,5)
    influence=.82*np.clip((confidence-.13)/.37,0,1)
    diffuse=np.clip(measured+(source_response-measured)*influence,62,94)
    grain=original[:,:,1].astype(np.float32)
    grain=np.where(rim_visible,rim[:,:,1],grain)
    grain=np.where((seat[:,:,0]>0)&(original[:,:,0]==0)&~rim_visible,seat[:,:,2],grain)
    detail=(grain-128)/5
    # Reduce the reflections from the black donor. Retain the crisp shallow
    # relief of the original stamped logo and let leather creases stay dark.
    stamp=np.zeros(active.shape,np.uint8)
    boundary=[(318,411),(347,395),(503,386),(519,418),(484,452),(333,457)]
    cv.fillPoly(stamp,[np.int32(boundary)],1)
    emboss=cv.GaussianBlur(stamp.astype(np.float32),(0,0),6)
    detail*=np.where(detail>0,.39-.12*heel,.61)+emboss*.19
    packed=np.zeros_like(original)
    packed[:,:,0][active]=np.rint(160+2*(diffuse[active]-WHITE_ANCHOR)).clip(1,255)
    packed[:,:,1][active]=np.rint(128+5*detail[active]).clip(1,255)
    packed[:,:,2][active]=WHITE_ANCHOR
    # The photographer's red, pink and black shell panels are not carriers.
    # Restrict the transfer to the white catching surface and beneath its ties.
    raw=read(assets,STEM,'-id.png')[:,:,0]
    body=(raw==1)|rim_visible|((seat[:,:,0]>0)&(seat[:,:,0]<128))
    packed[~body]=0
    Image.fromarray(packed).save(assets/(STEM+'-pale-light.webp'),lossless=True,method=6)


if __name__=='__main__':
    build()
