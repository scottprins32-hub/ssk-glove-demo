"""Build the low-angle thumb study from retailer gallery photo 000000002660_1_fnN3vsk.jpg."""

import argparse
import json
import re
from pathlib import Path

import cv2 as cv
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

from zpro_leather_light import lightness, local_average

VIEW = "catcher-ii-thumb-photo"
STUDIO = Path(__file__).resolve().parents[1] / "customiser" / "mitt-studio"
SOURCE = "https://www.kyujisensei-shopping.com/shopdetail/000000002660/"
ROLES = {
    1: ("body", "Basisleer", "#32485a"), 2: ("web", "Webleer", "#8d4a39"),
    3: ("laces", "Veters", "#c79c64"), 4: ("binding", "Bies", "#7d4564"),
    5: ("lining", "Voering", "#65504d"), 6: ("stitching", "Stiksel", "#4585ad"),
    10: ("back1", "Rug 1 · buitenschaal", "#495166"),
    11: ("back2", "Rug 2 · duimplaat", "#527d69"),
    12: ("back3", "Rug 3 · bij het web", "#6c5573"),
    14: ("thumb_loop", "Duimlus", "#a38a59"),
}
LEATHER_ANCHORS = {1: 24, 2: 27, 10: 25, 11: 24, 12: 25, 14: 22}


def points(spec):
    return np.int32([pair.split(",") for pair in spec.split()])


def fill(shape, spec):
    result = np.zeros(shape, np.uint8)
    cv.fillPoly(result, [points(spec)], 1)
    return result.astype(bool)


def stroke(shape, spec, width):
    result = np.zeros(shape, np.uint8)
    cv.polylines(result, [points(spec)], False, 1, width)
    return result.astype(bool)


