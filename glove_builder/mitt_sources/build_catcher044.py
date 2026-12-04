"""Catalogue p34 SBN 044. Paths in the 630x700 review frame of the registered view."""
from pathlib import Path
import cv2 as cv
import numpy as np
from PIL import Image
import re,json
from catcher_lighting import photo_light
from catcher_palm_seams import restore_materials

S=Path(__file__).resolve().parents[1]/'customiser/mitt-studio'
A=S/'assets'
fields={10:('back1','Rug 1 · buitenschaal','#ab9678'),11:('back2','Rug 2 · duimplaat','#bd545b'),12:('back3','Rug 3 · bij het web','#c78c42'),13:('back4','Rug 4 · tussen de biezen','#559184'),15:('pinky_loop','Pinklus','#a38497'),14:('thumb_loop','Duimlus','#798493'),19:('uloop','Houder van de verstelband','#6c857b'),18:('adjuster','Verstelband','#987b5a'),16:('welting','Lengtebies tussen de vingerpanelen','#c49b4e'),17:('back5','Rug 5 · pinkrand','#8981b4')}
def region(path):
    # Cubics follow the sewn edges between the knots. No smoothing across corners.
    seq=re.findall(r'[MLCZ]|-?\d+(?:\.\d+)?',path)
    pts=[];i=0
    while i<len(seq):
        cmd=seq[i];i+=1
        if cmd=='Z':break
        n=6 if cmd=='C' else 2
        v=np.asarray(seq[i:i+n],float).reshape(-1,2);i+=n
        if cmd in ('M','L'):pts.append(v[0]);continue
        origin=pts[-1]
        for t in np.linspace(.035,1,29):
            pts.append((1-t)**3*origin+3*(1-t)**2*t*v[0]+3*(1-t)*t*t*v[1]+t**3*v[2])
    dest=np.zeros((1000,900),'uint8')
    cv.fillPoly(dest,[np.rint(np.array(pts)*900/630*16).astype('int32')],1,shift=4)
    return dest>0

# Stroke has an independent material assignment in the underlying map. These
# zones are limited to exposed leather, even when the path passes beneath a tie.
back_fields=[
 (10,'M 14 431 L 14 67 L 606 48 L 611 348 C 566 347 520 369 469 387 C 411 413 356 411 303 377 L 256 329 L 231 286 L 200 285 L 189 351 L 144 399 L 116 423 L 78 432 L 53 454 Z'),
 (11,'M 349 402 C 390 419 438 409 472 395 C 513 379 565 362 588 353 C 577 392 543 425 507 463 C 486 491 457 535 432 553 C 413 564 381 596 371 616 C 357 629 332 630 315 617 C 300 608 296 575 302 551 C 307 532 321 518 329 503 C 339 473 334 453 324 445 L 349 402 Z'),
 (17,'M 76 241 C 61 250 53 275 50 304 C 46 348 49 401 58 436 L 85 426 C 79 401 76 368 75 342 C 72 303 70 262 76 241 Z'),
 (13,'M 76 241 C 90 233 104 244 110 262 C 116 284 116 309 122 339 C 126 365 136 390 143 400 L 115 421 L 85 426 C 79 397 75 361 74 334 C 73 306 70 260 76 241 Z'),
 (13,'M 142 182 C 123 187 115 209 115 239 C 111 282 117 322 124 355 C 129 375 138 392 143 399 L 150 388 C 137 363 131 326 130 296 C 127 252 126 207 142 182 Z'),
 (12,'M 142 182 C 162 178 172 193 174 211 C 177 239 174 266 180 292 C 182 320 189 345 196 362 C 179 370 163 380 150 388 C 136 362 131 331 130 295 C 127 247 128 206 142 182 Z'),
 (12,'M 178 204 C 184 173 206 150 220 149 C 241 150 237 184 238 206 C 238 238 242 261 253 284 C 239 280 218 278 201 287 C 193 291 189 307 187 321 C 180 295 173 244 178 204 Z')]
