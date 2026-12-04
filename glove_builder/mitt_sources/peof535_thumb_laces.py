"""Visible silver lace on Fujispo PEOF535 First Mitt Web, photo 4 (native 700 px).

Each polygon follows a separate visible return or crossing. Refine its edges
against the source photograph before converting it to editable tracer points.
"""
import cv2 as cv
import numpy as np
from scipy import ndimage as ndi

# Coordinates use the original photograph before the studio adds its padding.
LACES = [
    ('Bovenrand 1','251,41 252,34 255,27 261,22 269,18 278,18 286,23 278,23 270,26 263,33 259,40'),
    ('Bovenrand 2','262,46 263,37 268,30 278,24 285,22 295,24 304,30 295,28 286,28 279,31 272,38 270,48 266,50'),
    ('Bovenrand 3','277,55 277,47 281,38 289,32 297,29 305,29 316,34 321,40 313,36 303,36 294,40 287,47 283,57 280,60'),
    ('Bovenrand 4','299,69 300,59 305,50 313,43 322,39 330,39 339,43 348,51 337,46 328,47 321,50 312,58 307,72 304,74'),
    ('Bovenrand 5','326,83 326,74 333,62 342,54 352,50 360,50 370,56 377,67 366,61 357,60 348,65 340,74 336,87 331,89'),
    ('Bovenrand 6','356,99 359,88 365,78 376,70 387,65 395,65 403,72 409,86 400,79 391,77 382,81 373,91 368,103 364,105'),
    ('Bovenrand 7','391,114 393,105 400,94 409,87 419,83 428,84 436,90 439,99 431,95 423,95 414,102 406,113 402,120 396,120'),
    ('Bovenrand 8','426,128 429,115 435,101 441,93 448,96 456,99 451,109 445,123 442,135 437,136 429,134'),
    ('Web · lang boveneind','180,119 184,106 188,106 213,139 231,154 245,170 250,176 239,186 228,180 213,160 193,136'),
    ('Web · bovenste omslag','216,125 220,120 226,120 233,140 254,139 259,143 260,157 232,158 220,163 218,151'),
    ('Web · bovenste kruising','231,178 235,176 244,180 260,178 274,174 279,179 280,192 266,197 248,200 236,199 231,195'),
    ('Web · diagonale veter','249,198 266,193 310,238 353,271 355,276 343,284 301,248 277,226'),
    ('Web · middelste omslag','287,171 292,166 299,166 305,181 312,198 318,213 328,226 326,232 318,237 309,235 302,216 297,197 291,185'),
    ('Web · middelste kruising','277,187 284,182 303,180 329,181 336,186 339,193 336,202 319,200 301,197 284,197 278,201'),
    ('Palm · lang ondereind','141,215 145,213 153,232 166,265 179,282 177,288 169,286 157,264 146,241'),
    ('Palm · diagonale veter','177,312 187,309 198,306 214,320 237,345 263,373 267,379 261,387 255,391 245,382 221,355 200,334'),
    ('Palm · bovenste omslag','170,232 173,224 178,225 181,241 183,258 186,270 182,277 176,278 169,259'),
    ('Palm · bovenste kruising','159,245 162,242 181,243 198,244 201,249 199,259 177,259 164,260 159,256'),
    ('Palm · linkerkruising','158,294 165,290 176,289 191,282 199,284 203,296 193,302 177,310 166,310 160,305'),
    ('Palm · middelste omslag','212,293 222,288 224,276 229,274 233,279 230,293 226,305 231,325 225,318 216,316 212,307'),
    ('Palm · middelste kruising','203,298 210,292 222,292 236,295 253,298 260,301 263,309 261,316 254,316 245,313 225,308 207,307 202,305'),
    ('Pinkrand · wikkeling 1','155,304 156,297 159,294 165,299 170,300 170,304 163,306 159,320 157,319'),
    ('Pinkrand · wikkeling 2','167,335 169,326 174,318 179,321 182,328 177,334 172,340 170,349 168,347'),
    ('Pinkrand · wikkeling 3','185,370 191,359 197,352 201,348 204,352 205,359 203,363 195,370 190,378 189,384 186,381'),
    ('Pinkrand · wikkeling 4','205,391 209,384 215,377 220,373 222,374 224,383 218,388 213,395 213,405 209,407 205,400'),
    ('Pinkrand · wikkeling 5','233,405 236,397 244,388 251,388 253,385 259,387 255,392 248,402 246,417 241,421 234,417'),
    ('Duimrand · onderste lus','267,408 266,395 267,381 267,369 274,366 284,362 292,351 296,357 287,369 283,389 284,406 287,412 280,417 272,418'),
    ('Duimrand · omslag 2','293,332 302,322 309,323 319,330 321,339 313,347 307,356 311,365 322,378 320,385 312,389 305,388 297,378 294,364 299,345 302,340'),
    ('Duimrand · omslag 3','318,322 328,314 335,317 340,327 351,334 349,344 342,351 335,350 326,344 319,336'),
    ('Duimrand · omslag 4','344,293 350,281 361,270 375,260 379,259 375,270 376,286 381,299 378,306 371,310 363,309 358,302 350,300'),
    ('Duimrand · omslag 5','389,240 396,233 404,228 408,233 407,241 415,254 414,261 410,265 405,266 398,260 394,253'),
    ('Duimrand · omslag 6','422,190 425,182 432,182 437,187 437,195 445,210 450,219 448,226 440,229 434,226 427,215'),
    ('Duimrand · omslag 7','455,161 462,155 472,161 482,169 490,181 489,188 483,194 476,190 467,181 458,172'),
    ('Duimrand · omslag 8','488,132 495,134 507,141 519,151 529,163 536,156 540,147 545,150 546,162 536,181 530,186 523,184 517,174 504,163 493,154 489,149'),
    ('Rug · bovenste omslag','419,308 427,300 435,302 439,315 447,334 459,349 459,356 441,357 434,348 427,328'),
    ('Rug · bovenste kruising','419,308 422,302 431,299 452,302 469,302 481,299 485,303 486,312 483,317 472,321 453,320 430,318 420,315'),
    ('Rug · onderste omslag','348,404 361,402 368,412 376,433 387,451 386,456 376,456 366,454 355,431'),
    ('Rug · onderste kruising','341,399 343,394 351,391 374,394 402,397 417,397 421,403 419,413 410,416 393,413 367,410 345,408 340,406'),
    ('Buitenrand · bovenste lus','214,76 217,71 221,67 228,70 224,74 220,81 216,81'),
    ('Buitenrand · zijlus 1','174,150 174,143 179,135 184,132 184,140 180,148 177,157'),
    ('Buitenrand · zijlus 2','163,173 167,164 171,159 173,164 170,173 166,178 162,178'),
    ('Buitenrand · zijlus 3','156,192 159,184 163,180 164,183 162,189 156,196'),
    ('Duim · bovenste lang eind','529,131 532,125 545,120 552,132 598,227 604,239 593,244 583,237 568,202 548,157 535,132'),
    ('Duim · bovenste randlus','586,199 592,195 598,191 603,206 603,210 598,213 591,216'),
    ('Duim · bovenste kruising','577,232 585,234 599,235 610,233 616,235 624,251 623,258 615,261 608,257 605,253 585,253 579,249'),
    ('Duim · middenknoop diep eind','410,449 418,438 439,414 454,394 472,362 478,341 496,305 511,282 521,277 528,281 512,309 496,346 473,388 455,416 430,452 412,459'),
    ('Duim · middenknoop lang eind','409,499 413,483 431,435 445,406 461,373 478,339 498,304 527,274 551,252 561,256 567,260 546,284 522,313 499,353 477,393 454,438 423,500 417,506 411,506'),
    ('Duim · middenknoop bovenlus','462,362 469,359 476,363 486,375 488,387 484,397 478,399 473,395 465,384 460,376'),
    ('Duim · middenknoop onderlus','440,397 447,390 460,385 467,384 477,388 482,394 480,401 469,405 454,405 445,410 439,406'),
    ('Duim · omslag achter knoop','604,251 613,254 612,271 607,288 596,300 590,298 592,285 597,273'),
    ('Duim · buitenrand 1','574,303 579,295 583,291 594,295 592,303 587,311 580,309'),
    ('Duim · buitenrand 2','551,347 554,340 561,334 570,343 567,352 564,358 555,354'),
    ('Duim · buitenrand 3','528,383 535,374 541,374 548,382 546,388 540,396 533,393'),
    ('Duim · buitenrand 4','500,430 505,419 512,417 519,422 519,429 512,436 505,435'),
    ('Duim · buitenrand 5','478,470 481,462 489,457 500,464 499,469 491,475'),
    ('Duim · losse veter boven','455,505 463,495 473,490 481,493 491,490 513,473 524,459 535,461 533,466 513,485 487,504 471,507 478,510 490,507 486,515 480,518 467,516 461,510 455,521 450,520'),
    ('Duim · buitenrand 6','435,535 441,526 450,527 456,528 453,539 443,542 436,541'),
    ('Duim · losse veter onder','420,580 423,569 433,560 450,555 465,542 482,531 493,534 490,542 473,554 451,569 440,576 445,579 456,575 453,583 445,587 437,585 434,582 428,590 419,588'),

]