def material_photo(rgb, alpha):
    shape = alpha.shape
    r, g, b = rgb.astype(np.float32).transpose(2, 0, 1)
    # Two paper tags sit beyond the photographed leather edge. Exclude only
    # the light, cyan paper inside these traced margins, outside the lace runs.
    top_tag = fill(shape, "503,250 550,185 661,133 714,185 674,184 648,186 626,197 609,213 585,220 565,229 539,242")
    heel_tag = fill(shape, "878,643 910,622 934,599 947,575 958,552 1069,540 1055,669 902,680")
    paper = (g > 89) & (b-r > 2)
    # The white backdrop is visible through two gaps in the rightmost ties.
    lace_gaps = fill(shape,"1046,430 1055,429 1064,435 1067,441 1062,450 1055,454 1045,449 1041,436")
    lace_gaps |= fill(shape,"1012,481 1022,480 1037,481 1045,479 1034,487 1018,494 1014,489")
    remove = (((top_tag | heel_tag) & paper) |
              (lace_gaps & (g>182) & (b-r>1))).astype(np.float32)
    alpha = np.rint(alpha*(1-cv.GaussianBlur(remove,(0,0),.7))).astype(np.uint8)
    owner = np.full(shape, 11, np.uint8)

    upper = fill(shape,"369,278 421,268 476,247 526,220 580,203 607,200 594,223 599,248 623,270 598,280 559,292 523,296 487,286 433,284 394,274")
    wrist = fill(shape,"115,463 141,395 176,360 221,333 266,300 320,268 369,260 415,280 396,300 360,310 329,325 315,346 321,375 337,399 290,389 251,380 204,383 162,415")
    web = fill(shape,"581,213 605,189 646,169 746,182 821,215 860,240 883,280 882,312 847,349 819,369 797,365 761,348 729,337 694,319 666,300 638,283 612,260 589,233")
    liner = fill(shape,"144,485 142,463 151,437 170,416 192,402 220,392 253,386 279,389 309,400 337,426 361,452 380,482 399,513 414,546 429,581 438,618 434,647 396,656 345,646 295,629 248,604 200,572 171,545 153,519")
    roll = fill(shape,"117,482 122,448 135,422 158,401 183,386 209,376 237,372 266,371 293,377 321,391 342,410 361,431 380,458 398,490 417,527 430,564 443,612 447,642 435,647 427,611 416,571 405,542 392,511 374,481 356,454 337,429 315,409 289,395 264,389 238,389 206,394 183,403 163,419 149,440 140,464 138,487 143,513 158,542 179,566 174,581 151,558 132,528 120,501")
    roll |= fill(shape,"174,552 204,578 236,601 267,619 305,638 347,653 385,664 434,677 484,687 548,693 609,693 670,687 730,676 786,661 837,642 882,622 921,592 949,558 964,534 991,529 987,563 956,606 911,640 857,671 804,692 742,707 673,718 604,725 524,726 453,717 384,702 321,684 267,659 217,629 176,594")
    loop = fill(shape,"467,660 510,646 544,629 562,615 589,615 612,627 625,646 656,645 675,631 694,636 707,653 683,664 644,681 603,681 552,674 517,676 482,681")
    owner[upper]=10
    owner[wrist]=12
    owner[web]=2
    owner[liner]=5
    owner[roll]=4
    owner[loop]=14

    # Tan faces and their much darker cut edges are on the same straps.
    core = (r-g>=10) & (r-b>=23) & (g-b>=7)
    edge = (r-g>=7) & (r-b>=14) & (g-b>=3)
    lace = core | (edge & (ndi.distance_transform_edt(~core)<2.1))
    right_ties = fill(shape,"1009,431 1028,431 1045,429 1058,428 1070,431 1071,442 1065,451 1076,456 1079,469 1073,477 1045,482 1051,496 1047,502 1013,512 986,521 983,508 985,494 979,479 983,468 997,464 1011,467 1025,464 1038,454 1038,447 1009,444")
    lace |= right_ties & (r>=g-5) & (r>b+4)
    owner[lace]=3
    grey_fold = (g<92) & (r<g+13)
    owner[loop & grey_fold]=14
    # The gold badge and the reference fleece have no matching dye control.
    badge = fill(shape,"147,404 199,359 252,318 306,283 345,269 369,272 356,287 326,304 275,339 218,378 179,400")
    fleece = liner & (g>110) & (np.maximum.reduce((r,g,b))-np.minimum.reduce((r,g,b))<66)
    owner[(badge & (r-b>25)) | fleece]=7
    thread_area = stroke(shape,"574,219 582,242 602,257 628,270 655,289 687,309 728,334 772,358 815,384 851,414 889,454 915,496",15)
    thread_area |= stroke(shape,"436,300 481,291 527,291 557,280 588,274 620,269",13)
    thread_area |= stroke(shape,"165,412 187,394 215,378 250,370 288,376 323,394 353,423 381,470 410,519 433,567 446,615",11)
    thread_area |= stroke(shape,"649,654 676,626 710,603 751,583 794,565 837,553 875,538 905,518 919,488",14)
    thread_area |= stroke(shape,"654,209 693,205 727,212 764,223 799,239",13)
    cobalt = (b-r>25) & (b-g>11) & (g<126)
    owner[cobalt & thread_area & ~np.isin(owner,[3,7])]=6
    owner[alpha<8]=0
    return owner,alpha


def remove_tag_filament(rgb):
    # Restore only the narrow plastic thread crossing the photographed ties.
    # Two short runs avoid sampling white from the gap between the ties.
    filament = stroke(rgb.shape[:2],
                      "1047,447 1042,452 1038,456 1034,464 1031,470 1030,476 1028,482",5)
    filament |= stroke(rgb.shape[:2], "1026,493 1025,497 1024,501 1023,505",4)
    return cv.inpaint(rgb,filament.astype(np.uint8),2,cv.INPAINT_TELEA)


def contours(mask, minimum, tolerance):
    # Oversample the pixel edges before simplifying the editable points.
    broad=cv.resize(np.uint8(mask),None,fx=4,fy=4,interpolation=cv.INTER_NEAREST)
    shapes,_=cv.findContours(broad,cv.RETR_EXTERNAL,cv.CHAIN_APPROX_NONE)
    for outline in sorted(shapes,key=cv.contourArea,reverse=True):
        if cv.contourArea(outline)<minimum*16:continue
        pts=(cv.approxPolyDP(outline,tolerance*4,True).reshape(-1,2)+.5)/4
        if len(pts)>=3:yield pts.tolist()