pinky_fields=[
 (10,'M 3 284 L 113 247 C 139 235 167 224 185 217 C 201 213 211 210 220 207 C 174 218 114 254 106 293 C 99 319 113 340 145 336 C 165 335 192 320 210 310 C 180 334 156 354 149 373 C 140 393 159 406 180 402 C 202 402 226 390 244 382 C 229 401 223 422 230 440 C 248 469 282 471 311 463 C 374 453 438 423 484 390 C 514 382 543 367 569 350 C 590 337 605 331 624 319 L 640 557 L 103 557 L 4 421 Z'),
 (12,'M 104 310 C 111 275 168 233 224 207 L 237 219 C 244 237 255 250 266 257 C 237 271 189 307 157 324 C 128 340 106 329 104 310 Z'),
 (13,'M 152 378 C 189 345 269 271 350 239 C 366 246 375 260 380 271 C 338 304 286 348 243 372 C 198 400 171 405 152 388 Z'),
 (12,'M 151 378 C 146 363 158 341 176 322 C 208 285 290 237 342 227 L 351 239 C 278 269 191 342 151 378 Z'),
 (13,'M 235 434 C 225 419 235 396 251 379 C 293 337 361 300 409 284 C 413 292 421 300 429 306 C 384 329 286 390 235 434 Z'),
 (17,'M 235 434 C 278 403 363 339 429 306 C 454 326 471 354 483 383 C 442 403 392 428 349 445 C 294 468 253 459 235 442 Z')]
thumb_fields=[
 (11,'M 29 245 C 40 210 55 193 85 198 C 107 203 135 205 151 196 C 173 200 192 208 211 205 C 235 204 258 214 270 226 C 245 253 240 284 245 315 C 248 344 262 363 269 388 C 275 412 272 439 253 461 L 231 474 C 207 470 181 458 156 443 C 128 425 105 409 86 393 C 54 373 38 354 33 333 C 28 309 26 272 29 245 Z')]

def draw_fields(side,ids):
    field=ids.copy();skin=np.isin(ids,[1,8])
    for key,p in {'back':back_fields,'pinky':pinky_fields,'thumb':thumb_fields,'palm':[]}[side]:
        field[region(p)&skin]=key
    if side=='back':
        hood=region('M 188 306 C 188 289 210 280 240 280 L 254 283 C 266 315 288 351 317 377 L 308 420 C 295 441 255 463 233 463 C 223 408 196 350 188 306 Z')
        field[hood&skin]=ids[hood&skin]
    if side=='thumb':
        # The rails begin on the web side of the channel. The folded edge of
        # the thumb plate and the area under the crossing lace are still Back 2.
        face=region('M 235 215 C 253 220 261 223 268 230 C 245 253 242 281 247 308 C 248 324 256 340 261 352 C 268 372 278 389 279 408 C 279 432 263 449 245 461 L 231 469 L 213 443 L 211 366 Z')
        field[face&np.isin(ids,[1,2,8])]=11
    # The adjustable tongue and the thumb loop lie above the sewn panels.
    extras={
      'back':[
        (18,'M 84 357 C 94 360 102 377 111 390 L 134 427 L 139 431 L 128 434 C 116 417 98 387 84 357 Z'),
        (18,'M 138.67 450.67 C 145 452 154 452 160.67 451.67 C 164.33 460 167.67 467 173.33 474.33 C 180 485.33 186 495 191 504 C 193 509.67 194 516.33 193 521 C 188.33 523 181.67 520 175.67 515 C 168 503 159.67 487 153 477.67 C 147 467.33 142 457 138.67 450.67 Z'),
        (19,'M 127.33 440.33 C 128 435.67 130.67 432.67 134.33 431.67 C 140.33 432.33 147.67 433.33 152.67 434.33 C 157.33 439 159.67 445 162.33 450.33 C 156.33 452.67 147 451.67 138.33 450.33 C 133 449 128.33 447 126 445.33 Z'),
        (15,'M 21 423.75 C 21.25 416 24.75 412.25 31.5 415 C 35 416.75 36.25 422.5 37.75 428.5 L 54.5 482.5 L 58 487.25 L 62.5 487.75 L 73.5 498.25 L 71.75 502 L 75.75 509 L 66.25 513.75 L 57.5 517 L 49.5 512.75 L 42 517.75 L 37.75 499.25 L 40.25 494.75 C 34.75 475.75 26.5 449 21 423.75 Z'),
        (14,'M 407 553 L 434 533 C 439 539 443 545 449 553 L 438 576 L 427 585 L 414 579 C 421 573 424 567 425 565 L 412 548 Z')],
      'thumb':[(14,'M 42 361 C 53 369 61 372 74 372 L 89 380 C 105 391 126 403 141 413 C 148 420 151 430 151 442 L 146 443 L 129 432 C 116 433 107 446 99 450 L 86 441 L 66 418 L 48 396 L 42 384 Z')],
      'pinky':[(15,'M 525 342.25 C 526.25 337 527.25 334.75 531.25 334.5 L 550.75 334 C 554 335.25 554 336.5 555.25 338.5 L 566.75 332.75 C 580.25 327.5 596.5 318.5 603.5 315.75 C 607 315.25 611 319.75 612.25 324.75 C 612.5 329.25 606.5 335.5 599.25 340.75 L 592.25 347.75 C 592.5 354.75 591 361 587 365.75 L 577.5 372.5 L 574.75 378 L 570.5 381.25 L 564 383 L 562.75 373.25 L 560.75 366.5 L 556.25 369.75 L 553.25 369 L 549.75 365.5 L 545 366.75 C 537.75 365.75 531 364.25 526.25 361.75 L 525 359 Z'),(18,'M 349 320 C 347 315 354 306 363 296 L 409 253 L 417 245 L 424 248 L 428 258 C 412 265 402 279 388 291 L 365 314 C 359 320 353 324 349 320 Z'),
                (19,'M 418 243 C 418 237 423 233 428 233 C 432 233 435 237 436 241 L 442 255 C 435 264 428 268 421 270 C 419 261 416 249 418 243 Z')]}
    for numeric,path in extras.get(side,[]):
        mask=region(path)&skin
        field[mask]=numeric
    # The pale longitudinal cut welts are a different component from the
    # turned wrist binding. Limit them to the two seams seen in the photograph.
    welts={
        'back':['76,241 72,259 71,283 71,310 72,332 74,356 76,379 79,398 84,427',
                '142,181 136,191 132,212 127,243 127,259 129,281 131,303 134,330 138,355 143,375 149,389'],
        'pinky':['151,378 167,369 192,345 211,328 238,307 261,289 280,277 315,255 344,237',
                 '235,435 249,425 262,414 281,399 295,391 324,369 361,345 391,328 425,306']}
    for route in welts.get(side,[]):
        marks=np.zeros_like(ids);pts=np.array([p.split(',') for p in route.split()],float)/.7
        cv.polylines(marks,[np.rint(pts).astype('int32')],False,1,16)
        field[(marks>0)&(ids==4)]=16
    if side=='back':
        # The dark red opening of the wrist is a view into the lining.
        wrist=region('M 216 474 C 219 456 254 446 282 439 C 304 441 323 457 326 480 C 331 498 315 520 295 529 C 270 539 237 533 224 518 C 218 505 216 490 216 474 Z')
        field[wrist&np.isin(ids,[2,5])]=5
    return field