def polygon(vertices):
    return np.int32([pair.split(',') for pair in vertices.split()])

def fit_pieces(rgb,alpha,pieces):
    # The colour of each photographed fold varies from near-black to silver.
    # Fit inside and outside samples separately for each piece, using its
    # hand-drawn contour as a hard bound on the search.
    labels=np.zeros(alpha.shape,np.uint8)
    for i,(_,vertices) in enumerate(pieces,1):
        points=polygon(vertices)
        x,y,w,h=cv.boundingRect(points)
        x0,y0=max(0,x-8),max(0,y-8)
        x1,y1=min(alpha.shape[1],x+w+8),min(alpha.shape[0],y+h+8)
        area=np.s_[y0:y1,x0:x1]
        shape=np.zeros((y1-y0,x1-x0),np.uint8)
        cv.fillPoly(shape,[points-[x0,y0]],1)
        near=cv.getStructuringElement(cv.MORPH_ELLIPSE,(9,9))
        dilated=cv.dilate(shape,near)>0
        # The centre of the author's contour remains attached where another
        # silver strip crosses it; draw order determines the topmost return.
        sure=cv.erode(shape,near)>0
        seeds=np.zeros(shape.shape,np.uint8)
        seeds[dilated]=cv.GC_PR_BGD;seeds[shape>0]=cv.GC_PR_FGD;seeds[sure]=cv.GC_FGD
        seeds[alpha[area]<8]=cv.GC_BGD
        cv.setRNGSeed(535)
        cv.grabCut(rgb[area],seeds,None,np.zeros((1,65)),np.zeros((1,65)),3,cv.GC_INIT_WITH_MASK)
        fitted=(seeds&1)>0
        labels[area][fitted]=i
    return labels

