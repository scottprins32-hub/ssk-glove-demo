"""Photograph-space guides for the visible laces and rolled binding, in source pixels."""
import cv2 as cv
import numpy as np
from scipy.interpolate import RBFInterpolator

def guides(paths):
    mask=np.zeros((700,700),np.uint8)
    for width,rows in paths:
        for path in rows.split(';'):
            pts=np.array([p.split(',') for p in path.split()],dtype=np.int32)
            cv.polylines(mask,[pts],False,1,width)
    return mask.astype(bool)

# Each path stops where the tie passes under the roll or into a photographed hole.
standard_outer=[
 (21,'95,151 106,137 116,148;120,123 131,129 136,143;149,112 158,128;171,100 177,115;194,85 199,101;219,72 218,88;245,60 242,77;271,51 268,68;293,49 295,66;327,52 337,75;353,49 360,63 368,72;383,49 385,62 397,77;420,54 416,69 424,89;454,68 449,81 457,101;487,91 481,105 484,128;529,119 523,139 524,157;567,157 558,181 555,200;603,207 586,238 582,251;624,267 617,281 602,304;637,310 630,329 611,351;651,367 642,382 617,395;653,418 640,429 612,442;646,468 629,478 604,480;640,505 626,516 603,522;621,545 605,551 590,545;597,574 588,570 578,560;579,588 570,581 566,570;553,618 545,604 543,592;529,646 521,634 520,617;477,651 484,635;435,655 443,642 448,632;393,649 404,634;350,640 363,626;302,624 315,617 328,612;276,597 292,596 301,589;253,563 267,563 283,554;232,528 253,526 268,516;217,495 230,498 248,486;205,459 217,463 236,454;185,421 199,426 218,418;168,388 184,393 199,384;103,286 126,284 148,287;83,233 99,228 115,229 126,237;82,186 94,181 109,185 116,195'),
 (16,'41,154 51,177 58,213 63,265;108,181 110,167 103,158 86,166 78,183;53,278 78,273 87,264;57,266 90,288 133,317 175,337 212,354;139,479 167,498 194,513 221,525;169,543 194,558 220,574 248,586;645,316 662,325'),
]
standard_pocket=[
 (17,'390,129 403,134 415,136;388,164 404,174 414,179;451,150 464,162 477,168;436,176 444,189 457,199;482,205 488,222 500,235;515,206 524,224 534,238;517,271 524,284 535,299;562,294 562,315 570,336;538,312 539,347;516,393 513,424;571,386 564,408 563,422;502,475 502,494 505,504;507,512 513,539;522,550 531,572 539,583;495,575 505,595 516,609;461,550 479,559 493,568;426,537 449,544 457,548;429,591 443,596 457,598;359,565 381,571;355,511 372,516 385,522;339,536 332,553 325,567;307,514 306,533;297,473 311,486 319,490;357,278 379,285;334,300 361,305;317,346 334,333;284,331 284,353 283,358;252,349 249,370;382,245 391,247;380,211 393,210;370,184 386,185;354,156 373,163;345,137 358,143'),
]
cross_wraps=[
 (18,'105,172 123,171 137,184;101,225 116,219 141,225;112,279 140,276 163,275;145,328 166,329 190,321;175,373 194,377 214,370;188,407 207,416 232,406;208,447 227,452 248,444;222,479 239,488 266,478;241,523 258,527 282,518;260,553 275,561 301,552;279,595 294,600 318,593;295,626 315,630 338,625;347,659 365,653 380,638;400,673 414,658 425,644;450,676 461,661 471,645;491,671 505,657 514,640;561,652 550,626 547,613;589,619 576,611 567,587;617,582 599,568 589,551;643,506 626,518 610,516;655,470 637,479 621,478;663,419 647,430 632,434;662,372 649,381 635,387;653,324 644,337 628,345;644,263 627,285 620,302;618,225 605,246 596,261;585,179 573,194 564,211;550,137 540,151 536,170;513,110 504,125 503,143;477,83 470,99 473,122;438,66 431,83 432,100;406,53 399,67 402,83;380,48 374,58 378,77;350,45 345,55 345,74;329,53 326,67 333,80'),
]