def generate(photo,studio):
    assets=studio/"assets"
    rgb=np.array(Image.open(photo).convert("RGB"))
    alpha=np.array(Image.open(photo.with_name(photo.stem+"-alpha.png")).convert("L"))
    if rgb.shape!=(900,1200,3) or alpha.shape!=rgb.shape[:2]:
        raise ValueError("This trace expects the 1200×900 PEKMY044 low-angle photograph")
    rgb=remove_tag_filament(rgb)
    raw,alpha=material_photo(rgb,alpha)
    bounds=np.s_[135:755,75:1100]
    crop=np.dstack((rgb,alpha))[bounds]
    squeeze=852/crop.shape[1]
    height=round(crop.shape[0]*squeeze)
    size=(852,height)
    pad=24
    # Keep the horizontal camera and all visible ties in a rectangular frame.
    photo_data=np.pad(cv.resize(crop,size,interpolation=cv.INTER_AREA),((pad,pad),(pad,pad),(0,0)))
    ids=np.pad(cv.resize(raw[bounds],size,interpolation=cv.INTER_NEAREST),pad)
    alpha=photo_data[:,:,3]
    ids[alpha<8]=0
    # Area resampling keeps soft photo edges that nearest-neighbour field
    # sampling can miss. Give those pixels the adjacent material.
    distance, nearest = ndi.distance_transform_edt(ids==0,return_indices=True)
    edge = (alpha>=8) & (ids==0) & (distance<=3)
    ids[edge]=ids[tuple(nearest[:,edge])]
    photo_data[ids==0]=0
    light=lightness(photo_data[:,:,:3])
    fields=np.zeros((*ids.shape,3),np.uint8)
    fields[:,:,0]=ids
    packed=np.zeros_like(fields)
    for role in np.unique(ids):
        if not role:continue
        mask=ids==role
        opaque=mask & (alpha>220)
        if not opaque.any():continue
        anchor=np.median(light[opaque])
        tone=np.where(light<anchor,18+110*(light/max(1,anchor))**.81,128+2.25*(light-anchor))
        fields[mask,1]=np.rint(tone[mask]).clip(10,240)
        if role not in LEATHER_ANCHORS:continue
        local=local_average(opaque.astype(np.float32),light,6)
        packed[mask,0]=np.rint(160+2*(local[mask]-LEATHER_ANCHORS[role])).clip(1,255)
        packed[mask,1]=np.rint(128+4.4*(light[mask]-local[mask])).clip(1,255)
        packed[mask,2]=LEATHER_ANCHORS[role]
    outer=alpha>=128
    opening=ndi.binary_fill_holes(outer)&~outer
    fields[opening,2]=255
    Image.fromarray(photo_data).save(assets/(VIEW+".webp"),lossless=True,method=6)
    Image.fromarray(fields).save(assets/(VIEW+"-id.png"),optimize=True)
    Image.fromarray(packed).save(assets/(VIEW+"-leather-light.webp"),lossless=True,method=6)

    path=studio/"traces.json"
    data=json.loads(path.read_text())
    rows=[row for row in data["shapes"] if row["view"]!=VIEW]
    def trace(category,title,mask,minimum,tolerance=.52):
        for n,pts in enumerate(contours(mask,minimum,tolerance),1):
            rows.append(dict(view=VIEW,cat=category,name=f"{title} {n}",pts=pts))
    trace("outline","Buitencontour",outer,28)
    trace("opening","Opening",opening,4)
    for role,(category,title,_) in ROLES.items():
        trace(category,title,ids==role,2 if role==6 else 5,.28 if role==6 else .52)
    data["shapes"]=rows
    data["views"][VIEW]=dict(
        label="PEKMY044 · gefotografeerde duimzijde",w=ids.shape[1],h=ids.shape[0],
        legend=[dict(id=k,field=k,label=title,hex=color,index=role)
                for role,(k,title,color) in ROLES.items()],
        render=f"assets/{VIEW}.webp",photo=f"assets/{VIEW}.webp",
        idmap=f"assets/{VIEW}-id.png",source=SOURCE
    )
    serialized=json.dumps(data,separators=(",",":"))
    path.write_text(serialized+"\n")
    tracer=studio/"tracer.html"
    tracer.write_text(re.sub(r"^const DATA = .+;$",lambda _:f"const DATA = {serialized};",
                             tracer.read_text(),count=1,flags=re.M))


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("photo",type=Path)
    parser.add_argument("--studio",type=Path,default=STUDIO)
    args=parser.parse_args()
    generate(args.photo,args.studio)
