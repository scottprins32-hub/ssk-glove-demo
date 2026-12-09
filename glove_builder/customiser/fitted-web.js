// The local studies share their registered material plates with the builder.
const canvas = (w, h) => Object.assign(document.createElement('canvas'), {width: w, height: h});
export function readWebLayer(image) {
  const g = canvas(image.width, image.height).getContext('2d', {willReadFrequently: true});
  g.drawImage(image, 0, 0);
  return g.getImageData(0, 0, image.width, image.height);
}

const hexRGB = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const warmWhite = [1, .99, .96];
function fibre(channel, ratio) {
  return ratio < 1 ? channel * ratio : channel + (255 - channel) * (1 - Math.exp(-.60 * (ratio - 1)));
}
function leather(channel, ratio, white) {
  if (!white) return fibre(channel, ratio);
  return ratio < 1 ? channel * (.20 + .80 * ratio) : channel + (255 - channel) * (1 - Math.exp(1 - ratio));
}

export function fittedWebTint(source, nativeRed, target, colours, highlight) {
  const {pixels, roles, light} = source;
  const {width, height} = pixels;
  const front = canvas(width, height), g = front.getContext('2d');
  const behind = light ? canvas(width, height) : null, bg = behind?.getContext('2d');
  const seat = bg?.createImageData(width, height), out = g.createImageData(width, height);
  out.data.set(pixels.data);
  const white = colours.map(colour => colour.toLowerCase() === '#f2f0ea');
  const lace = hexRGB(colours[1]), thread = hexRGB(colours[2]);
  const amount = highlight?.amount || 0;
  for (let i = 0; i < out.data.length; i += 4) {
    if (seat && roles[i + 2]) {
      const raw = [light[i], roles[i], roles[i + 1]];
      for (let k = 0; k < 3; k++) seat.data[i + k] = target ? leather(target[k], raw[0] / nativeRed, white[0]) : raw[k];
      seat.data[i + 3] = 255;
    }
    if (!out.data[i + 3]) continue;
    const cWeight = roles[i + (light ? 0 : 1)] / 255, tWeight = roles[i + (light ? 1 : 0)] / 255;
    const hide = 1 - cWeight - tWeight;
    const emphasis = highlight?.id === 'web' ? hide : highlight?.id === 'laces' ? cWeight : highlight?.id === 'stitching' ? tWeight : 0;
    for (let k = 0; k < 3; k++) {
      const old = pixels.data[i + k];
      let value = old;
      if (light) {
        const baseC = light[i + 1] * warmWhite[k], baseT = light[i + 2] * warmWhite[k];
        if (target && hide > 0) {
          value = hide * leather(target[k], light[i] / nativeRed, white[0]) + cWeight * baseC + tWeight * baseT;
        }
        if (!white[1] && cWeight) value += cWeight * (fibre(lace[k], light[i + 1] / 197) - baseC);
        if (!white[2] && tWeight) value += tWeight * (fibre(thread[k], light[i + 2] / 185) - baseT);
      } else {
        // Basket has the original lace/stitch membership map and photographed
        // lighting baked into the registered insert.
        if (target && hide > 0) {
          value += hide * (leather(target[k], pixels.data[i] / nativeRed, white[0]) - old);
        }
        if (!white[1] && cWeight) value += cWeight * (fibre(lace[k], old / (255 * warmWhite[k])) - old);
        if (!white[2] && tWeight) value += tWeight * (fibre(thread[k], old / (255 * warmWhite[k])) - old);
      }
      out.data[i + k] = value + (255 - value) * emphasis * amount;
    }
  }
  g.putImageData(out, 0, 0);
  if (seat) bg.putImageData(seat, 0, 0);
  return {front, behind};
}
