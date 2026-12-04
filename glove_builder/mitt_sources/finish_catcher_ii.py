"""Refinish the registered PEKMY044 Web II using its palm and oblique product photos.

The 475 px source and 540 px target control prints are the same ones used for
the editable outlines. Sample each surface separately so a white background,
blue thread or tan lace cannot cast its colour into the adjoining black hide.
"""
from pathlib import Path
import json
import re

from catcher_ii_seams import FRONT_RUNS, PALM_RUNS, projected_paths, register_thumb_crown

import cv2 as cv
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt

ASSETS = Path(__file__).resolve().parents[1] / 'customiser/mitt-studio/assets'
LUMA = np.float32([.27, .55, .18])
FRONT = [
    [(203,36),(234,35),(276,42),(329,57),(368,69)],
    [(181,84),(207,86),(234,92),(266,101),(292,112)],
    [(164,125),(182,143),(209,155),(243,162),(263,163)],
]
PALM = [
    [(27,190),(57,150),(102,112),(150,72),(187,59)],
    [(66,195),(92,162),(127,130),(163,97),(195,79)],
    [(114,231),(140,206),(164,180),(188,158),(209,137)],
]
MOUNTS = {
    'back': [
        [(282,74),(342,91),(399,123),(453,164),(506,211)],
        [(266,126),(310,155),(354,184),(402,218),(459,231)],
        [(241,213),(262,249),(299,281),(347,305),(380,306)],
    ],
    'palm': [
        [(32,217),(76,152),(125,116),(174,89),(243,75)],
        [(59,218),(94,177),(142,140),(182,114),(230,103)],
        [(97,246),(119,222),(157,195),(194,173),(230,158)],
    ],
    'thumb': [
        [(507,303),(477,325),(441,347),(405,368),(371,387)],
        [(434,243),(402,261),(370,286),(339,310),(345,337)],
        [(387,188),(355,200),(324,221),(287,244),(274,278)],
    ],
}

def registration(shape, source, target):
    """Piecewise affine registration. Last channel measures depth below the crown."""
    warp = np.full((*shape, 3), -1, np.float32)
    for row in range(2):
        for col in range(4):
            for triangle in [((0,0),(0,1),(1,1)), ((0,0),(1,1),(1,0))]:
                points = tuple(zip(*[(row+i,col+j) for i,j in triangle]))
                src, dst = source[points], target[points]
                x,y,w,h = cv.boundingRect(dst)
                local = dst - np.float32([x,y])
                mask = np.zeros((h,w),np.uint8)
                cv.fillConvexPoly(mask, np.rint(local).astype(np.int32), 1)
                yy,xx = np.mgrid[:h,:w].astype(np.float32)
                coords = np.stack((xx,yy,np.ones_like(xx)),axis=-1)
                photo = coords @ cv.getAffineTransform(local,src).T
                uv = np.float32(list(zip(points[1],points[0]))) / [4,2]
                depth = coords @ cv.getAffineTransform(local,uv.astype(np.float32))[1]
                tile = warp[y:y+h,x:x+w]
                tile[mask>0] = np.dstack((photo,depth))[mask>0]
    return np.dsplit(warp, [2])

def surface_light(luma, valid, reference, strength, limits):
    # Extrapolate only from the same material along a boundary. This also keeps
    # a bright tabletop out of the web when the destination pixel spans an edge.
    nearest = distance_transform_edt(~valid,return_distances=False,return_indices=True)
    lum = luma[tuple(nearest)]
    middle = cv.medianBlur(lum,3)
    broad = cv.GaussianBlur(middle,(0,0),3.2)
    relief = ((broad+12)/(reference+12))**strength
    return np.clip(128*relief*((.72*lum+.28*middle+8)/(broad+8))**.67,*limits)