def photographed_cords(rgb,paths):
    # The guide locates the cord. Colour and contrast determine its real width.
    cv.setRNGSeed(535)
    found=np.zeros(rgb.shape[:2],bool)
    for width,rows in paths:
        for path in rows.split(';'):
            pts=np.array([p.split(',') for p in path.split()],dtype=np.int32)
            x,y,w,h=cv.boundingRect(pts)
            m=width+7
            x0=max(0,x-m);y0=max(0,y-m)
            tile=rgb[y0:min(rgb.shape[0],y+h+m),x0:min(rgb.shape[1],x+w+m)]
            pts=pts-[x0,y0]
            markers=np.full(tile.shape[:2],cv.GC_BGD,np.uint8)
            cv.polylines(markers,[pts],False,cv.GC_PR_BGD,width+13)
            cv.polylines(markers,[pts],False,cv.GC_PR_FGD,width-5)
            rr,gg,bb=tile.astype(float).transpose(2,0,1)
            lum=.27*rr+.55*gg+.18*bb
            centre=np.zeros_like(markers);cv.polylines(centre,[pts],False,1,6)
            eligible=(centre>0)&(lum<218)&(bb>rr*.88)&(rr-gg<22)
            if eligible.sum()<3: continue
            marks=eligible&(lum<np.percentile(lum[eligible],80))
            markers[marks]=cv.GC_FGD
            cv.grabCut(tile.copy(),markers,None,np.zeros((1,65)),np.zeros((1,65)),3,cv.GC_INIT_WITH_MASK)
            fg=(markers==cv.GC_FGD)|(markers==cv.GC_PR_FGD)
            n,labels=cv.connectedComponents(fg.astype('uint8'),8)
            touching=np.unique(labels[marks]);touching=touching[touching!=0]
            found[y0:y0+tile.shape[0],x0:x0+tile.shape[1]]|=np.isin(labels,touching)
    return found

def standard_palm(rgb,ids,crown,rail,poly,line):
    r,g,b=rgb.astype(float).transpose(2,0,1)
    lum=.27*r+.55*g+.18*b
    y,x=np.indices(ids.shape)
    # Restore a continuous field underneath the gray wraps and embossed palm mark.
    ids[:]=1
    yellow=(r-b>19)&(g-b>16)&(g>=r*.73)
    orange=(r>g*1.23)&(g>b*1.11)&(r-b>40)
    def dyed(shape,sample):
        core=(shape&sample).astype('uint8')
        return cv.morphologyEx(core,cv.MORPH_CLOSE,cv.getStructuringElement(cv.MORPH_ELLIPSE,(7,7))).astype(bool)
    crown=dyed(crown,yellow);rail=dyed(rail,orange)
    ids[crown]=2;ids[rail]=9
    thumb=poly('114,271 149,330 180,393 205,451 233,504 263,567 296,619 291,654 268,608 221,546 195,485 166,415 140,343')
    ids[thumb]=11
    rim=guides([(36,'83,183 91,230 122,285 160,346 184,403 215,469 248,529 284,601 301,619 357,642 417,652 471,651 514,640 550,613 583,570 614,530 638,471 640,424 642,378 629,313 610,258 587,210 557,159 525,123 481,92 449,70 412,57 371,52 339,51')])
    gold=(r-b>12)&(g-b>8)
    ids[rim&gold&~crown&~rail]=4
    ids[poly('162,549 223,518 245,538 220,609 238,699 139,699')&~gold]=14
    ids[poly('610,537 699,526 699,646 640,648 618,602')&~gold]=15
    # Grey leather is neutral/blue even on the sunlit edges. Constrain this
    # classification to the photographed wraps so embossing cannot become lace.
    pale=(b>r*.905)&(b>g*.88)&(r-g<17)
    outer=guides(standard_outer)
    central=photographed_cords(rgb,standard_pocket)
    cords=central|(outer&pale)
    loose=poly('72,184 100,156 144,155 204,301 219,346 194,329 154,259 107,199')
    neutral_wrap=photographed_cords(rgb,[(13,'86,177 97,168 110,174;84,185 97,181 109,186;98,156 110,162 114,180')])
    cords[loose&~central]=neutral_wrap[loose&~central]
    ids[cords]=3
    # Small orange wedge runs out to the end of the lower web seam.
    orange=(r>1.3*g)&(g>1.15*b)
    ids[orange&poly('177,265 343,147 374,208 248,307 206,326 191,299')]=9

