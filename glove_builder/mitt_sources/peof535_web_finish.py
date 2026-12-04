"""Photographic thread and occlusion guides, in the unpadded 700 px PEOF535 photos."""
import cv2 as cv
import numpy as np
from scipy import ndimage as ndi

# Trace the centre of each sewn border. Pixels within the search ribbon are
# assigned by observed thread dye, including the much paler thread on yellow.
# (underlying leather role, search radius, visible centreline)
BORDERS = {
    'back': [
        (2,5,'428,58 432,40 446,44 460,48 478,56 492,64 507,76 520,88 532,103 542,119 550,134 557,150 564,168'),
        (2,5,'428,58 440,64 455,71 468,78 486,91 504,106 516,120 529,138 539,152'),
        (9,6,'411,108 422,114 437,122 454,133 472,146 489,160 507,178 524,197 537,214 549,234 559,252 552,272 544,260 530,244 512,224 494,204 472,186 451,170 432,156 412,142 395,134 402,116 408,108 411,108'),
        (1,5,'372,206 388,216 408,229 428,246 447,262 467,278 488,294 506,307 521,318 533,327'),
    ],
    'palm': [
        (2,5,'146,174 157,160 172,144 190,130 214,116 238,102 264,91 286,83 308,78 317,110 304,114 288,120 266,132 241,146 217,162 198,177 178,192 158,208 146,174'),
        (9,5,'184,276 198,260 214,242 232,226 252,210 276,193 295,180 318,167 334,162 350,190 336,200 312,213 288,230 268,245 248,258 232,273 214,288 200,300 184,276'),
        (1,5,'228,344 249,330 272,314 294,298 320,278 344,260 364,248'),
    ],
    'thumb': [
        (2,6,'246,55 259,63 279,74 302,84 324,94 348,106 370,117 392,128 412,139 429,150 418,170 404,188 386,180 362,171 341,162 318,150 294,139 274,128 250,114 234,102 220,88'),
        (9,5,'180,152 187,162 202,177 218,191 237,208 258,223 279,237 298,250 320,266 333,280 322,291 306,304 290,295 273,284 252,269 233,254 214,237 196,220 182,202 171,193'),
        (1,4,'211,339 222,352 236,366'),
    ],
}

def guide_mask(points, radius, shape):
    mask = np.zeros(shape,np.uint8)
    vertices = np.int32([pair.split(',') for pair in points.split()])
    cv.polylines(mask,[vertices],False,1,2*radius+1)
    return mask.astype(bool)

def recover_cross_pocket(rgb,alpha,ids,tone):
    # The source has a black pocket behind these two slits. The warm returns
    # are continuous with its heel lacing; the grey studio wall is elsewhere.
    # Limit restoration to the interior pockets verified on this photograph.
    # Select whole interior components, including the partially opaque edge
    # pixels. The two fixed source seeds cannot reach the exterior matte.
    _,labels,stats,_=cv.connectedComponentsWithStats((alpha<255).astype(np.uint8))
    missing=np.zeros_like(alpha,dtype=bool)
    for x,y in [(383,207),(312,342)]:
        label=labels[y,x]
        if not label or stats[label,cv.CC_STAT_AREA]>=6500:
            raise ValueError(f'Unexpected F-Cross thumb matte at {x},{y}')
        missing|=labels==label
    # The matte also left opaque islands inside the voids. Trace the visible
    # boundaries so a lace is continuous even where its old mask was opaque.
    pocket=np.zeros_like(alpha)
    for edge in [
        [(319,186),(349,158),(355,155),(389,183),(434,234),(433,243),(402,266)],
        [(249,255),(259,248),(334,320),(315,342),(224,307),(224,292)],
    ]:
        cv.fillPoly(pocket,[np.int32(edge)],1)
    area=missing|(pocket.astype(bool)&(alpha>0))
    r,g,b=rgb.astype(np.float32).transpose(2,0,1)
    lum=.27*r+.55*g+.18*b
    cord=(r>35)&(r-b>18)&(g-b>8)&((g-b)>.25*(r-b))
    rail=(r-np.maximum(g,b)>23)&~cord
    owners=np.where(cord,3,np.where(rail,9,1))
    # Continue the existing photographic exposure into the restored area.
    # This avoids a straight tonal boundary across the same dark hide when
    # a customer chooses white leather or a light lace.
    for role in (1,3,9):
        samples=lum[(ids==role)&(alpha>230)]
        mid=max(12,np.percentile(samples,52))
        ratio=(lum+10)/(mid+10)
        value=np.where(ratio<1,128*ratio**.82,128+74*np.log(ratio.clip(1)))
        selected=area&(owners==role)
        tone[selected]=np.clip(value,20,244)[selected]
    ids[area]=owners[area]
    alpha[missing]=255

