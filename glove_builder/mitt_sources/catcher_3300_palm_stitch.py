"""Recover the visible double stitching from the photographed 3300 palm."""

import json
import re

import cv2 as cv
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

from build_pim_catcher_back import PAD, STUDIO, mask
from catcher_ii_thumb_photo import contours
from zpro_leather_light import lightness, local_average

VIEW = "catcher-3300-palm"
RETIRED = {"Stiksel 6", "Stiksel 16", "Stiksel 169", "Stiksel 266", "Stiksel 269"}
# Both rows are contained in each camera-aligned corridor. The close-up
# confirms which dark marks form stitches and where the rows end.
RUNS = (
    (15, "168,127 211,117 254,106 305,96 352,90 403,82 447,77 501,74"),
    (16, "195,183 231,178 273,171 322,162 367,155 412,149 465,145 479,145"),
    (16, "218,248 247,241 285,233 330,225 375,217 420,209 464,205 488,202"),
    (16, "258,343 301,337 341,327 377,319 415,308 443,300 470,296"),
    (16, "241,365 247,391 258,409 279,420 312,424 350,424 385,420 427,410 "
         "464,398 492,384 518,365 534,344 544,321 544,305 539,289 531,280"),
)


def recover(photo, owner):
    r,g,b = photo[:,:,:3].astype(np.float32).transpose(2,0,1)
    luma = lightness(photo[:,:,:3])
    search = np.pad(np.logical_or.reduce([
        mask((owner.shape[0]-2*PAD,owner.shape[1]-2*PAD),path,width)
        for width,path in RUNS
    ]),PAD)
    # Restrict detection to the photographed hide. Do not recruit the edge of
    # a lace, the punched slit, or the ink of the palm stamp.
    skin = np.isin(owner,[2,24])&(photo[:,:,3]>240)
    guard = ndi.binary_erosion(skin|((owner==6)&(photo[:,:,3]>240)),iterations=2)
    same_hide = local_average(skin.astype(np.float32),luma,3.8)
    relief = same_hide-luma
    candidate = search&skin&guard&(relief>2.65)&(g>21)&(b-g>-12)
    # Reject one-pixel noise and require a photographed dark centre for each
    # small island. Its softer fibres are retained in the returned coverage.
    labels,_ = ndi.label(candidate,structure=np.ones((3,3),bool))
    accepted = np.zeros_like(candidate)
    for index,box in enumerate(ndi.find_objects(labels),1):
        segment = labels[box]==index
        count = np.count_nonzero(segment)
        if count>=3 and count<=110 and np.max(relief[box][segment])>=4.0:
            accepted[box] |= segment
    return accepted, relief, same_hide


def build():
    assets = STUDIO/"assets"
    def read(suffix):
        return np.array(Image.open(assets/(VIEW+suffix)))
    photo = read(".webp")
    fields = read("-id.png")
    raw = fields[:,:,0].copy()
    packed_light = read("-leather-light.webp")
    thread = read("-thread.png")
    added,relief,light = recover(photo,raw)
    # This smooth fold is visible above the middle pair in both photos.
    # Preserve its tonal detail in the leather without giving it thread dye.
    fold = np.zeros_like(raw)
    cv.fillPoly(fold,[np.int32([(504,185),(530,183),(551,183),(576,183),
                              (601,184),(602,193),(579,193),(553,193),(530,194),(505,197)])],1)
    crease = (fold>0)&(raw==6)&(thread[:,:,0]==2)
    added &= fold==0
    fields[crease,0] = 2
    fields[crease,1] = thread[crease,1]
    thread[crease] = 0
    packed_light[crease,1] = np.rint(128-3.1*relief[crease]).clip(75,151)
    trace = STUDIO/"traces.json"
    data = json.loads(trace.read_text())
    rows = []
    pieces = np.zeros_like(thread)
    for index,points in enumerate(contours(added,1.8,.26),1):
        footprint = np.zeros_like(raw)
        cv.fillPoly(footprint,[np.rint(points).astype(np.int32)],1)
        here = (footprint>0)&added
        pieces[here,0] = index%256
        pieces[here,1] = index//256
        rows.append(dict(view=VIEW,cat="stitching",name=f"Naadsteek {index}",pts=points,dash=index))
    added &= (pieces[:,:,0]>0)|(pieces[:,:,1]>0)
    for role in (2,24):
        row = added&(raw==role)
        if not row.any():
            continue
        sample = (raw==role)&(packed_light[:,:,0]>0)&~added
        anchor = np.median(packed_light[:,:,2][sample])
        thread[row,0] = role
        thread[row,1] = np.rint(128+2.8*(light[row]-anchor)).clip(22,231)
        packed_light[row,0] = np.rint(160+2*(light[row]-anchor)).clip(1,255)
        packed_light[row,1] = 128
        packed_light[row,2] = int(anchor)
    thread[added,2] = np.rint(255*np.clip(.25+(relief[added]-2.65)*.094,.25,.88))
    fields[added,0] = 6
    fields[added,1] = np.rint(138-2.7*relief[added]).clip(75,139)
    for suffix,array in (("id",fields),("thread",thread),("pieces",pieces)):
        Image.fromarray(array).save(assets/(VIEW+"-stitch-refit-"+suffix+".png"),optimize=True)
    Image.fromarray(packed_light).save(assets/(VIEW+"-stitch-refit-light.webp"),lossless=True,method=6)
    data["shapes"] = [s for s in data["shapes"] if not
                      (s["view"]==VIEW and s["cat"]=="stitching" and (s.get("dash") or s["name"] in RETIRED))]
    data["shapes"].extend(rows)
    payload = json.dumps(data,separators=(",",":"))
    trace.write_text(payload+"\n")
    tracer = STUDIO/"tracer.html"
    tracer.write_text(re.sub(r"^const DATA = .+;$",lambda _:f"const DATA = {payload};",
                             tracer.read_text(),count=1,flags=re.M))


if __name__=="__main__":
    build()
