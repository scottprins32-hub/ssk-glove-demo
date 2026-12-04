"""Fit photographed web faces into the studio's registered H-Web cuts (local review)."""
import argparse
import json
from pathlib import Path

import cv2 as cv
import numpy as np
from PIL import Image
from photographed_materials import image_layers
from scipy import ndimage as ndi
from tie_registration import register_ties
from palm_seams import fit_palm_seams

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
    polygon=np.int32(trace['top']+trace['right']+trace['bottom'][::-1]+trace['left'][::-1])
    mask=np.zeros(im.shape[:2],np.uint8)
    cv.fillPoly(mask,[polygon],255,lineType=cv.LINE_AA)
    valid=mask>=128
    layers=image_layers(web,face,trace,im,valid)
    # A warped boundary can fall a fraction of a pixel outside the reference
    # edge. Repeat its photographed surface instead of sampling another panel.
    nearest=ndi.distance_transform_edt(~valid,return_distances=False,return_indices=True)
    return [layer[tuple(nearest)] for layer in layers], mask


def compose(hide,lace,thread,lace_light,thread_light):
    white=np.float32([1,.99,.96])
    return np.uint8(np.clip(np.rint(hide*(1-lace-thread)[:,:,None]+
        white*(lace*lace_light+thread*thread_light)[:,:,None]),0,255))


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


def seam_underlay(body_alpha, panel_alpha, box):
    """Only tiny enclosed gaps that touch the fitted web can receive backing."""
    x,y,x1,y1=box
    complete=body_alpha.copy()
    complete[y:y1,x:x1]=np.maximum(complete[y:y1,x:x1],panel_alpha)
    near=cv.dilate(np.uint8(panel_alpha>0),np.ones((3,3),np.uint8))>0
    distance=ndi.distance_transform_edt(panel_alpha==0)
    result=np.zeros_like(near)
    # A two-pixel pocket can be bounded on one side by a partly covered
    # edge. Check connectivity at multiple alpha levels before filling it.
    for threshold in (8,192,254):
        opaque=complete>=threshold
        enclosed=ndi.binary_fill_holes(opaque,structure=np.ones((3,3)))&~opaque
        labels,count=ndi.label(enclosed,structure=np.ones((3,3)))
        local=labels[y:y1,x:x1]
        hits=np.unique(local[near]);hits=hits[hits!=0]
        keep=np.zeros(count+1,bool)
        sizes=np.bincount(labels.ravel(),minlength=count+1)
        for k in hits:
            band=local==k
            if sizes[k]==int(band.sum()) and np.max(distance[band])<=10:
                keep[k]=True
        result|=keep[local]
    return result


def render(photos):
    boxes=json.loads((STUDIO/'placement.json').read_text())
    targets=json.loads((STUDIO/'native-web-tones.json').read_text())
    for web,variant in GUIDES.items():
        for view,box in boxes.items():
            face='palm' if view=='palm' else 'exterior'
            trace=variant[face]
            layers,shape=face_image(web,face,trace,photos)
            if view=='thumb':
                raw=compose(layers[0][:,:,None]*np.float32([163,35,51]),*layers[1:])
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
            def sample(layer, at=xy):
                return cv.remap(layer,at,None,cv.INTER_LINEAR,borderMode=cv.BORDER_REPLICATE)
            light,cord,thread,cord_light,thread_light=[sample(layer) for layer in layers]
            if trace.get('registered_ties'):
                # Only adapt the flat ties. Surrounding leather, its lighting
                # and the neighbouring double seam stay on their original route.
                fitted=register_ties(xy,trace['registered_ties'])
                cord=sample(layers[1],fitted)
                cord_light=sample(layers[3],fitted)
                thread=np.minimum(thread,1-cord)
            if trace.get('seam_runs'):
                with Image.open(photos/trace['file']) as source:
                    photo = np.asarray(source.convert('RGB'))
                thread, seam_band = fit_palm_seams(web, photo, trace['seam_runs'], xy, cord)
                # The donor's broad, coloured compression edge is wider than
                # its filament. Sample neighbouring hide for the leather under it.
                surround = np.float32((alpha > 0) & (cord < .1)) * (1 - seam_band)
                weights = cv.GaussianBlur(surround, (0, 0), 7)
                local = cv.GaussianBlur(light * surround, (0, 0), 7) / np.maximum(weights, .001)
                light += .92 * seam_band * (1 - cord) * np.where(weights > .04, local - light, 0)
            native=np.median(body.reshape(-1,4)[targets[view]['samples'],:3],axis=0)
            good=(leather>180)&(lace<8)&(base[:,:,0]>base[:,:,1].astype(float)*1.6)
            weight=good.astype('float32')
            density=cv.GaussianBlur(weight,(0,0),19)
            smooth=cv.GaussianBlur(base[:,:,0]*weight,(0,0),19)/np.maximum(density,.00001)
            exposure=np.where(density>.025,np.clip(smooth-native[0],-22,15),0)
            light+=exposure/210
            distance=cv.distanceTransform(np.uint8(lace<8),cv.DIST_L2,5)
            light-=.055*np.exp(-distance/4)
            dyed=native*light.clip(.30,1.35)[...,None]
            fields=np.zeros((*alpha.shape,3),np.uint8)
            fields[:,:,0]=np.rint(cord*255)
            fields[:,:,1]=np.minimum(255-fields[:,:,0],np.rint(thread*255))
            levels=np.uint8(np.clip(np.rint(np.dstack((dyed[:,:,0],cord_light,thread_light))),0,255))
            fields[alpha==0]=0
            levels[alpha==0]=0
            # Recompose from the exact exported fields and their native exposure.
            # The static preview and the interactive colours share this registration.
            hide=levels[:,:,:1]*(native/native[0])
            rgb=compose(hide,fields[:,:,0]/255,fields[:,:,1]/255,levels[:,:,1],levels[:,:,2])
            insert=np.dstack((rgb,alpha))
            # This leather is behind the anti-aliased native surface. Keep
            # its registration distinct from the alpha of the front cutout.
            join=seam_underlay(body[:,:,3],alpha,box)
            leather_sample=(alpha>0)&(cord<.05)&(thread<.05)
            nearest=ndi.distance_transform_edt(~leather_sample,return_distances=False,return_indices=True)
            seat=np.uint8(np.rint(hide[tuple(nearest)]*.96).clip(0,255))
            coverage=base[join,3:4]/255
            base[join,:3]=np.rint(base[join,:3]*coverage+seat[join]*(1-coverage))
            base[join,3]=255
            fields[join]=np.column_stack((seat[join,1],seat[join,2],np.full(join.sum(),255)))
            levels[join,0]=seat[join,0]
            write(STUDIO/f'{web}-{view}-fields.webp',fields)
            write(STUDIO/f'{web}-{view}-light.webp',levels)
            insert[alpha==0]=0
            assert np.all(alpha[alpha>0]==255) and not np.any(alpha[lace>=8])
            base[alpha>0]=insert[alpha>0]
            write(STUDIO/f'{web}-{view}.webp',body)
            write(STUDIO/f'{web}-{view}-insert.webp',insert)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('photos',type=Path,help='Source JPGs named in fit-guides.json')
    render(parser.parse_args().photos)