THUMB_LOOPS = [
    ('Duimlus · achterste lint','375,553 380,539 386,533 400,534 420,542 436,551 447,565 456,582 460,593 458,608 450,626 439,641 422,657 394,678 369,693 361,689 365,683 386,668 410,651 430,632 444,613 450,591 445,575 436,562 424,554 408,553 389,555'),
    ('Duimlus · voorste lint','353,594 357,580 363,574 374,578 402,591 425,602 452,612 472,618 487,627 497,642 499,661 498,684 494,699 469,699 474,680 477,657 477,640 472,632 455,631 438,631 420,625 401,617 379,605'),
]

def inside(shape,vertices):
    mask=np.zeros(shape,np.uint8)
    cv.fillPoly(mask,[polygon(vertices)],1)
    return mask.astype(bool)

def trace_laces(rgb,alpha):
    labels=fit_pieces(rgb,alpha,LACES)
    r,g,b=rgb.astype(float).transpose(2,0,1)
    # Adjacent leather supplies these very different dyes. Remove leather
    # fringes that a neutral-metal highlight alone cannot distinguish.
    pigment=((r-g>27)&(r-b>29))|((g-b>23)&(r-b>28))|((r-g>24)&(b-g>8))|((b-r>66)&(b-g>34))|((g-r>37)&(b-r>52))
    # The lower free end reflects the cyan ribbon in front of it. Its hue
    # changes locally while both photographed edges continue through the cast.
    reflected=inside(alpha.shape,'444,562 448,556 469,540 483,533 487,539 468,557 453,570')
    last=next(i for i,(name,_) in enumerate(LACES,1) if name=='Duim · losse veter onder')
    pigment[reflected&(labels==last)]=False
    labels[pigment]=0
    # The outer edge of the crown shows the dark reverse of the same fold.
    # Fit the whole achromatic fold to the yellow leather and the original
    # foreground matte, then assign it to the nearest traced crown return.
    crown=inside(alpha.shape,'246,41 250,11 340,10 477,75 458,122 446,140 425,138 412,123 389,122 365,108 349,101 323,92 300,78 276,64 256,51')
    silver=crown&(alpha>=20)&(g-b<=17)&(r-b<=22)
    seed=(labels>0)&(labels<=8)
    dist,nearest=ndi.distance_transform_edt(~seed,return_indices=True)
    nearest_label=labels[tuple(nearest)]
    labels[crown]=0
    fits=silver&(dist<11)
    labels[fits]=nearest_label[fits]
    # These four tiny side returns are narrower than the erosion used for
    # broader straps. Recover their grey faces inside the traced source rims.
    pale=(g-b<18)&(r-b<18)&(b-r<60)&(b>58)&(g>52)
    for i,(name,vertices) in enumerate(LACES,1):
        if not name.startswith('Buitenrand ·'):continue
        region=inside(alpha.shape,vertices)
        region=cv.dilate(np.uint8(region),np.ones((5,5),np.uint8))>0
        labels[region&pale&(alpha>=25)]=i
    return labels

