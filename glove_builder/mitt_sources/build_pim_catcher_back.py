"""Trace the supplied SE-CM catcher photographs and the ZPro back panels."""

import argparse
import json
import re
from pathlib import Path

import cv2 as cv
import numpy as np
from PIL import Image, ImageOps
from scipy import ndimage as ndi

from catcher_ii_thumb_photo import contours
from catcher_3300_cords import lower_contact, refine_lower_mount, register_cords as register_3300_cords
from catcher_3350_cords import register_cords
from zpro_leather_light import lightness, local_average
from zpro_wrist_strap import register_belt

STUDIO = Path(__file__).resolve().parents[1] / "customiser" / "mitt-studio"
WIDTH = 1200
PAD = 24
SCALE = WIDTH / 1000
PARTS = {
    2: ("web", "Webleer", "#614647"), 3: ("laces", "Veters", "#c29359"),
    4: ("binding", "Bies", "#a9a058"), 5: ("lining", "Voering", "#3f565e"),
    6: ("stitching", "Stiksel", "#5889bc"), 7: ("badge", "SSK-logo", "#777777"),
    10: ("back1", "Back 1", "#5296a0"), 11: ("back2", "Back 2", "#bf5975"),
    16: ("welting", "Welting", "#bcbab2"), 22: ("belt", "Belt · polsband", "#656996"),
}
RECESS = 25
BACK_PARTS = {**PARTS, RECESS: ("web_recess", "Diepte achter het web", "#383540")}
LEATHER = (2, 10, 11, 22)
PHOTOS = {"3300": "SE-CM-3300-PIN-COL.jpg", "3350": "SE-CM-3350-CHO-COL.jpg"}
PALM_PHOTO = "SE-CM-3300-PIN-COL Inside.jpg"
PALM_PARTS = {role:PARTS[role] for role in (2,3,4,6,7)}
PALM_PARTS.update({
    23: ("toe", "Toe", "#5394a3"),
    24: ("palm", "Palm", "#bd6682"),
})
CURVES = {
    "3300": {
        "web": "686,38 727,35 778,54 820,80 864,121 907,173 946,232 976,306 986,374 977,422 955,444 930,455 908,465 882,488 852,511 823,529 792,541 763,545 737,542 708,531 678,515 651,495 626,469 604,438 585,405 569,369 556,332 546,291 539,254 536,210 538,171 547,134 556,99 563,77 560,67 626,53",
        "belt": "221,642 271,655 327,660 386,654 438,643 486,633 527,625 544,633 553,649 558,668 564,690 567,717 561,748 547,774 520,807 489,830 453,846 423,856 384,861 340,858 308,850 284,837 268,819 252,797 240,779 235,754 230,718",
        "wristOuter": "199,696 190,668 190,637 197,608 212,584 231,566 255,553 283,546 316,541 364,536 415,533 468,532 512,531 539,538 556,552 569,574 575,594 573,613 562,632 544,647 523,658 488,668 443,678 398,684 351,687 300,684 254,677 226,670 234,704 242,730 227,743 210,725",
        "wristInner": "213,633 222,607 235,588 254,576 280,568 319,563 360,559 412,554 462,551 513,553 538,558 550,568 557,584 559,600 555,616 542,629 526,637 497,646 458,653 418,660 375,666 322,667 272,664 239,658 223,652",
        "logos": [
            "290,763 369,753 374,733 387,714 414,703 514,685 531,689 540,699 532,709 520,719 516,732 529,742 538,750 533,764 515,770 469,783 466,797 456,809 440,821 422,828 329,836 308,831 297,821 302,811 315,800 319,792 312,786 297,781",
            "614,691 620,675 631,661 647,649 668,640 686,636 699,638 707,646 708,658 701,673 688,687 671,699 658,705 641,709 628,708 620,702",
        ],
        "welts": [
            "248,164 233,191 217,220 203,253 193,289 184,329 175,370 168,403 164,446 162,490 164,529",
            "398,93 374,112 351,133 334,162 319,198 308,232 300,269 295,307 296,345 300,390 307,436 313,482 318,541",
        ],
        "laceSplits": ["679,97 690,106 699,116 695,130 682,128 675,120"],
    },
    "3350": {
        "web": "712,40 751,48 791,60 832,79 873,111 913,155 947,205 975,268 984,310 992,350 982,380 969,393 953,396 930,415 911,434 895,447 878,456 856,477 836,495 815,508 797,515 772,520 748,518 723,511 699,499 676,484 653,466 632,442 614,415 601,387 590,357 583,330 578,304 575,276 580,252 587,222 599,194 614,172 632,151 653,131 675,111 696,93 705,69",
        "belt": "197,644 237,661 281,672 334,680 375,685 423,684 463,677 500,667 530,654 541,671 548,697 548,728 544,757 534,785 516,813 495,844 477,860 450,878 415,890 365,897 316,900 258,893 224,880 202,862 191,840 183,815 180,787 183,743 185,700",
        "wristOuter": "172,724 162,689 163,643 167,603 173,576 188,557 209,545 240,538 272,535 316,536 365,536 424,536 478,540 519,547 544,558 560,574 571,594 578,614 572,636 559,654 538,669 507,679 468,689 427,694 379,701 330,702 283,700 237,692 201,682 199,720 205,746 192,760 180,747",
        "wristInner": "203,584 217,572 237,564 266,561 310,561 365,560 421,560 466,563 505,568 528,577 540,589 547,604 551,621 548,633 537,644 519,653 488,658 453,663 412,667 369,672 323,675 279,672 239,665 215,657 201,647 195,628 196,605",
        "back2": [
            "112,524 121,477 133,432 146,384 160,337 178,293 200,248 223,214 246,186 269,173 289,168 303,176 309,189 312,208 307,235 300,274 292,320 285,371 286,423 290,471 301,536 243,540 214,548 194,561 177,585 169,619 167,651 150,621 126,581",
            "303,536 291,478 287,433 287,393 289,350 294,305 304,255 321,209 344,169 369,132 396,107 416,103 436,107 448,115 452,130 447,150 431,184 416,221 410,264 401,309 398,344 391,389 388,444 384,490 384,534",
            "399,339 408,281 416,236 426,197 446,156 470,123 491,100 517,86 541,77 564,72 576,82 575,95 565,124 557,154 549,185 543,219 540,251 537,285 537,333 543,378 555,422 569,458 590,493 620,530 652,553 687,571 725,580 762,580 799,569 835,543 843,553 816,580 787,607 757,635 727,663 707,691 672,721 635,750 597,777 550,821 531,833 542,784 551,744 553,708 546,674 537,660 552,651 567,637 574,619 569,593 554,573 530,557 514,548 507,490 503,439 501,399 497,364 492,334 481,309 461,291 435,284 416,293 405,308",
        ],
        "logos": [
            "268,777 337,772 349,759 351,744 361,729 384,720 420,718 509,708 532,712 534,724 525,735 513,747 508,759 515,771 507,783 470,791 446,796 444,812 435,832 420,843 378,851 288,857 270,849 272,835 285,816 290,807 277,795",
            "624,705 632,688 650,671 670,657 688,650 703,650 715,657 718,670 711,687 691,704 668,720 649,729 634,730 623,723",
        ],
        "welts": [
            "268,177 244,199 219,226 194,269 174,313 156,362 142,413 134,462 125,513",
            "400,105 371,126 348,153 326,188 307,232 294,280 285,325 280,366 282,409 290,456 298,498 302,537",
            "564,83 555,118 545,156 540,195 537,237 535,277 542,324 551,372 566,414 587,457 614,497 645,526 681,548 715,558 752,558 787,549 818,533",
        ],
        "laceSplits": [],
    },
}


