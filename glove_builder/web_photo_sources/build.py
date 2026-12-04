"""Fit photographed web faces into the studio's registered H-Web cuts (local review)."""
import argparse
import json
from pathlib import Path

import cv2 as cv
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
STUDIO = HERE.parent / 'customiser' / 'web-studies'
GUIDES = json.loads((HERE / 'fit-guides.json').read_text())
QUADS = {
    'back': [(649,33),(821,159),(765,732),(591,590)],
    'palm': [(175,276),(638,81),(691,665),(477,854)],
    'thumb': [(321,67),(632,211),(342,747),(85,607)]
}


def rgba(path):
    return np.array(Image.open(path).convert('RGBA'))


def write(path, pixels):
    Image.fromarray(pixels).save(path, lossless=True, method=5)


def curve(vertices, t):
    points = np.float32(vertices)
    length = np.r_[0,np.cumsum(np.linalg.norm(np.diff(points,axis=0),axis=1))]
    return np.stack([np.interp(t,length/length[-1],column) for column in points.T],axis=-1)


def source_coordinates(trace, u, v):
    top, bottom = curve(trace['top'],u), curve(trace['bottom'],u)
    left, right = curve(trace['left'],v), curve(trace['right'],v)
    u, v = u[...,None], v[...,None]
    corners = ((1-v)*((1-u)*trace['top'][0]+u*trace['top'][-1])
               +v*((1-u)*trace['bottom'][0]+u*trace['bottom'][-1]))
    xy = (1-v)*top + v*bottom + (1-u)*left + u*right - corners
    return xy.astype('float32')


def face_image(web, face, trace, photos):
    im = np.asarray(Image.open(photos/trace['file']).convert('RGB')).astype('float32')
    r,g,b = im.transpose(2,0,1)
    polygon = np.int32(trace['top']+trace['right']+trace['bottom'][::-1]+trace['left'][::-1])
    mask = np.zeros(r.shape,np.uint8)
    cv.fillPoly(mask,[polygon],255,lineType=cv.LINE_AA)
    valid = mask>127
    # Keep red SMS thread and blue Sasaki II thread separate from the leather exposure.
    if web=='sms':
        value = .51*g+.38*b+.11*r
        thread = np.clip((r-g-5)/38,0,1)*np.clip((r-b*.54+10)/34,0,1)
        if face=='palm':
            thread *= np.minimum(1,cv.distanceTransform(np.uint8(valid),cv.DIST_L2,5)/12)
        lace = np.zeros_like(value)
    elif web=='sasaki-1':
        value = g
        neutral = np.clip((b/g.clip(1)-.93)/.11,0,1)*np.clip((r/g.clip(1)-.74)/.14,0,1)
        pale = neutral * np.clip((r-53)/60,0,1)
        # Broad strips carry the lace. Fine bright marks in the dyed hide are thread.
        thick=cv.morphologyEx(np.float32(pale),cv.MORPH_OPEN,cv.getStructuringElement(cv.MORPH_ELLIPSE,(3,3)))
        lace=pale*np.clip(cv.GaussianBlur(thick,(0,0),1.2)*2.1,0,1)
        thread=np.clip(pale-lace,0,1)
        if face=='palm':
            paths=np.zeros(r.shape,np.uint8)
            for path in trace['laces']:
                cv.fillPoly(paths,[np.int32(path)],255,lineType=cv.LINE_AA)
            inner=cv.erode(paths,np.ones((3,3),np.uint8)).astype('float32')/255
            outer=cv.dilate(paths,np.ones((5,5),np.uint8)).astype('float32')/255
            lace=np.maximum(inner*.88,outer*pale)
            thread=np.minimum(.62,pale*(1-outer))
    else:
        value = .72*r+.28*g
        thread = np.clip((b-r+1)/26,0,1) * np.clip((216-r)/58,0,1)
        fixed = np.zeros(r.shape,np.uint8)
        for area in trace.get('laces',[]):
            cv.fillPoly(fixed,[np.int32(area)],255,lineType=cv.LINE_AA)
        lace = cv.GaussianBlur(fixed.astype('float32')/255,(0,0),.65)
        # The tied ends cast crisp shadows on the pale donor. Preserve those shadows.
        lace *= np.clip((value-118)/105,0,1)
        lace=cv.bilateralFilter(np.float32(lace),5,.17,2.1)
        edge_depth=cv.distanceTransform(np.uint8(fixed>127),cv.DIST_L2,5)
        lace *= np.clip(.55 + edge_depth*.18,.55,1)
    leather = valid & (lace<.3) & (thread<.3)
    weights = leather.astype('float32')
    density = cv.GaussianBlur(weights,(0,0),19)
    local = cv.GaussianBlur(value*weights,(0,0),19)/np.maximum(.001,density)
    center = np.median(value[leather])
    local = np.where(density>.04,local,center)
    # Remove the donor glove's studio exposure; retain seam relief, grain and depth.
    ratio = (value+12)/(local+12)
    relief = np.clip(.82*(ratio-1)+.26*((local+12)/(center+12)-1),-.57,.27)
    leather_rgb = (1+relief[...,None])*np.float32([163,35,51])
    fiber = np.clip(176+.55*(value-center),110,211)[...,None]*np.float32([1,.97,.92])
    fiberlight=np.mean(im,axis=2)
    sampled=(lace>.65)&valid
    reference=np.median(fiberlight[sampled]) if sampled.any() else center
    surface=194+1.15*(fiberlight-reference)
    if web=='sasaki-2':
        surface+=np.clip(edge_depth-3,-3,3)*3.2
    fixture=np.clip(surface,77,239)[...,None]*np.float32([1,.99,.96])
    rgb = leather_rgb*(1-thread[...,None])+fiber*thread[...,None]
    rgb = rgb*(1-lace[...,None])+fixture*lace[...,None]
    return np.uint8(np.clip(rgb,0,255)),mask


