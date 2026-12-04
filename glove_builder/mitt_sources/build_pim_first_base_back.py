"""Trace the supplied SE-FB-1250 back photograph in the mitt studio."""

import argparse
import json
import re
from pathlib import Path

import cv2 as cv
import numpy as np
from PIL import Image, ImageOps
from scipy import ndimage as ndi

from build_pim_catcher_back import STUDIO, PAD, WIDTH, clean_lace_support, save_view
from catcher_3350_cords import partition_cords, register_cord_contours
from zpro_leather_light import lightness, local_average

VIEW = "first-base-1250-back"
PHOTO = "SE-FB-1250-NAV-COL.jpg"
LACE, WEB, BINDING, LINING, THREAD, LOGO, BELT = 3, 2, 4, 5, 6, 7, 22
BACK1, BACK2, BACK3 = 10, 11, 12
HIDE = (WEB, BACK1, BACK2, BACK3, BELT)
PARTS = {
    WEB: ("web", "Webleer", "#353443"), LACE: ("laces", "Veters", "#75a1ab"),
    BINDING: ("binding", "Bies", "#6ea7ac"), LINING: ("lining", "Voering", "#262729"),
    THREAD: ("stitching", "Stiksel", "#b2cbcf"), LOGO: ("badge", "SSK-logo", "#b79b56"),
    BACK1: ("back1", "Back 1", "#878782"), BACK2: ("back2", "Back 2", "#ac3634"),
    BACK3: ("back3", "Back 3", "#286aa9"), BELT: ("belt", "Belt · polsband", "#656996"),
}
# Guides measured on the supplied photo at 820 pixels across.
WEB_EDGE = (
    "552,32 590,25 628,25 677,38 727,70 765,117 791,168 798,209 796,250 789,285 "
    "791,325 780,366 775,395 756,433 741,471 737,513 721,554 699,596 679,625 650,649 "
    "621,664 590,666 558,655 526,638 499,608 474,574 452,540 438,505 427,475 419,443 "
    "418,413 426,381 435,347 440,314 451,275 462,242 480,224 502,206 512,175 517,151 524,107 532,71"
)
COLLAR = (
    "508,73 480,97 460,122 449,151 442,182 422,205 396,227 366,248 344,271 335,298 "
    "333,332 326,366 324,402 324,441 328,477 337,505 350,523 373,538 389,555 401,581 "
    "414,630 430,668 454,695 480,712 512,726 550,738 587,742 624,736 654,724 674,695 "
    "692,660 718,608 739,551 763,487 795,396 801,284 791,150 732,66 613,13"
)
LOWER_PANEL = (
    "400,582 420,629 434,656 451,683 472,701 507,714 542,723 579,730 616,728 "
    "658,714 674,699 652,754 627,803 605,849 578,895 549,932 510,978 486,924 "
    "523,875 533,836 520,807 497,790 466,784 446,768 437,726 424,674 416,631"
)
WRIST_OUTER = (
    "124,814 132,791 151,778 181,774 224,769 267,766 313,762 363,762 414,766 460,774 "
    "497,781 514,788 526,799 535,821 535,845 525,867 511,884 491,900 463,910 428,918 386,923 "
    "337,926 295,925 255,918 217,907 181,890 155,869 145,848 145,885 151,912 146,928 "
    "132,916 122,891 117,859 116,834"
)
WRIST_INSIDE = (
    "153,814 166,805 196,799 232,796 274,794 315,789 360,788 413,791 451,797 486,805 "
    "505,816 512,826 511,841 502,854 486,868 462,880 429,887 389,893 346,897 308,898 "
    "267,894 234,887 201,876 173,861 159,846 149,829"
)
BELT_EDGE = (
    "145,852 174,881 214,902 255,914 299,919 341,920 384,917 427,909 470,895 501,876 "
    "520,851 548,855 552,874 542,906 529,944 510,975 493,1003 470,1031 435,1046 "
    "382,1051 331,1053 284,1047 253,1036 219,1013 196,986 175,957 158,924 148,894"
)
BADGE = (
    "291,993 369,979 372,960 387,948 416,937 486,920 502,918 510,922 502,931 "
    "493,942 489,951 495,957 489,969 435,987 438,999 429,1015 411,1026 371,1031 "
    "305,1032 297,1026 304,1019 310,1010"
)
WEB_OPENINGS = (
    "557,104 584,103 621,115 652,132 677,156 682,181 675,192 638,178 609,158 577,135 550,118",
    "527,211 556,219 582,239 619,265 651,296 658,321 652,345 626,335 595,314 561,290 521,265 500,253 502,230",
    "531,408 556,415 579,432 597,447 589,463 564,459 543,442 528,421",
    "527,144 541,143 542,180 526,180",
    "435,231 452,217 475,215 503,221 503,242 484,250 445,245",
    "74,453 105,453 120,471 117,514 104,554 78,559",
)
THREAD_RUNS = (
    (22,"439,771 430,739 421,708 412,672 401,632 391,593 382,564 368,543 349,528 331,523 313,531 299,555 292,587 288,637 286,689 286,761"),
    (18,"346,270 335,302 334,340 328,381 325,424 329,476 344,514"),
    (20,"411,612 436,639 467,671 504,696 540,712 582,722 619,723 654,717 676,704"),
    (21,"493,774 510,744 529,718"),
    (12,"153,785 206,775 270,768 331,765 398,768 454,775 499,791"),
    (25,"529,844 546,846 557,855 564,872 561,891 555,902"),
    (11,"244,1019 269,1035 310,1044 358,1045 405,1044 450,1036 478,1023"),
    (13,"548,72 582,78 616,92 648,111 677,135 702,164 723,208 742,244 754,288 764,325 766,363"),
    (19,"545,164 573,181 610,205 650,234 671,249"),
    (18,"491,305 529,328 568,352 611,381 639,396 677,415"),
    (16,"465,489 492,511 531,541 570,567 607,593 643,619"),
    (12,"694,245 686,288 681,332 672,375 659,414"),
)
SIDE_TIES = (
    ("Buitenrand · afhangend veteruiteinde", "58,452 78,452 80,481 82,504 87,527 95,550 87,561 75,559 70,542 67,516 64,492 59,473"),
    ("Buitenrand · donkere hielveter", "38,615 48,617 58,632 68,652 76,676 81,702 87,728 87,752 92,777 98,801 104,826 110,853 119,881 119,907 113,929 105,950 89,958 85,947 94,922 100,901 99,879 90,847 85,824 80,810 71,797 67,781 70,760 70,735 66,705 61,673 53,649 42,635"),
)
CORDS = (
    ("Kroon · veteruiteinde boven", "290,52 360,48 411,44 429,37 445,43 446,63 431,82 422,88 416,72 374,76 296,77"),
    ("Kroon · veteruiteinde onder", "248,96 318,97 368,94 378,83 398,87 411,94 417,117 411,130 382,139 368,121 331,120 255,121"),
    ("Buitenrand · knoop halverwege", "115,393 169,389 250,380 278,375 293,355 283,351 277,339 287,335 310,340 329,346 345,358 345,383 331,399 308,423 290,440 268,441 249,421 248,412 178,421 117,423"),
    ("Buitenrand · los veteruiteinde", "19,441 89,437 135,433 151,423 167,427 187,439 217,436 226,443 225,458 173,465 157,489 148,506 141,502 144,467 106,463 33,463"),
    ("Webrand links · doorlopende veter", "492,73 523,65 544,73 546,108 538,138 538,176 525,203 506,230 488,262 477,295 470,324 464,363 462,404 464,433 453,451 431,442 420,413 425,368 431,330 438,292 451,264 466,232 481,207 493,183 492,147 496,113"),
    ("Webrand links · lus boven", "491,83 508,78 525,80 544,84 550,98 544,113 525,117 505,111 491,106"),
    ("Webrand links · tweede lus", "469,118 484,110 509,110 528,117 536,129 533,146 515,151 494,145 479,143 468,136"),
    ("Webrand links · derde lus", "476,144 490,142 506,147 518,159 520,173 510,185 494,183 479,175 473,164"),
    ("Webrand links · vierde lus", "449,232 468,228 487,232 504,239 508,253 498,267 481,265 465,253 448,250"),
    ("Webrand links · vijfde lus", "411,247 430,249 444,260 461,273 479,284 479,298 466,305 451,301 435,285 421,274 406,270"),
    ("Webrand links · zesde lus", "401,316 423,310 441,307 462,306 477,310 478,324 466,338 442,344 419,344 399,340"),
    ("Webrand links · zevende lus", "413,349 430,339 444,342 453,355 450,371 434,379 418,375 411,364"),
    ("Webrand links · achtste lus", "394,390 413,386 435,380 453,379 468,387 465,403 450,416 427,420 408,421 396,410"),
    ("Webrand links · laatste lus", "420,420 438,418 458,421 468,431 467,449 454,459 439,453 421,448 416,436"),
    ("Webrand rechts · verticale veter", "671,270 688,272 701,287 707,310 706,334 709,363 708,385 703,408 689,414 677,405 674,386 678,365 676,345 673,323 670,299"),
    ("Webrand rechts · kruisende veter", "655,343 669,334 686,330 698,319 707,312 719,315 725,327 720,341 713,356 694,369 674,375 659,373 651,360"),
    ("Webrand rechts · omslag bij de knoop", "723,416 741,409 763,402 775,411 774,427 764,440 748,442 731,434"),
    ("Web · lange veter met knoop", "542,308 567,308 571,337 583,360 604,381 635,406 664,420 683,429 710,421 732,429 746,446 754,464 784,486 820,496 820,528 792,524 766,516 743,505 719,481 702,481 684,475 664,460 634,448 606,431 576,407 556,378 545,349"),
    ("Webvoet · lange veter met knoop", "394,414 416,416 439,430 475,453 514,473 540,473 548,466 561,472 576,488 596,510 622,531 651,531 675,539 689,556 698,578 721,603 746,627 755,644 746,655 730,648 710,630 682,609 662,589 640,586 616,592 593,573 566,558 533,546 503,528 472,511 444,489 423,479 413,499 403,491 414,467 397,451"),
    ("Webvoet · veter links", "451,530 473,523 487,530 490,551 473,568 455,565 443,552"),
    ("Webvoet · tweede veter", "504,540 520,546 531,566 534,587 524,603 504,616 490,609 493,590 498,565"),
    ("Webvoet · derde veter", "570,602 583,604 604,618 610,634 595,646 569,652 550,647 544,637 556,621"),
    ("Webvoet · veter rechts", "630,619 646,624 651,643 642,656 626,670 608,671 601,662 612,649"),
    ("Pols · brede onderste knoop", "148,900 164,890 180,898 195,922 211,933 233,932 240,944 235,958 241,978 235,995 218,1001 192,985 175,960 165,943 148,931"),
)
# Shadowed suede edges of three photographed strands. The colour rule
# excludes the dark navy panels even where a window straddles the seam.
LACE_EDGES = (
    "670,276 686,277 693,292 698,323 679,340 672,320 668,296",
    "654,344 676,337 698,324 705,330 689,352 667,368 653,367",
    "553,311 568,310 573,338 585,359 612,388 600,394 582,378 567,359 557,337",
    "540,476 555,471 568,484 599,513 621,526 634,531 631,546 606,542 585,526 559,509",
)
# These short runs carry over the intervals where the large front ties
# occlude the rim. They stop at the edge visible in the product photograph.
LACE_CROSSINGS = (
    ("Web · lange veter met knoop", "Webrand rechts · omslag bij de knoop",
     "719,425 728,421 739,425 740,434 731,443 721,447 714,442"),
    ("Webvoet · lange veter met knoop", "Webrand links · doorlopende veter",
     "425,421 441,425 451,443 456,468 448,480 437,470 432,447"),
    ("Webvoet · lange veter met knoop", "Webvoet · veter rechts",
     "677,571 686,577 682,588 672,598 666,603 661,595 669,582"),
)