def thread_layer(side,rgb,alpha,ids,tone):
    h,w=alpha.shape
    result=np.zeros((h,w,3),np.uint8)
    photo=rgb.astype(np.float32)
    r,g,b=photo.transpose(2,0,1)
    luma=photo @ np.float32([.27,.55,.18])
    # Cords on the striped yellow and orange rails are silver. Preserve their
    # bright and shaded edges everywhere a tie crosses a seam. The source-dye
    # criterion also excludes inter-panel shadows and black background.
    for role,radius,path in BORDERS[side]:
        ribbon=guide_mask(path,radius,ids.shape)
        search=guide_mask(path,radius+12,ids.shape)
        if role==2:
            substrate=(g>1.21*(b+1))&(r>1.22*(b+1))&(g>r*.73)&(r>55)
        elif role==9:
            substrate=(r>1.28*(g+1))&(g>1.12*(b+1))&(r>60)
        else:
            substrate=(np.maximum.reduce([r,g,b])-np.minimum.reduce([r,g,b])<27)&(luma>115)
        hide=substrate&search&(alpha>225)&~ribbon
        if not hide.any():raise ValueError(f'No reference leather: {side}/{role}')
        nearest=ndi.distance_transform_edt(~hide,return_indices=True,return_distances=False)
        clean=cv.GaussianBlur(photo[tuple(nearest)],(0,0),2.5)
        clean_luma=clean @ np.float32([.27,.55,.18])
        # Normalize chromatic changes against the local dyed hide. Reject
        # undyed leather grooves that only change in brightness.
        chroma=(b-r)/(luma+10)
        kernel=cv.getStructuringElement(cv.MORPH_ELLIPSE,(9,9))
        relief=chroma-cv.morphologyEx(chroma,cv.MORPH_OPEN,kernel)
        darkness=np.clip((clean_luma-luma)/np.maximum(clean_luma,20),0,1)
        if role==1:
            coverage=np.clip((b-r-5)/35,0,1)*np.clip((darkness+.06)/.32,0,1)
        else:
            local=cv.morphologyEx(luma,cv.MORPH_CLOSE,kernel)
            recess=np.maximum(darkness,(local-luma)/(local+8))
            exposure=.14 if side=='back' and role==2 else .25
            coverage=np.clip((relief-.075)/.39,0,1)*np.clip((recess+.008)/exposure,0,1)
        # Some contact shadows of silver ties are also blue. Only count dye in
        # the narrow strip between nearby pixels of the photographed hide.
        support=cv.GaussianBlur(substrate.astype(np.float32),(0,0),3.7)
        coverage*=np.clip((support-.30)/.28,0,1)
        coverage[~(ribbon&(alpha>230))]=0
        # Constrain the primary contour to observed thread. No solid paint
        # line is inferred in the gaps between consecutive stitches.
        keep=coverage>.04
        under_tone=cv.GaussianBlur(tone[tuple(nearest)].astype(np.float32),(0,0),2.0)
        layer=result[keep]
        layer[:,0]=role
        layer[:,1]=np.rint(under_tone[keep])
        layer[:,2]=np.rint(255*coverage[keep])
        result[keep]=layer
        solid=keep&(coverage>=.48)
        partial=keep&~solid
        ids[partial]=role
        tone[partial]=under_tone[partial].round()
        ids[solid]=6
        # Thread relief, calibrated from this run of actual stitches.
        sample=luma[solid]
        if sample.size:
            mid=max(float(np.median(sample)),20)
            tone[solid]=np.clip(128*((luma[solid]+12)/(mid+12))**.45,82,164).round()
    return result

def thumb_panel_thread(rgb,alpha,ids,tone,thread,occluders):
    """Two rows of pale, photographed stitches follow the outside of blue Back 1."""
    border='168,357 169,386 170,406 176,426 185,441 197,453 211,463 228,471 246,476 267,478 288,477 310,471 332,463 348,455 367,443 382,429 397,412 407,401 424,379 439,357 448,342 465,320 482,296 504,270 522,251 542,225 552,209 558,194 557,180 551,170'
    r,g,b=rgb.astype(np.float32).transpose(2,0,1)
    lum=.27*r+.55*g+.18*b
    blue=(b>r*1.24+12)&(b>1.16*g+5)&(alpha>=100)
    kernel=cv.getStructuringElement(cv.MORPH_ELLIPSE,(9,9))
    blue=cv.morphologyEx(np.uint8(blue),cv.MORPH_CLOSE,kernel)>0
    exposed=guide_mask(border,19,ids.shape)&blue&(alpha>180)&~occluders
    # The orange web uses dark stitches. These are pale stitches on dark
    # leather: use the positive, neutral highlights on that blue material.
    grain=cv.getStructuringElement(cv.MORPH_ELLIPSE,(7,7))
    floor=cv.morphologyEx(lum,cv.MORPH_OPEN,grain)
    relief=lum-floor
    neutral=(r+.8*g)/(b+40)
    neutral-=cv.morphologyEx(neutral,cv.MORPH_OPEN,grain)
    peaks=np.clip((relief-3)/43,0,1)*np.clip((neutral-.018)/.12,0,1)
    coverage=np.clip((peaks-.50)/.48,0,1)*np.clip((relief-10)/54,0,1)
    neighbours=cv.dilate(occluders.astype(np.uint8),np.ones((3,3),np.uint8))>0
    coverage[~exposed|neighbours]=0
    clean=exposed&(coverage>.035)
    mid=np.percentile(lum[(ids==10)&(alpha>230)],52)
    def shade(light):
        ratio=(light+10)/(mid+10)
        return np.clip(np.where(ratio<1,128*ratio**.82,128+74*np.log(ratio.clip(1))),20,244)
    substrate=shade(floor)
    mistagged=exposed&(ids!=10)
    tone[mistagged]=shade(lum)[mistagged]
    ids[exposed]=10
    thread[clean,0]=10
    thread[clean,1]=substrate[clean]
    thread[clean,2]=np.rint(coverage[clean]*255)
    tone[clean]=substrate[clean]
    solid=clean&(coverage>=.48)
    ids[solid]=6
    tone[solid]=np.clip(90+.47*lum[solid],83,173).round()
