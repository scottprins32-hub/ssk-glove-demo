"""Centres of the blue thread on the 600 px PEKMY044 product photographs."""
import cv2 as cv
import numpy as np

# Runs end at a fold; never connect the two sides of a return through thin air.
PALM_RUNS = [
    [(42,246),(55,228),(78,204),(102,182),(135,154),(165,132),(193,115),(215,103),(245,90)],
    [(45,248),(60,231),(81,208),(105,186),(138,157),(167,136),(196,118),(218,106),(248,93)],
    [(44,247),(54,242),(64,240),(71,240),(79,242),(88,246),(99,254),(108,244),(127,225),(149,205),(175,183),(201,162),(233,148)],
    [(46,249),(56,245),(65,243),(73,244),(81,247),(88,251),(99,258),(111,246),(130,227),(153,206),(177,186),(205,163),(240,151)],
    [(233,148),(230,140),(229,128),(231,117),(235,109),(241,102),(245,98)],
    [(240,151),(235,140),(235,130),(235,120),(239,110),(244,102),(248,98)],
    [(157,294),(177,277),(199,255),(223,232),(246,211),(261,196)],
    [(159,298),(181,278),(202,257),(227,232),(250,210),(264,197)],
]
FRONT_RUNS = [
    [(253,54),(272,51),(292,51),(321,53),(350,57),(382,63),(413,71),(452,83)],
    [(254,59),(276,56),(299,57),(324,59),(352,63),(382,69),(409,76),(450,87)],
    [(259,61),(257,69),(251,80),(243,91),(261,94),(285,98),(310,102),(337,106),(364,113),(374,116),(381,107),(390,99),(403,93),(418,89),(438,88),(453,90)],
    [(256,61),(254,68),(249,78),(240,92),(260,97),(284,101),(309,105),(336,109),(363,116),(376,120),(384,109),(392,102),(405,95),(419,92),(438,91),(453,93)],
    [(206,143),(225,150),(250,157),(277,166),(302,173),(326,180)],
    [(205,148),(225,155),(250,162),(275,171),(302,179),(325,186)],
]

def projected_paths(source,target,runs,key):
    """Clip each open seam to the same triangles that supply its photograph."""
    triangles = []
    for row in range(2):
        for col in range(4):
            for corner in [((0,0),(0,1),(1,1)),((0,0),(1,1),(1,0))]:
                pick=tuple(zip(*[(row+i,col+j) for i,j in corner]))
                src=source[pick]
                triangles.append((src,cv.getAffineTransform(src,target[pick])))
    result=[]
    for run_number, path in enumerate(runs,1):
        run=[]
        def finish():
            if len(run)>1:
                pts=cv.approxPolyDP(np.float32(run),.38,False).reshape(-1,2)
                if cv.arcLength(pts,False)>=4:
                    result.append(dict(view=key,cat='stitch_path',name=f'Webnaad {run_number}',pts=np.round(pts.astype(float),1).tolist(),closed=False,type='polyline'))
            run.clear()
        points=np.float32(path)
        for i,(a,b) in enumerate(zip(points,points[1:])):
            for p in np.linspace(a,b,max(2,int(np.linalg.norm(b-a))+1),endpoint=i==len(points)-2):
                at=(float(p[0]),float(p[1]))
                projected=next((m @ [*at,1] for tri,m in triangles if cv.pointPolygonTest(tri,at,False)>=0),None)
                if projected is None:finish()
                else:run.append(projected)
        finish()
    return result

def register_thumb_crown(shapes, width):
    """Trace the exposed rim inside the foreground lace tips on the 900 px thumb plate.

    The donor camera looks down on the loops; the target camera sees their ends
    in front of the crown. Register both rows to that visible margin, then end
    the inset panel seam at the inner row where the two edges meet.
    """
    rim=np.float32([(617,598),(624,592),(632,586),(655,575),(676,563),(697,553),
                    (723,542),(747,532),(768,520),(790,509),(809,499),(826,487)])
    scale=width/900
    inner=rim.copy()
    inner[:,1]-=5
    inner[-1]=[821,486]
    for shape in shapes:
        row=shape['name']
        if row in ('Webnaad 1','Webnaad 2'):
            curve=rim if row=='Webnaad 1' else inner
            shape['pts']=np.round(curve.astype(float)*scale,1).tolist()
        elif row in ('Webnaad 3','Webnaad 4'):
            path=np.asarray(shape['pts'])/scale
            # At the curved return the old projected line continued through the
            # body of the target rim. Preserve every point on the visible panel.
            clearance=np.interp(path[:,0],inner[:,0],inner[:,1])-path[:,1]
            hidden=np.flatnonzero(clearance<1)
            if len(hidden) and hidden[0]>0:
                cut=hidden[0]
                ratio=(clearance[cut-1]-1)/(clearance[cut-1]-clearance[cut])
                end=path[cut-1]+ratio*(path[cut]-path[cut-1])
                shape['pts']=np.round(np.vstack((path[:cut],end))*scale,1).tolist()
    return shapes
