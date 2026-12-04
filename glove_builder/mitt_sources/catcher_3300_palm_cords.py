"""Fit the editable lace faces to the photographed SE-CM-3300 palm."""

import cv2 as cv
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

from catcher_3350_cords import LACE, PAD, partition_cords, register_cord_contours, window
from zpro_leather_light import lightness, local_average

VIEW = "catcher-3300-palm"
WEB_ANCHOR = "Webaanzet · doorlopende veter"
PALM_FACES = (
    ("Linker webvoet · lus", "228,305 239,300 247,317 250,327 263,337 273,337 272,351 265,361 257,358 253,346 245,336 237,329"),
    ("Palm · eerste vetersleuf", "548,223 589,227 606,238 601,253 563,248 543,235"),
    ("Palm · tweede vetersleuf", "625,246 659,247 688,265 697,285 674,292 643,270"),
    ("Palm · derde vetersleuf", "710,300 732,303 753,325 755,347 735,351 715,329"),
    ("Palm · bovenste duimlus", "764,320 779,284 800,249 823,247 828,268 809,309 790,331"),
    ("Palm · middelste duimlus", "742,478 744,407 755,392 770,405 765,435 762,468 750,482"),
    ("Palm · onderste duimlus", "641,609 652,583 679,555 692,555 703,565 691,588 672,608 650,622"),
    ("Hiel · linker binnenlus", "448,698 461,688 479,710 494,742 506,783 518,815 491,826 476,786"),
    ("Hiel · middelste binnenlus", "510,680 529,666 548,692 556,726 562,753 573,791 555,806 538,787"),
    ("Hiel · rechter binnenlus", "588,668 603,651 619,678 622,712 638,750 647,785 626,798 615,776"),
)

# The centre strap sits behind the returns around the right web attachment.
# Each visible folded edge is separated using the exact same camera.
WEB_FACES = (
    (WEB_ANCHOR,
     "513,37 536,42 554,54 565,72 551,82 536,87 521,101 507,116 502,143 "
     "502,174 501,203 506,222 510,236 512,264 517,288 524,315 509,326 500,318 "
     "494,295 490,266 488,241 487,208 484,182 481,153 479,134 487,115 502,98 "
     "516,79 521,60"),
    ("Webaanzet · bovenste retour",
     "522,65 543,62 561,67 582,82 587,96 580,103 560,100 544,95 534,88 517,84"),
    ("Webaanzet · lus bij de kroon",
     "515,86 528,78 541,83 548,95 540,103 530,101 519,93"),
    ("Webaanzet · opgevouwen lus",
     "482,134 494,126 504,124 516,131 519,143 516,161 519,167 518,179 "
     "514,186 502,191 488,197 483,190 489,174 490,159 488,150 480,148"),
    ("Webaanzet · kleine dwarslus",
     "498,212 506,213 515,219 527,221 532,227 527,233 513,234 500,230 493,224"),
    ("Webaanzet · grote dwarslus",
     "507,248 516,250 524,257 537,263 543,270 539,278 526,282 515,281 505,274 501,266"),
    ("Webaanzet · onderste retour",
     "501,294 515,295 528,299 541,307 541,317 532,322 518,321 505,315 500,306"),
)

# Measured centre lines across the folded tips, from the left toe towards
# the opposite shoulder. The lace pixels themselves still come from the photo.
CROWN_TIES = (
    ("145,81 158,91 165,113",24), ("178,72 191,85 194,106",22),
    ("211,63 224,75 230,100",23), ("240,56 252,69 260,91",23),
    ("275,50 287,63 294,85",22), ("307,43 318,55 328,77",22),
    ("341,35 350,47 359,72",22), ("371,30 380,42 391,68",23),
    ("402,26 411,42 423,65",24), ("434,24 444,39 455,64",24),
    ("466,22 475,36 485,64",26),
)
TOE_TIES = (
    ("52,135 67,140 82,148",25), ("48,178 65,185 81,201",27),
    ("24,217 39,217 52,216 62,223",28), ("45,236 63,247 84,264",31),
    ("50,302 67,310 87,323",31), ("55,380 75,389 96,401",31),
    ("67,449 84,456 107,464",31), ("85,525 103,534 125,535",32),
    ("108,594 130,604 155,608",32), ("148,656 170,669 200,674",34),
    ("181,718 202,733 228,738",34), ("219,772 241,786 267,787",35),
)
RIM_TIES = (
    ("599,57 608,68 612,78",23), ("644,68 651,85 654,92",24),
    ("703,88 710,102 712,113",24), ("751,106 758,121 760,139",26),
    ("804,136 816,148 822,169",27), ("857,171 867,187 871,204",26),
    ("903,222 912,231 923,253",28), ("930,287 942,302 946,321",29),
    ("951,377 964,390 971,411",29), ("958,451 972,469 973,479",29),
    ("944,537 956,550 958,560",30), ("923,601 934,616 930,629",31),
    ("890,662 904,674 896,686",30), ("847,711 861,728 854,739",30),
    ("810,750 819,766 812,779",30), ("768,789 777,801 768,809",30),
)
HEEL_TIES = (
    ("308,825 321,831 330,844",28), ("366,851 376,858 384,868",28),
    ("462,870 489,876 496,890",29), ("525,849 539,865 549,881",30),
    ("588,837 600,852 611,872",29), ("646,833 658,843 669,865",27),
)


