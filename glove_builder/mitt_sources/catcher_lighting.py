import cv2 as cv
import numpy as np

def photo_light(source,plate,ids):
    # Compare broad leather illumination while excluding cream laces, lettering
    # and empty space from the estimate. Fine grain remains on its original plate.
    cv.setRNGSeed(44)
    rgb=plate[:,:,:3].copy();rgb[plate[:,:,3]<128]=255
    def equalized(a):
        return cv.createCLAHE(clipLimit=2.5).apply(cv.cvtColor(a,cv.COLOR_RGB2GRAY))
    sift=cv.SIFT_create(nfeatures=8500,contrastThreshold=.014)
    kp1,d1=sift.detectAndCompute(equalized(source),None)
    kp2,d2=sift.detectAndCompute(equalized(rgb),None)
    pairs=[p for p,q in cv.BFMatcher().knnMatch(d1,d2,k=2) if p.distance<.79*q.distance]
    points=lambda keys,indices:np.float32([keys[i].pt for i in indices])
    a=points(kp1,[p.queryIdx for p in pairs]);b=points(kp2,[p.trainIdx for p in pairs])
    H,inliers=cv.findHomography(a,b,cv.USAC_MAGSAC,4)
    if H is None or inliers.sum()<50:raise ValueError('Insufficient matching photo landmarks')
    hh,ww=ids.shape
    warped=cv.warpPerspective(source,H,(ww,hh),borderValue=(255,255,255))
    flow=cv.DISOpticalFlow_create(cv.DISOPTICAL_FLOW_PRESET_MEDIUM)
    flow.setFinestScale(1)
    shift=flow.calc(equalized(rgb),equalized(warped),None)
    yy,xx=np.indices((hh,ww)).astype('float32');x,y=shift.transpose(2,0,1)
    aligned=cv.remap(warped,xx+x,yy+y,cv.INTER_LINEAR,borderMode=cv.BORDER_CONSTANT,borderValue=(255,255,255))
    r,g,b=aligned.astype('float32').transpose(2,0,1)
    shell=(ids==1)&(plate[:,:,3]>245)
    red=(r>1.3*g)&(r>1.24*b)&(r>52)
    source_mask=(shell&red).astype('float32')
    def blur(a):return cv.GaussianBlur(a,(0,0),12)
    strength=blur(source_mask);native=blur(shell.astype('float32'))
    Y=np.dot(aligned[...,:3],[.27,.55,.18]).astype('float32')
    photo=blur(Y*source_mask)/np.maximum(.001,strength)
    old=np.dot(rgb,[.27,.55,.18]).astype('float32')
    base=blur(old*shell)/np.maximum(.001,native)
    good=shell&(strength>.5)
    median=lambda a:np.median(a[good])
    delta=(photo/median(photo)-base/median(base))*115
    edge=cv.distanceTransform(shell.astype('uint8'),cv.DIST_L2,5)
    weight=np.clip(edge/10,0,1)*np.clip((strength-.16)/.5,0,1)
    adjustment=np.rint(np.clip(delta,-37,37)*weight).astype('int16')
    return (128+adjustment).astype('uint8'),aligned,good,int(inliers.sum())
