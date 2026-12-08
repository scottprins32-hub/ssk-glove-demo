"""The study webs on the thumb side, the palm and the back: leather that matches the glove, cut to the glove.

Codex fitted the photographed SMS and Sasaki webs, and the generated Basket
web, to the thumb side, the palm and the back. Two things in those layers did not sit
right (a third on the palm: the photographs' broad glare, see RELIEF):

- The web's leather kept the photograph's speckle, most of all in recessed
  fields, while the glove beside it is smooth leather with a fine grain. Here
  the speckle is taken out of the leather's light (folds, recesses and stitch
  grooves stay), and the glove's own grain is laid in, from the same texture
  at the same place and strength the engine uses for the traced panels. The
  photographed picture takes the same change.
- A corner of a fitted web can reach past the glove's outline. It is cut to
  the place a web has on this side.

Reads Codex's layers as committed (SOURCE), so running it again gives the
same result.

    python3 scripts/refine_study_webs.py [--check] [--view thumb|palm|back] [web...]
"""
import argparse, io, json, subprocess, sys
from pathlib import Path
import cv2
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import derive_thumb_web_estimates as estimates

ROOT = Path(__file__).resolve().parents[1]; APP = ROOT / 'glove_builder/customiser'; STUDIES = APP / 'web-studies'
# How speckled leather is, in tone levels: below the first it is smooth, above the second it is a
# speckled field. Set per side on the SMS web (its 35th and 80th percentile), because each side's
# photograph was scaled differently; the palm has no speckle and takes the thumb's scale.
SPECKLE = {'thumb': (3.56, 6.73), 'palm': (3.56, 6.73), 'back': (5.22, 9.28)}
WEBS = ['sms', 'sasaki-1', 'sasaki-2', 'basket']       # the study webs
VIEWS = ['thumb', 'palm', 'back']     # the sides they are refined on
TRACE = {'thumb': 'nativeHContour', 'palm': 'nativePalmTrace', 'back': 'nativeBackTrace'}
CUT = {'thumb', 'palm'}       # the sides on which a fitted web is cut to the glove
DATA = {'back': 'glove'}      # the back's data file is glove-data.json
RELIEF, RELIEF_WIDTH = {'palm': .45}, 9      # how much of the photograph's broad light a side keeps, and how wide "broad" is (pixels)
GENERATED = {'basket'}        # drawn, not photographed: one picture without separate light and trim layers
CLOUDS, CLOUD_BAND = {'basket': .5}, (10, 32)     # how far a web's soft clouds are eased, and between which widths (pixels) a cloud lies
SOURCE = '3f01a5d3'           # Codex's commit the fitted layers are read from
GRAIN, GRAIN_SCALE, MIDTONE = 12, .30, 248      # the engine's traced-leather grain (glove-engine.js)
EVEN_PASSES, EVEN_STEP, EVEN_REACH = 4, 24, 12      # the edge-keeping blur: passes, the tone step it keeps, its reach in pixels
PANEL_DETAIL, RECESS_DETAIL = .85, .05               # how much of its own relief smooth and speckled leather keep


def committed(name):
    blob = subprocess.run(['git', 'show', f'{SOURCE}:glove_builder/customiser/web-studies/{name}'], cwd=ROOT, capture_output=True, check=True).stdout
    return np.array(Image.open(io.BytesIO(blob)))


def grain_field(shape, box, height):
    """The engine's leather grain (leatherGrain) over this layer's place in the view."""
    size = max(128, round(height * .5))
    tile = np.array(Image.open(APP / 'assets/hd-material-r02/leather-texture.webp').convert('RGB').resize((size, size), Image.BILINEAR))[:, :, 0].astype(np.float64)
    tile = np.clip((tile - tile.mean()) / max(1, tile.std()), -2.6, 2.6)
    def wrap(v): v = np.mod(v, 2 * size); return np.where(v < size, v, 2 * size - 1 - v)
    ys = wrap(np.arange(shape[0]) + box[1]); xs = wrap(np.arange(shape[1]) + box[0])
    return tile[np.ix_(ys, xs)]


