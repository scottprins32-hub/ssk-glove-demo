"""Register the visible SE-CM-3350 straps and the leather beneath their edges."""

import cv2 as cv
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

from catcher_ii_thumb_photo import contours
from zpro_leather_light import lightness, local_average

VIEW = "catcher-3350-back"
SCALE = 1.2
PAD = 24
LACE = 3
RECESS = 25

# Windows separate straps where the photo's cyan values touch. Face pixels
# come from the photographed lace mask, with the last window in front.
FACES = (
    ("Buitenrand · bovenste omslag", "905,199 918,192 930,191 939,208 937,220 924,231 913,229 906,222"),
    ("Buitenrand · tweede omslag", "926,219 941,215 950,227 956,244 948,253 934,259 924,250 924,235"),
    ("Buitenrand · derde omslag", "943,251 960,248 971,264 978,274 973,287 961,290 947,288 943,277"),
    ("Buitenrand · vierde omslag", "955,283 974,280 984,301 985,316 975,324 964,326 955,312"),
    ("Buitenrand · onderste omslag", "968,320 982,312 992,322 998,341 993,355 978,359 968,349"),
    ("Bovenste webaanzet · achter", "655,61 674,59 701,63 719,72 738,86 747,100 733,109 721,87 699,83 670,84"),
    ("Bovenste webaanzet · voor", "645,76 674,76 697,84 710,96 707,111 699,116 687,109 666,105 645,102 637,90"),
    ("Webaanzet · binnenste lus", "665,116 677,112 694,114 721,127 719,140 702,147 678,143 661,133"),
    ("Webaanzet · middelste lus", "577,137 599,135 623,147 637,145 659,146 671,160 670,174 650,176 629,163 624,178 609,195 589,186 584,166 575,157"),
    ("Webaanzet · korte dwarslus", "555,179 582,177 605,179 620,184 617,198 605,209 570,212 552,207 549,193"),
    ("Webaanzet · onderste lus", "542,247 560,227 584,218 598,212 612,211 616,224 607,236 586,250 561,266 550,268 541,258"),
    ("Onderrand web · lus links", "770,505 797,489 806,470 822,461 832,464 834,482 824,506 796,536 771,543 754,535"),
    ("Onderrand web · tweede lus", "805,525 830,502 845,476 843,457 853,446 866,449 878,461 869,483 849,515 825,541 809,545"),
    ("Onderrand web · derde lus", "856,472 879,449 878,433 891,419 906,408 917,418 918,442 901,471 877,494 856,501 845,494"),
    ("Onderrand web · vierde lus", "883,448 904,428 906,408 919,392 932,385 942,392 944,410 936,433 913,462 895,472"),
    ("Onderrand web · lus rechts", "916,436 937,416 947,388 957,389 973,403 972,419 956,440 937,456 919,460"),
    ("Duimrand · buitenste knoop", "747,589 771,564 791,543 812,523 844,504 876,484 914,456 931,442 954,444 946,461 922,491 896,518 876,549 881,568 862,581 843,593 821,625 793,648 776,666 753,675 730,662"),
    ("Losse webveter met knoop", "613,84 625,87 649,99 658,103 671,110 683,119 708,137 740,156 775,176 813,196 832,199 844,198 863,208 880,212 888,225 888,239 879,249 885,267 903,296 924,329 947,365 964,390 980,412 999,444 998,460 987,466 975,455 955,431 936,407 923,385 910,359 895,331 879,305 863,281 854,277 843,279 836,266 826,264 814,259 807,244 802,235 789,228 757,214 728,197 698,180 674,165 650,148 628,133 610,120 606,107"),
    ("Pols · veter over de band", "177,737 186,707 202,709 210,738 230,717 239,727 237,746 214,766 218,778 229,795 239,810 229,827 208,821 193,807 182,791 173,761"),
)

# Extensions of the woven straps under the loose diagonal tie are estimated
# only where both visible ends establish a continuous path.
CROSSINGS = (
    ("Webaanzet · binnenste lus", "656,112 671,118 683,123 696,132", 15),
    ("Webaanzet · middelste lus", "645,151 656,159 668,168", 19),
    ("Onderrand web · vierde lus", "921,417 932,408 945,399 957,392", 14),
    ("Onderrand web · lus rechts", "927,439 941,429 955,417 970,407", 12),
)


def window(shape, coordinates, width=None, pad=PAD):
    points=np.rint(np.float32([p.split(",") for p in coordinates.split()])*SCALE+pad).astype(np.int32)
    result=np.zeros(shape,np.uint8)
    if width:
        cv.polylines(result,[points],False,1,round(width*SCALE))
    else:
        cv.fillPoly(result,[points],1)
    return result!=0


