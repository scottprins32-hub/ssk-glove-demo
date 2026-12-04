"""Fit the three photographed faces of the two-bar PEOF535 web onto the ZPro.

Keep the ZPro silhouette and foreground perimeter ties. Source/target landmarks
describe the crown, centre and pocket-side edge, in order from index to thumb.
The fit is an illustration of this combination, not a photograph of the ZPro.
"""
import json
import re
from pathlib import Path

import cv2 as cv
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

from finish_catcher_ii import registration
from peof535_web_finish import BORDERS
from peof535_thumb_laces import LACES as THUMB_LACES
from scipy.spatial import cKDTree
from scipy.interpolate import RBFInterpolator, PchipInterpolator

STUDIO = Path(__file__).resolve().parents[1] / 'customiser/mitt-studio'
SOURCES = {
    'back': [
        [(259,41),(285,26),(327,31),(369,70),(392,141)],
        [(247,104),(269,108),(306,134),(348,169),(379,198)],
        [(239,155),(260,185),(294,205),(331,223),(365,230)]],
    'palm': [
        [(76,113),(103,87),(143,61),(182,46),(219,40)],
        [(114,169),(139,143),(170,120),(202,101),(233,87)],
        [(141,215),(164,195),(193,176),(220,160),(249,146)]],
    # Unpadded 700px oblique photograph. Follow the visible roll, the middle
    # of the orange rail and the silver/white pocket return across the face.
    'thumb': [
        [(246,36),(290,33),(352,56),(423,88),(492,131)],
        [(169,166),(207,195),(248,225),(293,257),(340,289)],
        [(146,231),(160,279),(182,332),(216,374),(256,396)]],
}
MOUNTS = {
    'back': [
        [(280,77),(332,82),(380,99),(433,145),(465,180)],
        [(248,180),(288,199),(340,220),(390,243),(434,268)],
        [(244,253),(266,285),(308,314),(359,338),(400,335)]],
    'palm': [
        [(58,190),(90,158),(121,135),(163,112),(211,96)],
        [(87,222),(122,188),(158,159),(195,137),(226,127)],
        [(152,309),(177,277),(201,253),(233,226),(262,206)]],
    'thumb': [
        [(475,216),(475,238),(469,262),(464,295),(452,321)],
        [(348,168),(343,202),(336,230),(328,257),(319,289)],
        [(263,188),(249,201),(244,218),(239,249),(247,271)]],
}
ROLES = {1:('body','Palmleer'),2:('web','Bovenstrook'),9:('web2','Middenstrook'),
         3:('laces','Webveter'),6:('stitching','Steek')}


def read(stem, suffix):
    return np.array(Image.open(STUDIO/'assets'/(stem+suffix)))


def store(stem, suffix, data):
    path = STUDIO/'assets'/(stem+suffix)
    if path.suffix=='.webp':
        Image.fromarray(data).save(path, lossless=True, exact=True, method=5)
    else:
        Image.fromarray(data).save(path, optimize=True)


# The coloured sample shows exactly where the two sewn bands meet the white
# pocket return. Continue the edge under a knot with a smooth curve through
# the visible ends of that same hide, instead of assigning the knot to its
# nearest patch of differently coloured leather.
CUTLINES = {
    'back':[
        '235,34 260,45 277,54 289,63 303,73 322,90 340,107 355,124 370,145 382,165 394,187 404,199',
        '225,90 248,106 266,119 284,134 301,148 319,161 337,176 351,187 366,198 381,211 400,226'],
    'palm':[
        '64,187 92,176 106,162 116,151 132,140 151,126 173,114 195,103 216,93 228,85 245,80',
        '78,252 108,239 142,215 164,196 190,178 213,163 237,151 251,144 266,140'],
    'thumb':[
        '155,77 184,103 207,130 236,152 270,177 310,198 351,217 391,237 418,246 447,250 483,265',
        '132,202 150,232 174,263 205,293 237,318 269,340 290,350 321,358 360,372'],
}