def area(shape, points, width=None):
    scale = WIDTH/820
    polygon = np.rint(np.float32([point.split(",") for point in points.split()])*scale).astype(np.int32)
    result = np.zeros(shape,np.uint8)
    if width:
        cv.polylines(result,[polygon],False,1,round(width*scale))
    else:
        cv.fillPoly(result,[polygon],1)
    return result>0


def regions(rgb):
    r,g,b = rgb.astype(np.float32).transpose(2,0,1)
    shape = r.shape
    matte = rgb.min(axis=2)
    spread = rgb.max(axis=2)-matte
    white = (matte>=230)&(spread<=21)
    air = ~ndi.binary_fill_holes(~white)
    for outline in WEB_OPENINGS:
        air |= area(shape,outline)&white
    # Colour contamination at a contact edge is faded into the original alpha.
    alpha = np.where(air,(255-matte)*10,255).clip(0,255).astype(np.uint8)
    alpha[air&(matte>=253)] = 0

    web = area(shape,WEB_EDGE)
    liner = area(shape,WRIST_INSIDE)
    cuff = area(shape,WRIST_OUTER)&~liner
    heel = area(shape,"231,1005 262,1021 287,1028 322,1031 363,1031 405,1028 443,1024 "
                "474,1016 494,1008 494,1026 475,1039 439,1046 393,1049 337,1051 "
                "286,1045 251,1033 229,1018")
    cuff |= heel & (g-r>7)&(b-r>6)
    badge = area(shape,BADGE)&((r-b)>13)&((r-g)>-5)
    badge |= ndi.binary_fill_holes(badge)&area(shape,BADGE)
    panel = np.full(shape,BACK3,np.uint8)
    panel[area(shape,COLLAR)] = BACK1
    panel[area(shape,LOWER_PANEL)] = BACK2
    panel[area(shape,BELT_EDGE)] = BELT
    panel[web] = WEB
    panel[liner] = LINING
    panel[cuff] = BINDING
    panel[badge] = LOGO
    # Navy itself has a blue cast. Cyan cord separates from it in the
    # green-red channel, while thick connected interiors separate from thread.
    cyan = (g-r>14)&(b-r>15)&(g>52)&(alpha>0)
    seam = np.logical_or.reduce([area(shape,outline,width) for width,outline in THREAD_RUNS])
    ties = np.logical_or.reduce([area(shape,outline) for _,outline in CORDS])
    eligible = ~(liner|badge|cuff)
    broad = clean_lace_support(cyan & eligible & (~seam|ties),3.0)
    broad |= clean_lace_support(cyan & eligible & ties,1.9)
    distance = ndi.distance_transform_edt(~broad)
    shadows = np.logical_or.reduce([area(shape,outline) for outline in LACE_EDGES])
    broad |= shadows & eligible & (alpha>0) & (g-r>3) & (b-r>6) & (g>49) & (distance<9)
    distance = ndi.distance_transform_edt(~broad)
    laces = broad | (eligible&(g-r>8)&(b-r>10)&(g>43)&(distance<=1.85))
    # Inside the wrist rim only the large knot overlaps the rolled binding.
    knot = area(shape,CORDS[-1][1])
    laces |= clean_lace_support(cyan & cuff & knot,2.1)
    left_tail = area(shape,SIDE_TIES[0][1]) & (g-r>3)&(b-r>-4)&(g>44)&(alpha>0)
    dark_tie = area(shape,SIDE_TIES[1][1]) & (alpha>0) & (g<170) & eligible
    laces |= left_tail | dark_tie
    thread = cyan&seam&~laces&np.isin(panel,HIDE)
    owner = panel.copy()
    owner[laces] = LACE
    owner[thread] = THREAD
    owner[alpha==0] = 0
    return owner,alpha,panel