def points(spec):
    return np.rint(np.float32([p.split(",") for p in spec.split()])*SCALE).astype(np.int32)


def mask(shape, spec, width=None):
    patch = np.zeros(shape, np.uint8)
    if width:
        cv.polylines(patch, [points(spec)], False, 1, round(width*SCALE))
    else:
        cv.fillPoly(patch, [points(spec)], 1)
    return patch.astype(bool)


# Stitching on the 3300 is dark blue on both pink and cyan leather. These
# corridors follow the photographed rows and exclude the wrist and logo edges.
STITCH_RUNS_3300 = (
    (17, "253,167 275,168 292,181 296,206 294,238 292,278 289,322 288,371 290,418 296,472 301,524"),
    (16, "244,168 225,185 207,216 191,252 176,292 162,337 151,382 142,426 141,473 143,518"),
    (16, "399,100 378,111 353,133 334,162 319,197 307,232 300,268 294,308 296,345 302,391 309,436 318,491 322,542"),
    (15, "397,101 418,104 432,113 434,129 427,159 418,192 408,222 403,252 400,283 400,332 404,377"),
    (15, "407,321 416,269 430,221 442,178 457,143 478,115 502,98 527,91 546,90 555,101 549,125 539,152 532,184 528,217 528,255 531,297 539,341 551,386 566,423 585,458 608,486 635,510 664,529 697,544 728,551 761,552 792,546 823,534 853,516"),
    (15, "405,538 408,487 412,436 419,392 429,350 442,321 459,302 478,295 495,300 509,314 521,340 529,368 535,409 538,456 541,506 542,535"),
    (10, "246,555 279,550 321,543 367,538 415,535 462,530 510,530"),
    (10, "223,670 266,681 312,687 357,689 411,683 462,674 508,661 533,650"),
    (15, "544,648 554,672 558,703 557,733 546,765 523,791 495,816 463,833 420,848 376,855 336,852 308,845 283,830"),
    (15, "689,66 732,83 770,112 805,141 836,173 867,211 894,249 914,281 936,326 951,364"),
    (16, "720,153 755,176 789,202 819,230 845,257 875,292 899,327 920,368 922,382"),
    (18, "611,245 636,269 660,295 689,327 717,360 746,393 774,425 789,445"),
    (13, "594,164 579,209 572,255 577,297 591,340 613,384 636,418 673,457"),
)