def fit_wrist(rgb,alpha,ids,tone,cords):
    """Fit the two cyan ribbons and remove the studio background between them."""
    loops=fit_pieces(rgb,alpha,THUMB_LOOPS)
    r,g,b=rgb.astype(float).transpose(2,0,1)
    lum=.27*r+.55*g+.18*b
    # The cyan thumb loop passes over the last two grey returns. A real blue
    # reflection is visible here even on the white edge of the loop.
    cyan_dye=(b>r+22)&(g>r+9)&(b>83)&(g>54)
    gleam=(lum>194)&(g>=r-5)&(b>=r-5)
    core=(loops>0)&cyan_dye
    nearby=ndi.distance_transform_edt(~core)<3.8
    loops[~(cyan_dye|(nearby&gleam))]=0
    # The source matte filled the opening between the blue wrist ribbons.
    # Trace the outside of the pink plate and keep the two real lace returns
    # crossing this space. Sample the studio's dark blue-gray background only
    # on this exterior side of the traced edge.
    exterior=inside(alpha.shape,'434,551 519,518 548,532 555,699 354,699 354,679 378,660 393,645 407,627 416,611 424,592 429,574')
    # Outside the leather edge only the ribbons and the loose grey lace
    # occupy the frame. Assign their antialiased edge by its nearest visible
    # contour, including colour casts at overlaps. Empty space keeps alpha 0.
    free_space=inside(alpha.shape,'441,553 484,517 552,530 555,699 360,699 363,682 386,662 401,644 415,628 424,610 432,588 438,569')
    piece_seed=np.where(loops>0,128+loops,cords)
    distance,nearest=ndi.distance_transform_edt(piece_seed==0,return_indices=True)
    near_piece=piece_seed[tuple(nearest)]
    dark_wall=(r<76)&(g<86)&(b<96)&(g>r-7)&(b>r-5)
    unknown=free_space&(piece_seed==0)&(alpha>0)
    # Dark edge samples adjacent to a lace still contribute when distinctly
    # brighter than the local navy background.
    wall_sample=free_space&(distance>4)&dark_wall
    remote=ndi.distance_transform_edt(~wall_sample,return_indices=True,return_distances=False)
    backdrop=cv.GaussianBlur(lum[tuple(remote)].astype(np.float32),(0,0),3)
    fringe=unknown&(distance<3.5)&(~dark_wall|(lum>backdrop+9))
    fringe&=(near_piece<128)|cyan_dye|gleam
    # Foreground contrast against the sampled wall determines the coverage
    # of edge pixels, rather than copying the old opaque background matte.
    leading=rgb[tuple(nearest)].astype(float)
    outside=rgb[tuple(remote)].astype(float)
    direction=leading-outside
    opacity=np.clip(np.sum((rgb-outside)*direction,axis=2)/np.maximum(1,np.sum(direction**2,axis=2)),0,1)
    fringe&=opacity>.07
    alpha[fringe]=np.minimum(alpha[fringe],np.rint(opacity[fringe]*255)).astype(np.uint8)
    cords[fringe&(near_piece<128)]=near_piece[fringe&(near_piece<128)]
    loops[fringe&(near_piece>128)]=near_piece[fringe&(near_piece>128)]-128
    wall=(free_space|(exterior&dark_wall))&(loops==0)&(cords==0)
    alpha[wall]=0
    ids[wall]=0
    tone[wall]=0
    return loops,free_space