# Silver ties crossing the back rails on the 475px reference print. The
# triangle registration acts on each separate face and its actual highlights.
BACK_TIES = [
    '289,47 294,46 312,62 338,85 351,98 362,103 369,107 365,114 360,116 350,106 330,88 307,68',
    '347,104 351,99 362,99 368,103 365,105 359,106 352,114 347,113',
    '367,111 372,112 374,124 379,142 387,157 398,167 397,171 387,161 378,145 371,130',
    '248,104 266,119 284,134 307,151 319,160 325,163 320,170 301,157 280,140 257,122 246,112',
    '283,119 286,121 293,131 308,137 316,137 318,140 315,145 306,142 295,138',
    '313,158 321,155 331,157 337,154 342,158 342,164 338,168 332,170 323,169 315,171 311,167',
    '334,167 344,166 352,166 359,170 361,178 357,181 353,174 343,172 334,174',
    '338,172 345,180 357,192 375,206 394,218 394,226 380,216 366,206 350,193 337,178',
]


def cords(side, ids, photo):
    mask=np.zeros(ids.shape,np.uint8)
    if side=='palm':return mask
    guides=BACK_TIES if side=='back' else [outline for label,outline in THUMB_LACES
                                            if label.startswith(('Web ·','Palm ·'))]
    scale=700/475 if side=='back' else 1
    for guide in guides:
        points=np.float32([p.split(',') for p in guide.split()])*scale+24
        cv.fillPoly(mask,[np.rint(points*16).astype(np.int32)],255,lineType=cv.LINE_AA,shift=4)
    if side=='back':
        # The source edge lies a few pixels outside the centre guides at knots.
        near=cv.dilate(mask,np.ones((7,7),np.uint8))>0
        neutral=photo[:,:,2].astype(float)>.93*photo[:,:,0]
        mask[near & neutral & (ids==3)]=255
        # The white leather under the long lower tie has small grey grain
        # islands. Fit one continuous edge through that measured transition.
        clean=cv.GaussianBlur(mask.astype(np.float32),(0,0),1.25)
        mask=np.uint8(np.clip((clean-90)*255/76,0,255))
    return mask


def cord_light(side, photo, donor, ids, valid, opacity):
    """Keep the photographed differences between the broad face and folded ends."""
    lum=photo[:,:,:3]@np.float32([.27,.55,.18])
    silver=valid & (ids==3)
    photograph=lum[nearest(silver)]
    if side=='thumb':
        # The source tracer separates each visible return at its crossing.
        # Read within that same face so a nearby highlight cannot brighten
        # the shadow along the cut end of a different piece.
        pieces=read(donor,'-lace-base.png')[:,:,0]
        for piece,(name,_) in enumerate(THUMB_LACES,1):
            if not name.startswith(('Web ·','Palm ·')):continue
            zone=(pieces==piece)&(opacity>0)
            if not zone.any():continue
            fitted=zone & silver
            if not fitted.any():continue
            photograph[zone]=lum[nearest(fitted)][zone]
    soft=cv.bilateralFilter(photograph,5,21,2.1)
    tone=128*((soft+15)/171)**(.93 if side=='thumb' else .68)
    height=cv.GaussianBlur(np.minimum(cv.distanceTransform(
        np.uint8(opacity>=128),cv.DIST_L2,5),3),(0,0),.9)
    dy,dx=np.gradient(height)
    tone+=12*np.clip(.7*dx+.7*dy,-1,1)
    return np.uint8(tone.clip(46,189))