# Only the sunk surfaces beside and between the crossbars. The white opening
# above them keeps the alpha from the cutout rather than taking this material.
WEB_RECESSES_3300 = (
    "642,178 654,164 673,143 687,127 694,133 685,150 670,165 656,183 648,197",
    "637,177 643,180 653,191 664,201 674,213 683,225 699,241 718,255 742,279 761,305 788,337 811,367 829,399 842,427 838,447 820,422 806,394 792,374 769,350 742,322 719,285 695,254 677,228 665,214 656,202 646,191 638,183",
)


# Double runs of cyan thread sit between the same-hued laces. Search their
# actual seam corridors before building the cord faces from the photo.
STITCH_RUNS_3350 = (
    (17, "603,150 588,175 577,203 568,233 565,265 568,292 575,321 589,356 610,392 637,424 662,455 689,482 716,505"),
    (18, "715,65 747,78 787,99 827,127 864,157 896,196 924,237 948,280 969,319 982,352 985,388"),
    (15, "751,127 782,148 815,171 850,200 877,229 901,259 925,290 947,324"),
    (16, "601,244 627,276 654,310 687,352 717,394 753,437 781,472"),
    (16, "730,205 764,228 797,254 825,282 850,314 867,346 884,381 888,394"),
    (12, "203,541 274,534 345,533 424,534 480,537 523,545 549,558"),
    (12, "209,670 252,686 313,697 371,700 433,695 488,686 532,669"),
    (12, "530,657 540,690 547,722 544,758 533,788 513,815 494,842 470,866 431,875 381,886 333,890 278,890 234,881 207,865"),
    (13, "375,539 383,478 388,428 391,389 398,345 413,310 434,288 454,286 475,295 490,315 499,340 504,389 507,442 511,491 516,546"),
    (13, "416,103 436,107 449,119 449,143 435,176 418,212 410,256 401,308 393,351"),
    (13, "496,96 528,81 554,75 569,78 573,92 563,120 552,160 543,206 537,253 538,301"),
    (14, "741,570 782,566 817,553 842,536 875,506 905,480 937,449"),
)
# Closed neighbourhoods around the two photographed cord rows and their ties.
# Keep the narrow thread isolated, with explicit exceptions where a lace
# crosses a seam. The color separation inside these footprints follows pixels.
CORD_CROSSINGS_3350 = (
    "614,90 625,86 648,99 661,92 654,85 661,76 681,72 705,78 727,84 741,98 739,108 721,130 709,143 723,149 747,161 778,176 812,194 829,204 865,211 879,219 884,232 881,251 885,270 898,291 925,340 951,388 979,423 999,444 992,455 974,448 954,429 931,398 908,354 887,312 858,272 836,256 822,237 811,224 780,215 732,189 693,172 669,157 646,143 623,130 612,119 607,105",
    "588,143 612,137 635,148 650,163 638,176 618,171 614,189 604,203 583,205 575,211 565,218 598,212 608,221 607,234 596,247 578,256 566,263 548,267 546,254 554,235 549,218 555,198 560,184 580,180 590,165 575,156",
    "555,301 577,299 593,286 609,284 620,302 617,321 597,333 578,340 558,340 552,331",
    "587,364 608,351 624,332 641,335 649,353 638,374 618,391 591,405 577,399 578,383",
    "619,432 649,419 674,408 690,411 701,424 693,441 664,454 632,455 618,446",
    "658,477 682,466 716,448 734,446 741,463 734,476 706,491 687,505 667,503 657,492",
    "712,524 742,512 758,490 787,483 800,469 814,451 858,416 900,386 928,376 944,381 956,394 957,416 942,440 925,451 908,465 889,477 867,502 845,531 813,546 778,551 742,548 713,538",
    "389,97 412,91 427,83 444,85 451,93 440,100 420,104 404,108 392,112 381,110",
    "919,194 932,199 944,218 952,235 958,255 969,276 977,299 987,319 997,341 997,354 986,360 979,354 975,338 968,325 960,311 958,299 950,289 945,272 937,259 932,247 926,236 927,224 917,230 909,223 911,210",
    "824,531 852,511 883,484 914,456 942,427 955,426 942,444 913,472 887,501 860,528 838,544",
    "131,585 145,594 153,621 156,655 160,681 170,698 189,714 210,708 226,713 232,728 217,748 203,760 208,778 225,795 229,811 212,818 194,812 180,797 165,777 155,750 149,728 133,717 122,691 132,663",
)
WEB_RECESSES_3350 = (
    "706,92 717,95 725,100 730,106 729,112 723,118 716,124 708,119 700,117 704,112 707,104 706,97",
    "711,251 719,253 727,262 736,273 745,285 752,294 760,302 759,308 751,312 746,303 740,293 732,282 725,273 717,263",
    "754,319 763,318 772,327 781,337 788,349 796,361 804,374 802,382 795,383 789,372 783,360 776,350 768,339 759,329",
    "800,393 808,389 816,397 824,409 831,421 838,433 844,443 844,450 839,453 831,446 827,436 822,426 815,413 807,403",
)