def refit(rgb,alpha,ids,tone,thread):
    """Replace the photographed lace ownership and keep each hide's exposure."""
    cords=trace_laces(rgb,alpha)
    loops,free_space=fit_wrist(rgb,alpha,ids,tone,cords)
    r,g,b=rgb.astype(float).transpose(2,0,1)
    lum=.27*r+.55*g+.18*b
    # Under the upper knot the white palm is visible in the space between
    # yellow and orange. Its real blue-grey shadows belong to palm leather.
    palm_gap=inside(alpha.shape,'192,119 218,138 242,155 271,169 300,182 334,198 365,213 399,227 404,231 381,262 367,252 347,245 321,228 296,211 266,192 237,174 209,151')
    palm_gap&=(g-b<30)&(r-b<37)&(r-g<28)&(b-r<86)
    cords[loops>0]=0
    real=(alpha>=8)
    owners=ids.copy()
    # Inside this outline all photographed silver returns have been retraced.
    # White leather visible between the web rails used to be picked up as
    # silver. Assign these contact shadows to the leather that casts them.
    web_area=inside(alpha.shape,'137,195 157,160 192,80 246,15 342,3 467,51 530,109 560,165 559,206 502,253 425,328 361,391 275,427 203,419 147,342 133,261')
    crown=inside(alpha.shape,'174,94 233,15 326,0 471,69 499,132 493,151 472,165 451,191 408,236 392,236 332,201 268,175 220,139')
    middle=inside(alpha.shape,'156,167 178,122 202,149 240,186 285,201 327,225 369,250 374,260 356,277 324,310 296,333 281,344 248,322 210,288 177,257 151,239')
    # The thin gold binding is visible between the individual folds.
    binding=inside(alpha.shape,'151,299 157,305 175,327 198,358 222,375 249,385 271,380 302,348 333,315 365,278 395,247 421,210 452,175 480,154 504,149 527,166 531,187 503,164 482,168 452,193 421,232 398,260 364,298 336,334 310,363 283,394 255,412 223,406 199,388 173,360 158,337')
    blue=(b>r+27)&(b>1.16*(g+1))
    gold=(g-b>23)&(r-b>27)&(g>r*.68)
    orange=(r-g>30)&(r-b>50)
    # Bare leather and its contact shadows on the reverse side of the web.
    under=np.ones(ids.shape,np.uint8)
    under[crown]=2
    under[middle]=9
    under[blue&~crown&~middle]=10
    under[gold&binding]=4
    under[orange&middle]=9
    # The face is immediately below the binding; its blue cast includes dark
    # folds that are too desaturated to detect from the hue alone.
    cheek=inside(alpha.shape,'157,335 196,384 237,408 277,400 317,357 381,292 447,205 501,160 533,167 553,192 510,272 439,358 355,438 286,472 227,476 177,446')
    under[cheek&~gold]=10
    # Isolated pixels of the old broad grey threshold also occur along the
    # pink side and the wrist. The nearest traced leather supplies their zone.
    leather=np.isin(ids,[1,2,4,9,10,11,12,16])&(alpha>225)&(cords==0)&(loops==0)
    neighbours=ndi.distance_transform_edt(~leather,return_indices=True,return_distances=False)
    under[~web_area]=ids[tuple(neighbours)][~web_area]
    upper=web_area&real
    fallback=upper&((ids==3)|((ids==6)&(thread[:,:,2]==0)&~blue))
    under[palm_gap]=1
    fallback|=palm_gap&real
    fallback|=(ids==3)&~web_area&real
    owners[fallback]=under[fallback]
    # The loose ends and knot lie on the photographed pink thumb plate.
    plate=inside(alpha.shape,'408,503 405,448 435,385 464,333 501,285 547,244 574,252 521,345 472,422 432,507')
    off_ends=plate&real&((ids==3)|(ids==6))
    owners[off_ends]=11
    under[plate]=11
    # Remove stale loop ownership on the free end and on the surface under it.
    old_loop=(ids==14)&(loops==0)&real
    owners[old_loop]=ids[tuple(neighbours)][old_loop]
    owners[cords>0]=3
    owners[loops>0]=14
    # Respect the photographed thread and clean its antialiased edge where a
    # foreground cord goes over it. Keep legitimate stitches elsewhere.
    thread[(cords>0)|(loops>0)]=0
    changed=(owners!=ids)&real
    # Transfer the native exposure of each coloured hide. On silver lace,
    # calibrate to the broad, light-facing strap faces; the deep under-folds
    # retain more contrast when the customer chooses white or camel.
    def response(mid):
        ratio=(lum+10)/(mid+10)
        return np.clip(np.where(ratio<1,128*ratio**.82,128+74*np.log(ratio.clip(1))),20,244)
    for role in np.unique(owners[changed]):
        ref=(ids==role)&(alpha>230)
        if not ref.any():continue
        select=changed&(owners==role)
        tone[select]=response(max(12,np.percentile(lum[ref],52)))[select]
    silver=cords>0
    tone[silver]=response(np.percentile(lum[silver],75))[silver]
    cyan=loops>0
    tone[cyan]=response(np.percentile(lum[cyan],68))[cyan]
    ids[real]=owners[real]
    backing,stack=edit_layers(alpha,ids,tone,under,cords,loops,free_space)
    return cords,loops,backing,stack