def cord_shadow(opacity, active):
    """Contact shade outside a cord. Record the caster for trace deletions."""
    packed=np.zeros((*opacity.shape,3),np.uint8)
    core=active & (opacity>=.5)
    if not core.any():return packed
    # Existing top-left key light: the photographed ties shade down and right.
    shift=np.float32([[1,0,1.8],[0,1,2.8]])
    raised=cv.warpAffine(opacity*active,shift,opacity.shape[::-1])
    contact=cv.GaussianBlur(raised,(0,0),1.2)
    soft=cv.GaussianBlur(raised,(0,0),2.6)
    weight=(.35*contact+.14*soft)*(1-opacity)
    select=active & (weight>=1/255)
    y,x=np.where(select)
    near=nearest(core)
    packed[y,x,0]=(128+near[1][y,x]-x).clip(0,255)
    packed[y,x,1]=(128+near[0][y,x]-y).clip(0,255)
    packed[y,x,2]=np.rint(255*weight[y,x])
    return packed


def nearest(valid):
    return tuple(ndi.distance_transform_edt(~valid,return_distances=False,return_indices=True))


def contours(view, ids, active):
    shapes=[]
    for role,(category,title) in ROLES.items():
        loops,_=cv.findContours(np.uint8(active & (ids==role)),cv.RETR_EXTERNAL,cv.CHAIN_APPROX_NONE)
        count=0
        for loop in sorted(loops,key=cv.contourArea,reverse=True):
            if cv.contourArea(loop)<(1 if role==6 else 3):continue
            pts=cv.approxPolyDP(loop,.45,True).reshape(-1,2)
            if len(pts)<3:continue
            count+=1
            shapes.append(dict(view=view,cat=category,name=f'{title} {count}',pts=pts.tolist()))
    return shapes



# Inner runs of the ZPro cuff and binding in the original 900×1000 cameras.
# The alternative web goes underneath these photographed attachment loops.
ZPRO_ATTACHMENTS = {
    'back': (
        "452,138 447,165 434,194 427,222 412,250 402,278 393,308 390,338 "
        "387,373 382,406 391,443 411,475 443,504 478,526 511,545 549,562 "
        "586,575 622,577 662,567 696,552 725,527 751,499 772,465 785,431 "
        "795,395 804,362 808,328 807,302",
        27,
    ),
    'palm': (
        "74,313 102,297 133,267 166,239 204,208 241,178 278,158 316,143 349,140 "
        "359,169 376,205 390,245 412,283 432,319 453,351 453,384 420,416 388,447 "
        "354,476 314,511 280,518 254,480 229,445 207,409 179,372 145,339 106,321",
        21,
    ),
    'thumb': (
        "408,301 398,330 394,361 391,392 407,433 441,456 469,477 508,489 "
        "551,499 596,508 638,519 677,528 712,542 746,553 771,552 789,524 "
        "801,490 811,454 819,418 821,380 814,350",
        24,
    ),
}
THUMB_WELT = "817,320 848,342 864,410 841,484 806,550 770,584 755,579 768,552 779,518 790,485 801,449 810,412 817,374"
THUMB_CROWN_TIE = "520,306 531,280 549,260 567,252 576,264 569,282 555,303 546,312"
CLOSED_EDGE = {
    'back': (
        "392,406 421,424 457,452 501,480 550,503 591,511 626,516 654,510 "
        "679,501 700,504 716,515 733,523 741,530 729,545 702,555 674,562 "
        "638,566 596,567 551,558 514,545 475,529 439,505 409,477 396,453",
        "640,188 665,195 694,218 696,239 675,241 650,225 637,208",
        "405,386 439,404 460,427 450,437 425,430 405,418",
    ),
    'thumb': (
        "544,281 566,273 592,281 619,289 643,287 667,291 695,298 "
        "719,307 730,319 710,329 678,321 643,314 609,303 572,295 551,294",
        "614,489 643,496 673,503 700,510 725,518 757,526 775,520 "
        "768,538 753,541 725,533 699,526 672,518 642,510 613,505",
        "726,342 749,342 755,369 731,369",
        "756,484 777,484 777,517 756,517",
    ),
}
CLOSED_APERTURES = {
    'back': ((575,143),(710,230)),
    'palm': ((115,340),(438,360)),
    'thumb': ((654,302),),
}


