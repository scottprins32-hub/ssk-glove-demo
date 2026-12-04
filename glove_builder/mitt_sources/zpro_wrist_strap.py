"""Trace the ZPro strap visible on the back, thumb and pinky photographs."""

import cv2 as cv
import numpy as np
from PIL import Image

from catcher_ii_thumb_photo import contours

BELT = 22
BADGE = 7
LABEL = "Belt · polsband"
PANELS = {
    "back1": ("Back 1", 10),
    "back2": ("Back 2", 11),
    "back3": ("Back 3", 12),
}
# The black strap and its curved seam are visible on all three original
# photographs. The wrist opening, running trim and badge are separate layers.
STRAPS = {
    "back": (
        "228,791 251,802 269,819 295,832 322,843 354,846 386,842 419,836 "
        "448,824 471,804 489,781 500,756 514,751 533,755 547,762 553,773 "
        "557,785 553,801 543,823 530,843 521,867 512,889 502,916 490,931 "
        "469,944 430,950 396,950 359,950 330,945 307,935 291,916 279,894 "
        "269,872 257,852 245,826 232,807"
    ),
    "thumb": (
        "38,511 63,489 84,468 105,447 129,425 141,410 153,408 170,417 "
        "192,424 213,426 233,420 232,448 226,479 215,509 201,536 181,563 "
        "160,586 135,605 116,619 104,619 93,601 75,578 62,557 48,535"
    ),
    "pinky": (
        "752,409 768,407 786,419 808,437 824,456 838,475 857,492 866,507 "
        "868,526 860,544 850,559 835,569 817,557 808,539 801,526 787,515 "
        "768,503 744,497 738,485 745,469 750,450 750,425"
    ),
}
BADGES = {
    "back": (
        "379,882 382,873 393,865 408,858 429,850 451,843 469,835 484,827 "
        "498,821 504,822 507,827 505,834 499,846 494,850 501,848 509,849 "
        "513,853 511,858 505,864 494,870 480,875 464,881 449,886 432,892 "
        "417,896 404,897 392,895 383,890",
        "326,896 330,890 343,888 363,889 385,890 407,889 426,887 444,884 "
        "455,883 465,890 471,900 470,908 464,915 454,921 439,925 418,929 "
        "395,931 375,934 354,934 339,931 338,926 346,921 353,916 355,914 "
        "349,909 339,905 330,903",
    ),
    "thumb": (
        "40,490 54,478 64,465 78,451 86,445 92,440 101,430 118,423 130,428 "
        "140,436 149,444 160,454 172,465 173,471 167,477 153,479 142,482 "
        "136,488 135,497 131,502 125,504 117,500 107,491 94,482 90,485 "
        "80,492 65,500 53,505 46,503",
    ),
    "pinky": (
        "806,452 816,455 825,460 834,467 841,476 851,485 858,493 860,501 "
        "856,504 850,501 845,495 838,489 829,479 823,471 816,467 810,463",
    ),
}


def register_belt(assets, data, side):
    view = f"first-base-{side}"
    path = assets/(view+"-parts.png")
    field = np.array(Image.open(path).convert("RGB"))
    roles = field[:,:,0]
    source = "-trace-photo.webp" if side in ("back","pinky") else ".webp"
    image = np.asarray(Image.open(assets/(view+source)).convert("RGB"))
    region = np.zeros(roles.shape,np.uint8)
    points = np.int32([pair.split(",") for pair in STRAPS[side].split()])
    cv.fillPoly(region,[points],1)
    red,green,blue = image.astype(np.int16).transpose(2,0,1)
    # Use the measured colour edge of the black leather within the hand
    # outline. A neighbouring cream panel cannot become part of the strap.
    dark = (red-blue<28)&(green<140)
    leather = np.isin(roles,[1,8,10,11,12])
    badge = np.zeros(roles.shape,np.uint8)
    for polygon in BADGES[side]:
        cv.fillPoly(badge,[np.int32([pair.split(",") for pair in polygon.split()])],1)
    emblem = (badge>0)&leather
    belt = (region>0)&dark&leather&~emblem
    overwritten = set(np.unique(roles[belt|emblem]))
    # Keep the originating zone so existing designs keep their exact dye
    # until the strap receives its own colour.
    field[:,:,1][belt] = roles[belt]
    roles[belt] = BELT
    roles[emblem] = BADGE
    field[:,:,1][(badge>0)&(roles==BADGE)] = BADGE
    Image.fromarray(field).save(path,optimize=True)
    info = data["views"][view]
    info["legend"] = [part for part in info["legend"] if part["id"]!="belt"]
    info["legend"].append(dict(id="belt",field="belt",index=BELT,label=LABEL,hex="#656996"))
    info["legend"] = [part for part in info["legend"] if part["id"]!="badge"]
    info["legend"].append(dict(id="badge",field="badge",index=BADGE,label="SSK-logo",hex="#74747e"))
    updated = {"belt": (LABEL,BELT), "badge": ("SSK-logo",BADGE)}
    for category,(label,role) in PANELS.items():
        if role in overwritten:
            updated[category]=(label,role)
    data["shapes"] = [
        row for row in data["shapes"] if row["view"]!=view or row["cat"] not in updated
    ]
    for category,(label,role) in updated.items():
        area = roles==role
        if role==BADGE:
            area &= badge>0
        for index,curve in enumerate(contours(area,8,.55),1):
            name = f"{label} {index}" if category=="belt" else f"{label} · {index}"
            data["shapes"].append(dict(view=view,cat=category,name=name,pts=curve))