def edit_layers(alpha,ids,tone,under,cords,loops,free_space):
    """Material exposed when an overlying lace or ribbon is removed in the tracer."""
    real=alpha>=8
    # Keep a lightweight map of the material below each traced piece. For a
    # free end outside the photographed glove body the correct reveal is air.
    # Bridge the small occluded perimeter joins but leave long free ends out.
    pieces=np.where(loops>0,128+loops,cords).astype(np.uint8)
    base_skin=cv.morphologyEx(np.uint8(real&(pieces==0)),cv.MORPH_OPEN,
                              cv.getStructuringElement(cv.MORPH_ELLIPSE,(5,5)))
    body=cv.morphologyEx(base_skin,cv.MORPH_CLOSE,cv.getStructuringElement(cv.MORPH_ELLIPSE,(37,37)))
    body=ndi.binary_fill_holes(body)
    body[free_space]=False
    # Every crown return is attached to the top of the upper leather strip;
    # only the exposed portion beyond its outer edge reveals the background.
    backing=np.zeros((*ids.shape,3),np.uint8)
    backing[:,:,0]=pieces
    for role in np.unique(under[(pieces>0)&body]):
        donor=(ids==role)&(pieces==0)&(alpha>225)
        if not donor.any():continue
        nearest=ndi.distance_transform_edt(~donor,return_indices=True,return_distances=False)
        shade=cv.GaussianBlur(tone[tuple(nearest)].astype(np.float32),(0,0),2)
        zone=(under==role)&(pieces>0)&body
        backing[zone,1]=role
        backing[zone,2]=shade[zone].round()
    # Visible edges on both sides fix the course of the rear wrist ribbon
    # through the short occluded crossing. Estimate the hidden fold lighting
    # from that same ribbon. These values are used only during tracer edits.
    stack=np.zeros((*ids.shape,3),np.uint8)
    rear_cross=inside(ids.shape,'449,599 457,600 455,613 450,627 439,641 428,646 432,635 440,623 446,612')
    silver_cross=inside(ids.shape,'426,567 436,563 451,554 465,544 470,549 451,567 435,578 424,581')
    silver_id=next(i for i,(name,_) in enumerate(LACES,1) if name=='Duim · losse veter onder')
    for zone,index in [(silver_cross,silver_id),(rear_cross,129)]:
        donor=pieces==index
        nearest=ndi.distance_transform_edt(~donor,return_indices=True,return_distances=False)
        shade=cv.GaussianBlur(tone[tuple(nearest)].astype(np.float32),(0,0),2)
        top=zone&((pieces==130) if index==129 else (loops>0))
        stack[top,0]=index
        stack[top,1]=shade[top].round()
    return backing,stack
