"""Separate the red F-Cross web from the photographed black back facing.

Coordinates are for the padded tracer image. The three closed guides follow
visible leather ends. Colour supplies the boundary inside a narrow margin.
"""
import cv2 as cv
import numpy as np
from scipy import ndimage as ndi

WEB=(
    ((448,89),(470,104),(491,119),(519,141),(541,156),(553,173),
     (536,203),(512,206),(484,194),(460,182),(435,171),(420,163),
     (427,148),(436,124),(442,107)),
    ((553,112),(564,122),(569,145),(560,178),(558,207),(554,234),
     (545,259),(537,286),(527,310),(514,331),(504,354),(504,371),
     (500,380),(476,365),(451,351),(438,338),(433,326),(450,303),
     (470,278),(487,257),(500,235),(515,207),(530,173),(543,141)),
    ((553,145),(570,151),(586,166),(592,190),(586,213),(584,234),
     (588,251),(594,276),(603,309),(595,331),(586,339),(573,333),
     (570,313),(568,294),(565,278),(554,254),(547,228),(545,191)),
)
# The outer black facing is continuous under the web, around the lower turn
# and to the right of the red tab. Only pixels in this local reach can change.
WORK_AREA=(
    (432,90),(455,85),(501,108),(550,135),(586,136),(609,173),
    (623,220),(620,282),(614,322),(603,352),(578,368),(543,383),
    (507,395),(477,385),(446,365),(420,347),(420,307),(413,245),
    (419,196),(412,167),(420,126),
)


def filled(outlines, shape):
    mask=np.zeros(shape,np.uint8)
    cv.fillPoly(mask,[np.int32(row) for row in outlines],1)
    return mask.astype(bool)


def refit_web(photo,alpha,owner):
    source=owner.copy()
    # Draw independently as the rails overlap. Filling every loop at once
    # would use an even-odd rule and punch a hole through their crossing.
    guides=np.logical_or.reduce([filled([path],owner.shape) for path in WEB])
    window=filled([WORK_AREA],owner.shape)&(alpha>0)
    r,g,b=photo.astype(np.float32).transpose(2,0,1)
    red=(r-g>23)&(r-b>29)&(r>53)&((g-b)<.42*(r-b))
    covered=ndi.distance_transform_edt(~guides)
    near_guide=covered<27
    connected=cv.morphologyEx(np.uint8(red&window&near_guide),cv.MORPH_CLOSE,
                              cv.getStructuringElement(cv.MORPH_ELLIPSE,(5,5)))
    _,labels,stats,_=cv.connectedComponentsWithStats(connected)
    keep=np.bincount(labels[guides&red&window],minlength=len(stats))>25
    keep[0]=False
    dyed=keep[labels]
    near_red=ndi.distance_transform_edt(~(red&dyed))
    inside=ndi.distance_transform_edt(guides)
    current=source==9
    # Match the entire measured face before carrying its dark, narrow seam
    # under a crossing. Keep disconnected colour cast off the black rim.
    face=window & ((dyed & (red|(near_red<2.8))) |
                   ((inside>=3)&(current|(near_red<5))) |
                   (current&(near_red<3.6)&near_guide))
    candidates=window & np.isin(source,[1,9,10])
    owner[candidates&face]=9
    leaked=candidates&current&~face
    black=window & np.isin(source,[1,10])
    _,closest=ndi.distance_transform_edt(~black,return_indices=True)
    under=source[tuple(closest)]
    owner[leaked]=under[leaked]
    return face


def false_crown_lace(photo,alpha,cords,crown):
    """Photographed dashes in the bent seam inside the thumb crown."""
    r,g,b=photo.astype(np.float32).transpose(2,0,1)
    # Padded tracer coordinates (510,208); convert to original photo pixels.
    # This stitch corridor stops short of the wider, lower binding wraps.
    run=np.zeros(cords.shape,np.uint8)
    cv.polylines(run,[np.int32([(470,169),(478,175),(485,181),(489,189),(486,197)])],False,1,7)
    _,labels,stat,_=cv.connectedComponentsWithStats(np.uint8(cords))
    fleck=(stat[labels,cv.CC_STAT_AREA]<128)&(labels>0)
    gold=(g-b>8)&(r-b>13)&(g>.4*r)
    return (run>0)&crown&fleck&gold&(alpha>160)

# These narrow corridors are only the sewn runs visible in the back photo.
# Restrict reclassification to isolated dye fragments. Actual knots and their
# raised faces cross the same lines and stay attached as lace.
SEAMS=(
    (9,((453,120),(467,126),(480,135),(495,146),(511,158),(528,172))),
    (9,((449,140),(464,147),(479,153),(494,160),(510,170),(522,179))),
    (13,((570,144),(566,162),(560,181),(553,213),(545,235),
         (536,250),(527,265),(520,281),(509,290))),
    (11,((485,319),(473,324),(473,331),(481,338),(493,344),
         (506,339),(515,332))),
)


def dorsal_thread(photo,alpha,owner,face):
    run=np.zeros(owner.shape,np.uint8)
    for width,path in SEAMS:
        cv.polylines(run,[np.int32(path)],False,1,width)
    cord=owner==3
    _,labels,stats,_=cv.connectedComponentsWithStats(np.uint8(cord))
    isolated=(stats[labels,cv.CC_STAT_AREA]<120)&cord
    large=cord & ~isolated
    apart=ndi.distance_transform_edt(~large)>2
    r,g,b=photo.astype(np.float32).transpose(2,0,1)
    gold=(g-b>=7)&(g>=.32*r)&(r>39)
    recovered=(run>0)&face&isolated&apart&gold&(alpha>180)
    # The short lower row turns away from the previous guide. Include the
    # already classified part of each dash so its whole face can be lifted.
    y,x=np.indices(owner.shape)
    end_run=(x>=502)&(x<=522)&(np.abs(y-(176+.72*(x-504)))<=2.45)
    fibre_edge=(owner==9)&(g>=145)&(g>=.59*r)
    short=end_run&face&((owner==6)|(isolated&apart)|fibre_edge)&gold&(alpha>180)
    recovered|=short
    owner[recovered]=6
    return recovered,short
