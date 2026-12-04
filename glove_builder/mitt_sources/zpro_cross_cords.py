"""Register the photographed lacefaces on the native ZPro cross web."""

import json
import re
from pathlib import Path

import cv2 as cv
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

from catcher_3350_cords import partition_cords, register_cord_contours
from zpro_cross import BACK, PALM, THUMB, back, mask, palm_buried_post, thumb
from zpro_leather_light import local_average

STUDIO = Path(__file__).resolve().parents[1] / "customiser" / "mitt-studio"
LACE, RAIL, POST = 3, 2, 20
BACK_TOP = "Bovenste webveter met knoop"
BACK_LOW = "Onderste webveter met knoop"
X_UNDER, X_FRONT = "Kruis · achterste veter", "Kruis · voorste veter"
THUMB_LEFT, THUMB_RIGHT = "Linker webveter met knoop", "Rechter webveter met knoop"

# All coordinates are pixels in the registered 900×1000 photographs.
BACK_FACES = (
    ("Rand bij het web · verticale veter", "445,128 477,121 473,172 459,207 431,263 410,313 399,365 399,404 419,447 400,467 375,423 370,367 385,310 399,262 425,212 446,170"),
    ("Webvoet · onderste veter", "395,413 418,447 454,487 504,525 545,544 583,560 625,569 663,571 696,559 735,535 737,559 709,589 659,601 613,598 554,580 505,569 451,543 403,504 381,461"),
    ("Linker webaanzet · bovenste omslag", "435,130 453,118 476,119 483,132 479,143 467,141 455,138 443,147 433,143"),
    ("Linker webaanzet · tweede omslag", "419,165 440,153 460,150 476,155 482,168 477,185 467,187 455,176 439,177 427,185"),
    ("Linker webaanzet · derde omslag", "407,199 429,186 448,185 467,189 476,202 468,212 452,209 438,202 422,209 406,217"),
    ("Linker webaanzet · gebogen lus", "400,243 421,229 439,211 452,211 457,220 452,230 434,252 412,269 402,275 391,269"),
    ("Linker webaanzet · omslag in het midden", "372,253 392,249 412,257 421,271 418,282 407,286 394,275 380,270 369,266"),
    ("Linker webaanzet · vlakke lus", "366,291 391,286 411,289 426,295 424,308 412,315 390,312 366,315"),
    ("Linker webaanzet · veter bij de webvoet", "369,332 389,325 410,315 423,316 423,329 406,341 389,357 377,365 365,361"),
    ("Linker webaanzet · zichtbare bevestiging", "375,377 390,372 403,360 413,364 410,380 397,398 382,415 370,411"),
    ("Webvoet · lus links", "405,454 421,462 427,476 421,492 409,515 397,516 388,508 391,488"),
    ("Webvoet · tweede lus", "462,484 476,494 481,507 479,523 469,549 456,561 442,555 438,544"),
    ("Webvoet · derde lus", "522,521 537,530 541,549 535,567 522,583 506,584 498,575"),
    ("Webvoet · vierde lus", "580,541 595,548 601,562 595,584 582,598 565,600 558,592"),
    ("Webvoet · vijfde lus", "630,554 649,559 652,572 647,589 634,606 618,609 609,597"),
    ("Webvoet · lus rechts", "689,547 702,555 705,569 694,590 676,606 659,607 657,599"),
    ("Webvoet · laatste omslag rechts", "725,525 741,536 742,549 731,569 710,583 698,578 699,564"),
    ("Korte veter boven het kruis", "610,188 632,186 654,196 676,207 681,221 674,230 664,226 642,212 621,204"),
    (X_UNDER, "610,240 626,246 637,263 642,280 646,302 650,324 654,350 650,363 641,366 632,355 627,334 626,313 623,291 620,275 613,261"),
    (X_FRONT, "585,297 603,288 624,281 648,272 671,263 681,264 688,276 686,288 667,296 646,304 624,315 606,325 594,327 584,318"),
    (BACK_TOP, "430,309 454,323 486,334 525,350 568,370 596,378 609,383 628,376 644,382 655,390 664,403 674,409 700,419 726,427 754,433 761,444 758,454 736,451 708,443 677,433 649,420 634,426 618,427 601,420 591,405 562,396 527,382 488,368 456,355 422,339 421,326"),
    (BACK_LOW, "382,399 397,394 413,400 448,418 468,428 473,420 489,425 509,445 530,470 550,486 565,481 581,486 594,496 604,508 627,513 652,521 680,533 708,540 729,544 737,557 731,568 696,561 667,554 639,548 609,539 590,535 576,540 558,536 543,526 533,515 513,501 484,483 450,464 421,449 389,430 381,422 373,415"),
)