def refine_web_anchor(cord, rgb):
    """Include the folded grey cut edges without dyeing the web's blue leather."""
    focus = window(cord.shape,"477,122 485,114 503,114 520,127 522,164 524,203 536,228 540,254 547,274 545,318 527,332 506,329 491,312 484,291 478,261 477,234 476,200 473,164",pad=0)
    observed = np.logical_or.reduce([
        window(cord.shape,coords,pad=0) for _, coords in WEB_FACES
    ])
    r,g,b = rgb.astype(np.float32).transpose(2,0,1)
    felt_edge = (g-r<28)&(b-g<18)&(r-g<28)&(g>27)
    restored = cord | (focus & observed & felt_edge)
    missed = ndi.binary_fill_holes(restored) & ~restored & focus & observed
    labels, count = ndi.label(missed)
    small = np.bincount(labels.ravel(),minlength=count+1)
    return restored | (missed & (small[labels]<=35))


def keep_continuous_rim(opaque, shell, named):
    """Keep leather beneath isolated lace faces inside the photographed rim."""
    exterior = ~ndi.binary_fill_holes(opaque)
    for piece,extent in enumerate(ndi.find_objects(named),1):
        if extent is None:
            continue
        region = tuple(slice(max(0,span.start-1),span.stop+1) for span in extent)
        beneath = shell[region]
        lifted = (named[region]==piece)&opaque[region]&~beneath
        if lifted.any():
            outside = exterior[region]
            free = ndi.binary_propagation(outside,mask=outside|lifted)
            beneath |= lifted & ~free