def catcher_3350_details(rgb, logo, liner):
    r,g,b=rgb.astype(np.float32).transpose(2,0,1)
    shape=r.shape
    cool=(g-r>14)&(b-r>25)&(b>49)
    thread_paths=np.logical_or.reduce([mask(shape,curve,width) for width,curve in STITCH_RUNS_3350])
    crossings=np.logical_or.reduce([mask(shape,curve) for curve in CORD_CROSSINGS_3350])
    upper=mask(shape,WEB_RECESSES_3350[0])
    slots=np.logical_or.reduce([mask(shape,curve) for curve in WEB_RECESSES_3350[1:]])
    # Narrow slots sit behind raised leather. Keep their full silhouette and
    # preserve the overlaid cord eyes using their cyan cross-sections.
    candidate=cool&~(logo|liner|upper)
    broad=clean_lace_support(candidate & (~thread_paths|crossings),3.35)
    face=clean_lace_support(candidate & crossings,2.1)
    broad |= face
    cord_distance=ndi.distance_transform_edt(~broad)
    lace=broad | (candidate & (cord_distance<2.1))
    web_recess=upper | (slots & ~lace)
    thread=cool & ~(lace|liner|web_recess) & (g>59) & (thread_paths | (cord_distance>5))
    return lace,thread,web_recess

def trace_materials(rgb, model):
    r, g, b = rgb.astype(np.float32).transpose(2, 0, 1)
    shape = r.shape
    c = CURVES[model]
    web = mask(shape, c["web"])
    belt = mask(shape, c["belt"])
    wrist = mask(shape, c["wristOuter"])
    liner = mask(shape, c["wristInner"])
    logo = np.logical_or.reduce([mask(shape, path) for path in c["logos"]])
    welt = np.logical_or.reduce([mask(shape, path, 12) for path in c["welts"]])
    chroma = rgb.max(axis=2)-rgb.min(axis=2)
    white = rgb.min(axis=2)
    # The original mattes are white. Flood-fill only the outside and explicit
    # seen-through gaps, preserving the silver reflections on the SSK badges.
    background = (white >= 237) & (chroma <= 18)
    outside = ~ndi.binary_fill_holes(~background)
    for path in c["laceSplits"]:
        outside |= mask(shape, path) & background & ~logo
    alpha = np.where(outside, np.clip((255-white)/18,0,1)*255,255).astype(np.uint8)
    alpha[white>=253] = np.where(outside[white>=253],0,255)
    owner = np.full(shape,10,np.uint8)
    if model=="3300":
        pink = (r-g>27) & (r-b>11)
        dark_pink = (r-g>14) & (r-b>3)
        owner[pink | (dark_pink & (ndi.distance_transform_edt(~pink)<2))]=11
        tail = mask(shape,"5,712 36,684 64,650 92,612 114,573 126,544 152,536 161,567 141,584 122,620 95,654 76,677 49,698 22,719 4,733")
        lower_ties = mask(shape,"185,713 215,719 235,730 254,715 271,725 278,748 275,762 285,784 272,807 242,811 222,799 201,774 190,748")
        heel_edge = mask(shape,"263,821 284,838 308,850 342,858 382,861 421,856 457,846 494,828 516,815 522,847 473,871 425,886 356,886 316,876 281,861")
        logo &= (b-r<26) & (r-g<28)
        # Grey straps are chromatically separate from both leathers. A hue
        # margin adds their dark cut ends without borrowing the stitched hide.
        neutral = (chroma<28) & (g>42) & (np.abs(r-g)<16) & (g>=b)
        lace = clean_lace_support(neutral & ~(wrist|belt|liner|welt|logo|tail|heel_edge), 2.2)
        lace |= clean_lace_support(neutral & lower_ties & ~logo,1.9)
        # Feather one pixel of actual grey edge, without extending lace dye
        # into the darker cyan panel below the web.
        close_neutral = (chroma<25) & (g>37) & (np.abs(r-g)<16) & (g-b>-3)
        lace |= close_neutral & ~(wrist|liner|welt|logo|heel_edge) & (ndi.distance_transform_edt(~lace)<1.6)
        lace |= tail & (b-r>8) & (g-r>5)
        # The lower knots lie over cyan leather whose dark cut edge is close
        # to grey in hue. Limit these additions to the photographed wraps.
        web_wraps = [
            "688,467 705,464 727,452 736,456 738,469 719,483 702,490 691,489",
            "721,478 737,470 751,473 767,476 785,474 780,484 760,495 743,495 729,489",
            "737,501 759,495 775,480 795,470 810,465 806,483 797,496 778,505 755,508 732,506",
            "791,503 810,486 819,468 818,448 830,438 843,430 854,439 853,454 846,472 835,485 810,500 787,511",
            "867,467 875,447 875,431 883,402 895,386 903,399 900,421 893,441 880,463 862,476",
        ]
        wrap_support=np.logical_or.reduce([mask(shape,curve) for curve in web_wraps])
        lace |= wrap_support & (chroma<39) & (r-g<17) & (g-b>-4)
        lace = refine_lower_mount(lace,rgb)
        paths=np.logical_or.reduce([mask(shape,curve,width) for width,curve in STITCH_RUNS_3300])
        slots=np.logical_or.reduce([mask(shape,curve) for curve in WEB_RECESSES_3300])
        # A dark slot is visible between the pink and blue crossbars.
        # The grey cord stays in front.
        recess=slots & ((g<85) | ((g<112) & (r<107))) & ~lace
        recess=cv.morphologyEx(recess.astype(np.uint8),cv.MORPH_CLOSE,np.ones((5,5),np.uint8))>0
        recess=ndi.binary_fill_holes(recess) & slots & ~lace
        sewn_pink=(b-r>-16)&(b-g>12)&(r-g<42)
        sewn_blue=(g-r>12)&(b-r>27)&(b-g>0)
        ink=(cv.GaussianBlur(g,(0,0),2)-g>6)&(g>47)&(g<137)
        stitch=paths & ink & (sewn_pink|sewn_blue) & ~(lace|tail|heel_edge|recess|wrist)
        wrist |= heel_edge
    else:
        back2 = np.logical_or.reduce([mask(shape,path) for path in c["back2"]])
        owner[back2]=11
        # Protect silver and black embroidery, not the brown belt showing
        # just outside its irregular backing.
        logo &= (r-g<10) & (r-b<17)
        logo = ndi.binary_fill_holes(cv.morphologyEx(logo.astype(np.uint8),
            cv.MORPH_CLOSE,np.ones((3,3),np.uint8))>0)
        lace,stitch,recess=catcher_3350_details(rgb,logo,liner)
    owner[web]=2
    owner[belt]=22
    owner[wrist & ~liner]=4
    owner[liner]=5
    owner[welt & (g>108) & (chroma<40) & ~liner & ~wrist]=16
    stitch_base=owner.copy()
    owner[stitch & ~logo & ~liner & (owner!=16)]=6
    owner[cv.medianBlur(lace.astype(np.uint8),3)>0]=3
    if model=="3300":
        recess &= owner==2
    owner[recess]=RECESS
    if model=="3350":
        isolated,components=ndi.label(alpha>=8,structure=np.ones((3,3),bool))
        sizes=np.bincount(isolated.ravel(),minlength=components+1)
        alpha[(isolated!=0) & (sizes[isolated]<=20)]=0
    owner[logo]=7
    owner[alpha<8]=0
    return owner, alpha, stitch_base


