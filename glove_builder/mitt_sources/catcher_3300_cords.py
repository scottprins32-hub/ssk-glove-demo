"""Editable lace faces traced in the SE-CM-3300 back photograph."""

import cv2 as cv
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

from catcher_3350_cords import LACE, PAD, RECESS, partition_cords, register_cord_contours, window
from zpro_leather_light import lightness, local_average

VIEW = "catcher-3300-back"
LOOSE = "Losse webveter met knoop"
# This area was thresholded as one piece in the original trace. The visible
# ends form distinct surfaces over the cyan web return and pink thumb shell.
LOWER_MOUNT = (
    "788,468 818,450 833,424 862,408 896,368 914,343 939,342 960,365 "
    "980,390 997,406 999,425 963,457 919,476 882,497 841,523 795,547 766,526"
)
LOWER_WRAPS = (
    ("Onderrand web · lus over de roze strook",
     "774,472 791,468 804,465 818,461 827,462 836,470 839,479 833,491 821,499 802,505 781,510 779,507 796,499 806,491 805,483 791,491 776,493 773,487"),
    ("Onderrand web · lus bij de overgang",
     "827,461 840,440 844,438 857,432 868,426 872,436 867,452 858,468 846,478 836,486 832,480 839,467 840,453"),
    ("Onderrand web · lus onder de blauwe strook",
     "860,465 872,456 878,445 882,425 891,405 896,395 904,400 904,413 895,433 889,446 877,459 867,467"),
    ("Duimrand web · binnenste lus",
     "891,404 889,392 898,382 906,374 917,372 921,382 918,394 913,404 905,412 898,412"),
    ("Duimrand web · bovenste omslag",
     "924,350 929,342 938,342 944,347 949,360 956,372 957,383 949,392 941,393 933,384 930,370"),
    ("Duimrand web · middelste omslag",
     "931,403 940,396 949,387 957,378 966,374 966,387 962,398 953,409 942,419 935,416"),
    ("Duimrand web · onderste omslag",
     "939,423 948,417 959,404 968,395 973,403 971,411 964,424 951,436 940,441 938,433"),
    ("Duimrand · omgeslagen veter",
     "828,505 854,486 884,469 911,453 937,440 961,430 970,415 984,400 991,397 995,402 985,414 993,411 1000,419 988,425 973,431 953,442 931,455 909,468 890,484 875,498 856,511 825,527"),
)
LOOSE_FACE = (
    "658,45 678,53 694,69 705,90 730,119 758,151 783,178 803,197 815,203 "
    "831,203 837,214 848,218 849,230 843,238 858,253 878,282 900,314 921,353 "
    "938,393 943,416 947,437 937,451 930,442 929,421 920,399 910,376 890,337 "
    "859,314 841,288 829,265 818,255 808,249 794,242 788,229 778,223 758,211 "
    "735,179 708,149 687,120 670,91 657,70"
)
INNER_WINDOWS = (
    ("Kroon · opstaande knoop", "516,1 576,1 590,20 594,48 588,65 541,66 535,54 539,36 520,29"),
    ("Kroon · korte lus", "586,31 635,31 651,49 639,65 595,69 587,59"),
    ("Webaanzet · veter rond de rand", "617,137 635,149 623,182 610,222 604,261 603,303 613,341 632,378 656,408 681,436 719,462 754,472 781,473 796,464 809,484 793,499 761,498 720,490 679,469 646,441 617,405 594,367 581,322 576,277 579,224 592,179"),
    ("Webaanzet · bovenste lus", "610,72 632,69 655,80 673,98 671,113 658,124 641,115 626,102 612,103 598,95"),
    ("Webaanzet · tweede lus", "607,111 631,113 650,129 646,143 630,152 612,145 598,146 583,138 588,125"),
    ("Webaanzet · derde lus", "581,147 607,147 627,161 626,174 614,182 597,174 578,175 560,165 563,155"),
    ("Webaanzet · eerste dwarslus", "548,192 565,185 587,181 605,184 609,200 595,209 575,211 553,218 543,211"),
    ("Webaanzet · tweede dwarslus", "546,245 568,234 592,224 607,221 607,237 596,247 578,259 555,270 543,270 539,260"),
    ("Webaanzet · derde dwarslus", "554,312 572,302 590,286 606,285 613,294 606,310 586,324 572,335 553,333 551,324"),
    ("Webaanzet · vierde dwarslus", "571,362 586,347 606,334 621,337 625,346 613,365 596,379 578,387 570,381"),
    ("Onderrand web · linker dwarslus", "624,437 649,430 673,418 687,419 697,434 684,448 654,459 631,458"),
    ("Onderrand web · onderste dwarslus", "665,486 682,474 706,457 725,450 739,458 739,471 714,487 692,497 673,495"),
    ("Onderrand web · omgeslagen lus", "704,492 722,477 745,465 759,467 768,477 754,489 729,511 712,512 701,506"),
    ("Pinkzijde · los blauw uiteinde", "0,695 32,684 64,650 92,612 114,573 126,544 152,536 161,567 141,584 122,620 95,654 76,677 49,698 22,719 4,733"),
    ("Pols · uiteinde en knoop", "127,622 145,627 167,656 196,700 211,722 222,747 213,765 190,760 178,744 163,715 145,678 125,641"),
    ("Pols · veter over de band", "190,741 216,743 231,762 239,751 248,741 258,735 269,751 259,765 249,778 271,785 282,803 269,813 246,801 224,792 206,775"),
)


