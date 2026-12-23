// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0

function toHsl(hex) {
  const [red, green, blue] = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255);
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;
  const spread = max - min;
  if (!spread) return { hue: 0, saturation: 0, lightness };
  const sector = max === red ? (green - blue) / spread
    : max === green ? (blue - red) / spread + 2 : (red - green) / spread + 4;
  return {
    hue: (sector * 60 + 360) % 360,
    saturation: spread / (1 - Math.abs(2 * lightness - 1)),
    lightness,
  };
}

function rgb(hue, saturation, lightness) {
  const chroma = saturation * Math.min(lightness, 1 - lightness);
  return [0, 8, 4].map((offset) => {
    const sector = (offset + hue / 30) % 12;
    const value = lightness - chroma * Math.max(-1, Math.min(sector - 3, 9 - sector, 1));
    return Math.round(value * 255);
  });
}

export function bindThemeColorWheel({ wheel, hex, lightness, onColor }) {
  const canvas = wheel.querySelector("canvas");
  const context = canvas.getContext("2d");
  const size = canvas.width, radius = size / 2;
  const pixels = context.createImageData(size, size);
  const spectrum = Array.from({ length: size * size }, (_, index) => {
    const x = index % size + 0.5 - radius;
    const y = Math.floor(index / size) + 0.5 - radius;
    const distance = Math.hypot(x, y);
    return {
      hue: (Math.atan2(y, x) * 180 / Math.PI + 360) % 360,
      saturation: Math.min(1, distance / radius),
      alpha: Math.max(0, Math.min(1, radius + 0.5 - distance)) * 255,
    };
  });
  let hsl, value, wheelLightness;
  function paintSpectrum() {
    if (hsl.lightness === wheelLightness) return;
    wheelLightness = hsl.lightness;
    for (const [index, point] of spectrum.entries()) {
      const offset = index * 4;
      if (point.alpha) pixels.data.set(rgb(point.hue, point.saturation, wheelLightness), offset);
      pixels.data[offset + 3] = point.alpha;
    }
    context.putImageData(pixels, 0, 0);
  }
  function paint() {
    const angle = hsl.hue * Math.PI / 180;
    wheel.style.setProperty("--wheel-x", `${50 + 50 * hsl.saturation * Math.cos(angle)}%`);
    wheel.style.setProperty("--wheel-y", `${50 + 50 * hsl.saturation * Math.sin(angle)}%`);
    paintSpectrum();
    lightness.value = hsl.lightness * 100;
  }
  function setColor(color) {
    if (color === value) return;
    value = hex.value = color;
    hsl = toHsl(color);
    paint();
  }
  function adjust() {
    value = hex.value = "#" + rgb(hsl.hue, hsl.saturation, hsl.lightness)
      .map((channel) => channel.toString(16).padStart(2, "0")).join("");
    paint();
    onColor(value);
  }
  function point(event) {
    const bounds = wheel.getBoundingClientRect();
    const radius = bounds.width / 2;
    if (!radius) return;
    const x = (event.clientX - bounds.left - radius) / radius;
    const y = (event.clientY - bounds.top - radius) / radius;
    hsl.hue = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
    hsl.saturation = Math.min(1, Math.hypot(x, y));
    adjust();
  }
  wheel.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || wheel.disabled) return;
    wheel.setPointerCapture(event.pointerId);
    point(event);
  });
  wheel.addEventListener("pointermove", (event) => {
    if (!wheel.disabled && wheel.hasPointerCapture(event.pointerId)) point(event);
  });
  wheel.addEventListener("keydown", (event) => {
    const hue = { ArrowLeft: -5, ArrowRight: 5 }[event.key] ?? 0;
    const saturation = { ArrowDown: -0.05, ArrowUp: 0.05 }[event.key] ?? 0;
    if (!hue && !saturation) return;
    event.preventDefault();
    hsl.hue = (hsl.hue + hue + 360) % 360;
    hsl.saturation = Math.max(0, Math.min(1, hsl.saturation + saturation));
    adjust();
  });
  lightness.addEventListener("input", () => {
    hsl.lightness = lightness.valueAsNumber / 100;
    adjust();
  });
  hex.addEventListener("input", () => {
    const match = /^#?([a-f0-9]{6})$/i.exec(hex.value);
    if (!match) return;
    value = "#" + match[1].toLowerCase();
    hsl = toHsl(value);
    paint();
    onColor(value);
  });
  hex.addEventListener("blur", () => { hex.value = value; });
  return setColor;
}