def build():
    data=json.loads((S/'traces.json').read_text())
    for side in ['back','thumb','pinky','palm']:
        key='catcher-'+side
        im=np.array(Image.open(A/(key+'.webp')).convert('RGBA'));orig=np.array(Image.open(A/(key+'-id.png')).convert('RGB'))
        ids=orig[:,:,0]
        field=restore_materials(ids) if side=='palm' else draw_fields(side,ids)
        correction=np.full(ids.shape,128,'uint8')
        if side in ('back','palm'):
            source=Image.open(A/f'{key}-product.jpg').convert('RGB')
            correction,_,_,n=photo_light(np.array(source),im,ids)
            print(key,'photo inliers',n,'illuminated',np.sum(correction!=128))
        out=np.dstack((field,correction,orig[:,:,2]))
        name=f'{key}-catalogue-id.png'
        Image.fromarray(out).save(A/name,optimize=True)
        view=data['views'][key];view['idmap']='assets/'+name
        oldlegend=[k for k in view['legend'] if k['id'] not in {v[0] for v in fields.values()}]
        if side=='back' and not any(k['id']=='badge' for k in oldlegend):
            oldlegend.append(dict(id='badge',field='badge',label='SSK-logo',hex='#555555',index=7))
        view['legend']=oldlegend[:]
        for i,v in enumerate(oldlegend):
            if 'index' not in v:v['index']=i+1
        for numeric,(role,title,hexcode) in fields.items():
            if not np.any(field==numeric):continue
            view['legend'].append(dict(id=role,field=role,index=numeric,label=title,hex=hexcode))
            data['shapes']=[s for s in data['shapes'] if not (s['view']==key and s['cat']==role)]
            paths,_=cv.findContours(np.uint8(field==numeric),cv.RETR_EXTERNAL,cv.CHAIN_APPROX_NONE)
            for i,path in enumerate(sorted(paths,key=cv.contourArea,reverse=True)):
                if cv.contourArea(path)<13:continue
                pts=cv.approxPolyDP(path,.65,True).reshape(-1,2)
                if len(pts)>2:data['shapes'].append(dict(view=key,cat=role,name=f'{title} {i+1}',pts=pts.tolist()))
    js=json.dumps(data,separators=(',',':'))
    (S/'traces.json').write_text(js+'\n')
    p=S/'tracer.html';p.write_text(re.sub(r'^const DATA = .+;$',lambda _: 'const DATA = '+js+';',p.read_text(),count=1,flags=re.M))
if __name__=='__main__':build()