PALM_FACES = (
    ("Linker rand · doorlopende veter", "76,303 102,298 110,326 126,361 153,402 182,443 202,479 226,518 240,541 235,564 214,558 190,528 164,487 141,450 115,415 97,385 82,354"),
    ("Kroon · lus links", "77,230 96,233 113,241 115,250 108,261 95,257 78,252 68,243"),
    ("Kroon · tweede lus", "100,201 121,198 145,206 150,216 142,225 127,222 109,218 91,218"),
    ("Kroon · derde lus", "138,170 150,160 164,153 176,156 193,164 210,166 226,173 228,184 217,196 201,201 186,201 181,193 177,185 165,180 160,188 158,199 146,198 137,189"),
    ("Kroon · vierde lus", "193,162 194,154 198,146 215,132 231,120 249,121 266,130 269,141 264,151 253,157 240,153 228,149 220,145 211,158 207,169 199,167 198,174 205,179 202,186 188,192 185,181 191,175"),
    ("Kroon · lus rechts", "243,133 250,119 262,104 278,99 290,96 301,106 312,121 321,137 315,148 300,143 283,126 277,116 271,125 263,134 261,145 270,147 270,155 260,162 246,162 244,154 254,144 254,137"),
    ("Rechter webaanzet · rondgaande veter", "362,122 380,118 388,139 372,158 362,178 367,201 380,224 392,247 414,275 430,297 438,326 449,356 457,385 447,399 433,377 428,355 418,331 408,308 390,286 373,260 356,236 346,212 343,188 349,159"),
    ("Rechter webaanzet · bovenste omslag", "340,175 351,170 366,174 371,183 365,195 352,199 342,193"),
    ("Rechter webaanzet · tweede omslag", "356,209 372,209 382,219 381,233 371,238 357,233 349,221"),
    ("Rechter webaanzet · derde omslag", "368,236 385,233 399,242 403,253 396,264 383,263 371,255"),
    ("Rechter webaanzet · lus bij de rand", "390,265 405,261 421,269 430,282 422,295 406,293 395,282"),
    ("Rechter webaanzet · korte dwarslus", "408,296 416,285 434,285 456,292 469,304 463,316 450,316 437,306 422,310"),
    ("Rechter webaanzet · vierde dwarslus", "429,336 443,326 455,325 467,332 467,343 454,352 440,355 430,351"),
    ("Rechter webaanzet · vijfde dwarslus", "438,372 454,365 470,366 480,375 478,389 463,395 444,397 436,387"),
    ("Linker webvoet · lus boven", "79,373 97,367 122,372 144,377 153,389 146,398 124,397 102,390 84,391"),
    ("Linker webvoet · tweede lus", "106,447 130,442 153,445 176,447 187,458 181,469 160,470 139,465 119,466"),
    ("Linker webvoet · derde lus", "143,503 164,500 188,501 207,506 219,517 211,528 187,527 168,523 152,526"),
)

