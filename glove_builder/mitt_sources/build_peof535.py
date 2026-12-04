"""Rebuild the native PEOF535 views in the local mitt studio from the catalogued RHT products."""
from pathlib import Path
import cv2 as cv
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
import json,re
import peof535_guides as refine
import peof535_pinky
import peof535_leather_light
import peof535_cross_palm_back
import peof535_cross_thumb
import peof535_cross_stitches
import peof535_sides
import peof535_thumb_laces
import peof535_web_finish as web_finish
import argparse

# Two different photographed PEOF535s for right-handed throwers:
# F-Cross https://www.fujispo.com/view/item/000000033574
# First Mitt Web https://www.fujispo.com/view/item/000000026125
# Run the supplied Swift foreground extractor once on the four native 700px
# JPEGs in the source folder. The shape coordinates are in these source pixels.
args=argparse.ArgumentParser(description=__doc__)
args.add_argument('photos',type=Path,help='folder with the four JPEGs and adjacent -alpha.png masks')
args.add_argument('--studio',type=Path,default=Path(__file__).resolve().parents[1]/'customiser/mitt-studio')
args.add_argument('--sides-only',action='store_true',help='Rebuild only the registered side photographs')
options=args.parse_args()
HERE=options.photos
S=options.studio
SOURCES={
 ('cross','back'): HERE/'000000033574_1_SZTOIXm.jpg',
 ('cross','palm'): HERE/'000000033574_2_HaItc5s.jpg',
 ('standard','back'): HERE/'000000026125_1_3yTFuwD.jpg',
 ('standard','palm'): HERE/'000000026125_2_2raw2oX.jpg'}
side_sources={(kind, side): HERE/f'fm-{kind}-{index}.jpg'
              for kind in ['cross','standard'] for side,index in [('thumb',4),('pinky',5)]}
if options.sides_only:
    SOURCES=side_sources
elif any(file.exists() for file in side_sources.values()):
    SOURCES.update(side_sources)
for file in SOURCES.values():
    for required in (file,file.with_name(file.stem+'-alpha.png')):
        if not required.is_file():
            args.error(f'Missing source: {required}')
ROLES=[('body','Palmleer','#233954'),('web','Web 1 · bovenstrook','#b28444'),('laces','Veters','#e4cda2'),('binding','Bies','#73957d'),('lining','Voering','#513f31'),('stitching','Stiksel','#b49a7e'),('badge','SSK-logo','#555555'),('side_panel','Zijpaneel','#4b5e71'),('web2','Web 2','#a52e37'),('back1','Rug 1 · rond het web','#4479a5'),('back2','Rug 2 · duimkant','#db7c96'),('back3','Rug 3 · bij de pols','#8390a0'),('back4','Rug 4 · pinkkant','#855455'),('thumb_loop','Duimlus','#68c7c9'),('pinky_loop','Pinklus','#efe3cc'),('welting','Welting','#c48852')]
SZ=700
PAD=24
def poly(coords):
    pts=np.int32([q.split(',') for q in coords.split()])
    a=np.zeros((SZ,SZ),np.uint8);cv.fillPoly(a,[pts],1)
    return a>0
def line(coords,width):
    pts=np.int32([q.split(',') for q in coords.split()])
    a=np.zeros((SZ,SZ),np.uint8);cv.polylines(a,[pts],False,1,width)
    return a>0
def quantile(values,p,default):
    return float(np.percentile(values,p)) if len(values) else default
def boundary(mask,radius=1):
    return cv.dilate(mask.astype('uint8'),np.ones((2*radius+1,2*radius+1),np.uint8))>0