def partition_cords(original, faces):
    named=np.zeros(original.shape,np.uint8)
    rows=[]
    for number,(title,mask) in enumerate(faces,64):
        selected=original & mask
        if np.any(selected):
            named[selected]=number
            rows.append((number,title))
    distance,attach=ndi.distance_transform_edt(named==0,return_indices=True)
    label_images=ndi.label(original & (named==0),structure=np.ones((3,3),bool))[0]
    unnamed=0
    for number,location in enumerate(ndi.find_objects(label_images),1):
        region=label_images[location]==number
        area=np.count_nonzero(region)
        nearest=named[tuple(attach[:,location[0],location[1]])][region]
        closest=np.bincount(nearest,minlength=1).argmax()
        distance_to_window=distance[location][region]
        # At a hand-registered edge, join the rest of the same visible face.
        # Straps with a distinct outline remain independently editable.
        joined=(area<=800 and np.mean(nearest==closest)>.8 and
                np.mean(distance_to_window<=5)>=.8 and distance_to_window.max()<14)
        if joined:
            named[location][region]=closest
        elif area>=25:
            unnamed+=1
            named[location][region]=unnamed
            rows.append((unnamed,f"Veter {unnamed:02d}"))
    assert unnamed<64
    missing=original & (named==0)
    fallback=ndi.distance_transform_edt(named==0,return_distances=False,return_indices=True)
    named[missing]=named[tuple(fallback)][missing]
    used=set(np.unique(named))- {0}
    assert used=={piece for piece,_ in rows}
    return named,rows


def register_cord_contours(data, view, named, rows):
    cutouts=[]
    for piece,title in rows:
        for index,vertices in enumerate(contours(named==piece,8,.50)):
            label=title if not index else f"{title} · vervolg {index+1}"
            cutouts.append(dict(view=view,cat="laces",name=label,piece=piece,pts=vertices))
    data["shapes"]=[shape for shape in data["shapes"]
                    if not (shape["view"]==view and shape["cat"]=="laces")]
    data["shapes"].extend(cutouts)