THUMB_FACES = (
    ("Webaanzet · veter langs de linker rand", "386,313 413,306 431,313 414,349 397,378 398,405 412,429 430,443 434,459 419,474 395,454 379,432 368,401 370,366"),
    ("Webaanzet · veter aan de basis", "389,430 428,442 468,467 518,481 561,486 607,492 654,507 701,519 755,533 789,552 781,569 740,552 698,548 646,536 595,522 548,515 502,508 454,500 412,485 382,460"),
    ("Webaanzet · hoge lus links", "385,340 408,334 430,335 441,344 437,355 421,355 406,349 389,357 377,353"),
    ("Webaanzet · middenlus links", "370,384 384,378 406,379 416,391 411,400 393,400 378,397 367,398"),
    ("Webaanzet · lage lus links", "370,424 382,414 406,412 419,423 418,435 404,437 386,433 375,441"),
    ("Webaanzet · onderste lus links", "396,456 424,448 446,449 464,463 459,473 439,474 424,467 410,474 395,474"),
    ("Webvoet · brede lus links", "446,489 470,477 491,470 508,473 513,487 500,493 479,492 462,504 448,506"),
    ("Webvoet · tweede lus", "514,483 534,479 546,486 547,507 542,530 531,535 520,526 521,505"),
    ("Webvoet · derde lus", "588,512 609,491 626,489 639,501 633,513 615,522 605,535 589,535"),
    ("Webvoet · vierde lus", "662,522 677,513 696,511 713,523 707,536 688,546 671,556 657,549"),
    ("Webvoet · lus rechts", "730,553 744,541 765,539 779,544 778,557 768,566 752,574 734,570"),
    ("Korte veter naast het kruis", "722,350 735,349 749,354 753,363 751,380 741,393 727,392 717,383"),
    (X_UNDER, "590,355 610,344 633,340 655,333 675,330 690,335 689,343 677,353 655,359 632,366 613,374 598,371"),
    (X_FRONT, "602,327 618,325 638,332 655,343 671,356 682,370 676,380 666,380 652,369 637,355 621,346 604,341"),
    (THUMB_LEFT, "387,309 409,304 427,298 453,281 471,257 486,245 503,247 505,260 496,281 474,296 463,311 466,325 459,338 451,346 449,377 445,409 443,453 434,459 421,455 421,437 425,397 429,358 430,338 419,332 407,331 392,340 382,333"),
    (THUMB_RIGHT, "517,317 520,300 537,282 555,263 573,251 585,257 577,273 564,290 557,308 565,321 566,332 561,345 560,369 564,410 568,445 573,469 565,476 550,477 543,468 541,447 537,405 537,369 535,349 526,340 522,329"),
)

GUIDES = {"back": BACK_FACES, "palm": PALM_FACES, "thumb": THUMB_FACES}

# Edges visible on both sides of a lace give the local shape of the leather
# beneath it. The polygon ends at the visible edge of each strip or shell.
LACE_SEATS = {
    "back": (
        (BACK_TOP, RAIL, "421,300 481,319 534,343 590,373 581,402 550,394 505,374 465,357 420,340"),
        (BACK_TOP, RAIL, "657,369 684,382 705,399 729,423 723,443 709,461 675,446 650,424"),
        (BACK_LOW, 1, "368,382 400,380 410,398 411,441 391,443 369,425"),
        (BACK_LOW, RAIL, "375,405 452,401 477,418 530,464 541,496 519,495 458,459 410,441 377,426"),
        (BACK_LOW, 1, "666,520 698,514 716,539 707,570 679,570 657,554"),
        (BACK_LOW, RAIL, "590,490 637,505 662,517 679,531 678,542 671,559 650,565 621,552 586,543"),
    ),
    "palm": (
        ("Kroon · derde lus", 1, "143,189 167,190 167,195 157,201 143,200"),
        ("Kroon · derde lus", 1, "195,165 218,163 227,174 220,190 196,188 189,180"),
        ("Rechter webaanzet · rondgaande veter", 1, "391,250 404,252 412,265 402,268 396,264"),
        ("Rechter webaanzet · rondgaande veter", 1, "367,111 400,116 401,153 382,158 362,165 358,176 346,165 352,143 357,127"),
    ),
    "thumb": (
        (THUMB_LEFT, RAIL, "419,357 454,358 455,375 451,399 446,434 439,438 408,429 410,388"),
        (THUMB_RIGHT, RAIL, "521,362 569,359 579,397 576,455 564,477 530,466 517,440"),
    ),
}

# The sides of the rear strand continue on the same curve under the front
# strand. Its outline matters when the front strand is moved.
HIDDEN_CROSS = {
    "back": "620,279 635,274 640,287 645,305 648,327 631,334 628,315 624,298",
    "thumb": "625,343 642,337 664,334 672,344 657,355 644,358 625,365",
}


def patch(shape, coords):
    fill = np.zeros(shape,np.uint8)
    points = np.int32([point.split(",") for point in coords.split()])
    cv.fillPoly(fill,[points],1)
    return fill>0