def clean_lace_support(candidate, thickness):
    wide = ndi.distance_transform_edt(candidate)>thickness*SCALE
    # A thin stitched fibre cannot diffuse into a neighbouring leather panel.
    # Reconnect only the narrow margins belonging to the thick cord face.
    thick_faces = ndi.binary_propagation(wide, mask=candidate)
    return thick_faces & (ndi.distance_transform_edt(~wide)<11*SCALE)


def trace_palm(rgb):
    r,g,b=rgb.astype(np.float32).transpose(2,0,1)
    shape=r.shape
    chill=(g-r>7)&(b-r>10)
    pink=(r-g>30)&(r-b>12)
    chroma=rgb.max(axis=2)-rgb.min(axis=2)
    grey=(np.abs(r-g)<18)&(g-b>-4)&(chroma<34)
    web_search=mask(shape,"72,94 141,70 497,5 535,9 548,86 513,101 500,130 495,176 489,214 492,250 431,263 379,283 331,291 283,306 239,324 217,297 207,245 189,194 177,161 153,135 104,137")
    toe_search=mask(shape,"0,108 104,110 166,114 174,150 165,199 163,247 164,294 174,349 183,401 197,453 217,512 241,573 264,625 294,680 330,737 371,791 413,833 444,857 461,888 408,918 187,823 34,594 0,305")
    rim_search=mask(shape,"877,196 922,206 977,265 999,435 975,582 918,722 829,825 749,890 694,851 719,816 756,770 797,723 833,677 865,625 891,567 906,505 914,452 913,399 907,344 901,291 891,243")
    owner=np.full(shape,24,np.uint8)
    for zone,region in [(2,web_search),(23,toe_search),(4,rim_search)]:
        inside=region&chill
        nearby=ndi.distance_transform_edt(~inside)<3*SCALE
        owner[region & (inside|(nearby & ~pink))]=zone
    # The folded face remains the Toe in the grey contact shadows between
    # each wrap. Dye follows that leather, even where cyan is invisible.
    owner[toe_search & ~pink & ~web_search]=23

    mid_laces=[
        "228,305 239,300 247,317 250,327 263,337 273,337 272,351 265,361 257,358 253,346 245,336 237,329",
        "548,223 589,227 606,238 601,253 563,248 543,235",
        "625,246 659,247 688,265 697,285 674,292 643,270",
        "710,300 732,303 753,325 755,347 735,351 715,329",
        "764,320 779,284 800,249 823,247 828,268 809,309 790,331",
        "742,478 744,407 755,392 770,405 765,435 762,468 750,482",
        "641,609 652,583 679,555 692,555 703,565 691,588 672,608 650,622",
        "448,698 461,688 479,710 494,742 506,783 518,815 491,826 476,786",
        "510,680 529,666 548,692 556,726 562,753 573,791 555,806 538,787",
        "588,668 603,651 619,678 622,712 638,750 647,785 626,798 615,776",
    ]
    crown_and_edge="27,218 52,153 104,107 167,76 245,52 330,37 425,22 489,22 539,54 608,68 693,85 761,119 832,159 895,216 948,286 968,369 976,447 966,526 940,611 903,676 857,733 802,791 728,830 662,856 595,876 525,895 473,904 414,887 354,859 291,828 228,774 178,720 131,657 100,592 77,524 63,448 50,372 43,295 36,244"
    perimeter=mask(shape,crown_and_edge,60)
    toe_wraps=mask(shape,"42,153 49,236 65,323 77,399 93,474 116,548 143,619 176,680 215,735 254,779",88)
    web_joins=mask(shape,"501,111 493,140 494,176 489,209 501,249 508,278 511,317",40)
    web_joins |= mask(shape,"230,297 244,320 257,344 269,361",25)
    palm_fibre=grey & (g>36)
    cord=clean_lace_support(palm_fibre & (perimeter|toe_wraps|web_joins) & ~pink,2.1)
    crown_tips=mask(shape,"134,110 180,100 237,90 277,80 322,71 376,60 426,59 478,57",31)
    folded_cord=(r-g<48)&(r>=g-6)&(g-b>-17)&(g>21)
    cord |= crown_tips & folded_cord & (ndi.distance_transform_edt(~cord)<16*SCALE)
    # Each of these slots exposes a single continuous folded strap. The cut
    # edge takes on some pink bounce in the original, so a global grey
    # threshold drops valid material here. Keep the connected face.
    inner_ties=np.zeros(shape,bool)
    for piece in mid_laces:
        support=mask(shape,piece)
        candidate=support & (r-g<43) & (r-b<55)
        count,regions,stats,_=cv.connectedComponentsWithStats(candidate.astype(np.uint8))
        if count>1:
            face=regions==(1+np.argmax(stats[1:,cv.CC_STAT_AREA]))
            face=cv.morphologyEx(face.astype(np.uint8),cv.MORPH_CLOSE,np.ones((3,3),np.uint8))
            inner_ties |= ndi.binary_fill_holes(face)
    cord |= inner_ties
    # Pale cut edges on the heel ties follow the same pieces, while the
    # shadow between the ties remains part of the palm leather.
    close_edge=(chroma<39)&(np.abs(r-g)<20)&(g-b>-6)&~pink
    cord |= close_edge & (ndi.distance_transform_edt(~cord)<1.9)
    toe_wordmark=mask(shape,"111,433 139,420 171,430 197,471 207,516 221,566 251,625 242,650 216,651 196,620 182,575 163,527 149,507 126,491")
    badge=toe_wordmark & (r-g>-9)&(b-r<17) & (g>66)
    badge=ndi.binary_fill_holes(cv.morphologyEx(badge.astype(np.uint8),
        cv.MORPH_CLOSE,np.ones((3,3),np.uint8))>0)

    seam_paths=[
        "185,128 230,121 294,112 351,101 423,89 486,80",
        "219,179 270,170 328,159 392,148 467,137",
        "240,242 299,230 362,215 423,207 483,199",
        "253,350 296,340 342,327 385,316 431,306 471,297",
        "253,401 284,421 325,425 363,425 402,416 444,406 486,385 518,361 537,334 541,309 529,278",
    ]
    stitch_search=np.logical_or.reduce([mask(shape,path,15) for path in seam_paths])
    luminance=.25*r+.55*g+.20*b
    relief=cv.GaussianBlur(luminance,(0,0),3)-luminance
    seam=stitch_search & (relief>5) & (b-g>1) & ~cord & ~badge
    owner[cv.medianBlur(cord.astype(np.uint8),3)>0]=3
    owner[seam]=6
    owner[badge]=7

    white=rgb.min(axis=2)
    background=(white>=237)&(chroma<=18)
    outside=~ndi.binary_fill_holes(~background)
    # This slit is visible in both the full photograph and the close-up.
    # Closed shadows elsewhere do not get punched through the photo.
    through=mask(shape,"235,303 269,290 316,280 361,267 414,256 443,252 445,268 414,275 365,284 321,295 274,306 237,323")
    alpha=np.where(outside,np.clip((255-white)/18,0,1)*255,255).astype(np.uint8)
    alpha[white>=253]=np.where(outside[white>=253],0,255)
    through_white=through & (white>=196) & (chroma<32)
    alpha[through_white]=np.clip((228-white[through_white].astype(float))/32,0,1)*255
    row,col=np.where(through_white & (alpha<128))
    if len(col):
        upper=np.full(shape[1],shape[0])
        np.minimum.at(upper,col,row)
        seeded=np.flatnonzero(upper<shape[0])
        edge=np.interp(np.arange(shape[1]),seeded,upper[seeded])
        y=np.arange(shape[0])[:,None]
        web_lip=(y>=edge[None,:]-16*SCALE)&(y<=edge[None,:]+.6*SCALE)
        x=np.arange(shape[1])[None,:]
        measured_span=(x>=seeded[0]-2*SCALE)&(x<=seeded[-1]+2*SCALE)
        owner[measured_span & web_lip & ~pink & np.isin(owner,[23,24])]=2
    count, islands, stats, _=cv.connectedComponentsWithStats((alpha>=8).astype(np.uint8))
    if count>2:
        # The photo contains a few isolated near-white JPEG specks outside
        # the glove. All photographed ties attach to the same silhouette.
        alpha[islands!=(1+np.argmax(stats[1:,cv.CC_STAT_AREA]))]=0
    owner[alpha<8]=0
    return owner,alpha