def close_donor_apertures(alpha,side):
    core=alpha>=128
    holes=ndi.binary_fill_holes(core)&~core
    labels=ndi.label(holes)[0]
    traced={labels[y,x] for x,y in CLOSED_APERTURES.get(side,())}-{0}
    return np.isin(labels,list(traced))



def attachment_windows(shape,side):
    path,width=ZPRO_ATTACHMENTS[side]
    points=np.int32([pair.split(',') for pair in path.split()])
    ribbon=np.zeros(shape,np.uint8)
    cv.polylines(ribbon,[points],False,1,width)
    welt=np.zeros(shape,np.uint8)
    if side=='thumb':
        points=np.int32([pair.split(',') for pair in THUMB_WELT.split()])
        cv.fillPoly(welt,[points],1)
        points=np.int32([pair.split(',') for pair in THUMB_CROWN_TIE.split()])
        cv.fillPoly(ribbon,[points],1)
    return ribbon>0,welt>0

def build(side):
    view='first-base-standard-'+side
    fitted='first-base-fit-'+side
    donor='peof535-standard-'+side
    plate=read(view,'.webp')
    target=read(view,'-id.png')
    base=read('first-base-'+side,'-id.png')
    old=target[:,:,0].copy()
    footprint=target[:,:,2]>=128
    cross=read('first-base-'+side,'-cross-fields.png')
    if side in ('back','palm'):
        footprint &= ~((base[:,:,0]==2)&~np.isin(cross[:,:,0],[2,20])&(cross[:,:,1]==0))
    shell=read('first-base-'+side,'.webp')
    attachments,outer_welt=attachment_windows(old.shape,side)
    photographic_shell=(shell[:,:,3]>0)
    recovered=np.zeros(old.shape,np.uint8)
    if side in CLOSED_EDGE:
        for guide in CLOSED_EDGE[side]:
            points=np.int32([pair.split(',') for pair in guide.split()])
            cv.fillPoly(recovered,[points],1)
        # Continue the closed panel over exposed ties and deep recesses
        # of the original cross-web within the photographed shell.
        candidate=np.isin(cross[:,:,0],[1,2,3,20])&(recovered>0)&photographic_shell&(plate[:,:,3]>0)
        new_surface=candidate & ~footprint
        footprint |= candidate
        plate[new_surface,:3]=shell[new_surface,:3]
        target[:,:,2][new_surface]=255
    photographed=(cross[:,:,0]==3)&(base[:,:,0]==3)&attachments
    if side=='back':
        yy,xx=np.ogrid[:old.shape[0],:old.shape[1]]
        # The hanging cross-web ties are removed from the insert side of
        # the joint. Their sewn-in outer turns stay on the original cuff.
        photographed &= ~((recovered>0)&(((xx>=405)&(yy<450))|((xx<714)&(yy<533))))
    apertures=close_donor_apertures(plate[:,:,3],side)&~(photographed|outer_welt)
    footprint |= apertures
    recovered[apertures]=1
    target[:,:,2][apertures]=255
    plate[:,:,3][apertures]=255
    keep=footprint & (photographed|outer_welt)
    footprint &= ~keep
    target[:,:,2][keep]=0
    plate[keep,:3]=shell[keep,:3]
    src=np.float32(SOURCES[side])*(1 if side=='thumb' else 700/475)+24
    dst=np.float32(MOUNTS[side])*old.shape[1]/540
    xy,depth=registration(old.shape,src,dst)
    # The leather bends continuously between corresponding photograph
    # landmarks. An affine mesh leaves elbows where a cord crosses a facet.
    inside=depth[:,:,0]>=0
    yy,xx=np.where(inside)
    smooth=RBFInterpolator(dst.reshape(-1,2),src.reshape(-1,2),kernel='thin_plate_spline',smoothing=420)
    xy[inside]=smooth(np.c_[xx,yy]).astype(np.float32)
    active=footprint & (depth[:,:,0]>=0) & (plate[:,:,3]>0)
    photo=read(donor,'.webp')
    source=read(donor,'-id.png')
    light=read(donor,'-leather-light.webp')
    thread=read(donor,'-thread.png')
    ids=source[:,:,0].copy()
    fibre=thread[:,:,2]>0
    hide=ids.copy()
    hide[fibre]=thread[:,:,0][fibre]
    # The donor shell, tabletop and perimeter binding are outside the web.
    # Extend the adjacent web into fractional registration/edge samples.
    valid=np.isin(hide,[1,2,9,3]) & (photo[:,:,3]>=160)
    # The donor's external lacing is sewn into a different shell. Transfer the
    # interior ties only. Follow the common ZPro edge with its own attachments.
    sample=lambda a,mode=cv.INTER_LINEAR:cv.remap(a,xy,None,mode)
    source_cord=cords(side,ids,photo)
    red,green,blue=photo[:,:,:3].astype(float).transpose(2,0,1)
    dye={2:(green>.76*red)&(green>blue+22)&(green>70),
         9:(red>1.3*green)&(red>1.6*blue)&(red>95),
         1:(np.maximum.reduce([red,green,blue])-np.minimum.reduce([red,green,blue])<38)&(green>145)}
    # Carry the actual dyed panel continuously underneath the silver ties.
    paint=np.zeros_like(ids)
    for role,colour in dye.items():
        paint[(hide==role)&colour&valid&(source_cord<32)]=role
    under=np.full(old.shape,2,np.uint8)
    source_scale=1 if side=='thumb' else 700/475
    for role,description in zip((9,1),CUTLINES[side]):
        points=np.float64([p.split(',') for p in description.split()])*source_scale+24
        x=np.clip(xy[:,:,0],points[0,0],points[-1,0])
        curve=PchipInterpolator(points[:,0],points[:,1])
        under[xy[:,:,1]>curve(x)]=role
    cord_alpha=sample(source_cord.astype(np.float32)/255)
    depth=depth[:,:,0]
    if side=='palm':
        # The catching face shows the two clear rails. Its rim laces belong
        # to the glove already in the foreground on the left and right.
        cord_alpha.fill(0)
    visible_cord=cord_alpha>=.5
    cord_tone=sample(cord_light(side,photo,donor,ids,valid,source_cord)) if visible_cord.any() else np.zeros_like(old)
    target[active,0]=under[active]
    target[active,2]=255
    target[:,:,0][active&visible_cord]=3
    target[:,:,1][active&visible_cord]=cord_tone[active&visible_cord]
    packed=np.zeros_like(target)
    fitted_thread=np.zeros_like(target)
    # Clean the photographed needle holes before drawing the new continuous
    # registration. Deep blue source thread stays out of the selected dye.
    grooves=np.zeros(ids.shape,np.uint8)
    for role,_,guide in BORDERS[side]:
        points=np.int32([p.split(',') for p in guide.split()])+24
        cv.polylines(grooves,[points],False,1,13)
    for role in (1,2,9):
        same=(paint==role)&(light[:,:,0]>0)
        # Exclude dark contact rims and bright polished margins from the
        # interpolation behind a removed perimeter loop.
        if side=='thumb' and role==2:
            shadow=cv.dilate(np.uint8(ids==3),np.ones((9,9),np.uint8))>0
            same &= ~shadow
        near=nearest(same)
        sampled=np.zeros_like(packed)
        for channel,middle,gain in ((0,160,.76),(1,128,.40)):
            extended=light[:,:,channel][near]
            # Extend a clean leather field across the source cord's contact
            # shadow as well as over the blue stitching. Nearest sampling alone
            # leaves radial saw teeth where the two coloured panels meet.
            edge=cv.dilate(np.uint8(~same),np.ones((3,3),np.uint8))
            missing=grooves | (edge & np.uint8(hide==role))
            clean=cv.inpaint(extended,missing,6,cv.INPAINT_NS)
            clean=cv.GaussianBlur(clean,(0,0),2.3 if channel==0 else .7)
            clean=cv.bilateralFilter(clean,7,17,3)
            sampled[:,:,channel]=np.clip(middle+gain*(sample(clean).astype(float)-middle),1,255)
        sampled[:,:,2]=94 if role in (1,2) else 73
        mask=active & (under==role)
        packed[mask]=sampled[mask]
        target[mask&~visible_cord,1]=sample(source[:,:,1][near])[mask&~visible_cord]
    # Sample the photographed sewing trajectory at canvas scale. Each new
    # dash has a rounded end and a real interruption, even on a stretched face.
    inside=depth>=0
    yy,xx=np.where(inside)
    inv=cKDTree(xy[inside])
    stitch=np.zeros(old.shape,np.uint8)
    for role,_,guide in BORDERS[side]:
        points=np.float32([p.split(',') for p in guide.split()])+24
        lengths=np.r_[0,np.cumsum(np.linalg.norm(np.diff(points,axis=0),axis=1))]
        along=np.arange(0,lengths[-1],.60)
        photo_points=np.column_stack([np.interp(along,lengths,points[:,k]) for k in (0,1)])
        dist,index=inv.query(photo_points)
        for run in np.split(np.flatnonzero(dist<2.1),np.flatnonzero(np.diff(np.flatnonzero(dist<2.1))>1)+1):
            if len(run)<3:continue
            coords=np.float32(np.c_[xx[index[run]],yy[index[run]]])
            coords=cv.GaussianBlur(coords.reshape(-1,1,2),(1,7),1.2).reshape(-1,2)
            steps=np.r_[0,np.cumsum(np.linalg.norm(np.diff(coords,axis=0),axis=1))]
            for start in np.arange(0,steps[-1]-1,6.1):
                ends=np.minimum([start,start+3.1],steps[-1])
                a,b=np.rint(np.column_stack([np.interp(ends,steps,coords[:,k]) for k in (0,1)])*16).astype(int)
                cv.line(stitch,tuple(a),tuple(b),255,1,cv.LINE_AA,4)
        shown=active & (under==role) & (cord_alpha<.08) & (stitch>0)
        fitted_thread[shown,0]=role
        fitted_thread[shown,1]=128
        fitted_thread[shown,2]=stitch[shown]
        solid=shown & (stitch>=100)
        target[solid,0]=6
        target[solid,1]=128
        stitch.fill(0)
    # Continue the coloured bands around the edge of the insert. The old
    # centreline fit left coloured splinters and tiny floating lace ends on
    # the outside of its landmark grid. The original shell and its foreground
    # attachments (outside footprint) have their own untouched plate.
    on_grid=(depth>=0) & (plate[:,:,3]>0)
    distance, boundary=ndi.distance_transform_edt(~on_grid,return_indices=True)
    boundary=tuple(boundary)
    fringe=footprint & ~active & (plate[:,:,3]>0)
    sourced=fringe & ((distance<70)|(recovered>0))
    if side=='palm':
        # The lower return curves into the existing ZPro palm. Extending a
        # rail onto this shell would make a square notch in the pocket.
        sourced &= apertures | ((old!=1)&(distance<6))
    continuation=under[boundary]
    # The unregistered lip belongs to the nearest leather panel. The old
    # plate's lace IDs here include tails from the original crossed web.
    # Only cords transferred from the donor or on the host rim remain visible.
    stray=fringe & (old==3)
    target[sourced|stray,0]=continuation[sourced|stray]
    target[sourced|stray,2]=255
    for role in (1,2,9):
        valid_panel=active & (under==role)
        band=fringe & (target[:,:,0]==role)
        if not band.any() or not valid_panel.any():continue
        aligned=packed[nearest(valid_panel)]
        packed[band]=aligned[band]
        # Fade out the old silhouette's highlights where the landmark grid
        # ends, retaining the native palm's own grain at larger distances.
        amount=np.minimum(1,distance/24)
        encoded=np.clip(160+(target[:,:,1].astype(float)-128)*.42,1,255)
        packed[:,:,0][band]=np.rint((1-amount[band])*aligned[:,:,0][band]+amount[band]*encoded[band])
        packed[:,:,1][band]=np.rint(128+(aligned[:,:,1][band].astype(float)-128)*(1-amount[band]))
    # A thin contact shadow seats the skin under the native wraps. It follows
    # the photographed attachment row and fades into the donor's own leather.
    join=attachments&((cross[:,:,0]==3)|outer_welt)
    contact=ndi.distance_transform_edt(~join)
    contact_gain=(1-contact/13).clip(0,1)**1.5
    skin=(packed[:,:,0]>0)&(cord_alpha<.65)
    packed[:,:,0][skin]=np.rint(packed[:,:,0][skin]-15*contact_gain[skin]).clip(1,255)
    # Present the registered geometry itself in the tracer. Raw donor pixels
    # would show ties from its outer rim even after fitting the ZPro shell.
    # Match the legend's panel colours so the selectable outline corresponds
    # to the material actually visible under the cursor.
    swatches={1:(38,89,163),2:(173,38,57),9:(191,92,55)}
    trace_rgb=plate[:,:,:3].astype(float)
    leather=packed[:,:,0]>0
    base_role=np.where(active,under,target[:,:,0])
    light_level=(packed[:,:,0].astype(float)-160)/2+(packed[:,:,1].astype(float)-128)/5
    shading=np.clip(1+light_level/87,.55,1.30)
    for role,colour in swatches.items():
        area=leather & (base_role==role)
        trace_rgb[area]=np.asarray(colour)*shading[area,None]
    cord_opacity=np.where(active,cord_alpha,0)[:,:,None]
    cord_rgb=np.float32([238,232,216])*cord_tone[:,:,None]/128
    shadow=cord_shadow(cord_alpha,active)
    trace_rgb*=1-shadow[:,:,2:3]/255
    trace_rgb+=cord_opacity*(cord_rgb-trace_rgb)
    stitch_opacity=fitted_thread[:,:,2:3]/255
    trace_rgb+=stitch_opacity*(np.float32([180,154,126])-trace_rgb)
    plate[:,:,:3]=np.rint(trace_rgb).clip(0,255)
    store(fitted,'.webp',plate)
    store(fitted,'-id.png',target)
    store(fitted,'-leather-light.webp',packed)
    store(fitted,'-thread.png',fitted_thread)
    cord_face=np.zeros_like(target)
    edge=active & (cord_alpha>0)
    cord_face[edge,0]=under[edge]
    cord_face[edge,1]=np.rint(cord_alpha[edge]*255)
    cord_face[edge,2]=cord_tone[edge]
    store(fitted,'-cord.webp',cord_face)
    if side!='palm':
        store(fitted,'-cord-shadow.webp',shadow)
    return contours(fitted,target[:,:,0],footprint & (plate[:,:,3]>0))


if __name__=='__main__':
    data=json.loads((STUDIO/'traces.json').read_text())
    for side in MOUNTS:
        view='first-base-fit-'+side
        shapes=build(side)
        data['shapes']=[s for s in data['shapes'] if s['view']!=view]+shapes
        info=data['views']['first-base-standard-'+side].copy()
        info.update(render=f'assets/{view}.webp',idmap=f'assets/{view}-id.png',
                    source='PEOF535 First Mitt Web · fotostudie op de ZPro')
        data['views'][view]=info
    encoded=json.dumps(data,ensure_ascii=True,separators=(',',':'))
    (STUDIO/'traces.json').write_text(encoded)
    tracer=STUDIO/'tracer.html'
    tracer.write_text(re.sub(r'^const DATA = .+;$',lambda _:f'const DATA = {encoded};',tracer.read_text(),flags=re.M))