def face_candidates(side, native, rgb, alpha):
    reported = native==LACE
    r,g,b = rgb.astype(np.int16).transpose(2,0,1)
    warm = (r-b>19)&(g-b>8)&(r>89)&(alpha>180)
    # These tips are continuous with the existing atlas, and darker folds
    # within the photographed windows are retained as part of the lace.
    missed = {
        "back": [
            "728,270 744,274 753,280 766,284 775,295 772,307 766,309 755,301 748,297 737,292",
            "714,378 728,370 744,371 755,379 754,392 741,398 727,394 717,388",
        ],
        "palm": [
            "151,366 160,369 167,375 171,384 162,383 157,378",
        ],
        "thumb": [
            "385,350 391,343 400,341 411,342 419,348 421,356 410,361 400,354 391,359 384,356",
            "376,425 388,417 399,416 409,421 414,430 414,438 405,438 395,433 386,435 378,440",
            "406,455 422,449 441,454 451,464 444,470 430,464 413,467 403,472 394,466",
        ],
    }[side]
    recovered = warm & np.logical_or.reduce([patch(native.shape,coords) for coords in missed])
    return reported | (recovered & np.isin(native,[1,2,4,8,20]))


def close_footprint(mask, size):
    kernel = cv.getStructuringElement(cv.MORPH_ELLIPSE,(size,size))
    return cv.morphologyEx(mask.astype(np.uint8),cv.MORPH_CLOSE,kernel)>0


