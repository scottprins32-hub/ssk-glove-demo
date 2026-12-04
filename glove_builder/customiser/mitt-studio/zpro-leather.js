// The light map stores the difference from the photographed dye's diffuse
// lightness. Transfer that difference to the new dye while retaining headroom
// for light leather, and a soft shadow toe for dark leather.
function linear(channel) {
  const x = channel / 255;
  return x > .04045 ? ((x + .055) / 1.055) ** 2.4 : x / 12.92;
}

function encode(x) {
  return 255 * (x > .0031308 ? 1.055 * x ** (1 / 2.4) - .055 : 12.92 * x);
}

function luminance(lightness) {
  return lightness > 8 ? ((lightness + 16) / 116) ** 3 : lightness * 27 / 24389;
}

export function leatherPalette(rgb) {
  const pigment = rgb.map(linear);
  const y = .2126 * pigment[0] + .7152 * pigment[1] + .0722 * pigment[2];
  const base = y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : y * 24389 / 27;
  // A near-white swatch still has a brighter specular edge in the photo.
  const middle = Math.max(1, base - 6 * (base / 100) ** 3);
  const neutral = luminance(middle);
  const diffuse = pigment.map(channel => y ? channel * neutral / y : neutral);
  // One common colour ramp gives the same dye to the pale shell and black
  // pocket. Specular highlights lose saturation gradually as on dyed hide.
  const colours = Array.from({length: 501}, (_, i) => {
    const lit = luminance(i / 5);
    const ratio = lit / neutral;
    const gain = Math.min(ratio, 1 / Math.max(...diffuse));
    const remaining = lit - gain * neutral;
    return diffuse.map(channel => {
      const lifted = channel * gain + (1 - channel * gain) * remaining / Math.max(.001, 1 - gain * neutral);
      const reflected = ratio <= 1 ? lifted
        : .72 * lifted + .28 * (channel + (1-channel) * (lit-neutral)/(1-neutral));
      return Math.round(encode(Math.max(0, Math.min(1, reflected))));
    });
  });
  function curveFromAnchor(anchor) {
    const response = Math.max(.65, Math.min(2.35, (middle + 8) / (anchor + 8)));
    // Grain and stamped lettering reflect light locally. Scaling them like the
    // pocket's broad shadow would bleach the stamp when black hide becomes white.
    const detailGain = 1.18 * Math.max(.90, Math.min(1.18, response));
    const diffuseLevels = Array.from({length:256}, (_, index) => {
      const shift = (index - 160) / 2;
      const change = shift * (shift < 0 ? response : Math.min(1.35, response));
      const toe = middle * .52;
      // Leave space for the grain and reflected light at creases.
      const ceiling = 94;
      const shoulder = Math.max(2, (ceiling - middle) * .55);
      const value = middle + change;
      if (value < toe) return toe * Math.exp((value - toe) / toe);
      if (value > ceiling - shoulder) return ceiling - shoulder * Math.exp(-(value - ceiling + shoulder) / shoulder);
      return value;
    });
    return {diffuseLevels, detailGain};
  }
  // The original ZPro maps used 0 for camel and 128 for black. Newer
  // photographed materials store the measured diffuse lightness directly.
  const curves = {0:curveFromAnchor(82),128:curveFromAnchor(14)};
  return {colours, curves, curveFromAnchor};
}

export function shadeLeather(palette, map, offset) {
  return shadeLeatherLevels(palette,map[offset],map[offset+1],map[offset+2]);
}

export function shadeLeatherLevels(palette, diffuse, grain, anchor) {
  const curve = palette.curves[anchor] ??= palette.curveFromAnchor(anchor);
  const broad = curve.diffuseLevels[diffuse];
  const detail = (grain - 128) / 5;
  let value = broad + detail * curve.detailGain;
  if (value > 94) value = 94 + 5 * (1 - Math.exp(-(value - 94) / 5));
  if (value < 3) value = 3 * Math.exp((value - 3) / 3);
  const level = Math.round(5 * value);
  return palette.colours[level];
}
