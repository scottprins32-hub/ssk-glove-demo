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
from zpro_leather_light import lightness, local_average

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
        "web": "686,38 727,35 778,54 820,80 864,121 907,173 946,232 976,306 986,374 977,422 955,444 930,455 897,473 868,478 849,467 822,488 793,480 761,472 739,463 704,448 671,425 643,400 616,366 590,330 575,295 565,265 570,236 583,206 604,176 631,153 648,139 668,123 683,108 678,84",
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
        "web": "712,40 751,48 791,60 832,79 873,111 913,155 947,205 975,268 984,310 992,350 984,384 963,403 932,428 898,453 870,472 840,494 817,509 798,518 765,525 739,521 711,509 686,489 665,473 640,444 614,412 597,380 587,342 576,304 570,269 573,234 583,195 600,159 625,131 647,106 675,81 698,59",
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
        # The pink leather itself is also coloured. Only narrow dark-blue
        # fibres with a cool red/blue ratio enter this stitch layer.
        stitch = (b-r > -7) & (b-g>8) & (g<136) & (chroma<48) & ~(lace|tail|heel_edge)
        web_return = mask(shape,"714,511 777,510 818,497 845,481 872,458 906,417 931,401 927,440 896,460 858,489 819,518 769,537 723,542")
        stitch &= ~web_return
        wrist |= heel_edge
    else:
        back2 = np.logical_or.reduce([mask(shape,path) for path in c["back2"]])
        owner[back2]=11
        # Protect silver and black embroidery, not the brown belt showing
        # just outside its irregular backing.
        logo &= (r-g<10) & (r-b<17)
        logo = ndi.binary_fill_holes(cv.morphologyEx(logo.astype(np.uint8),
            cv.MORPH_CLOSE,np.ones((3,3),np.uint8))>0)
        cool=(g-r>14) & (b-r>25) & (b>49)
        lace=clean_lace_support(cool & ~logo,2.1)
        stitch=cool & ~lace & (g>63) & ~liner
    owner[web]=2
    owner[belt]=22
    owner[wrist & ~liner]=4
    owner[liner]=5
    owner[welt & (g>108) & (chroma<40) & ~liner & ~wrist]=16
    owner[stitch & ~logo & ~liner & (owner!=16)]=6
    owner[cv.medianBlur(lace.astype(np.uint8),3)>0]=3
    owner[logo]=7
    owner[alpha<8]=0
    return owner, alpha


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


def save_view(data,assets,view,title,filename,rgb,ids,alpha,parts,leather):
    rgba=np.dstack((rgb,alpha))
    rgba[ids==0]=0
    ids=np.pad(ids,PAD)
    rgba=np.pad(rgba,((PAD,PAD),(PAD,PAD),(0,0)))
    light=lightness(rgba[:,:,:3])
    packed=np.zeros((*ids.shape,3),np.uint8)
    material=np.zeros_like(packed)
    material[:,:,0]=ids
    for role in parts:
        zone=ids==role
        opaque=zone & (rgba[:,:,3]>225)
        if not np.any(opaque):
            continue
        anchor=float(np.median(light[opaque]))
        relative=light[zone]-anchor
        material[zone,1]=np.rint(128+2.8*relative).clip(22,231)
        if role in leather:
            # The photo light stays in the leather. Keep local grain and
            # reflected creases attached to the measured surface, not the dye.
            base=local_average(opaque.astype(np.float32),light,6)
            packed[zone,0]=np.rint(160+2*(base[zone]-anchor)).clip(1,255)
            packed[zone,1]=np.rint(128+4.4*(light[zone]-base[zone])).clip(1,255)
            packed[zone,2]=round(anchor)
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


def generate(photo_dir, studio, only_palm=False):
    assets=studio/"assets"
    trace_file=studio/"traces.json"
    data=json.loads(trace_file.read_text())
    for model,filename in (() if only_palm else PHOTOS.items()):
        view=f"catcher-{model}-back"
        image=ImageOps.exif_transpose(Image.open(photo_dir/filename)).convert("RGB")
        height=round(WIDTH*image.height/image.width)
        rgb=np.array(image.resize((WIDTH,height),Image.Resampling.LANCZOS))
        ids,alpha=trace_materials(rgb,model)
        save_view(data,assets,view,f"SE-CM-{model} · achterkant",filename,rgb,ids,alpha,PARTS,LEATHER)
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
    parser.add_argument("--only-palm",action="store_true")
    args=parser.parse_args()
    generate(args.photo_dir,args.studio,args.only_palm)