def cross_palm(rgb,ids,poly,line):
    r,g,b=rgb.astype(float).transpose(2,0,1)
    # The red strip is visible only under the left-hand rolled binding.
    ids[ids==11]=1
    thumb=poly('102,249 137,279 153,323 192,403 217,455 253,517 291,587 314,680 290,677 255,600 216,531 187,472 162,395 124,313')
    ids[thumb&(r>g*1.65)&(g<112)]=11
    band=guides([(32,'111,182 119,222 140,274 162,327 187,375 209,414 229,451 246,486 266,524 284,556 301,596 315,626 354,647 396,658 450,666 491,665 540,648 566,617 588,573 613,524 633,479 645,431 649,377 642,329 633,282 614,245 581,192 538,138 506,113 468,89 432,72 398,56 365,49 341,51')])
    wraps=guides(cross_wraps)
    leather=(g>68)&(r>=g*.90)&(g>b*.98)&((r-b>10)|(g>153))
    ids[band&leather]=4
    ids[wraps&leather]=3
    # At insertion sites the light neutral edge is still on the same golden cord.
    upper=(np.indices(ids.shape)[0]<173)
    ids[upper&~band&leather&(ids==1)&(r>110)]=3
    # Loose ends cross in front of the rolled binding.
    loose=guides([(15,'82,119 84,224 81,259;82,263 104,297 141,335 177,378;97,250 83,251 80,271;221,520 233,539 276,581;252,581 239,605 234,648')])
    ids[loose&leather]=3
    pocket=guides([(19,'526,386 524,404 524,420;517,473 520,496 522,505;526,514 532,535 536,543;541,549 553,570 563,579;583,352 584,376 588,393')])
    ids[pocket&(r-b>15)&(g>b)&(r>80)]=3

def cross_back(rgb,ids):
    r,g,b=rgb.astype(float).transpose(2,0,1)
    # Both dark loops exit behind the red leather shell at the wrist.
    shell=(r>g*1.65)&(r>b*1.4)&(r>55)
    ids[(ids==14)&shell]=11
    ids[(ids==15)&shell]=13
    vertical=guides([(23,'414,39 394,49 369,87 359,126 359,165 365,206 380,243 398,271 412,289')])
    diagonal=guides([(19,'119,507 132,523 142,543 151,568 163,597')])
    ids[diagonal&(r>b*1.25)&(g>b*1.12)&(g>52)]=3
    ids[vertical&(r>107)&(g>82)&(g>=r*.52)&((r-b>9)|(g>154))]=3

def clear_loop_gap(rgb,alpha):
    # Both ends of the pinky loop are visible. The backdrop extends into the
    # tapering interval between their inner edges, behind the crossing tan tie.
    top=np.array([[0,538.1],[12,534.3],[27,529.2],[43,524.8],[60,520.1],[79,514.4],[96,510.1],[109,505.8],[121,502],[132,498]],float)
    bottom=np.array([[0,538.4],[12,536.8],[27,533.5],[43,531.0],[60,529.1],[79,525.7],[96,522.1],[109,519.9],[121,518.4],[132,516.9]],float)
    yy,xx=np.indices(alpha.shape)
    low=np.interp(xx,top[:,0],top[:,1]);high=np.interp(xx,bottom[:,0],bottom[:,1])
    rr,gg,bb=rgb.astype(float).transpose(2,0,1)
    # A border pixel with edge texture can stay partially opaque.
    gap=np.clip(yy-low+.35,0,1)*np.clip(high-yy+.35,0,1)*(xx<133)
    tie=(rr>bb*1.25)&(gg>bb*1.12)&(gg>50)
    alpha[:]=np.round(alpha*(1-gap*(~tie))).astype('uint8')

def register_pocket(reverse=False):
    """Match the photographed white and black PEOF535 pockets in 700px coordinates."""
    white=np.array([[389,129],[567,300],[520,413],[503,485],[528,567],[444,596],[370,515],[308,526],[280,347],[337,305],[220,394],[579,565],[450,350],[370,420]],float)
    black=np.array([[390,130],[571,286],[530,410],[521,484],[548,559],[458,601],[380,527],[322,532],[277,368],[340,324],[241,406],[603,559],[454,353],[374,430]],float)
    target,source=(black,white) if reverse else (white,black)
    grid=np.mgrid[:700:4,:700:4]
    samples=np.column_stack((grid[1].ravel(),grid[0].ravel()))
    fitted=RBFInterpolator(target,source-target,smoothing=20)(samples).reshape(*grid.shape[1:],2)
    dx,dy=cv.resize(fitted,(700,700),interpolation=cv.INTER_CUBIC).transpose(2,0,1)
    y,x=np.indices((700,700)).astype('float32')
    return (x+dx).astype('float32'),(y+dy).astype('float32')


def recover_pocket_light(lum,ids,donor,donor_ids):
    # Register only a low-frequency light field between these two photographed
    # PEOF535 pockets. Construction details come from the selected glove itself.
    x,y=register_pocket()
    m=(donor_ids==1).astype('float32')
    support=cv.GaussianBlur(m,(0,0),14)
    illumination=cv.GaussianBlur(donor.astype('float32')*m,(0,0),14)/np.maximum(support,.0001)
    sample=cv.remap(illumination,x,y,cv.INTER_LINEAR)
    ok=cv.remap(support,x,y,cv.INTER_LINEAR)
    influence=np.clip((lum-145)/85,0,1)*np.clip(ok*2,0,1)
    return influence*np.clip(39*np.log((sample+17)/49),-38,34)
