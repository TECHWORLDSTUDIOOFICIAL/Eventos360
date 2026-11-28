/**
 * Procesamiento de fotos en el navegador del fotógrafo (no hay servidor de imágenes):
 * redimensionar a 3600 px, miniaturas, filtros/ajustes y marca de agua.
 */

export const FULL_EDGE = 3600;     // lado largo de la foto de la galería
export const THUMB_EDGE = 640;     // miniatura para la cuadrícula
export const FULL_QUALITY = 0.9;
export const THUMB_QUALITY = 0.8;

export interface Adjust {
  exposure: number;     // -1..1 (pasos)
  contrast: number;     // -100..100
  temperature: number;  // -100 frío .. 100 cálido
  tint: number;         // -100 verde .. 100 magenta
  saturation: number;   // -100..100
  vibrance: number;     // -100..100 (realza colores apagados sin quemar los fuertes)
  highlights: number;   // -100..100
  shadows: number;      // -100..100
  fade: number;         // 0..100 (negros lavados, look mate)
  splitShadows: number; // -100 sombras frías .. 100 cálidas
  splitHighlights: number;
  vignette: number;     // 0..100
  grain: number;        // 0..100
  bw: boolean;
}
export const NEUTRAL: Adjust = { exposure: 0, contrast: 0, temperature: 0, tint: 0, saturation: 0, vibrance: 0, highlights: 0, shadows: 0, fade: 0, splitShadows: 0, splitHighlights: 0, vignette: 0, grain: 0, bw: false };
export const isNeutral = (a: Partial<Adjust>) => Object.entries(NEUTRAL).every(([k, v]) => (a as Record<string, unknown>)[k] === undefined || (a as Record<string, unknown>)[k] === v);

/** Filtros prehechos. */
export const PRESETS: { key: string; name: string; adjust: Partial<Adjust> }[] = [
  { key: "natural", name: "Natural", adjust: { contrast: 6, vibrance: 10 } },
  { key: "boda", name: "Boda cálida", adjust: { exposure: 0.1, temperature: 16, contrast: -4, saturation: -6, fade: 8, highlights: -10 } },
  { key: "luminosa", name: "Luminosa", adjust: { exposure: 0.3, contrast: -14, saturation: -10, fade: 10, temperature: 6, shadows: 20 } },
  { key: "pelicula", name: "Película", adjust: { contrast: 10, fade: 18, saturation: -14, temperature: 8, tint: 4, grain: 18, splitShadows: -15, splitHighlights: 15 } },
  { key: "cine", name: "Cinematográfico", adjust: { contrast: 16, saturation: -10, splitShadows: -40, splitHighlights: 35, vignette: 28, highlights: -15 } },
  { key: "byn", name: "Blanco y negro", adjust: { bw: true, contrast: 22, vignette: 12 } },
  { key: "bynsuave", name: "B/N suave", adjust: { bw: true, contrast: -6, fade: 16, exposure: 0.1 } },
  { key: "mate", name: "Mate", adjust: { fade: 26, contrast: -10, saturation: -12, highlights: -10 } },
  { key: "vintage", name: "Vintage", adjust: { temperature: 24, saturation: -30, fade: 22, vignette: 26, grain: 14, tint: 6 } },
  { key: "contraste", name: "Alto contraste", adjust: { contrast: 30, saturation: 10, vignette: 14, shadows: -10 } },
  { key: "pastel", name: "Pastel", adjust: { exposure: 0.2, contrast: -20, saturation: -22, fade: 16, tint: 6, highlights: -10 } },
  { key: "dorado", name: "Atardecer dorado", adjust: { temperature: 30, tint: 6, vibrance: 18, contrast: 6, splitHighlights: 25 } },
  { key: "frio", name: "Frío moderno", adjust: { temperature: -18, contrast: 8, saturation: -8, splitShadows: -20 } },
];

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