def register_cords(assets,data,ground):
    source = np.asarray(Image.open(assets/(VIEW+".webp")).convert("RGBA"))
    native = np.asarray(Image.open(assets/(VIEW+"-id.png")).convert("RGB"))
    original = native[:,:,0]==LACE
    shape = original.shape
    board_edges = (
        ("Rand · veter langs de Toe","61,131 52,166 49,224 50,280 60,350 72,420 90,485 107,548 127,611 155,671 192,729 236,772 293,812 344,841 400,872 466,896 529,891 604,877 682,856",30),
        ("Rand · veter langs de duim","683,853 748,825 803,792 856,742 904,683 935,612 955,539 969,449 961,364 941,293 908,231 860,179 811,142 756,111 693,84 626,67",24),
    )
    faces = [(title,window(shape,coords,width)) for title,coords,width in board_edges]
    for label,lines in (("Kroon",CROWN_TIES),("Toe",TOE_TIES),("Duimrand",RIM_TIES),("Hielrand",HEEL_TIES)):
        faces.extend((f"{label} · lus {index}",window(shape,coords,width))
                     for index,(coords,width) in enumerate(lines,1))
    faces.extend((title,window(shape,coords)) for title,coords in (*WEB_FACES,*PALM_FACES))
    assert 64+len(faces)<=129  # >128 is reserved for other layered loop types.
    named,rows = partition_cords(original,faces)
    register_cord_contours(data,VIEW,named,rows)
    dist,indices = ndi.distance_transform_edt(named==0,return_indices=True)
    closest = named[tuple(indices)]
    alpha = source[:,:,3]
    edge = (alpha>0)&(alpha<254)&(dist<=3)
    named[edge] = closest[edge]
    covered = (alpha>=128)&~original
    shell = ndi.binary_fill_holes(cv.morphologyEx(
        covered.astype(np.uint8),cv.MORPH_CLOSE,cv.getStructuringElement(cv.MORPH_ELLIPSE,(30,30))
    )>0)&(alpha>0)
    # Continue the known web surface between its photographed upper and
    # lower lips. Transparent source apertures stay outside this substrate.
    joins = window(shape,"135,74 238,45 346,23 452,14 526,21 541,33 561,40 578,55 587,76 582,93 566,101 552,103 535,132 529,191 537,250 558,302 542,341 502,335 485,293 475,249 457,231 215,282 151,191")
    shell |= joins&(alpha>=128)
    keep_continuous_rim(alpha>=128,shell,named)
    roles = np.pad(ground,PAD)
    crown = window(shape,"117,92 163,70 224,49 291,37 359,22 427,15 498,11 525,19 532,41 531,81 506,99 456,102 371,111 278,129 194,147 149,152")
    folds = [piece for piece,title in rows if title.startswith("Kroon · lus ")]
    roles[(crown|np.isin(named,folds))&shell] = 2
    luma = lightness(source[:,:,:3])
    neighbourhood = local_average((roles>0).astype(np.float32),luma,4.5)
    shadow = (native[:,:,0]==24)&shell&(dist>0)&(dist<10)&(neighbourhood-luma>4)
    named[shadow] = closest[shadow]
    substrate = np.where((named>0)&shell,roles,0).astype(np.uint8)
    tone = np.zeros_like(named)
    field = np.asarray(Image.open(assets/(VIEW+"-leather-light.webp")).convert("RGB"))
    backing = np.zeros_like(field)
    for role in np.unique(substrate):
        if not role:
            continue
        under = substrate==role
        donors = (native[:,:,0]==role)&(alpha>=220)&~shadow
        if not donors.any():
            tone[under] = 128
            continue
        anchor = np.median(luma[donors])
        nearby = local_average(donors.astype(np.float32),luma,14)
        tone[under] = np.rint(128+2.8*(nearby[under]-anchor)).clip(24,225)
        supports = donors&(field[:,:,0]>0)
        if supports.any():
            coord = ndi.distance_transform_edt(~supports,return_distances=False,return_indices=True)
            samples = field[tuple(coord)]
            soft = (~shadow[under]).astype(float)
            adjust = shadow[under]
            soft[adjust] = ((10-dist[under][adjust])/10).clip(0,1)
            local = local_average(supports.astype(np.float32),field[:,:,0].astype(np.float32),12)
            diffuse = samples[:,:,0].copy()
            diffuse = cv.inpaint(diffuse,under.astype(np.uint8),4,cv.INPAINT_NS)
            blend = .64*diffuse[under]+.36*local[under]
            backing[under,0] = np.rint(field[:,:,0][under]+(blend-field[:,:,0][under])*soft).clip(1,255)
            backing[under,1] = samples[:,:,1][under].clip(119,139)
            backing[under,2] = samples[:,:,2][under]
    seat = np.dstack((named,substrate,tone))
    face = np.dstack((np.where(original,LACE,0),original.astype(np.uint8)*255,
                      np.where(original,native[:,:,1],0))).astype(np.uint8)
    # Blend the corrected edges where they sit on the photographed leather.
    at_join = window(shape,"475,123 518,99 539,160 536,222 555,278 551,330 502,344 478,307 468,228")
    edge = at_join & original & (substrate>0) & (alpha>253)
    softened = cv.GaussianBlur(original.astype(np.float32),(3,3),.56)
    face[edge,1] = np.rint(255*softened[edge])

    # Only continue the visible end of the underlying cord behind the
    # short folds where two adjacent photographed segments establish it.
    stack = np.zeros_like(seat)
    pieces = {title:piece for piece,title in rows}
    under = pieces[WEB_ANCHOR]
    soft = local_average((named==under).astype(np.float32),native[:,:,1].astype(np.float32),9)
    distance = ndi.distance_transform_edt(named!=under)
    for name,line in [
        ("Webaanzet · opgevouwen lus","493,141 494,159 494,176 497,192"),
        ("Webaanzet · kleine dwarslus","502,211 504,222 507,236"),
        ("Webaanzet · grote dwarslus","509,256 510,270 514,285"),
    ]:
        continuation = (named==pieces[name])&window(shape,line,11)&shell&(distance<13)
        stack[continuation,0] = under
        stack[continuation,1] = np.rint(np.where(soft[continuation]>8,soft[continuation],110)).clip(40,210)
    Image.fromarray(backing).save(assets/(VIEW+"-lace-seat-light.webp"),lossless=True,method=6)
    for suffix,array in (("lace-seat",seat),("ribbon-edge",face),("lace-stack",stack)):
        Image.fromarray(array).save(assets/(VIEW+"-"+suffix+".png"),optimize=True)