def add_first_base_parts(data, assets):
    # Follow the seams of the ZPro photo corresponding to the three coloured
    # panels in the supplied first-base drawing. Coordinates are native pixels.
    view="first-base-back"
    original=np.array(Image.open(assets/(view+"-id.png")).convert("RGB"))
    overlay=np.zeros(original.shape[:2],np.uint8)
    paths={
        10:"440,227 414,232 382,242 350,254 327,271 312,293 302,322 298,356 297,399 301,447 310,492 327,528 350,561 377,590 407,616 442,636 484,650 521,661 553,667 590,665 618,656 645,636 667,609 688,574 707,539 733,478 754,433 778,372 789,305 778,287 758,274 731,239 703,214 668,180 635,156 604,141 574,135 535,129 486,127 458,129 445,164",
        11:"484,649 520,658 558,666 591,665 619,655 647,633 665,613 660,639 644,668 623,700 603,726 580,752 556,791 535,822 529,806 534,780 531,763 515,755 504,751 493,736 486,724 470,714 451,704",
        12:"87,96 430,40 800,40 805,335 747,330 697,185 452,160 438,222 403,229 369,240 337,254 316,273 303,303 295,339 294,385 296,429 302,472 315,507 334,543 358,572 383,598 418,626 457,647 483,652 449,702 414,696 374,695 334,699 295,707 254,720 222,733 206,752 188,757 169,733 152,710 132,677 115,640 101,606 92,548 82,505 73,457 79,398",
    }
    skin=np.isin(original[:,:,0],(1,8))
    for role in (12,10,11):
        zone=np.zeros_like(overlay)
        vertices=np.int32([p.split(",") for p in paths[role].split()])
        cv.fillPoly(zone,[vertices],1)
        overlay[skin & (zone>0)]=role
    marked=overlay>0
    original[marked,0]=overlay[marked]
    original[marked,1]=0
    path=f"{view}-parts.png"
    Image.fromarray(original).save(assets/path,optimize=True)
    metadata=data["views"][view]
    metadata["idmap"]=f"assets/{path}"
    names={f"back{i}" for i in range(1,4)}
    metadata["legend"]=[x for x in metadata["legend"] if x["id"] not in names]
    data["shapes"]=[s for s in data["shapes"] if not (s["view"]==view and s["cat"] in names)]
    for role,title,colour in [(10,"Back 1","#868783"),(11,"Back 2","#ad342d"),(12,"Back 3","#2968a9")]:
        name=f"back{role-9}"
        metadata["legend"].append(dict(id=name,field=name,label=title,hex=colour,index=role))
        for n,vertices in enumerate(contours(overlay==role,8,.55),1):
            data["shapes"].append(dict(view=view,cat=name,name=f"{title} · {n}",pts=vertices))
    register_belt(assets,data,"back")