/** Aplica los ajustes sobre los píxeles (en el lugar). */
export function applyAdjust(img: ImageData, a0: Partial<Adjust>) {
  const a = { ...NEUTRAL, ...a0 };
  const d = img.data, w = img.width, h = img.height;
  // Curva de tono por canal (exposición, contraste, desvanecido, temperatura y tinte) en tablas de 256 valores.
  const expo = Math.pow(2, a.exposure);
  const c = a.contrast / 100, k = c >= 0 ? 1 + c * 1.5 : 1 + c;      // pendiente alrededor del gris medio
  const fade = (a.fade / 100) * 60;                                   // eleva negros
  const rGain = 1 + a.temperature / 400 + a.tint / 800, bGain = 1 - a.temperature / 400 + a.tint / 800, gGain = 1 - a.tint / 400;
  const lut = [new Uint8ClampedArray(256), new Uint8ClampedArray(256), new Uint8ClampedArray(256)];
  for (let i = 0; i < 256; i++) {
    let v = i * expo;
    v = (v - 128) * k + 128;
    v = fade + v * (1 - fade / 255);
    lut[0]![i] = clamp(v * rGain); lut[1]![i] = clamp(v * gGain); lut[2]![i] = clamp(v * bGain);
  }
  const sat = 1 + a.saturation / 100, vib = a.vibrance / 100;
  const hi = a.highlights / 100, sh = a.shadows / 100;
  const splS = a.splitShadows / 100, splH = a.splitHighlights / 100;
  const vig = a.vignette / 100, grain = a.grain / 100 * 28;
  const cx = w / 2, cy = h / 2, maxR = Math.sqrt(cx * cx + cy * cy);
  for (let y = 0, p = 0; y < h; y++) {
    const dy = (y - cy) / maxR;
    for (let x = 0; x < w; x++, p += 4) {
      let r = lut[0]![d[p]!]!, g = lut[1]![d[p + 1]!]!, b = lut[2]![d[p + 2]!]!;
      let l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      // Altas luces y sombras (recuperar o levantar)
      if (hi || sh) {
        const ln = l / 255;
        const delta = (hi * 60 * Math.max(0, ln - 0.5) * 2) + (sh * 60 * Math.max(0, 0.5 - ln) * 2);
        r += delta; g += delta; b += delta; l += delta;
      }
      // Viraje partido: sombras y luces hacia frío/cálido
      if (splS || splH) {
        const ln = Math.min(1, Math.max(0, l / 255));
        const s = (1 - ln) * splS * 22, t = ln * splH * 22;
        r += s + t; b -= s + t; g += (t - s) * 0.15;
      }
      if (a.bw) { r = g = b = l; }
      else if (sat !== 1 || vib) {
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        const curSat = mx > 0 ? (mx - mn) / mx : 0;
        const f = sat * (1 + vib * (1 - curSat));
        r = l + (r - l) * f; g = l + (g - l) * f; b = l + (b - l) * f;
      }
      if (vig) {
        const dx = (x - cx) / maxR; const dist = Math.sqrt(dx * dx + dy * dy);
        const m = 1 - vig * Math.max(0, dist - 0.35) * 1.5;
        r *= m; g *= m; b *= m;
      }
      if (grain) { const n = (Math.random() - 0.5) * grain; r += n; g += n; b += n; }
      d[p] = clamp(r); d[p + 1] = clamp(g); d[p + 2] = clamp(b);
    }
  }
  return img;
}

/** Dibuja la imagen reducida a un lado largo máximo; devuelve el canvas. */
export function drawScaled(src: CanvasImageSource & { width: number; height: number }, maxEdge: number) {
  const scale = Math.min(1, maxEdge / Math.max(src.width, src.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(src.width * scale)); c.height = Math.max(1, Math.round(src.height * scale));
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}
export const canvasToBlob = (c: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("No se pudo procesar la imagen."))), "image/jpeg", quality));

/** Archivo de la cámara → foto de galería (3600 px) + miniatura, con la orientación correcta. */
export async function prepareUpload(file: File) {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) throw new Error(`${file.name}: formato no admitido (usa JPG, PNG o WebP).`);
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const full = drawScaled(bmp, FULL_EDGE);
    const thumb = drawScaled(full, THUMB_EDGE);
    const [fullBlob, thumbBlob] = await Promise.all([canvasToBlob(full, FULL_QUALITY), canvasToBlob(thumb, THUMB_QUALITY)]);
    return { full: fullBlob, thumb: thumbBlob, width: full.width, height: full.height };
  } finally { bmp.close(); }
}

/** Carga una imagen pública (con CORS) para editarla. */
export function loadImage(url: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image(); i.crossOrigin = "anonymous";
    i.onload = () => res(i); i.onerror = () => rej(new Error("No se pudo cargar la foto."));
    i.src = url;
  });
}

/** Aplica ajustes a una imagen completa y devuelve foto (3600) + miniatura. */
export async function renderEdited(img: HTMLImageElement, adjust: Partial<Adjust>) {
  const c = drawScaled(img, FULL_EDGE);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const data = ctx.getImageData(0, 0, c.width, c.height);
  applyAdjust(data, adjust);
  ctx.putImageData(data, 0, 0);
  const t = drawScaled(c, THUMB_EDGE);
  const [full, thumb] = await Promise.all([canvasToBlob(c, FULL_QUALITY), canvasToBlob(t, THUMB_QUALITY)]);
  return { full, thumb, width: c.width, height: c.height };
}

/** Dibuja la marca de agua (logo o nombre del negocio) en la esquina inferior derecha. */
export async function drawWatermark(ctx: CanvasRenderingContext2D, w: number, h: number, text: string, logoUrl: string | null) {
  const pad = Math.round(Math.min(w, h) * 0.03);
  ctx.save(); ctx.globalAlpha = 0.55;
  if (logoUrl) {
    try {
      const logo = await loadImage(logoUrl);
      const lw = Math.round(Math.min(w, h) * 0.16), lh = Math.round(lw * logo.height / logo.width);
      ctx.drawImage(logo, w - lw - pad, h - lh - pad, lw, lh);
      ctx.restore(); return;
    } catch { /* sin logo: usar texto */ }
  }
  const size = Math.max(14, Math.round(Math.min(w, h) * 0.035));
  ctx.font = `600 ${size}px Georgia, serif`; ctx.textAlign = "right"; ctx.textBaseline = "bottom";
  ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = size / 3; ctx.fillStyle = "#fff";
  ctx.fillText(`© ${text}`, w - pad, h - pad);
  ctx.restore();
}

/** Descarga una foto; si hay marca de agua, la compone antes de guardar. */
export async function downloadPhoto(url: string, fileName: string, watermark: { text: string; logo: string | null } | null) {
  let blob: Blob;
  if (watermark) {
    const img = await loadImage(url);
    const c = drawScaled(img, FULL_EDGE);
    await drawWatermark(c.getContext("2d")!, c.width, c.height, watermark.text, watermark.logo);
    blob = await canvasToBlob(c, FULL_QUALITY);
  } else {
    blob = await (await fetch(url)).blob();
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = fileName.replace(/\.(png|webp|heic|heif)$/i, ".jpg");
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
