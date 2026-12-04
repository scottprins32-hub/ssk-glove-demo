"""Resolve the photographed F-Cross pocket's lace and binding edge.

The dark palm and gold cord form a high-contrast baked photograph. A hard
ownership map assigns some mixed edge pixels to the dark palm. Relighting
this as white leather makes those mixed pixels into an artificial white rim.
Recover separate lace coverage and palm relief, keeping the tracer geometry.
"""
from pathlib import Path

import cv2 as cv
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

from peof535_cross_palm_back import pocket_components
from zpro_leather_light import local_average, lightness

ASSETS = Path(__file__).resolve().parents[1] / 'customiser/mitt-studio/assets'
STEM = 'peof535-cross-palm'
PALM, LACE, BINDING = 1, 3, 4


def load(suffix, assets):
    return np.array(Image.open(assets/(STEM+suffix)))


def pixel_distance(mask):
    return ndi.distance_transform_edt(~mask,return_indices=True)


def fit(assets=ASSETS):
    photo=load('.webp',assets)
    owner,tone,_=load('-id.png',assets).transpose(2,0,1)
    light=load('-leather-light.webp',assets)
    desc=photo[:,:,:3].astype(np.float32)
    opaque=photo[:,:,3]>=238
    hide=(owner==PALM)&opaque
    trim=np.isin(owner,[LACE,BINDING])&opaque
    # Compare each mixed sample with nearby clean pixels from both surfaces.
    # An aperture is outside this calculation even when its matte is pale.
    edge_distance,edge_at=pixel_distance(trim)
    depth,_=pixel_distance(hide)
    web_distance=ndi.distance_transform_edt(~(opaque&np.isin(owner,[2,9])))
    warm=(desc[:,:,0]-desc[:,:,2]>32)&(web_distance<5.4)
    base_seed=hide&(edge_distance>=3.7)&~warm
    _,base_at=pixel_distance(base_seed)
    ribbon_seed=trim&(depth>=2.8)
    _,ribbon_at=pixel_distance(ribbon_seed)
    base_at,edge_at,ribbon_at=map(tuple,(base_at,edge_at,ribbon_at))
    trim_role=owner[edge_at]
    # At a gold cord crossing a gold binding the closest valid face must
    # sample its own finish, keeping the two swatch controls separate.
    for role in (LACE,BINDING):
        _,ref=pixel_distance(ribbon_seed&(owner==role))
        for axis in (0,1):
            ribbon_at[axis][trim_role==role]=ref[axis][trim_role==role]

    base_rgb=desc[base_at]
    ribbon_rgb=desc[ribbon_at]
    # Project onto the two observed colours. Use the actual pixel mixture in
    # the outer subpixels and keep the middle of every traced piece intact.
    difference=ribbon_rgb-base_rgb
    observed=np.clip(np.sum((desc-base_rgb)*difference,axis=2)/
                     np.maximum(1,np.sum(difference**2,axis=2)),0,1)
    pieces=pocket_components(owner)[edge_at]
    # The isolated returns are narrow, sharply focused cuts. Keep the traced
    # dark edge and use fractional coverage on just the first pixel or two.
    distance_to_rim=ndi.distance_transform_edt(opaque&(owner!=BINDING))
    inner=(pieces>0)|((trim_role==LACE)&(distance_to_rim[edge_at]>=8))
    outside_limit=np.where(inner,2.4,4.2)
    inside_limit=np.where(inner,1.7,2.8)
    coverage=np.where(hide,np.minimum(.78,observed),np.maximum(np.where(inner,.78,.48),observed))
    coverage[hide]*=np.clip((outside_limit[hide]-.8-edge_distance[hide])/
                           np.where(inner[hide],.95,2),0,1)
    coverage[trim]=np.maximum(coverage[trim],np.clip((depth[trim]-.6)/1.8,0,1))
    # Limit the support to adjacent dark hide and trim, away from stitching,
    # fingertips' outer matte and the actual openings in the web.
    # Small highlights on black leather can sit just beyond the cord edge.
    # Preserve some reflected light while avoiding a fully white chip in the
    # white dye, especially where dark hide borders a different coloured rail.
    bright_edge=hide & (edge_distance<5.4) & (light[:,:,1]>194)
    materials=opaque & ((hide & (edge_distance<=outside_limit)) |
                        (trim & (depth<inside_limit)) | bright_edge)
    edge=np.zeros_like(light)
    edge[materials,0]=np.where(pieces,pieces+16,trim_role)[materials]
    edge[materials,1]=np.rint(coverage[materials]*255)
    edge[materials,2]=tone[ribbon_at][materials]
    # Keep the recorded relief from the inside of a lace.
    centre=materials & trim & ((coverage>.96)|inner)
    edge[centre,2]=tone[centre]

    # Reconstruct the hide along this short strip from its own exposure.
    # Allow mild contact shading from the photograph, dropping the bright
    # reflected gold from the diffused leather value.
    seat=np.zeros_like(light)
    local=light[base_at]
    lum=lightness(photo[:,:,:3])
    brightness=local_average(base_seed.astype(np.float32),lum,3.8)
    shadow=np.clip((brightness-lum)*.52,0,8)
    valid_shadow=hide&~inner&(coverage<.17)&(edge_distance<3.2)
    for channel,neutral in ((0,160),(1,128)):
        surface=local_average(base_seed.astype(np.float32),light[:,:,channel].astype(np.float32),2.8)
        surface=np.where(surface>0,surface,local[:,:,channel])
        if channel==0:
            surface-=np.where(valid_shadow,shadow*1.1,0)
        else:
            surface=neutral+(surface-neutral)*.38
        original=light[:,:,channel]
        far=np.where(inner,2.7,4.8)
        weight=np.where(hide,np.clip((far-edge_distance)/np.where(inner,2.4,2.8),0,1),1)
        if channel==0:
            weight=np.maximum(weight,np.where(bright_edge&warm,.8,0))
        else:
            weight=np.maximum(weight,np.where(bright_edge,.68,0))
        clean=np.where(hide,original*(1-weight)+surface*weight,surface)
        # Interpolation from one side of the lip leaves up to a pixel's
        # useful grain, but never uses a bright sample from the foreground.
        seat[materials,channel]=np.rint(clean[materials]).clip(1,255)
    # Locate the original foreground sample for trace edits. Offsets fit
    # in two signed nibbles because this blend is at most 4.2 pixels wide.
    y,x=np.where(materials)
    dx=edge_at[1][materials]-x
    dy=edge_at[0][materials]-y
    seat[materials,2]=((dy+8)<<4)|(dx+8)
    return edge,seat


def build(assets=ASSETS):
    suffixes=('-pocket-rim.webp','-pocket-rim-light.webp')
    for suffix,data in zip(suffixes,fit(assets)):
        Image.fromarray(data).save(assets/(STEM+suffix),lossless=True,method=6)


if __name__=='__main__':
    build()
