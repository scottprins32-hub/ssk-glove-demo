"""Register ZPro shell illumination without transferring the photographed dye."""

from pathlib import Path

import cv2 as cv
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ASSETS = Path(__file__).resolve().parents[1] / "customiser" / "mitt-studio" / "assets"
VIEWS = ("back", "palm", "thumb", "pinky")
SHELL, SIDEWALL = 1, 8


def lightness(rgb):
    srgb = rgb.astype(np.float32) / 255
    linear = np.where(srgb > 0.04045, ((srgb + 0.055) / 1.055) ** 2.4, srgb / 12.92)
    y = linear @ np.float32([0.2126, 0.7152, 0.0722])
    return np.where(y > 216 / 24389, 116 * np.cbrt(y) - 16, (24389 / 27) * y)


# Shared dye anchors in every camera. This preserves the darker exposure of the
# thumb leather and the deep pocket relative to the outward-facing shell.
ANCHORS = lightness(np.uint8([[225, 203, 164], [37, 36, 37]]))


def dye_regions(side, rgb, owner):
    height, width = owner.shape
    yy, xx = np.ogrid[:height, :width]
    black = owner == SIDEWALL
    if side == "palm":
        return np.isin(owner, [SHELL, SIDEWALL])
    if side == "pinky":
        return black
    if side == "back":
        # The black leather cap and wrist strap share the shell control.
        possible = ((yy < 317) & (xx > 351)) | ((yy > 730) & (xx > 250) & (xx < 594))
    else:
        # Windows in the cross-web reveal the photographed black pocket.
        possible = (xx > 404) & (yy > 280) & (yy < 544)
    possible &= owner == SHELL
    red, green, blue = rgb.astype(float).transpose(2, 0, 1)
    dark_seeds = possible & (red - blue < 18) & (green < 115)
    n, labels, stats, _ = cv.connectedComponentsWithStats(dark_seeds.astype("uint8"))
    keep = np.zeros(n, bool)
    keep[1:] = stats[1:, cv.CC_STAT_AREA] >= 600
    dark_seeds = keep[labels]
    pale_seeds = possible & (red - blue > 24) & (green > 110)
    return black | (
        possible
        & (
            ndi.distance_transform_edt(~dark_seeds)
            < ndi.distance_transform_edt(~pale_seeds)
        )
    )


def local_average(weights, value, sigma):
    weight = cv.GaussianBlur(weights, (0, 0), sigma)
    summed = cv.GaussianBlur(value * weights, (0, 0), sigma)
    return summed / np.maximum(weight, 0.00001)


def build_view(side):
    stem = "first-base-" + side
    plate = np.array(Image.open(ASSETS / (stem + ".webp")).convert("RGBA"))
    native = np.array(Image.open(ASSETS / (stem + "-id.png")).convert("RGB"))
    coarse = ASSETS / (stem + "-cross-fields.png")
    owner = (
        np.array(Image.open(coarse))[:, :, 0] if coarse.exists() else native[:, :, 0]
    )
    aligned = side in ("back", "palm")
    rgb = (
        np.array(Image.open(ASSETS / (stem + "-trace-photo.webp")).convert("RGB"))
        if aligned
        else plate[:, :, :3]
    )
    ref = lightness(rgb)
    black = dye_regions(side, rgb, owner)
    skin = np.isin(owner, [SHELL, SIDEWALL]) & (plate[:, :, 3] > 0)
    red, green, blue = rgb.astype(float).transpose(2, 0, 1)
    # The registered upright source is slightly softer than the builder plate.
    # Their grain agrees in the interior. Use that detail without reintroducing
    # the blue donor dye or a second edge where the two photographs diverge.
    plate_light = lightness(plate[:, :, :3])
    packed = np.zeros((*owner.shape, 3), np.uint8)
    for is_black, anchor in enumerate(ANCHORS):
        area = skin & (black == bool(is_black))
        if not area.any():
            continue
        if aligned:
            # Exclude lens background or differently dyed laces just outside a
            # registered edge. Nearby samples from this same hide supply the light.
            usable = (
                (red - blue < 27) & (green < 146)
                if is_black
                else (red - blue > 16) & (green < 246)
            )
            measured = area & usable & (plate[:, :, 3] >= 128)
            _, nearest = ndi.distance_transform_edt(~measured, return_indices=True)
            local = ref[tuple(nearest)]
        else:
            local = ref
        weights = area.astype(np.float32)

        broad = local_average(weights, local, 10)
        detail = local - broad
        if aligned:
            fine = local - local_average(weights, local, 1.8)
            plate_fine = plate_light - local_average(weights, plate_light, 1.8)
            cov = local_average(weights, fine * plate_fine, 3.8)
            rms = np.sqrt(
                local_average(weights, fine**2, 3.8)
                * local_average(weights, plate_fine**2, 3.8)
            )
            agrees = np.clip((cov / np.maximum(rms, 0.02) - 0.1) / 0.55, 0, 1)
            # Transfer only the aligned high-frequency signal, never an old
            # stamp, a stray thread, or a shadow from the displaced edge.
            gain = np.clip(plate_fine * 0.84 - fine, -5, 5)
            detail += agrees * gain * measured
        packed[:, :, 0][area] = np.rint(160 + (broad[area] - anchor) * 2).clip(1, 255)
        packed[:, :, 1][area] = np.rint(128 + detail[area] * 5).clip(1, 255)
        packed[:, :, 2][area] = 128 if is_black else 0
    Image.fromarray(packed).save(
        ASSETS / (stem + "-leather-light.webp"), lossless=True, method=6
    )


if __name__ == "__main__":
    for side in VIEWS:
        build_view(side)
