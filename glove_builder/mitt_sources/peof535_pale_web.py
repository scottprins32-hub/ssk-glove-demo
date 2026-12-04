"""Preserve F-Cross web shapes and relight its two lighter dye options."""

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

from peof535_pale_pocket import ASSETS, WHITE_ANCHOR, read
from zpro_leather_light import lightness,local_average

VIEWS=('back','palm','thumb')
ROLES=(2,9)


def build(side,assets=ASSETS):
    stem=f'peof535-cross-{side}'
    photo=read(assets,stem,'.webp')
    raw=read(assets,stem,'-id.png')[:,:,0]
    field=read(assets,stem,'-leather-light.webp')
    light=lightness(photo[:,:,:3])
    owner=raw.copy()
    thread_file=assets/(stem+'-thread.png')
    if thread_file.exists():
        thread=read(assets,stem,'-thread.png')
        visible=thread[:,:,2]>0
        owner[visible]=thread[:,:,0][visible]
    reference=f'peof535-standard-{side}'
    face=read(assets,reference,'.webp')
    face_ids=read(assets,reference,'-id.png')[:,:,0]
    # The light yellow roll is the reference for how a light strip in the
    # same camera responds to shadows. Use its exposure range, not its shape.
    face_light=lightness(face[:,:,:3])
    guide=(face_ids==2)&(face[:,:,3]==255)
    measured=np.percentile(face_light[guide],[27,71])
    toe=np.clip(measured[0]-7,65,81)
    shoulder=np.clip(measured[1]-3,87,94)
    layer=np.zeros_like(field)
    for role in ROLES:
        area=(owner==role)&(photo[:,:,3]>0)
        clean=area&(raw==role)&(photo[:,:,3]>230)
        # Laces, background and thread are not valid light measurements for
        # the hide. Base the covered sub-pixels on the nearest same strip.
        nearest=tuple(ndi.distance_transform_edt(~clean,return_distances=False,return_indices=True))
        restored=np.where(clean, light, light[nearest])
        support=area.astype(np.float32)
        diffuse=local_average(support,restored,5.6)
        levels=np.percentile(diffuse[clean],[10,56,94])
        normalized=np.interp(diffuse,levels,[toe,(toe+shoulder)*.5+1,shoulder])
        # Blend observed roll curvature with the exposure spread measured on
        # light leather. Keep delicate folds instead of copying white glare
        # from a different angle or letting raw black shadows turn metallic.
        anchor=np.median(field[:,:,2][clean])
        delta=diffuse-anchor
        observed=WHITE_ANCHOR+np.minimum(delta,0)*.64+np.maximum(delta,0)*.22
        broad=.62*normalized+.38*observed
        if side=='palm' and role==2:
            # The openings between closely packed wraps are in real shadow.
            # Use the measured loss of light there instead of the diffuse
            # white exposure inferred from the open face of the roll.
            distance=ndi.distance_transform_edt(raw!=3)
            shaded=np.clip((20-restored)/17,0,1)
            occlusion=ndi.gaussian_filter(shaded*np.clip((4-distance)/3,0,1),.7)
            broad-=23*occlusion
        grain=restored-diffuse
        grain=np.clip(grain*np.where(grain>0,.39,.60),-10,7)
        layer[area,0]=np.rint(160+2*(broad[area]-WHITE_ANCHOR)).clip(1,255)
        layer[area,1]=np.rint(128+5*grain[area]).clip(1,255)
        layer[area,2]=role
    Image.fromarray(layer).save(assets/(stem+'-pale-web-light.webp'),lossless=True,method=6)


if __name__=='__main__':
    for side in VIEWS:
        build(side)