FREE_ENDS = (
    ("Web · lange veter met knoop", "744,472 777,477 816,488 820,528 789,527 760,517 744,508"),
    ("Webvoet · lange veter met knoop", "695,585 718,600 742,618 763,635 751,659 731,653 707,633 689,609"),
)

LACE_SEATS = (
    ("Webvoet · lange veter met knoop", "401,409 426,406 444,425 448,461 441,494 424,501 406,488 395,452"),
    ("Web · lange veter met knoop", "731,435 758,440 768,455 759,474 739,481 729,465"),
)


def register_laces(data,assets,rgb,owner,alpha,panel,*,view=VIEW,cords=(*CORDS,*SIDE_TIES),
                   free_ends,opening_guides=WEB_OPENINGS,web_edge=WEB_EDGE,collar=COLLAR,
                   seats,crossings=LACE_CROSSINGS):
    laces = owner==LACE
    named,rows = partition_cords(laces,[(name,area(laces.shape,outline)) for name,outline in cords])
    register_cord_contours(data,view,np.pad(named,PAD),rows)
    pieces = {name:piece for piece,name in rows}
    distance,indices = ndi.distance_transform_edt(named==0,return_indices=True)
    fibre = (alpha>0)&(alpha<254)&(distance<=2)
    named[fibre] = named[tuple(indices)][fibre]
    # Keep the optical edge attached to each loose end, including the pale
    # antialias pixels that lie just outside its colour-based contour.
    silhouette = ndi.distance_transform_edt(alpha>=128)
    for title,outline in free_ends:
        fringe = area(owner.shape,outline)&(alpha>0)&(distance<=4.2)&(silhouette<=4.2)
        named[fringe] = pieces[title]
    # The seat can only reveal leather on the side of the traced edge where
    # the underlying surface is visible. Genuine windows and free ends are air.
    skin = (~laces)&(alpha>=180)&np.isin(owner,[*HIDE,BINDING,LINING])
    hull = cv.morphologyEx(skin.astype(np.uint8),cv.MORPH_CLOSE,
                           cv.getStructuringElement(cv.MORPH_ELLIPSE,(29,29)))>0
    hull |= area(owner.shape,web_edge)&area(owner.shape,collar)
    for title,outline in seats:
        hull |= (named==pieces[title]) & area(owner.shape,outline)
    for outline in opening_guides:
        hull &= ~area(owner.shape,outline)
    for title,outline in free_ends:
        hull[(named==pieces[title]) & area(owner.shape,outline)] = False
    seat_role = np.where((named>0)&hull,panel,0).astype(np.uint8)
    seat_role[np.isin(seat_role,[LOGO,THREAD])] = 0
    light = lightness(rgb)
    face_baseline = float(np.median(light[laces&(alpha>225)]))
    face_light = np.rint(128+2.35*(light-face_baseline)).clip(20,239).astype(np.uint8)
    seat_tone = np.zeros_like(owner)
    backing_light = np.zeros((*owner.shape,3),np.uint8)
    for role in np.unique(seat_role):
        if not role:
            continue
        target = seat_role==role
        samples = skin&(owner==role)
        baseline = np.median(light[samples])
        estimate = local_average(samples.astype(np.float32),light,16)
        seat_tone[target] = np.rint(128+2.8*(estimate[target]-baseline)).clip(22,231)
        if role in HIDE:
            backing_light[target,0] = np.rint(160+2*(estimate[target]-baseline)).clip(1,255)
            backing_light[target,1] = 128
            backing_light[target,2] = round(baseline)
    strength = cv.GaussianBlur(laces.astype(np.float32),(3,3),.54)
    edge = np.dstack((np.where(laces,LACE,0),strength*255,np.where(laces,face_light,0))).astype(np.uint8)
    edge[~laces,1] = 0
    seat = np.dstack((named,seat_role,seat_tone))
    stack = np.zeros_like(seat)
    for front,rear,outline in crossings:
        above = (named==pieces[front]) & area(owner.shape,outline) & (alpha>0)
        visible = (named==pieces[rear]).astype(np.float32)
        tone = local_average(visible,face_light.astype(np.float32),12)
        stack[above,0] = pieces[rear]
        stack[above,1] = np.rint(tone[above]).clip(55,227)
    for suffix,array in (("lace-edge",edge),("lace-seat",seat),("lace-stack",stack)):
        Image.fromarray(np.pad(array,((PAD,PAD),(PAD,PAD),(0,0)))).save(assets/(view+"-"+suffix+".png"),optimize=True)
    packed = np.pad(backing_light,((PAD,PAD),(PAD,PAD),(0,0)))
    Image.fromarray(packed).save(assets/(view+"-seat-light.webp"),lossless=True,method=6)


