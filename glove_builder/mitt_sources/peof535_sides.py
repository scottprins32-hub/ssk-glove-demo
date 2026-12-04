"""Source-pixel material guides for Fujispo's two PEOF535s, photographs 4 and 5.

Use the local JPEG and its Vision foreground alpha. Original order pages:
https://item.rakuten.co.jp/fujispo/pe2412rainb93c133210/
https://item.rakuten.co.jp/fujispo/pe2512x209047c023210/
"""
import cv2 as cv
import numpy as np
from PIL import Image


def material_map(kind,side,file,poly,line):
    rgb=np.array(Image.open(file).convert('RGB'))
    alpha=np.array(Image.open(file.with_name(file.stem+'-alpha.png')).convert('L'))
    r,g,b=rgb.astype(float).transpose(2,0,1)
    lum=.27*r+.55*g+.18*b
    y,x=np.indices(r.shape)
    red=(r>g*1.35)&(r>b*1.20)
    blue=(b>r*1.14)&(b>1.14*g)
    pink=(r>1.12*g)&(b>1.15*g)&(b>.7*r)
    gold=(r>1.12*b)&(g>1.12*b)&(r>.97*g)&(g>.55*r)&(g>46)
    neutral=(np.maximum.reduce([r,g,b])-np.minimum.reduce([r,g,b])<42)
    ids=np.full(r.shape,12,np.uint8)
    edge=np.clip(lum-cv.GaussianBlur(lum,(0,0),2),-85,85)
    if side=='thumb' and kind=='cross':
        # Lower black rail is palm leather behind the red cross. The top rail is web 1.
        crescent=poly('136,313 144,221 186,114 260,48 279,27 550,92 617,160 627,249 592,278 558,307 531,331 494,366 449,403 394,432 343,449 298,457 256,457 206,448 175,430 151,408')
        ids[crescent]=10
        inner=poly('144,273 162,164 236,62 272,38 498,143 535,171 481,220 444,250 406,293 353,346 316,368 285,380 243,380 210,375 174,353 148,327')
        ids[inner]=1
        ids[poly('251,42 287,18 345,10 406,39 476,90 549,159 525,191 504,205 449,165 389,129 329,85')]=2
        ids[red]=11;ids[red&(inner|((x<390)&(y<383)))]=9
        ids[gold]=3
        welting=line('253,458 245,500 237,552 232,584 233,644 236,662',9)
        binding=line('177,647 208,660 248,671 289,679 329,676 363,663 392,640',14)
        ids[gold&welting]=16;ids[gold&binding]=4
        loops=poly('389,508 433,512 665,593 671,639 567,615 381,550')|poly('352,556 379,560 513,699 450,699 350,587')
        ids[loops&~gold]=14
        ids[poly('77,512 145,506 147,560 77,566')]=15
        badge=poly('172,579 206,582 205,561 214,552 277,548 286,554 280,571 289,581 293,601 247,605 245,621 242,632 178,634 175,621 187,606 171,594')
        seam=inner|line('146,340 149,377 167,405 204,430 253,449 307,450 356,439 407,416 452,388 488,359 528,326 558,297 585,259',12)|poly('265,20 295,13 515,159 493,199 455,166')|line('478,321 526,295 572,254 601,211',15)
        alpha[poly('372,691 402,674 416,662 453,697 451,699 367,699')]=0
        alpha[(x>=355)&(x<=370)&(y>=691)]=0
    elif side=='thumb':
        plate=poly('185,412 280,412 437,306 540,205 580,190 605,246 570,330 524,430 462,522 420,595 385,650 347,670 296,681 239,658 242,529 248,474 228,453')
        ids[plate|pink]=11;ids[blue]=10
        top=poly('194,100 219,57 253,23 278,18 349,27 442,69 499,128 506,176 452,227 410,246 390,218 321,178')
        rail=poly('147,186 184,122 258,164 323,201 392,250 357,293 300,340 276,348 224,315 179,282 150,248')
        ids[top&~blue]=2;ids[rail&~blue]=9
        lower=poly('149,202 169,201 198,248 230,284 287,323 311,338 276,386 249,407 216,391 191,353 169,309')
        ids[lower&~blue&~red]=1
        grey=(neutral|(np.abs(r-g)<26)&(np.abs(b-g)<41))&(lum>24)&(lum<228)
        lace_zone=(y<482)&((x<191)|(x>241)|(y<337))
        # White palm and wrist are backed by the same leather even in shadow.
        white_wrist=poly('169,403 187,444 217,471 243,475 241,507 231,564 232,648 220,667 205,655')
        ids[grey&lace_zone&~white_wrist]=3
        lower_rail=poly('142,211 178,253 205,272 245,303 287,335 318,311 380,255 366,281 330,330 298,366 271,390 248,395 221,388 191,363 166,318 148,275')
        ids[lower_rail&~blue&~red]=1
        ribbons=line('146,219 155,241 177,259 193,278 213,300 235,323 253,348 267,375',14)|line('162,250 181,257 199,254',14)|line('160,303 182,299 209,288',13)|line('209,292 231,291 260,304',15)|line('232,362 247,384 250,399',17)|line('263,359 277,354',12)|line('283,401 290,378 300,350',15)|line('316,327 337,337',17)|line('351,278 365,292',14)
        ids[lower_rail&ribbons&grey]=3
        ids[lower_rail&gold]=4
        ids[lower_rail&(np.minimum.reduce([r,g,b])>220)]=1
        ids[gold&~top&~rail]=4
        ids[gold&line('244,477 242,506 237,548 231,600 248,662',9)]=16
        loops=poly('378,534 407,527 445,549 462,567 453,620 414,659 376,699 347,699 385,659 427,597 430,569 398,557 377,559')|poly('352,576 377,570 437,596 489,611 499,635 498,699 477,699 477,635 431,620 351,596')
        cyan=(b>r*1.14)&(b>g*.92)
        ids[(loops|((y>506)&(x>344)))&cyan]=14
        ids[grey&(y>463)&(x>400)&~loops]=3
        badge=poly('200,580 213,580 215,563 225,558 270,569 281,576 274,587 291,599 290,615 263,624 257,639 243,640 205,631 202,617 211,610 198,593')
        seam=top|rail|lower|line('172,383 182,422 208,451 245,471 279,476 319,468 354,450 398,419 432,380 473,324 509,272 540,225 557,197',13)
    else:
        ids[red]=13
        if kind=='cross':
            upper=poly('443,119 483,105 521,93 552,119 571,202 584,289 563,331 529,278')
            ids[upper&~red]=10
            ids[gold]=3
            welting=line('520,264 498,301 474,345 449,390 424,439 400,485 378,540',9)
            bound=line('423,615 440,563 464,512 493,467 526,427 559,389 550,460 541,509 534,544 511,561 480,575 451,583',15)|line('302,629 330,651 368,669 408,674 450,674 487,664 509,653',13)
            wrist=poly('442,573 461,534 487,491 520,446 548,414 539,480 532,519 516,546 490,563 463,571')
            loops=poly('291,484 307,477 318,491 310,507 308,516 324,545 349,600 376,699 346,699 322,620 303,555 293,520')|poly('321,535 334,523 342,538 342,551 374,569 425,603 507,644 510,664 496,670 420,629 364,589 331,566')
            embroidery=poly('150,258 172,257 203,279 220,327 249,370 248,396 228,401 194,364 173,324')
            seam=line('437,119 453,151 472,185 494,214 518,254 541,290 559,323',13)
        else:
            ids[blue]=10
            grey=neutral&(lum>32)&(lum<224)
            # Keep the white wrist, white piping and source lettering out of the lace colour.
            area=poly('87,0 483,0 543,101 555,205 522,221 470,251 444,319 409,393 416,494 372,534 354,629 284,653 126,550 88,300')
            ids[(grey|((lum>=224)&(b>=.94*r)))&area]=3
            ids[line('373,332 384,328 414,320 451,306 499,291',18)&(r-g<41)&(b>.86*r)]=3
            ids[gold]=4
            welting=line('529,266 515,305 492,360 469,429 452,493 440,560',9)
            bound=line('528,502 548,447 563,385 562,451 556,504 543,547 520,574 489,596',18)|line('322,636 360,655 410,668 459,669 505,663 548,639',13)
            wrist=poly('509,571 525,530 547,474 555,445 548,495 540,529 527,550')
            loops=poly('349,516 361,509 378,525 403,534 429,550 510,692 510,699 475,699 425,597 405,571 376,559 348,543')|poly('384,573 399,562 413,580 441,593 499,640 507,672 470,652 421,621 388,600')
            embroidery=poly('168,277 194,277 214,294 245,339 268,381 288,414 274,430 253,425 216,388 188,341')
            seam=line('444,105 457,134 475,166 498,199 521,230 539,271',14)
        ids[gold&welting]=16;ids[gold&bound]=4;ids[wrist]=5
        if kind=='cross':ids[loops&~gold]=15
        else:ids[loops&~red]=15
        badge=gold&embroidery
    if kind=='cross':
        solid=cv.morphologyEx(np.uint8(gold),cv.MORPH_OPEN,cv.getStructuringElement(cv.MORPH_ELLIPSE,(5,5)))
        thin=gold & (cv.dilate(solid,np.ones((3,3),np.uint8))==0)
        ids[thin&seam]=6
    else:
        ids[blue&seam&(edge<-6)&((r<.84*b)|(g<.8*b))&((ids!=10)|(edge<-20))]=6
    if side=='thumb':
        pigment=(gold if kind=='cross' else (blue|((r>g*1.28)&(b<r*.57))|((g>r*1.1)&(g>b*.98))|gold))
        ink=cv.morphologyEx(np.uint8(badge&pigment),cv.MORPH_CLOSE,np.ones((3,3),np.uint8))
        badge=badge&(cv.dilate(ink,cv.getStructuringElement(cv.MORPH_ELLIPSE,(9,9)))>0)
    if kind=='standard' and side=='thumb':
        heel_tie=line('177,299 184,308 191,318 202,331 215,343 225,354 240,367 255,382',13)
        ids[heel_tie&(b>.91*r)&(np.maximum.reduce([r,g,b])-np.minimum.reduce([r,g,b])<58)&(lum<228)]=3
    ids[badge]=7
    ids[alpha<8]=0
    return rgb,alpha,ids,lum