def native_zones(view,box):
    model, trace_key = {'back':('glove','nativeBackTrace'),'palm':('palm','nativePalmTrace'),'thumb':('thumb','nativeHContour')}[view]
    metadata=json.loads((STUDIO.parent/'assets'/f'{model}-data.json').read_text())
    trace=metadata[trace_key]
    def get(zone):
        key=trace['assets'][zone]
        alpha=Image.open(STUDIO.parent/metadata['assets'][key]).convert('RGBA').getchannel('A')
        if alpha.size!=(metadata['w'],metadata['h']):
            bounds=trace['bbox'].get(key) or trace['bbox'][zone]
            full=Image.new('L',(metadata['w'],metadata['h']))
            full.paste(alpha,tuple(bounds[:2]))
            alpha=full
        return np.array(alpha.crop(box))
    return get('web'),get('laces')


def native_map(view, box, web):
    hull = np.zeros_like(web)
    cv.fillConvexPoly(hull,cv.convexHull(cv.findNonZero(np.uint8(web>64))),255)
    hull=hull>0
    y,x=np.indices(hull.shape,dtype='float32')
    corners=np.float32(QUADS[view])-np.float32(box[:2])
    matrix=cv.getPerspectiveTransform(corners,np.float32([(0,0),(619,0),(619,799),(0,799)]))
    uv=cv.perspectiveTransform(np.dstack((x,y)),matrix)
    u,v=uv[:,:,0],uv[:,:,1]
    v=np.clip((v-v[hull].min())/(v[hull].max()-v[hull].min()),0,1)
    rows=np.rint(v*799).astype(int)
    lo=np.full(800,np.inf);hi=np.full(800,-np.inf)
    np.minimum.at(lo,rows[hull],u[hull]);np.maximum.at(hi,rows[hull],u[hull])
    for column in (lo,hi):
        good=np.isfinite(column)
        column[:]=np.interp(np.arange(800),np.flatnonzero(good),column[good])
        column[:]=cv.GaussianBlur(column[None,:],(13,1),2)[0]
    u=np.clip((u-lo[rows])/np.maximum(hi[rows]-lo[rows],2),0,1)
    if view=='palm':
        u=1-u
    if view=='back':
        u=.060+.89*u+.018*np.sin(np.pi*v)*(1-2*u)
    return u,v


def render(photos):
    boxes=json.loads((STUDIO/'placement.json').read_text())
    targets=json.loads((STUDIO/'native-web-tones.json').read_text())
    for web,variant in GUIDES.items():
        for view,box in boxes.items():
            face='palm' if view=='palm' else 'exterior'
            trace=variant[face]
            raw,shape=face_image(web,face,trace,photos)
            if view=='thumb':
                plate=np.dstack((raw,shape))
                x,y,w,h=cv.boundingRect(shape)
                write(STUDIO/f'{web}-plate.webp',plate[y:y+h,x:x+w])
            body=rgba(STUDIO/f'h-web-{view}.webp')
            x,y,x1,y1=box
            base=body[y:y1,x:x1]
            # Read the existing insert's registered alpha. The native cut asset also
            # contains its wider removal silhouette and cannot be used as paint.
            alpha=rgba(STUDIO/f'{web}-{view}-insert.webp')[:,:,3]
            leather,lace=native_zones(view,box)
            u,v=native_map(view,box,leather)
            xy=source_coordinates(trace,u,v)
            sample=cv.remap(raw,xy,None,cv.INTER_CUBIC,borderMode=cv.BORDER_REPLICATE).astype('float32')
            red,green,blue=np.moveaxis(sample,2,0)
            dye=np.clip((red-np.maximum(green,blue))/red.clip(1)/.55,0,1)
            native=np.median(body.reshape(-1,4)[targets[view]['samples'],:3],axis=0)
            good=(leather>180)&(lace<8)&(base[:,:,0]>base[:,:,1].astype(float)*1.6)
            weight=good.astype('float32')
            density=cv.GaussianBlur(weight,(0,0),19)
            smooth=cv.GaussianBlur(base[:,:,0]*weight,(0,0),19)/np.maximum(density,.00001)
            exposure=np.where(density>.025,np.clip(smooth-native[0],-22,15),0)
            light=red/163 + exposure/210
            distance=cv.distanceTransform(np.uint8(lace<8),cv.DIST_L2,5)
            light-=.055*np.exp(-distance/4)
            dyed=native*light.clip(.40,1.27)[...,None]
            rgb=sample*(1-dye[...,None])+dyed*dye[...,None]
            insert=np.dstack((np.uint8(np.clip(rgb+.5,0,255)),alpha))
            insert[alpha==0]=0
            assert np.all(alpha[alpha>0]==255) and not np.any(alpha[lace>=8])
            base[alpha>0]=insert[alpha>0]
            write(STUDIO/f'{web}-{view}.webp',body)
            write(STUDIO/f'{web}-{view}-insert.webp',insert)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('photos',type=Path,help='Source JPGs named in fit-guides.json')
    render(parser.parse_args().photos)