def material_map(kind,side,file):
    rgb=np.array(Image.open(file).convert('RGB'));alpha=np.array(Image.open(HERE/(file.stem+'-alpha.png')).convert('L'))
    r,g,b=rgb.astype(float).transpose(2,0,1);y,x=np.indices(r.shape)
    light=rgb@np.float32([.27,.55,.18]);h,s,v=cv.cvtColor(rgb,cv.COLOR_RGB2HSV).transpose(2,0,1)
    ids=np.full(r.shape,12 if side=='back' else 1,'uint8')
    warm=(r-b>12)&(g-b>5)&(h<43)&(g>65)&(g>r*.49)
    red=(r>g*1.35)&(g<r*.8)&(r>b*1.22)&(s>51)
    gold=warm&(g>r*.55)&(h>=11)
    blue=(b>r*1.12)&(b>g*1.04)&(s>55)
    if side=='back' and kind=='cross':
        # The curved topseam separates back 1 from back 3 although both are black.
        crescent=poly('266,85 358,29 435,18 632,47 638,232 575,362 565,402 551,423 536,435 513,439 487,440 455,434 421,424 391,408 365,390 343,369 322,345 306,321 290,296 281,275 275,248 274,215 277,186 285,156')
        ids[crescent]=10
        ids[red&(x<340)]=13;ids[red&(x>=340)]=11
        # The middle rail and the upright are both red in this verified F-Cross.
        web=poly('389,18 458,12 545,47 595,83 615,153 607,237 580,294 558,340 518,374 485,370 431,334 394,301 374,272 356,227 349,171 358,88')
        ids[red&web]=9
        ids[poly('425,21 469,22 528,38 585,83 594,131 574,145 531,105 477,75 420,58')&~red]=2
        ids[poly('386,173 457,209 501,250 550,287 570,319 550,351 527,371 483,356 429,322 391,282 370,234')&~red]=1
        wrist=poly('178,569 177,545 184,512 198,489 229,460 273,420 298,405 327,395 347,410 354,431 352,450 338,478 316,515 286,554 268,570 241,580 203,580')
        ids[wrist]=5
        ids[gold]=3
        bound=line('181,596 178,565 181,535 188,510 204,490 238,457 271,429 293,411 312,403 329,404 345,415 350,432 347,450 333,474 315,507 288,546 269,564 241,572 210,574 191,573',24)
        bound|=poly('201,654 221,662 267,671 341,670 383,660 423,651 435,673 366,699 224,697')
        ids[gold&bound]=4
        welting=line('145,524 151,458 173,397 195,358 222,334 250,303 276,270',7)|line('378,666 409,570 421,538 436,506 464,463 482,432',8)|line('340,407 353,384',8)
        ids[welting&gold]=16
        ids[poly('0,487 122,454 144,444 145,514 133,532 0,580')]=15
        ids[poly('493,504 527,502 663,531 699,559 699,648 591,611 481,570')]=14
        badge=poly('336,636 346,619 344,603 341,597 346,590 387,582 388,569 396,553 408,547 465,540 470,545 464,555 458,569 467,580 462,586 425,589 429,600 425,614 418,626 348,643')
        seam_region=boundary(line('291,157 277,211 279,259 292,286 319,324 354,365 383,390 414,410 451,428 490,434 533,428 552,411',17)|line('429,107 450,118 480,136 504,149',25)|line('544,115 533,162 530,202 518,244 493,296 470,328',24)|line('388,219 413,237 446,265 479,288 528,331',17),1)
    elif side=='back':
        ids[blue]=10
        # Other coloured hide is separated by the actual seam/welting.
        pink=(r>b*.92)&(b>g*1.15)&(r>g*1.22)
        ids[red&(x<369)]=13;ids[pink&(x>384)&(y>365)]=11
        web=poly('371,29 440,10 501,26 551,69 580,116 596,178 596,250 574,313 550,350 519,350 439,311 373,260 337,225 329,180 341,115')
        ids[web&gold]=2
        orange=(r>g*1.13)&(g>b*1.14)&(s>64)&(h<23)
        ids[web&orange]=9
        lower=poly('367,166 423,202 472,243 530,284 570,310 553,350 518,349 453,320 397,283 352,242 341,212')
        ids[lower&~blue&~orange]=1
        wrist=poly('190,566 188,538 200,503 231,466 270,427 302,401 326,394 345,405 357,426 347,464 325,507 295,553 275,575 249,585 208,586')
        alpha[wrist]=255
        ids[wrist]=5
        # The grey lace is distinct from the white panel and the blue sewing thread.
        grey=(b>=r*.94)&(g>=r*.93)&(s<103)&(light>37)&(light<230)
        lace_area=poly('75,480 106,390 132,306 214,190 276,114 304,73 236,45 238,32 310,30 349,48 390,18 510,0 610,100 615,255 580,383 532,381 352,291 308,244 286,197 254,209 202,275 163,393 140,484')
        ids[grey&lace_area]=3
        ids[gold&~web&~orange]=4
        welting=line('149,523 160,457 178,404 209,347 242,297 257,273',8)|line('399,658 420,598 438,545 459,491 491,426',8)
        ids[welting&gold]=16
        ids[poly('0,477 142,471 153,548 161,578 142,565 0,555')]=15
        ids[poly('512,496 536,483 599,568 611,675 550,675 511,609 485,577')]=14
        badge=poly('354,635 368,616 367,603 359,594 357,586 369,581 402,574 405,556 415,543 480,528 491,533 484,549 479,559 485,569 484,578 456,582 446,585 450,599 446,612 436,624 365,643')
        seam_region=line('264,187 258,216 264,248 282,282 313,314 349,345 392,375 438,398 488,413 530,413 554,405',12)|line('407,102 436,127 477,155 512,186 538,224 557,256 550,269 510,224 471,191 431,157 395,135 406,103',9)|line('382,206 422,241 458,272 506,304 537,327',9)|line('420,61 467,79 501,104 538,143',9)|line('269,459 303,424 335,406 349,405 360,385 369,380',8)
    elif kind=='cross':
        # Behind the middle red rail is the exposed portion of the matching upright.
        web=poly('95,177 126,99 208,47 286,23 339,24 346,114 368,200 352,255 292,316 236,355 200,349 144,264')
        ids[web&red]=9
        crown=poly('97,173 115,112 150,87 190,63 234,43 278,29 327,32 337,84 302,93 255,117 214,150 165,199 146,231')
        ids[crown&~red]=2
        ids[gold]=3
        ids[red&~web&(x<350)]=11
        ids[poly('0,592 201,553 226,514 245,547 205,588 32,700 0,700')&~gold]=14
        ids[poly('641,509 699,525 699,593 641,579')&~gold]=15
        bound=line('90,188 94,228 102,267 133,320 165,367 190,422 207,467 227,508 261,578 285,625 308,649 366,666 414,674 471,676 518,668 554,655 585,629 618,584 635,547 650,505 658,461 662,405 652,339 631,265 602,194 565,145 532,112 487,84 446,61 387,45 348,43',13)
        ids[bound&gold]=4
        badge=np.zeros_like(red)
        seam_region=line('136,197 163,152 193,119 226,91 265,71 307,59',12)|line('193,292 213,258 243,224 279,197 317,172 338,165',12)|line('228,355 252,329 292,297 333,275 351,265',10)
    else:
        crown=poly('88,184 123,126 173,83 238,54 293,34 335,36 353,127 321,144 271,157 227,185 185,226 155,259 119,244')
        rail=poly('152,247 178,219 212,191 246,169 284,149 331,125 349,137 381,212 362,230 328,253 284,285 243,319 210,342 186,313')
        badge=np.zeros_like(red)
        seam_region=line('145,167 178,136 220,105 267,84 303,72 311,96 275,110 226,140 182,174 156,195',10)|line('198,266 218,238 255,201 292,175 325,153 335,155',9)|line('219,302 246,276 284,243 327,210 352,190',9)|line('229,340 272,307 317,275 343,261',8)
    if side=='palm' and kind=='standard':
        refine.standard_palm(rgb,ids,crown,rail,poly,line)
    elif side=='palm':
        refine.cross_palm(rgb,ids,poly,line)
    elif kind=='cross':
        refine.cross_back(rgb,ids)
        refine.clear_loop_gap(rgb,alpha)
    if kind=='cross':
        # Thin gold stitches versus broad tan laces: their width is measured locally.
        clean=cv.morphologyEx(gold.astype('uint8'),cv.MORPH_OPEN,cv.getStructuringElement(cv.MORPH_ELLIPSE,(5,5)))
        thin=gold&~boundary(clean>0,1)
        ids[thin&seam_region]=6
    else:
        local=cv.GaussianBlur(light,(0,0),2)
        thread=blue&(s>39)&((local-light)>4)
        ids[thread&seam_region]=6
    ids[badge]=7
    ids[alpha<8]=0
    return rgb,alpha,ids,light