def refine_lower_mount(lace, rgb):
    """Keep the collar leather out of the cord dye at the photographed join."""
    focus = window(lace.shape, LOWER_MOUNT, pad=0)
    visible = np.logical_or.reduce([
        window(lace.shape, coords, pad=0) for _, coords in LOWER_WRAPS
    ] + [window(lace.shape, LOOSE_FACE, pad=0)])
    r,g,b = rgb.astype(np.float32).transpose(2,0,1)
    # The manually traced windows decide which surfaces can be lace. This
    # colour check allows the dark folded edges while rejecting cyan leather.
    grey_edge = (g-r<25)&(g-b>-12)&(r-g<19)&(g>33)&(g<172)
    face = visible & (lace | grey_edge)
    return (lace & ~focus) | (focus & face)


def lower_contact(lace, rgb):
    """Measure narrow contact shadows without treating the whole cyan return as a crease."""
    focus = window(lace.shape, LOWER_MOUNT, pad=0)
    span = window(lace.shape,"802,477 832,464 859,444 887,408 908,378 929,375 951,391",44,pad=0)
    value = rgb[:,:,1].astype(np.float32)
    local_light = cv.GaussianBlur(value,(0,0),6)
    distance = ndi.distance_transform_edt(~lace)
    darkness = ((local_light-value-5)/29).clip(0,1)
    falloff = ((10-distance)/9).clip(0,1)
    return (focus & span & ~lace) * darkness * falloff


