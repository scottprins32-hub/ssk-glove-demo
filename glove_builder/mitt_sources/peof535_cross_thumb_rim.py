"""Front lace turns over the gold bound opening, in PEOF535 photo 4."""

import cv2 as cv
import numpy as np
from peof535_pinky import curve, fill
from peof535_web_finish import guide_mask
from scipy import ndimage as ndi

# Only the portions crossing the bound rim need a closing guide. Other parts
# of these same strands are resolved from the source dye by the caller.
TURNS = [
    # Twice the thinner tan securing straps turn out from under the end
    # of the red crossbar and lie in front of the gold edging.
    "M 337 311 L 349 301 L 359 309 L 352 319 L 349 322 L 338 316 Z",
    "M 385 278 L 401 264 L 411 270 L 415 285 L 400 278 L 388 286 Z",
    # The loose standing lace crosses the rim on its way down the outside.
    "M 597 115 Q 608 150 619 180 L 625 212 L 620 228 Q 609 199 601 173 L 581 119 Z",
    "M 219 388 C 219 376 222 362 232 355 Q 239 349 248 353 L 251 359 Q 238 362 235 375 L 232 394 Z",
    "M 263 397 Q 263 378 270 363 Q 276 354 287 357 L 295 360 Q 281 369 280 380 L 278 397 Z",
    "M 306 387 Q 304 371 306 355 Q 308 346 320 344 L 331 340 Q 319 351 319 362 L 323 383 Z",
    "M 351 364 C 344 354 339 345 338 333 Q 339 322 348 318 L 356 313 Q 349 325 353 335 L 362 355 Z",
    "M 381 332 Q 372 318 359 310 L 352 305 L 363 294 Q 376 299 389 315 L 392 322 Z",
    "M 411 296 Q 407 286 406 270 L 395 269 L 404 259 L 413 254 Q 416 254 417 266 L 425 293 Z",
    "M 448 257 L 441 240 Q 438 230 440 224 L 451 216 Q 449 227 455 241 L 460 253 Z",
    "M 484 226 L 479 209 Q 476 200 481 195 L 491 188 Q 491 201 497 219 L 495 227 Z",
    "M 524 200 Q 519 191 523 177 L 524 168 L 536 167 Q 538 177 538 185 L 535 201 Z",
    "M 519 165 L 530 155 Q 549 166 564 185 L 573 195 L 564 205 Q 556 199 550 189 Z",
    "M 558 183 Q 568 171 578 170 L 590 175 Q 579 186 571 198 Z",
    "M 245 33 L 259 25 C 285 49 316 73 343 103 L 335 115 Q 380 155 419 201 L 452 233 L 442 244 Q 402 197 370 162 L 312 103 Z",
]
LEFT_TURNS = [
    "M 140 304 Q 143 296 156 287 L 165 282 L 166 294 Q 155 305 147 317 Z",
    "M 138 260 Q 143 249 153 243 L 161 239 L 161 247 Q 151 254 142 267 Z",
    "M 146 212 Q 150 201 162 198 L 178 199 L 178 208 L 153 215 Z",
    "M 149 182 Q 155 171 169 169 L 177 171 L 177 180 L 153 189 Z",
    "M 158 151 Q 164 141 179 140 L 186 142 L 183 151 L 162 158 Z",
    "M 176 115 Q 180 104 197 98 L 201 102 Q 191 114 179 121 Z",
    "M 184 96 L 196 85 C 210 88 219 97 231 102 L 225 110 Z",
    "M 200 85 L 212 77 Q 224 80 245 94 L 237 103 Z",
]
RIM = [
    (
        13,
        "198,360 221,368 250,375 277,372 308,363 334,352 358,334 380,312 399,291 421,267 444,245 466,223 489,204 510,189 527,176 538,171 550,169 560,170 574,175 590,185 604,197",
    ),
    (
        10,
        "145,311 143,294 142,267 143,242 145,225 149,203 155,181 163,155 173,133 188,109 204,92 223,75 242,59",
    ),
]


def binding_mask(rgb, cords):
    shape = cords.shape
    rim = np.zeros(shape, bool)
    for radius, route in RIM:
        rim |= guide_mask(route, radius, shape)
    front = np.zeros(shape, bool)
    for spec in TURNS + LEFT_TURNS:
        front |= fill(curve(spec), shape)
    # Both leathers are warm. Within a narrow uncertainty band the paler,
    # rounded strip separates from the darker tan face of the foreground wrap.
    # Sample each side of the drawn boundary locally, including its real shadow.
    r, g, b = rgb.transpose(2, 0, 1)
    zone = cords & rim
    kernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, (7, 7))
    fixed = cv.erode(front.astype(np.uint8), kernel) != 0
    outside = cv.dilate(front.astype(np.uint8), kernel) == 0
    feature = 0.32 * g + 0.32 * b + 0.36 * (g - r)

    def nearest(mask):
        indices = ndi.distance_transform_edt(
            ~mask, return_indices=True, return_distances=False
        )
        return cv.GaussianBlur(feature[tuple(indices)], (0, 0), 1)

    loose = nearest(zone & fixed)
    bound = nearest(zone & outside)
    distance = cv.distanceTransform(
        front.astype(np.uint8), cv.DIST_L2, 5
    ) - cv.distanceTransform((~front).astype(np.uint8), cv.DIST_L2, 5)
    score = np.abs(feature - bound) - np.abs(feature - loose) + 8 * distance
    in_front = fixed | (~outside & (score > 0))
    return zone & ~in_front