def refine(slug, view, check):
    insert = committed(f'{slug}-{view}-insert.webp')
    box = json.loads((STUDIES / 'placement.json').read_text())[view]
    thumb = estimates.load(DATA.get(view, view))          # this side's data (named for the first side this was written for)
    alpha = insert[:, :, 3] > 0
    if slug in GENERATED:
        # one picture, no separate light: the page reads the leather's light off its red (tintLeather)
        fields = light = None
        red = insert[:, :, 0].astype(np.float32)
        leather = alpha & ((red - np.maximum(insert[:, :, 1], insert[:, :, 2])) / np.maximum(red, 1) > .18)
        tone = red
    else:
        fields = committed(f'{slug}-{view}-fields.webp'); light = committed(f'{slug}-{view}-light.webp')
        cord, thread = fields[:, :, 0] / 255., fields[:, :, 1] / 255.
        leather = alpha & (cord + thread < .5)
        tone = light[:, :, 0].astype(np.float32)

    # --- the leather's light without the photograph's speckle
    # lace and thread pixels take the leather beside them first, so they do not bleed in
    _, lab = cv2.distanceTransformWithLabels((~leather).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    ys, xs = np.nonzero(leather); nearest = np.zeros((lab.max() + 1, 2), np.int32); nearest[lab[ys, xs]] = np.stack([ys, xs], 1)
    fy, fx = np.nonzero(~leather); sy, sx = nearest[lab[fy, fx]].T; filled = tone.copy(); filled[fy, fx] = tone[sy, sx]
    # The speckle goes first. What is left of it is cloudiness in the recessed
    # fields; the raised panels were smooth. So each pixel is evened toward
    # its surroundings as far as the leather there was speckled, and no
    # further: a raised panel keeps its folds, a recessed field comes out
    # even. The surroundings are taken with an edge-keeping blur, so the
    # step from a panel down into a recess stays where it is.
    calm = cv2.medianBlur(filled, 5)
    around = calm.copy()
    for _ in range(EVEN_PASSES): around = cv2.bilateralFilter(around, 0, EVEN_STEP, EVEN_REACH)
    speckle = cv2.GaussianBlur(np.abs(filled - calm), (0, 0), 4)
    lo, hi = SPECKLE[view]
    rough = np.clip((speckle - lo) / max(1e-3, hi - lo), 0, 1)
    keep = PANEL_DETAIL + (RECESS_DETAIL - PANEL_DETAIL) * rough * rough * (3 - 2 * rough)
    calm = around + keep * (calm - around)
    if slug in GENERATED: calm = filled.copy()      # drawn leather has no speckle; its fine detail is the weave's creases
    if view in RELIEF and slug not in GENERATED:
        # The palm photographs carry broad glare and shadow across the web that
        # the glove beside it does not have. The broad light is pulled toward
        # the leather's own middle tone; grooves, strap edges and thread rows,
        # which are finer than that, stay as they are.
        weight = leather.astype(np.float32)
        broad = cv2.GaussianBlur(calm * weight, (0, 0), RELIEF_WIDTH) / np.maximum(cv2.GaussianBlur(weight, (0, 0), RELIEF_WIDTH), 1e-3)
        middle = float(np.median(calm[leather]))
        calm = middle + RELIEF[view] * (broad - middle) + (calm - broad)
    if slug in CLOUDS:
        # a generated web has no speckle but soft clouds across its straps, which
        # a pale colour shows as smudges: they are eased, creases and edges stay
        fine, wide = cv2.GaussianBlur(calm, (0, 0), CLOUD_BAND[0]), cv2.GaussianBlur(calm, (0, 0), CLOUD_BAND[1])
        calm = calm - CLOUDS[slug] * (fine - wide)
    plain = calm.copy()
    grain = grain_field(tone.shape, box, thumb['h'])
    calm *= 1 + GRAIN * GRAIN_SCALE * grain / MIDTONE
    new_tone = np.where(leather, calm, tone)

    outputs = []
    if light is not None:
        out_light = light.copy(); out_light[:, :, 0] = np.clip(new_tone + .5, 0, 255).astype(np.uint8)
        outputs.append((f'{slug}-{view}-light.webp', out_light))
    # the photographed picture follows its light
    ratio = np.where(leather, new_tone / np.maximum(tone, 1), 1)[:, :, None]
    out_insert = insert.copy(); out_insert[:, :, :3] = np.clip(insert[:, :, :3] * ratio + .5, 0, 255).astype(np.uint8)

    # --- cut to the web's place on this side (it may run on under the glove)
    trace = thumb[TRACE[view]]; full, web = estimates.body(thumb, trace)
    place = estimates.place_of(full, web)
    contours, _ = cv2.findContours(full, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    outline = np.zeros_like(full); cv2.drawContours(outline, contours, -1, 1, -1)
    keep = cv2.GaussianBlur(((place > 0) | (outline > 0)).astype(np.float32), (0, 0), .7)
    keep = keep[box[1]:box[1] + insert.shape[0], box[0]:box[0] + insert.shape[1]]
    # (not on the back: there the web's outer edge is the glove's outline, and stays as fitted)
    if view in CUT: out_insert[:, :, 3] = np.clip(insert[:, :, 3] * keep + .5, 0, 255).astype(np.uint8)
    out_insert[out_insert[:, :, 3] == 0] = 0

    stale = []
    for name, array in [(f'{slug}-{view}-insert.webp', out_insert)] + outputs:
        path = STUDIES / name
        if check:
            got = np.array(Image.open(path)); shown = array[:, :, 3] > 0 if array.shape[2] == 4 else np.ones(array.shape[:2], bool)
            if got.shape != array.shape or not np.array_equal(got[shown], array[shown]): stale.append(name)
        else: Image.fromarray(array).save(path, lossless=True, method=6)
    if check: return stale
    removed = int((insert[:, :, 3] > 127).sum() - (out_insert[:, :, 3] > 127).sum())
    rough = lambda t: float(np.abs(t - cv2.GaussianBlur(t, (0, 0), 6))[leather].mean())       # how far the leather strays from its own surroundings
    before, after = rough(filled), rough(plain)
    print(f'{slug} {view}: cut {removed} px outside the glove | leather unevenness {before:.1f} -> {after:.1f} levels (before the grain)')
    return []


def main():
    parser = argparse.ArgumentParser(); parser.add_argument('--check', action='store_true')
    parser.add_argument('--view', action='append', choices=VIEWS); parser.add_argument('webs', nargs='*', default=WEBS)
    args = parser.parse_args()
    stale = [name for view in args.view or VIEWS for slug in args.webs for name in refine(slug, view, args.check)]
    if args.check:
        if stale: sys.exit('stale: ' + ', '.join(stale))
        print('layers are current:', ', '.join(args.webs), '|', ', '.join(args.view or VIEWS))


if __name__ == '__main__': main()
