"""Register the ZPro back leather to the photographed sides."""

import json
import re
from pathlib import Path

import cv2 as cv
import numpy as np
from PIL import Image

from catcher_ii_thumb_photo import contours

STUDIO = Path(__file__).resolve().parents[1] / "customiser" / "mitt-studio"
GALLERY = "https://sskbaseballshop.com/gloves/ssk-limited-edition-andrew-vaughn-zpro-13-baseball-first-base-mitt-zpvaughn-1300cmlblk/"
PANELS = {10: ("back1", "#868783"), 11: ("back2", "#ad342d"), 12: ("back3", "#2968a9")}

# Coordinates follow the visible double-stitched join below the web and the
# separate folded palm edge. Black wrist and web trim use their existing role.
THUMB = {
    11: (
        "111,587 140,548 178,501 205,461 222,418 242,370 265,332 317,316 373,292 "
        "445,278 768,294 820,411 809,545 761,644 706,662 670,653 625,646 583,637 "
        "539,633 498,628 457,625 421,625 383,629 351,638 315,642 275,647 234,646 "
        "194,640 155,635 119,628"
    ),
    10: (
        "410,286 375,304 350,329 336,350 326,374 319,400 317,426 320,451 332,475 "
        "350,496 374,516 402,535 431,551 461,562 493,574 525,583 562,592 596,606 "
        "628,616 666,626 703,637 722,609 766,541 837,465 851,323 726,277 576,264"
    ),
}


def thumb_footprint(shape):
    footprint=np.zeros(shape,np.uint8)
    for role,coords in THUMB.items():
        points=np.int32([pair.split(",") for pair in coords.split()])
        cv.fillPoly(footprint,[points],role)
    return footprint


def build():
    assets=STUDIO/"assets"
    path=STUDIO/"traces.json"
    data=json.loads(path.read_text())
    for side in ("thumb","pinky"):
        view=f"first-base-{side}"
        old=np.array(Image.open(assets/(view+"-id.png")).convert("RGB"))
        raw=old[:,:,0]
        if side=="thumb":
            footprint=thumb_footprint(raw.shape)
            body=raw==1
        else:
            cord_map=np.array(Image.open(assets/(view+"-cord-fields.webp")).convert("RGB"))
            # The side photograph exposes the continuous outside shell. Its
            # separately traced binding, collar, logos and ties are protected.
            frame=np.array(Image.open(assets/(view+"-trace-photo.webp")).convert("RGBA"))
            footprint=np.where(frame[:,:,3]>0,12,0).astype(np.uint8)
            body=cord_map[:,:,0]==1
            old=cord_map
        zones=np.where(body,footprint,0)
        old[zones>0,0]=zones[zones>0]
        old[:,:,1]=footprint
        field=f"{view}-parts.png"
        Image.fromarray(old).save(assets/field,optimize=True)
        info=data["views"][view]
        info["idmap"]=f"assets/{field}"
        info["partsReference"]=GALLERY
        part_ids={name for name,_ in PANELS.values()}
        info["legend"]=[entry for entry in info["legend"] if entry["id"] not in part_ids]
        data["shapes"]=[shape for shape in data["shapes"]
                         if shape["view"]!=view or shape["cat"] not in part_ids]
        for role,(name,colour) in PANELS.items():
            if not np.any(zones==role):
                continue
            label=f"Back {role-9}"
            info["legend"].append(dict(id=name,field=name,index=role,label=label,hex=colour))
            for n,vertices in enumerate(contours(zones==role,8,.55),1):
                data["shapes"].append(dict(view=view,cat=name,name=f"{label} · {n}",pts=vertices))
    serialized=json.dumps(data,separators=(",",":"))
    path.write_text(serialized+"\n")
    tracer=STUDIO/"tracer.html"
    tracer.write_text(re.sub(r"^const DATA = .+;$",lambda _:f"const DATA = {serialized};",
                             tracer.read_text(),count=1,flags=re.M))


if __name__=="__main__":
    build()