def register_cords(assets, data, ground):
    source=np.array(Image.open(assets/(VIEW+".webp")).convert("RGBA"))
    native=np.array(Image.open(assets/(VIEW+"-id.png")).convert("RGB"))
    original=native[:,:,0]==LACE
    named,rows=partition_cords(original,[
        (title,window(original.shape,coords)) for title,coords in FACES
    ])
    register_cord_contours(data,VIEW,named,rows)

    # Keep subpixel fibres with their original strap. These pixels are
    # untouched in the base render and are lifted only on a geometry edit.
    distance,attach=ndi.distance_transform_edt(named==0,return_indices=True)
    neighbours=named[tuple(attach)]
    fringe=(source[:,:,3]>0) & (source[:,:,3]<254) & (distance<=3)
    named[fringe]=neighbours[fringe]

    # The cover's exposed edge continues behind the loose tail at the
    # lower web mount. Register its visible run before removing the tail.
    solid=(source[:,:,3]>=128)&~original
    kernel=cv.getStructuringElement(cv.MORPH_ELLIPSE,(31,31))
    support=ndi.binary_fill_holes(cv.morphologyEx(solid.astype(np.uint8),cv.MORPH_CLOSE,kernel)>0)
    under_web=window(original.shape,"882,345 927,345 956,355 978,370 976,383 969,397 962,410 947,430 932,449 911,470 885,490 861,494 849,479 867,431")
    support |= under_web & (source[:,:,3]>0)
    loose=next(piece for piece,title in rows if title=="Losse webveter met knoop")
    free=window(original.shape,"981,390 1000,399 1000,469 971,474 948,443 961,415 971,402")
    free_skin=free & (source[:,:,3]>0) & (neighbours==loose) & (distance<=4)
    named[free_skin]=loose
    support[free_skin | (free & (named==loose))]=False

    # Only the close cast shadow on the same panel lifts with the knot.
    knot=window(original.shape,"773,179 825,175 870,180 913,217 910,259 889,303 847,309 808,284 779,247 761,211")
    shadow=knot & (neighbours==loose) & (distance>0) & (distance<=24) & (native[:,:,0]==2)
    named[shadow]=loose
    surface=(named>0) & support
    substrate=np.where(surface,np.pad(ground,PAD),0).astype(np.uint8)
    # The protected gaps behind the web bars are measured from the adjacent
    # recessed leather, never interpolated from the cyan lace itself.
    diagonal=window(original.shape,"709,250 756,309 787,350 808,390 840,447",10)
    recess=(native[:,:,0]==RECESS) | (diagonal & support)
    substrate[surface & recess]=RECESS
    luminance=lightness(source[:,:,:3])
    seat_tone=np.zeros_like(named)
    light_path=assets/(VIEW+"-leather-light.webp")
    packed=np.array(Image.open(light_path).convert("RGB"))
    repaired=np.zeros_like(packed)
    smooth_weight=(ndi.distance_transform_edt(knot)/24).clip(0,1)
    smooth_weight=smooth_weight*smooth_weight*(3-2*smooth_weight)
    grain_tile=packed[round(158*SCALE)+PAD:round(175*SCALE)+PAD,
                      round(834*SCALE)+PAD:round(854*SCALE)+PAD,1]
    grain_tile=np.where(grain_tile>0,grain_tile,128).astype(np.float32)
    grain_tile=np.rint(128+(grain_tile-128)*.32).clip(123,134)
    ty,tx=np.ogrid[:named.shape[0],:named.shape[1]]
    grain=grain_tile[ty%grain_tile.shape[0],tx%grain_tile.shape[1]]
    for role in np.unique(substrate):
        if not role:
            continue
        face=(substrate==role)
        donors=(native[:,:,0]==role) & (source[:,:,3]>=220) & ~shadow
        if role==RECESS:
            r,g,b=source[:,:,:3].astype(np.float32).transpose(2,0,1)
            grey=.27*r+.55*g+.18*b
            depth=np.where(grey>75,75+(grey-75)*.26,grey)
            seat_tone[face]=np.rint(local_average(donors.astype(np.float32),depth,6)[face]).clip(10,110)
        elif np.any(donors):
            median=float(np.median(luminance[donors]))
            nearby=local_average(donors.astype(np.float32),luminance,14)
            if role==2:
                knot_face=face & knot
                nearby[knot_face]=local_average(donors.astype(np.float32),luminance,21)[knot_face]
            seat_tone[face]=np.rint(128+2.8*(nearby[face]-median)).clip(42,210)
            if role in (2,10,11,22):
                # Continue the surrounding leather's illumination under the
                # lifted cord. Keep the reconstructed layer separate.
                samples=donors & (packed[:,:,0]>0)
                anchor=float(np.median(packed[:,:,2][samples]))
                coordinates=ndi.distance_transform_edt(~samples,return_distances=False,return_indices=True)
                registered=packed[tuple(coordinates)]
                continued=cv.inpaint(
                    registered[:,:,0].copy(),face.astype(np.uint8),4,cv.INPAINT_NS
                )
                if role==2:
                    # Remove the knot's cast shadow as a broad illumination
                    # change. Inpainting alone drags that dark edge along the
                    # old strap, so use the open faces around the shadow.
                    smooth=local_average(samples.astype(np.float32),packed[:,:,0].astype(np.float32),24)
                    mixing=smooth_weight[face]
                    continued[face]=np.rint(continued[face]+(smooth[face]-continued[face])*mixing).clip(10,250)
                factor=np.ones(np.count_nonzero(face),np.float32)
                blend=shadow[face]
                transition=(1-distance[face][blend]/24).clip(0,1)
                transition=transition*transition*(3-2*transition)
                factor[blend]=transition*smooth_weight[face][blend]
                native_diffuse=packed[:,:,0][face]
                diffuse=np.rint(native_diffuse+(continued[face].astype(float)-native_diffuse)*factor)
                repaired[face,0]=diffuse.clip(1,255)
                donor_grain=grain[face] if role==2 else registered[:,:,1][face].clip(118,138)
                native_grain=packed[:,:,1][face]
                repaired[face,1]=np.rint(native_grain+(donor_grain.astype(float)-native_grain)*factor)
                repaired[face,2]=round(anchor)
        else:
            seat_tone[face]=128
    seat=np.dstack((named,substrate,seat_tone))
    edge=np.dstack((np.where(original,LACE,0),original.astype(np.uint8)*255,native[:,:,1])).astype(np.uint8)

    layers=np.zeros_like(seat)
    ids={title:piece for piece,title in rows}
    front=ids["Losse webveter met knoop"]
    for title,line,width in CROSSINGS:
        piece=ids[title]
        seen=(named==piece)
        hidden=(named==front) & window(named.shape,line,width) & support
        # The hidden join must meet the real, exposed end of its cord.
        # Avoid generating an extra floating strand through another gap.
        hidden &= ndi.distance_transform_edt(~seen)<15
        hidden=ndi.binary_propagation(seen,mask=seen|hidden) & hidden
        tone=local_average(seen.astype(np.float32),native[:,:,1].astype(np.float32),9)
        layers[hidden,0]=piece
        layers[hidden,1]=np.rint(np.where(tone[hidden]>8,tone[hidden],114)).clip(40,210)
    Image.fromarray(repaired).save(assets/(VIEW+"-lace-seat-light.webp"),lossless=True,method=6)
    for suffix,array in (("lace-seat",seat),("ribbon-edge",edge),("lace-stack",layers)):
        Image.fromarray(array).save(assets/(VIEW+"-"+suffix+".png"),optimize=True)
