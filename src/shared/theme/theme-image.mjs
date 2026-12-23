// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const linearize = (value) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
const encode = (value) => value <= .0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - .055;
const hex = (channels) => "#" + channels.map((value) =>
  Math.round(clamp(value) * 255).toString(16).padStart(2, "0")).join("");
const channels = (value) => [1, 3, 5].map((index) => parseInt(value.slice(index, index + 2), 16) / 255);
const luminance = (color) => {
  const [r, g, b] = channels(color).map(linearize);
  return .2126 * r + .7152 * g + .0722 * b;
};
export const contrast = (a, b) => {
  const first = luminance(a);
  const second = luminance(b);
  return (Math.max(first, second) + .05) / (Math.min(first, second) + .05);
};

function oklab(r, g, b) {
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
  const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
  const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [
    .2104542553 * l + .793617785 * m - .0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + .4505937099 * s,
    .0259040371 * l + .7827717662 * m - .808675766 * s,
  ];
}

function rgbFromLab(lightness, a, b) {
  const l = (lightness + .3963377774 * a + .2158037573 * b) ** 3;
  const m = (lightness - .1055613458 * a - .0638541728 * b) ** 3;
  const s = (lightness - .0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + .2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s,
    -.0041960863 * l - .7034186147 * m + 1.707614701 * s,
  ];
}

export function color(lightness, chroma, hue) {
  const radians = hue * Math.PI / 180;
  const rgb = (amount) => rgbFromLab(lightness, amount * Math.cos(radians), amount * Math.sin(radians));
  const inGamut = (values) => values.every((value) => value >= -1e-7 && value <= 1 + 1e-7);
  const requested = rgb(chroma);
  if (inGamut(requested)) return hex(requested.map(encode));

  let low = 0;
  let high = chroma;
  for (let iteration = 0; iteration < 14; iteration++) {
    const middle = (low + high) / 2;
    if (inGamut(rgb(middle))) low = middle;
    else high = middle;
  }
  return hex(rgb(low).map(encode));
}

export function extract(pixels) {
  const bins = new Map();
  const totals = [0, 0, 0];
  let coverage = 0;
  for (let index = 0; index < pixels.length; index += 4) {
    const weight = pixels[index + 3] / 255;
    if (weight < .15) continue;
    const lab = oklab(
      linearize(pixels[index] / 255),
      linearize(pixels[index + 1] / 255),
      linearize(pixels[index + 2] / 255),
    );
    const key = lab.map((value) => Math.round(value / .055)).join(",");
    const bin = bins.get(key) ?? { weight: 0, sums: [0, 0, 0] };
    bin.weight += weight;
    coverage += weight;
    for (let axis = 0; axis < 3; axis++) {
      bin.sums[axis] += lab[axis] * weight;
      totals[axis] += lab[axis] * weight;
    }
    bins.set(key, bin);
  }
  if (!coverage) throw new Error("This image has no visible pixels to sample.");

  const describe = ([lightness, a, b]) => ({
    lightness, chroma: Math.hypot(a, b), hue: (Math.atan2(b, a) * 180 / Math.PI + 360) % 360,
  });
  const swatches = [...bins.values()].sort((a, b) => b.weight - a.weight)
    .map(({ weight, sums }) => ({ ...describe(sums.map((sum) => sum / weight)), weight: weight / coverage }));
  const average = describe(totals.map((sum) => sum / coverage));
  return { swatches, average };
}

export function sampleImage(image) {
  const { naturalWidth: width, naturalHeight: height } = image;
  const scale = Math.min(1, 160 / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true, colorSpace: "srgb" });
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return extract(context.getImageData(0, 0, canvas.width, canvas.height).data);
}

const IMAGE_FILE_LIMIT = 40 * 1024 * 1024;
const rasterExtension = /\.(?:png|jpe?g|webp|avif|gif|bmp|tiff?)$/i;

export function isThemeImage(file) {
  return /^image\/(?:png|jpeg|webp|avif|gif|bmp|tiff|x-ms-bmp)$/i.test(file.type)
    || ((!file.type || file.type === "application/octet-stream") && rasterExtension.test(file.name));
}

export function clipboardThemeImage(clipboard) {
  const file = Array.from(clipboard?.items ?? [])
    .find((item) => item.kind === "file" && isThemeImage(item))?.getAsFile();
  return file ?? Array.from(clipboard?.files ?? []).find(isThemeImage);
}