def register_cords(assets, data, ground):
    source = np.asarray(Image.open(assets/(VIEW+".webp")).convert("RGBA"))
    native = np.asarray(Image.open(assets/(VIEW+"-id.png")).convert("RGB"))
    original = native[:,:,0]==LACE
    inner = [(title,window(original.shape,coords)) for title,coords in INNER_WINDOWS]
    # The long strap runs behind the following cross ties. The loose
    # diagonal tie is on top at the far-right return.
    faces = inner+[(title,window(original.shape,coords)) for title,coords in LOWER_WRAPS]
    faces.append((LOOSE,window(original.shape,LOOSE_FACE)))
    named,rows = partition_cords(original,faces)
    register_cord_contours(data,VIEW,named,rows)
    distance,attach = ndi.distance_transform_edt(named==0,return_indices=True)
    nearest = named[tuple(attach)]
    alpha = source[:,:,3]
    fringe = (alpha>0)&(alpha<254)&(distance<=3)
    named[fringe] = nearest[fringe]
    solid = (alpha>=128)&~original
    shell = ndi.binary_fill_holes(cv.morphologyEx(
        solid.astype(np.uint8),cv.MORPH_CLOSE,cv.getStructuringElement(cv.MORPH_ELLIPSE,(27,27))
    )>0)&(alpha>0)
    # The outer roll and the lower web return have visible leather on both
    # sides of the loose tie. Follow those surfaces through its footprint.
    closed_joins = (
        "646,54 656,38 672,38 690,41 712,32 731,39 748,57 758,79 760,112 752,137 "
        "723,149 703,139 685,124 669,114 649,99",
        "882,361 904,341 927,335 948,345 965,367 971,391 968,409 957,428 "
        "940,442 917,451 892,461 872,466 874,430",
    )
    join = np.logical_or.reduce([window(original.shape,coords) for coords in closed_joins])
    shell |= (alpha>0)&join
    # The right-hand free ends and the long left tail are suspended outside
    # the shell. Keep them transparent when the corresponding cord is lifted.
    free = window(original.shape,"964,382 1000,390 1000,445 970,453 958,443 960,425 963,409")
    shell[free & (named>0)] = False
    contact = np.pad(lower_contact(original[PAD:-PAD,PAD:-PAD],source[PAD:-PAD,PAD:-PAD,:3]),PAD)
    loose = next(piece for piece,title in rows if title==LOOSE)
    # Continue the observed leather light around the lifted tie. Blend the
    # repair into the photographed surface and retain its adjacent stitches.
    web_edge = shell&(native[:,:,0]==2)
    restore = web_edge & (nearest==loose) & (distance<=13)
    falloff = ((14-distance)/13).clip(0,1)
    contact = np.maximum(contact,.45*falloff*falloff*restore)
    shadow = (contact>.015)&web_edge
    named[shadow] = nearest[shadow]
    underlying = np.pad(ground,PAD)
    seat_roles = np.where((named>0)&shell,underlying,0).astype(np.uint8)
    # Where the center web slot continues immediately under an eye, its
    # adjacent visible pixels provide the depth and tone.
    groove = window(original.shape,"659,199 678,225 708,258 733,285 760,323 786,355 808,386 834,426",10)
    channel = native[:,:,0]==RECESS
    seat_roles[(seat_roles==2)&groove&(ndi.distance_transform_edt(~channel)<18)] = RECESS
    luma = lightness(source[:,:,:3])
    seat_tone = np.zeros_like(named)
    packed = np.asarray(Image.open(assets/(VIEW+"-leather-light.webp")).convert("RGB"))
    seat_light = np.zeros_like(packed)
    for role in np.unique(seat_roles):
        if not role:
            continue
        face = seat_roles==role
        donors = (native[:,:,0]==role)&(alpha>225)&~shadow
        if role==RECESS:
            r,g,b = source[:,:,:3].astype(np.float32).transpose(2,0,1)
            grey = .27*r+.55*g+.18*b
            depth = np.where(grey>75,75+(grey-75)*.26,grey)
            seat_tone[face] = np.rint(local_average(donors.astype(np.float32),depth,7)[face]).clip(10,110)
        elif donors.any():
            anchor = float(np.median(luma[donors]))
            nearby = local_average(donors.astype(np.float32),luma,15)
            seat_tone[face] = np.rint(128+2.8*(nearby[face]-anchor)).clip(42,210)
            if role in (2,10,11,22):
                samples = donors&(packed[:,:,0]>0)
                coords = ndi.distance_transform_edt(~samples,return_distances=False,return_indices=True)
                nearest_light = packed[tuple(coords)]
                diffuse = cv.inpaint(nearest_light[:,:,0].copy(),face.astype(np.uint8),4,cv.INPAINT_NS)
                if role==2:
                    repair=face&(named==loose)
                    smooth=local_average(samples.astype(np.float32),packed[:,:,0].astype(np.float32),19)
                    diffuse[repair]=np.rint(.34*diffuse[repair]+.66*smooth[repair]).clip(1,255)
                bridge = contact[face].clip(0,1)
                blending = np.where(shadow[face],(bridge/.18).clip(0,1),1)
                light = packed[:,:,0][face]
                seat_light[face,0] = np.rint(light+(diffuse[face].astype(float)-light)*blending).clip(1,255)
                seat_light[face,1] = nearest_light[face,1].clip(121,135)
                seat_light[face,2] = round(float(np.median(packed[:,:,2][samples])))
    seat = np.dstack((named,seat_roles,seat_tone))
    edge = np.dstack((np.where(original,LACE,0),original.astype(np.uint8)*255,
                      np.where(original,native[:,:,1],0))).astype(np.uint8)
    # Feather only the new leather-facing edges. Photograph alpha retains
    # the real cutout around the freely hanging lace ends.
    focus = window(original.shape,LOWER_MOUNT)
    edge_pixels = focus & original & (seat_roles>0) & (alpha>253)
    coverage = cv.GaussianBlur(original.astype(np.float32),(3,3),.57)
    edge[edge_pixels,1] = np.rint(255*coverage[edge_pixels])
    stack = np.zeros_like(seat)
    ids = {title:piece for piece,title in rows}
    front = ids[LOOSE]
    # Only this overlap has a matching visible folded edge by the loose tie.
    # Use its contact neighbourhood, without filling any unseen openings.
    piece = ids["Duimrand web · bovenste omslag"]
    seen = named==piece
    covered = (named==front)&window(named.shape,"919,352 926,360 932,370",12)&shell
    covered &= ndi.distance_transform_edt(~seen)<8
    stack[covered,0] = piece
    tone = local_average(seen.astype(np.float32),native[:,:,1].astype(np.float32),8)
    stack[covered,1] = np.rint(np.where(tone[covered]>8,tone[covered],112)).clip(40,210)
    Image.fromarray(seat_light).save(assets/(VIEW+"-lace-seat-light.webp"),lossless=True,method=6)
    for suffix,array in (("lace-seat",seat),("ribbon-edge",edge),("lace-stack",stack)):
        Image.fromarray(array).save(assets/(VIEW+"-"+suffix+".png"),optimize=True)