def save_view(data,assets,view,title,filename,rgb,ids,alpha,parts,leather,stitch_base=None):
    rgba=np.dstack((rgb,alpha))
    rgba[ids==0]=0
    ids=np.pad(ids,PAD)
    rgba=np.pad(rgba,((PAD,PAD),(PAD,PAD),(0,0)))
    light=lightness(rgba[:,:,:3])
    packed=np.zeros((*ids.shape,3),np.uint8)
    material=np.zeros_like(packed)
    material[:,:,0]=ids
    thread_pixels=ids==6
    thread_plate=np.zeros_like(packed) if stitch_base is not None else None
    if thread_plate is not None:
        stitch_base=np.pad(stitch_base,PAD)
        r,g,b=rgba[:,:,:3].astype(np.float32).transpose(2,0,1)
        if view=="catcher-3300-back":
            strength=((cv.GaussianBlur(g,(0,0),2)-g-5)/21).clip(0,1)
        else:
            strength=np.minimum((g-r-11)/30,(b-r-18)/42).clip(0,1)
        thread_plate[thread_pixels,0]=stitch_base[thread_pixels]
        thread_plate[thread_pixels,2]=np.rint(255*(.28+.62*strength[thread_pixels]))
    for role in parts:
        zone=ids==role
        opaque=zone & (rgba[:,:,3]>225)
        if not np.any(opaque):
            continue
        anchor=float(np.median(light[opaque]))
        relative=light[zone]-anchor
        material[zone,1]=np.rint(128+2.8*relative).clip(22,231)
        beneath=thread_pixels & (stitch_base==role) if thread_plate is not None else None
        has_thread=beneath is not None and np.any(beneath)
        if role in leather or has_thread:
            base=local_average(opaque.astype(np.float32),light,6)
        if role in leather:
            # Keep photographed grain and creases independent of the dye.
            packed[zone,0]=np.rint(160+2*(base[zone]-anchor)).clip(1,255)
            packed[zone,1]=np.rint(128+4.4*(light[zone]-base[zone])).clip(1,255)
            packed[zone,2]=round(anchor)
        if has_thread:
            thread_plate[beneath,1]=np.rint(128+2.8*(base[beneath]-anchor)).clip(22,231)
            if role in leather:
                packed[beneath,0]=np.rint(160+2*(base[beneath]-anchor)).clip(1,255)
                packed[beneath,1]=128
                packed[beneath,2]=round(anchor)
    if thread_plate is not None:
        Image.fromarray(thread_plate).save(assets/(view+"-thread.png"),optimize=True)
    if view=="catcher-3300-back":
        contact=np.pad(lower_contact(ids[PAD:-PAD,PAD:-PAD]==3,rgb),PAD)
        edge=(contact>0)&np.isin(ids,LEATHER)
        packed[edge,0]=np.rint(packed[edge,0]-85*contact[edge]).clip(1,255)
    outer=rgba[:,:,3]>=128
    opening=ndi.binary_fill_holes(outer)&~outer
    material[opening,2]=255
    Image.fromarray(rgba).save(assets/(view+".webp"),lossless=True,method=6)
    Image.fromarray(material).save(assets/(view+"-id.png"),optimize=True)
    Image.fromarray(packed).save(assets/(view+"-leather-light.webp"),lossless=True,method=6)
    data["views"][view]=dict(
        label=title,w=ids.shape[1],h=ids.shape[0],
        legend=[dict(id=cat,field=cat,label=title,hex=colour,index=role)
                for role,(cat,title,colour) in parts.items() if np.any(ids==role)],
        render=f"assets/{view}.webp", photo=f"assets/{view}.webp",
        idmap=f"assets/{view}-id.png", source=filename,
    )
    data["shapes"]=[s for s in data["shapes"] if s["view"]!=view]
    def append(category,title,region,minimum,tolerance=.55):
        for n,vertices in enumerate(contours(region,minimum,tolerance),1):
            data["shapes"].append(dict(view=view,cat=category,name=f"{title} {n}",pts=vertices))
    append("outline","Buitencontour",outer,60)
    append("opening","Opening",opening,5)
    for role,(category,title,_) in parts.items():
        append(category,title,ids==role,2 if role==6 else 8,.28 if role==6 else .55)