def register(side,data,assets):
    view = f"first-base-{side}"
    source = np.asarray(Image.open(assets/(view+".webp")).convert("RGBA"))
    native = np.asarray(Image.open(assets/(view+"-cross-fields.png")).convert("RGB"))
    raw = np.asarray(Image.open(assets/(view+"-id.png")).convert("RGB"))
    owner = native[:,:,0].copy()
    alpha = source[:,:,3]
    original = face_candidates(side,owner,source[:,:,:3],alpha)
    shape = original.shape
    faces = [(title,patch(shape,coords)) for title,coords in GUIDES[side]]
    named,rows = partition_cords(original,faces)
    register_cord_contours(data,view,named,rows)
    pieces = {title:piece for piece,title in rows}
    dist,indices = ndi.distance_transform_edt(named==0,return_indices=True)
    nearest = named[tuple(indices)]
    fringe = (alpha>0)&(alpha<254)&(dist<=2.5)
    named[fringe] = nearest[fringe]
    # Continue only the cross pieces that can be followed across both sides
    # of a cord. The visible transparent web openings remain free.
    guides,offset = {"back":(back,BACK),"palm":(palm_buried_post,PALM),"thumb":(thumb,THUMB)}[side]
    post = (mask(guides,offset)>=128)&(alpha>0)
    web = close_footprint((owner==RAIL)&~original,19)
    shell = close_footprint(np.isin(owner,[1,4,5,8])&~original,23)
    shell &= (alpha>0)
    dyed = owner.copy()
    if side!="palm":
        panels = np.asarray(Image.open(assets/(view+"-parts.png")).convert("RGB"))[:,:,0]
        tagged = np.isin(owner,[1,8]) & np.isin(panels,[10,11,12,22])
        dyed[tagged] = panels[tagged]
    shell_visible = (np.isin(owner,[1,4,5,8])&~original&shell)
    here = np.zeros_like(owner)
    if shell_visible.any():
        coord = ndi.distance_transform_edt(~shell_visible,return_distances=False,return_indices=True)
        here[shell] = dyed[tuple(coord)][shell]
    here[web&(alpha>0)] = RAIL
    for title,role,coords in LACE_SEATS[side]:
        ground = (named==pieces[title]) & patch(shape,coords)
        here[ground] = role
        if role==RAIL:
            web |= ground
    # Dorsal and thumb show the post in front. In the palm photo it sits
    # beneath the transverse strips.
    here[post & (~web if side=="palm" else True)] = POST
    if side=="thumb":
        # The free tails project beyond the crest; the apparent rail behind
        # them is open air up to the silhouette visible between the tips.
        open_crest = (
            (THUMB_LEFT, "395,232 511,232 511,260 497,265 486,271 475,275 462,281 449,286 435,299 421,301 395,309"),
            (THUMB_RIGHT, "505,235 580,235 578,263 568,265 559,271 550,282 542,292 531,297 521,295 505,290"),
        )
        for title,coords in open_crest:
            here[(named==pieces[title]) & patch(shape,coords)] = 0
    supported = (named>0)&(alpha>0)
    base = np.where(supported,here,0).astype(np.uint8)
    light = source[:,:,:3] @ np.float32((.27,.55,.18))
    lace_tone = raw[:,:,1].copy()
    if side in ("back","palm"):
        lace_tone = np.rint(128*light/(222 if side=="back" else 221)).clip(10,255).astype(np.uint8)
    lace_tone[native[:,:,1]>0] = native[:,:,1][native[:,:,1]>0]
    new = original & (owner!=LACE)
    lace_tone[new] = np.rint(light[new]*.61).clip(38,205)
    seat_tone = np.zeros_like(owner)
    body_light = np.asarray(Image.open(assets/(view+"-leather-light.webp")).convert("RGB"))
    seat_light = np.zeros_like(body_light)
    for role in np.unique(base):
        if not role:
            continue
        under = base==role
        samples = (dyed==role)&~original&(alpha>=225)
        if not samples.any():
            seat_tone[under] = 128
            continue
        if role in (RAIL,POST):
            # Follow the direction of the leather so a transverse shadow
            # stays at the same height when the lace covering it is lifted.
            horizontal = role==POST if side=="thumb" else role==RAIL
            sigma_x,sigma_y = (22,4) if horizontal else (5,17)
            weights = samples.astype(np.float32)
            support = cv.GaussianBlur(weights,(0,0),sigma_x,sigmaY=sigma_y)
            total = cv.GaussianBlur(weights*native[:,:,1],(0,0),sigma_x,sigmaY=sigma_y)
            estimate = np.divide(total,support,out=np.full_like(total,128),where=support>1e-5)
            seat_tone[under] = np.rint(estimate[under]).clip(42,210)
        else:
            local = local_average(samples.astype(np.float32),light,16)
            mid = np.median(light[samples])
            seat_tone[under] = np.rint(128*(local[under]+6)/(mid+6)).clip(25,228)
            leather = samples & (body_light[:,:,0]>0)
            if leather.any():
                coord = ndi.distance_transform_edt(~leather,return_distances=False,return_indices=True)
                nearest_light = body_light[tuple(coord)]
                spread = local_average(leather.astype(np.float32),body_light[:,:,0].astype(np.float32),13)
                seat_light[under,0] = np.rint(spread[under]).clip(1,255)
                seat_light[under,1] = nearest_light[under,1].clip(118,140)
                seat_light[under,2] = nearest_light[under,2]
    seat = np.dstack((named,base,seat_tone))
    edge = np.dstack((np.where(original,LACE,0),original.astype(np.uint8)*255,
                      np.where(original,lace_tone,0))).astype(np.uint8)
    fade = cv.GaussianBlur(original.astype(np.float32),(3,3),.55)
    blend = new & (base>0) & (alpha>253)
    edge[blend,1] = np.rint(255*fade[blend])
    stack = np.zeros_like(seat)

    if side!="palm":
        crossings = [(pieces[X_UNDER], (named==pieces[X_FRONT]) & patch(shape,HIDDEN_CROSS[side]) & post)]
        if side=="back":
            # The vertical rim lace is visible immediately below the top tie.
            continuation = patch(shape,"730,422 750,426 746,439 737,455 718,455 722,438")
            crossings.append((named[456,729],(named==pieces[BACK_TOP]) & continuation))
            lower_rim = patch(shape,"680,523 704,526 700,544 686,565 664,568 669,548")
            crossings.append((named[530,699],(named==pieces[BACK_LOW]) & lower_rim))
        for rear,cross in crossings:
            seen = named==rear
            stack[cross,0] = rear
            softness = local_average(seen.astype(np.float32),lace_tone.astype(np.float32),8)
            stack[cross,1] = np.rint(softness[cross]).clip(50,206)
    Image.fromarray(seat_light).save(assets/(view+"-cross-lace-seat-light.webp"),lossless=True,method=6)
    for suffix,array in (("seat",seat),("edge",edge),("stack",stack)):
        Image.fromarray(array).save(assets/(view+"-cross-lace-"+suffix+".png"),optimize=True)


def build():
    path = STUDIO/"traces.json"
    data = json.loads(path.read_text())
    for side in GUIDES:
        register(side,data,STUDIO/"assets")
    payload = json.dumps(data,separators=(",",":"))
    path.write_text(payload+"\n")
    tracer = STUDIO/"tracer.html"
    tracer.write_text(re.sub(r"^const DATA = .+;$",lambda _:f"const DATA = {payload};",
                             tracer.read_text(),count=1,flags=re.M))


if __name__=="__main__":
    build()