def contours(mask,area,tol):
    cs,_=cv.findContours(np.uint8(mask),cv.RETR_EXTERNAL,cv.CHAIN_APPROX_NONE)
    for c in sorted(cs,key=cv.contourArea,reverse=True):
        if cv.contourArea(c)<area:continue
        pts=cv.approxPolyDP(c,tol,True).reshape(-1,2)
        if len(pts)>=3:yield pts.tolist()

def build(kind,side,file):
    id='peof535-'+kind+'-'+side
    if side in ('thumb','pinky'):
        rgb,a,ids,l=peof535_sides.material_map(kind,side,file,poly,line)
    else:
        rgb,a,ids,l=material_map(kind,side,file)
    tone=np.zeros_like(ids)
    for i in np.unique(ids):
        if not i:continue
        mask=ids==i;samples=l[mask&(a>230)];mid=max(12,quantile(samples,52,93))
        low=14+114*(l/mid)**.74
        top=quantile(samples,96,mid+28)
        high=128+83*np.clip((l-mid)/max(24,top-mid),0,1.42)
        response=np.where(l<mid,low,high)
        if side in ('thumb','pinky'):
            # Preserve the product exposure without stretching a narrow hide tonal range.
            ratio=(l+10)/(mid+10)
            response=np.where(ratio<1,128*ratio**.82,128+74*np.log(ratio.clip(1)))
        if side=='palm' and kind=='standard' and i==1:
            donor=material_map('cross','palm',SOURCES['cross','palm'])
            response = 128+np.clip((l-mid)*.95,-100,20)+refine.recover_pocket_light(l,ids,donor[3],donor[2])
        tone[mask]=np.clip(response,20,244)[mask]
    if kind=='cross' and side in ('back','palm'):
        blend,short_thread=peof535_cross_palm_back.refit(side,rgb,a,ids,tone)
        padded=np.pad(blend,((PAD,PAD),(PAD,PAD),(0,0)))
        Image.fromarray(padded).save(S/'assets'/(id+'-thread.png'),optimize=True)
    if kind=='cross' and side=='thumb':
        web_finish.recover_cross_pocket(rgb,a,ids,tone)
        thread,recovered_corner=peof535_cross_thumb.refit(rgb,a,ids,tone)
        padded=np.pad(thread,((PAD,PAD),(PAD,PAD),(0,0)))
        Image.fromarray(padded).save(S/'assets'/(id+'-thread.png'),optimize=True)
    lace_pieces=loop_pieces=None
    if kind=='standard' and side in web_finish.BORDERS:
        thread=web_finish.thread_layer(side,rgb,a,ids,tone)
        if side=='thumb':
            lace_pieces,loop_pieces,backing,stack=peof535_thumb_laces.refit(rgb,a,ids,tone,thread)
            web_finish.thumb_panel_thread(rgb,a,ids,tone,thread,(lace_pieces>0)|(loop_pieces>0))
            Image.fromarray(np.pad(stack,((PAD,PAD),(PAD,PAD),(0,0)))).save(S/'assets'/(id+'-lace-stack.png'),optimize=True)
            padded_backing=np.pad(backing,((PAD,PAD),(PAD,PAD),(0,0)))
            Image.fromarray(padded_backing).save(S/'assets'/(id+'-lace-base.png'),optimize=True)
        padded=np.pad(thread,((PAD,PAD),(PAD,PAD),(0,0)))
        Image.fromarray(padded).save(S/'assets'/(id+'-thread.png'),optimize=True)
    pinky_rows=[]
    if side=='pinky':
        pinky_pieces,base,stack,edge,pinky_rows=peof535_pinky.refit(kind,rgb,a,ids,tone)
        for tag,array in [('lace-base',base),('lace-stack',stack),('ribbon-edge',edge)]:
            padded=np.pad(array,((PAD,PAD),(PAD,PAD),(0,0)))
            Image.fromarray(padded).save(S/'assets'/(id+'-'+tag+'.png'),optimize=True)
    raw=np.pad(np.dstack((rgb,a)),((PAD,PAD),(PAD,PAD),(0,0)))
    raw[raw[:,:,3]==0]=0
    inside_holes=ndi.binary_fill_holes(a>=128)&(a<8)
    restorable=(inside_holes&(ids==0)).astype('uint8')*255
    material=np.pad(np.dstack((ids,tone,restorable)),((PAD,PAD),(PAD,PAD),(0,0)))
    Image.fromarray(raw).save(S/'assets'/(id+'.webp'),lossless=True,method=5)
    Image.fromarray(material).save(S/'assets'/(id+'-id.png'),optimize=True)
    mask=raw[:,:,3]>=128
    shapes=[]
    def add(cat,title,m,area,tol):
        for j,pts in enumerate(contours(m,area,tol),1):
            shapes.append(dict(view=id,cat=cat,name=f'{title} {j}',pts=pts))
    add('outline','Buitencontour',mask,30,.7)
    add('opening','Opening',ndi.binary_fill_holes(mask)&~mask,12,.55)
    for i,(cat,name,_) in enumerate(ROLES,1):
        if i==7:continue
        if kind=='cross' and side in ('back','palm') and cat=='stitching':
            recovered=np.pad(blend[:,:,2]>0,PAD)
            add(cat,name,(material[:,:,0]==i)&~recovered,3,.65)
            if side=='back':
                short=np.pad(short_thread,PAD)
                add(cat,'Web 2 · Stiksel',recovered&~short,2,.55)
                rows,pieces=peof535_cross_stitches.trace_thread(
                    np.where(short_thread[:,:,None],blend,0),PAD,min_area=1)
                for row in rows:
                    row['name']=f'Web 2 · korte steek {row["dash"]}'
                    shapes.append({'view':id,**row})
                padded_pieces=np.pad(pieces,((PAD,PAD),(PAD,PAD),(0,0)))
                Image.fromarray(padded_pieces).save(S/'assets'/(id+'-stitch-pieces.png'),optimize=True)
            else:
                add(cat,'Web 2 · Stiksel',recovered,2,.55)
            continue
        if kind=='cross' and side=='thumb' and cat=='stitching':
            rows,pieces=peof535_cross_stitches.trace_corner(thread,recovered_corner,PAD)
            shapes.extend({'view':id,**row} for row in rows)
            padded_pieces=np.pad(pieces,((PAD,PAD),(PAD,PAD),(0,0)))
            Image.fromarray(padded_pieces).save(S/'assets'/(id+'-stitch-pieces.png'),optimize=True)
            # Other shell seams keep their existing material contours.
            add(cat,name,(material[:,:,0]==i)&(padded[:,:,2]==0),3,.65)
            continue
        if side=='pinky' and cat in ('laces','pinky_loop'):
            shapes.extend({'view':id,**row} for row in pinky_rows if row['cat']==cat)
            remainder=(material[:,:,0]==i)&(np.pad(pinky_pieces,((PAD,PAD),(PAD,PAD)))==0)
            add(cat,name,remainder,13,.5)
            continue
        if lace_pieces is not None and cat in ('laces','thumb_loop'):
            pieces,names=(lace_pieces,peof535_thumb_laces.LACES) if cat=='laces' else (loop_pieces,peof535_thumb_laces.THUMB_LOOPS)
            owners=np.pad(pieces,((PAD,PAD),(PAD,PAD)))
            for index,(title,_) in enumerate(names,1):
                for part,pts in enumerate(contours(owners==index,2,.48)):
                    label=title if not part else f'{title} · {part+1}'
                    shapes.append(dict(view=id,cat=cat,name=label,pts=pts,piece=index+(128 if cat=='thumb_loop' else 0)))
            add(cat,name,(material[:,:,0]==i)&(owners==0),13,.5)
            continue
        add(cat,name,material[:,:,0]==i,3 if i==6 else 13,.5 if i==3 else .65)
    if kind=='cross' and side=='palm':
        pieces=peof535_cross_palm_back.pocket_components(material[:,:,0])
        for shape in shapes:
            if shape['cat']!='laces':
                continue
            x,y=np.int32(shape['pts']).T
            hits=pieces[y,x]
            if hits.any():
                piece=int(np.bincount(hits[hits>0]).argmax())
                shape.update(piece=piece,name=f'Palmveter · {piece}')
    labels=[dict(id=k,field=k,label=n,hex=c) for k,n,c in ROLES]
    title=('F-Cross' if kind=='cross' else 'First Mitt Web')+' · '+{'back':'rug','palm':'palm','thumb':'duimzijde','pinky':'pinkzijde'}[side]
    desc=dict(label='PEOF535 · '+title,w=raw.shape[1],h=raw.shape[0],legend=labels,render=f'assets/{id}.webp',idmap=f'assets/{id}-id.png',source='SSK PEOF535 · Fujispo · '+('PE2512X209047C023210' if kind=='cross' else 'PEOF535 First Mitt Web'))
    if side=='pinky' or (kind=='cross' and side=='thumb'):desc['photo']=desc['render']
    print(id,len(shapes),[(int(i),int((ids==i).sum())) for i in np.unique(ids)])
    return id,desc,shapes
j=json.loads((S/'traces.json').read_text());replaced={f'peof535-{kind}-{side}' for kind,side in SOURCES};j['shapes']=[s for s in j['shapes'] if s['view'] not in replaced]
for (kind,side),file in SOURCES.items():
    k,desc,shapes=build(kind,side,file);j['views'][k]=desc;j['shapes'].extend(shapes)
for kind,side in SOURCES:
    peof535_leather_light.build(kind,side,S/'assets')
data=json.dumps(j,separators=(',',':'));(S/'traces.json').write_text(data+'\n')
html=S/'tracer.html';html.write_text(re.sub(r'^const DATA = .+;$',lambda _: 'const DATA = '+data+';',html.read_text(),count=1,flags=re.M))