def generate(photo_dir, studio, only_palm=False, only_3350=False, only_3300=False):
    assets=studio/"assets"
    trace_file=studio/"traces.json"
    data=json.loads(trace_file.read_text())
    backs=() if only_palm else PHOTOS.items()
    for model,filename in backs:
        if (only_3350 and model!="3350") or (only_3300 and model!="3300"):
            continue
        view=f"catcher-{model}-back"
        image=ImageOps.exif_transpose(Image.open(photo_dir/filename)).convert("RGB")
        height=round(WIDTH*image.height/image.width)
        rgb=np.array(image.resize((WIDTH,height),Image.Resampling.LANCZOS))
        ids,alpha,stitch_base=trace_materials(rgb,model)
        save_view(data,assets,view,f"SE-CM-{model} · achterkant",filename,rgb,ids,alpha,BACK_PARTS,LEATHER,stitch_base)
        if model=="3350":
            register_cords(assets,data,stitch_base)
        else:
            register_3300_cords(assets,data,stitch_base)
    if not (only_3350 or only_3300):
        photo=ImageOps.exif_transpose(Image.open(photo_dir/PALM_PHOTO)).convert("RGB")
        height=round(WIDTH*photo.height/photo.width)
        rgb=np.array(photo.resize((WIDTH,height),Image.Resampling.LANCZOS))
        ids,alpha=trace_palm(rgb)
        save_view(data,assets,"catcher-3300-palm","SE-CM-3300 · palm",PALM_PHOTO,rgb,ids,alpha,PALM_PARTS,(2,4,23,24))
        data["start"]="catcher-3300-palm"
        if not only_palm:
            add_first_base_parts(data,assets)
    serialized=json.dumps(data,separators=(",",":"))
    trace_file.write_text(serialized+"\n")
    tracer=studio/"tracer.html"
    tracer.write_text(re.sub(r"^const DATA = .+;$",lambda _:f"const DATA = {serialized};",
                             tracer.read_text(),count=1,flags=re.M))


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("photo_dir",type=Path)
    parser.add_argument("--studio",type=Path,default=STUDIO)
    selection=parser.add_mutually_exclusive_group()
    selection.add_argument("--only-palm",action="store_true")
    selection.add_argument("--only-3350",action="store_true")
    selection.add_argument("--only-3300",action="store_true")
    args=parser.parse_args()
    generate(args.photo_dir,args.studio,args.only_palm,args.only_3350,args.only_3300)