def refinish(side):
    stem = 'catcher-ii-'+side
    path = ASSETS/(stem+'-id.png')
    materials = np.array(Image.open(path).convert('RGB'))
    plate = np.array(Image.open(ASSETS/(stem+'.webp')).convert('RGBA'))
    native = np.array(Image.open(ASSETS/('catcher-'+side+'.webp')).convert('RGBA'))
    base = np.array(Image.open(ASSETS/('catcher-'+side+'-id.png')).convert('RGB'))
    reference = 'palm' if side=='palm' else 'oblique'
    photo = np.array(Image.open(ASSETS/('catcher-ii-reference-'+reference+'.jpg')).convert('RGB'))
    source = np.float32(PALM if side=='palm' else FRONT)*photo.shape[1]/475
    target = np.float32(MOUNTS[side])*base.shape[1]/540
    xy, depth = registration(base.shape[:2],source,target)
    runs = PALM_RUNS if side=='palm' else FRONT_RUNS
    depth = depth[:,:,0]
    inserted = (materials[:,:,2]>=128)&(depth>=0)
    red,green,blue = photo.astype(np.float32).transpose(2,0,1)
    lum = photo.astype(np.float32) @ LUMA
    window = np.zeros(lum.shape,np.uint8)
    boundary = np.vstack((source[0],source[1:,-1],source[-1,-2::-1],source[1:0:-1,0]))
    cv.fillPoly(window,[np.rint(boundary).astype(np.int32)],1)
    # Edge leather is warm but less saturated than the wrap laces.
    area = cv.dilate(window,np.ones((9,9),np.uint8))>0
    cord = area & (red-blue>34)&(red>1.43*(blue+1))&(green>1.15*(blue+1))
    thread = (blue>1.04*red+2)&(blue>green+5)
    hide = area & (lum<162)&~cord&~thread
    neutral = np.median(lum[(window>0)&hide])
    # Remove photographed thread from the leather lighting before laying actual
    # configurable stitches over it. Inpaint the stitch grooves in the photo's
    # own coordinate frame to keep the smooth fold on either side of the seam.
    grooves = np.zeros(lum.shape,np.uint8)
    for run in runs:
        cv.polylines(grooves,[np.int32(run)],False,1,7)
    grooves |= cv.dilate((thread & area).astype(np.uint8),np.ones((3,3),np.uint8))
    nearest = distance_transform_edt(~hide,return_distances=False,return_indices=True)
    grain = lum[tuple(nearest)]
    clean = cv.inpaint(grain.astype(np.uint8),grooves,5,cv.INPAINT_NS).astype(np.float32)
    soft = cv.bilateralFilter(clean,7,18,3)
    hide_tone = surface_light(.72*soft+.28*clean,hide,neutral,.43,(70,175))
    cord_tone = surface_light(lum,cord,np.percentile(lum[cord],58),.67,(55,183))
    sample = lambda a: cv.remap(a.astype(np.float32),xy,None,cv.INTER_LINEAR)
    web_light,lace_light = sample(hide_tone),sample(cord_tone)
    ids = materials[:,:,0]
    # The outer wrap travels with the common body. Restore its original tips
    # where the projected face previously cut through them at a straight angle.
    crown_limit = {'back':.11,'palm':.26,'thumb':.22}[side]
    tips = inserted & (depth<crown_limit) & (base[:,:,0]==3)
    working = inserted & ~tips
    # The thread now follows editable open paths above the leather.
    old_thread = working & (ids==6)
    materials[old_thread,0] = 2
    materials[old_thread,2] = 255
    # Use the intact crown of the target as the exact lighting reference near
    # the rim. Ease onto the photographed inner face below the common binding.
    if side=='thumb':
        rim = base[:,:,1].astype(np.float32)
    else:
        mid = 71 if side=='palm' else 82
        rim = np.clip(128*(native[:,:,:3].astype(np.float32)@LUMA)/mid,10,242)
    # The standard crown also carries its own sewn grooves. Only transfer its
    # broad illumination, otherwise the old seam crosses the new one on the thumb.
    native_web = base[:,:,0]==2
    nearest = distance_transform_edt(~native_web,return_distances=False,return_indices=True)
    broad_rim = cv.medianBlur(rim[tuple(nearest)].astype(np.uint8),9).astype(np.float32)
    rim = cv.GaussianBlur(broad_rim,(0,0),7)
    rim_weight = np.clip((crown_limit+.10-depth)/.17,0,1)
    rim_weight *= np.isin(base[:,:,0],[2,6])
    web_light = web_light*(1-rim_weight)+rim*rim_weight
    intensity = np.where(ids==3,lace_light,web_light)
    visible = working & np.isin(ids,[2,3])
    tone = np.rint(intensity).clip(0,255).astype(np.uint8)
    materials[visible,1] = tone[visible]
    for role,colour in [(2,(163,43,59)),(3,(226,204,154))]:
        use = visible & (ids==role)
        plate[use,:3] = np.clip(np.float32(colour)*(tone[use,None]/128)**.83,0,255)
    materials[tips] = base[tips]
    plate[tips] = native[tips]
    Image.fromarray(materials).save(path,optimize=True)
    Image.fromarray(plate).save(ASSETS/(stem+'.webp'),lossless=True,exact=True,method=4)

if __name__=='__main__':
    studio = ASSETS.parent
    data = json.loads((studio/'traces.json').read_text())
    for side in MOUNTS:
        refinish(side)
        key = 'catcher-ii-'+side
        source = np.float32(PALM if side=='palm' else FRONT)*600/475
        width = Image.open(ASSETS/(key+'-id.png')).width
        target = np.float32(MOUNTS[side])*width/540
        replacement = projected_paths(source,target,PALM_RUNS if side=='palm' else FRONT_RUNS,key)
        if side=='thumb':
            replacement = register_thumb_crown(replacement,width)
        data['shapes'] = [s for s in data['shapes'] if not (s['view']==key and s['cat']=='stitch_path')] + replacement
    serialized = json.dumps(data,separators=(',',':'))
    (studio/'traces.json').write_text(serialized+'\n')
    tracer = studio/'tracer.html'
    tracer.write_text(re.sub(r'^const DATA = .+;$',lambda _: 'const DATA = '+serialized+';',tracer.read_text(),count=1,flags=re.M))