export async function readThemeImage(file) {
  if (file.size > IMAGE_FILE_LIMIT) throw new Error("Theme images must be at most 40 MiB.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return sampleImage(image);
  } catch (error) {
    if (error.name === "EncodingError") throw new Error("Could not decode the image. Try a PNG, JPEG, or WebP.");
    throw error;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function readable(lightness, chroma, hue, background, direction, minimum = 4.5) {
  for (let step = 0; step <= 100; step++) {
    const adjusted = clamp(lightness + direction * step / 100, .035, .98);
    const candidate = color(adjusted, chroma, hue);
    if (contrast(candidate, background) >= minimum) return candidate;
  }
  return color(direction > 0 ? .98 : .035, 0, 0);
}

const hues = [25, 145, 92, 255, 325, 205];
const hueDistance = (first, second) => Math.abs(((first - second + 540) % 360) - 180);

export function derive({ swatches, average }, { appearance = "auto", spread = 1, saturation = 1 } = {}) {
  const dark = appearance === "auto" ? average.lightness < .62 : appearance === "dark";
  const direction = dark ? 1 : -1;
  const tint = average.hue;
  const neutralChroma = Math.min(.045, average.chroma * .35 * saturation);
  const selectedSurface = swatches.find(({ lightness }) => dark ? lightness <= .42 : lightness >= .7);
  const sourceSurface = selectedSurface?.lightness ?? (dark ? .27 : .91);
  const backgroundLightness = dark
    ? clamp(.24 + (sourceSurface - .24) * .38 - (spread - 1) * .075, .14, .34)
    : clamp(.94 + (sourceSurface - .94) * .38 + (spread - 1) * .065, .86, .977);
  const bg = color(backgroundLightness, neutralChroma, tint);
  const fg = readable(dark ? .88 : .23, neutralChroma * .6, tint, bg, direction);
  const selectionBg = color(backgroundLightness + direction * .13, neutralChroma * 1.4, tint);
  const selectionFg = readable(dark ? .92 : .19, neutralChroma * .6, tint, selectionBg, direction);
  const colorPool = swatches.filter(({ chroma, weight }) => chroma >= .035 && weight >= .004);
  const typical = colorPool[0] ?? { lightness: .62, chroma: .065 };
  const chromaCeiling = Math.min(.23, Math.max(.055, typical.chroma * 1.45) * saturation);
  const normal = ["", "", "", "", "", "", "", fg];
  const bright = ["", "", "", "", "", "", "", readable(dark ? .97 : .13, neutralChroma * .2, tint, bg, direction)];
  const origins = ["Derived neutral"];

  for (const [index, target] of hues.entries()) {
    const match = colorPool.find(({ hue }) => hueDistance(hue, target) <= 21);
    const source = match ?? typical;
    const hue = match?.hue ?? target;
    const chroma = Math.min(chromaCeiling, Math.max(.047, source.chroma) * saturation);
    const balance = dark ? .64 : .48;
    const lightness = clamp(balance + (source.lightness - .62) * .4 * spread, .27, .83);
    normal[index + 1] = readable(lightness, chroma, hue, bg, direction);
    const [normalLightness] = oklab(...channels(normal[index + 1]).map(linearize));
    bright[index + 1] = readable(normalLightness + direction * .085 * spread, chroma * 1.06, hue, bg, direction);
    origins.push(match ? "Matched image color" : "Derived hue");
  }
  // Keep the near-background black slot usable for ANSI backgrounds.
  // Bright black is used as subdued foreground text in the preview.
  normal[0] = color(backgroundLightness + direction * .045, neutralChroma, tint);
  bright[0] = readable(dark ? .58 : .48, neutralChroma, tint, bg, direction);
  origins.push("Derived foreground");
  const cursor = bright[5];
  const cursorText = contrast(cursor, bg) >= 4.5 ? bg : selectionFg;
  return {
    appearance: dark ? "Dark" : "Light", bg, fg, selectionBg, selectionFg, cursor, cursorText,
    ansi: [...normal, ...bright], origins: [...origins, ...origins.map(() => "Derived variation")],
  };
}

export function imageThemeSource(analysis, appearance, adjustments) {
  const { bg, fg, cursor, cursorText, selectionBg, selectionFg, ansi } = derive(analysis, { ...adjustments, appearance });
  return {
    format: "image",
    palette: {
      background: bg, foreground: fg, cursorColor: cursor, cursorText,
      selectionBackground: selectionBg, selectionForeground: selectionFg, palette: { ...ansi },
    },
  };
}

const fields = [
  ["bg", "background", "Background Color"], ["fg", "foreground", "Foreground Color"],
  ["cursor", "cursor-color", "Cursor Color"], ["cursorText", "cursor-text", "Cursor Text Color"],
  ["selectionBg", "selection-background", "Selection Color"],
  ["selectionFg", "selection-foreground", "Selected Text Color"],
];

export function ghostty(palette) {
  const settings = fields.map(([key, name]) => `${name} = ${palette[key]}`);
  const slots = palette.ansi.map((value, index) => `palette = ${index}=${value}`);
  return [...settings, "", ...slots, ""].join("\n");
}

export function iterm(palette) {
  const entries = [
    ...fields.map(([key, , name]) => [name, palette[key]]),
    ...palette.ansi.map((value, index) => [`Ansi ${index} Color`, value]),
  ];
  const colors = entries.map(([name, value]) => {
    const components = channels(value).map((channel, index) =>
      `      <key>${["Red", "Green", "Blue"][index]} Component</key><real>${channel.toFixed(8)}</real>`);
    return [`    <key>${name}</key>`, "    <dict>", "      <key>Color Space</key><string>sRGB</string>",
      "      <key>Alpha Component</key><real>1</real>", ...components, "    </dict>"].join("\n");
  });
  return ['<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">', "  <dict>", ...colors, "  </dict>", "</plist>", ""].join("\n");
}