def build(photo_dir,*,view=VIEW,photo=PHOTO,trace_regions=regions,lace_options=None):
    assets = STUDIO/"assets"
    original = ImageOps.exif_transpose(Image.open(photo_dir/photo)).convert("RGB")
    height = round(WIDTH*original.height/original.width)
    rgb = np.asarray(original.resize((WIDTH,height),Image.Resampling.LANCZOS))
    owner,alpha,ground = trace_regions(rgb)
    trace = STUDIO/"traces.json"
    data = json.loads(trace.read_text())
    save_view(data,assets,view,f"SE-FB-{view.split('-')[2]} · achterkant",photo,rgb,owner,alpha,PARTS,HIDE,ground)
    register_laces(data,assets,rgb,owner,alpha,ground,view=view,
                   **(lace_options if lace_options is not None else dict(free_ends=FREE_ENDS,seats=LACE_SEATS)))
    payload = json.dumps(data,separators=(",",":"))
    trace.write_text(payload+"\n")
    tracer = STUDIO/"tracer.html"
    tracer.write_text(re.sub(r"^const DATA = .+;$",lambda _:f"const DATA = {payload};",
                             tracer.read_text(),count=1,flags=re.M))


if __name__=="__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("photo_dir",type=Path)
    build(parser.parse_args().photo_dir)
