import { useEffect, useRef, useState } from "react";
import { Eye, RotateCcw, Save, Star } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { NEUTRAL, PRESETS, applyAdjust, drawScaled, isNeutral, loadImage, renderEdited, THUMB_EDGE, canvasToBlob, THUMB_QUALITY, type Adjust } from "@/lib/photo";
import { galleryUrl, photoPath, removeFiles, uploadFile, useInvalidateGalleries, usePhotoStyles, type GalleryPhoto } from "@/lib/galleries";
import { useWorkspace } from "@/layouts/WorkspaceShell";
import { Alert, Button, Dialog, Input, cx } from "@/components/ui";

const SLIDERS: { key: keyof Adjust; label: string; min: number; max: number; step?: number; group: string }[] = [
  { key: "exposure", label: "Exposición", min: -1, max: 1, step: 0.05, group: "Luz" },
  { key: "contrast", label: "Contraste", min: -100, max: 100, group: "Luz" },
  { key: "highlights", label: "Altas luces", min: -100, max: 100, group: "Luz" },
  { key: "shadows", label: "Sombras", min: -100, max: 100, group: "Luz" },
  { key: "fade", label: "Desvanecido (mate)", min: 0, max: 100, group: "Luz" },
  { key: "temperature", label: "Temperatura", min: -100, max: 100, group: "Color" },
  { key: "tint", label: "Tinte", min: -100, max: 100, group: "Color" },
  { key: "saturation", label: "Saturación", min: -100, max: 100, group: "Color" },
  { key: "vibrance", label: "Intensidad", min: -100, max: 100, group: "Color" },
  { key: "splitShadows", label: "Viraje sombras (frío ↔ cálido)", min: -100, max: 100, group: "Color" },
  { key: "splitHighlights", label: "Viraje luces (frío ↔ cálido)", min: -100, max: 100, group: "Color" },
  { key: "vignette", label: "Viñeta", min: 0, max: 100, group: "Efectos" },
  { key: "grain", label: "Grano", min: 0, max: 100, group: "Efectos" },
];

/** Guarda una edición: conserva el original la primera vez y sube la versión editada + miniatura. */
export async function saveEdit(photo: GalleryPhoto, wsId: string, adjust: Partial<Adjust>) {
  const fullPath = photoPath(photo, wsId, "full"), origPath = photoPath(photo, wsId, "orig"), thumbPath = photoPath(photo, wsId, "thumb");
  let origBytes = 0;
  if (!photo.has_original) {
    const blob = await (await fetch(galleryUrl(fullPath, photo.version))).blob();
    await uploadFile(origPath, blob);
    origBytes = blob.size;
  } else {
    const { data } = await supabase.storage.from("galleries").list(`${wsId}/${photo.gallery_id}/o`, { search: `${photo.id}.jpg` });
    origBytes = data?.[0]?.metadata?.size ?? Math.round(photo.bytes / 2);
  }
  const src = await loadImage(galleryUrl(origPath, Date.now()));
  if (isNeutral(adjust)) return restoreOriginal({ ...photo, has_original: true }, wsId);
  const out = await renderEdited(src, adjust);
  await uploadFile(fullPath, out.full);
  await uploadFile(thumbPath, out.thumb);
  const { error } = await supabase.from("gallery_photos").update({ edit: adjust, has_original: true, bytes: out.full.size + out.thumb.size + origBytes }).eq("id", photo.id);
  if (error) throw new Error(error.message);
}

/** Vuelve a la foto original y libera el espacio de la copia. */
export async function restoreOriginal(photo: GalleryPhoto, wsId: string) {
  if (!photo.has_original) return;
  const origPath = photoPath(photo, wsId, "orig");
  const blob = await (await fetch(galleryUrl(origPath, Date.now()))).blob();
  const img = await loadImage(URL.createObjectURL(blob));
  const thumb = await canvasToBlob(drawScaled(img, THUMB_EDGE), THUMB_QUALITY);
  await uploadFile(photoPath(photo, wsId, "full"), blob);
  await uploadFile(photoPath(photo, wsId, "thumb"), thumb);
  await removeFiles([origPath]);
  const { error } = await supabase.from("gallery_photos").update({ edit: null, has_original: false, bytes: blob.size + thumb.size }).eq("id", photo.id);
  if (error) throw new Error(error.message);
}

export function PhotoEditor({ photo, onClose }: { photo: GalleryPhoto; onClose: () => void }) {
  const { ws, readOnly } = useWorkspace();
  const invalidate = useInvalidateGalleries();
  const { data: styles } = usePhotoStyles(ws.id);
  const canvas = useRef<HTMLCanvasElement>(null);
  const base = useRef<ImageData | null>(null);
  const [adj, setAdj] = useState<Adjust>({ ...NEUTRAL, ...(photo.edit ?? {}) });
  const [loading, setLoading] = useState(true);
  const [before, setBefore] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [styleName, setStyleName] = useState("");
  const [presetThumbs, setPresetThumbs] = useState<Record<string, string>>({});

  // Cargar la foto (siempre desde el original si existe: la edición no se acumula).
  useEffect(() => {
    let alive = true;
    const src = galleryUrl(photoPath(photo, ws.id, photo.has_original ? "orig" : "full"), photo.version);
    loadImage(src).then((img) => {
      if (!alive || !canvas.current) return;
      const c = drawScaled(img, 1400);
      canvas.current.width = c.width; canvas.current.height = c.height;
      base.current = c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
      // Miniaturas de cada filtro
      const small = drawScaled(c, 160); const sctx = small.getContext("2d", { willReadFrequently: true })!; const sdata = sctx.getImageData(0, 0, small.width, small.height);
      const out: Record<string, string> = {};
      for (const p of PRESETS) { const copy = new ImageData(new Uint8ClampedArray(sdata.data), sdata.width, sdata.height); applyAdjust(copy, p.adjust); sctx.putImageData(copy, 0, 0); out[p.key] = small.toDataURL("image/jpeg", 0.7); }
      setPresetThumbs(out);
      setLoading(false);
    }).catch((e: Error) => setError(e.message));
    return () => { alive = false; };
  }, [photo.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Vista previa en vivo
  useEffect(() => {
    if (!base.current || !canvas.current) return;
    const id = requestAnimationFrame(() => {
      const copy = new ImageData(new Uint8ClampedArray(base.current!.data), base.current!.width, base.current!.height);
      if (!before) applyAdjust(copy, { ...adj, grain: 0 });   // el grano se ve en la foto final
      canvas.current!.getContext("2d")!.putImageData(copy, 0, 0);
    });
    return () => cancelAnimationFrame(id);
  }, [adj, before, loading]);

  async function save() {
    setBusy("Guardando…"); setError(null);
    try { await saveEdit(photo, ws.id, adj); await invalidate(); onClose(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  }
  async function restore() {
    if (!confirm("¿Volver a la foto original? Se pierden los ajustes de esta foto.")) return;
    setBusy("Restaurando…"); setError(null);
    try { await restoreOriginal(photo, ws.id); await invalidate(); onClose(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  }
  async function saveStyle() {
    if (styleName.trim().length < 2) return;
    const { error: err } = await supabase.from("photo_styles").insert({ workspace_id: ws.id, name: styleName.trim(), params: adj });
    if (err) return setError(err.message.includes("duplicate") ? "Ya tienes un estilo con ese nombre." : err.message);
    setStyleName(""); await invalidate();
  }
  const groups = [...new Set(SLIDERS.map((s) => s.group))];

  return (
    <Dialog open onClose={onClose} title={`Editar · ${photo.file_name}`} wide
      footer={!readOnly && <>
        {photo.has_original && <Button variant="ghost" className="mr-auto" icon={<RotateCcw className="size-4" />} onClick={() => void restore()} disabled={!!busy}>Volver al original</Button>}
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="accent" icon={<Save className="size-4" />} loading={!!busy} onClick={() => void save()}>{busy ?? "Guardar"}</Button>
      </>}>
      <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
        <div className="min-w-0 space-y-3">
          <div className="relative grid min-h-64 place-items-center overflow-hidden rounded-xl bg-ink/90">
            <canvas ref={canvas} className="max-h-[58vh] max-w-full object-contain" aria-label="Vista previa" />
            {loading && <span className="absolute text-sm text-white/80">Cargando foto…</span>}
            <button type="button" onPointerDown={() => setBefore(true)} onPointerUp={() => setBefore(false)} onPointerLeave={() => setBefore(false)}
              className="absolute bottom-2 right-2 inline-flex items-center gap-1.5 rounded-lg bg-black/55 px-2.5 py-1.5 text-xs font-semibold text-white">
              <Eye className="size-3.5" />{before ? "Antes" : "Mantén para ver el antes"}</button>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1" role="list" aria-label="Filtros">
            <button type="button" onClick={() => setAdj({ ...NEUTRAL })} className={cx("shrink-0 rounded-lg border p-1 text-center text-[11px]", isNeutral(adj) ? "border-[var(--accent)]" : "border-line")}>
              <span className="grid size-16 place-items-center rounded bg-paper text-muted">Sin filtro</span>Original</button>
            {PRESETS.map((p) => (
              <button key={p.key} type="button" onClick={() => setAdj({ ...NEUTRAL, ...p.adjust })} className="shrink-0 rounded-lg border border-line p-1 text-center text-[11px] hover:border-[var(--accent)]" aria-label={`Filtro ${p.name}`}>
                {presetThumbs[p.key] ? <img src={presetThumbs[p.key]} alt="" className="size-16 rounded object-cover" /> : <span className="block size-16 rounded bg-paper" />}{p.name}
              </button>
            ))}
            {(styles ?? []).map((s) => (
              <button key={s.id} type="button" onClick={() => setAdj({ ...NEUTRAL, ...s.params })} className="shrink-0 rounded-lg border border-dashed border-[var(--accent)] p-1 text-center text-[11px]" aria-label={`Mi estilo ${s.name}`}>
                <span className="grid size-16 place-items-center rounded bg-[var(--accent-soft)] text-[var(--accent)]"><Star className="size-5" /></span>{s.name}
              </button>
            ))}
          </div>
          {error && <Alert tone="danger">{error}</Alert>}
        </div>
        <div className="space-y-4">
          {groups.map((g) => (
            <div key={g}>
              <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">{g}</div>
              {SLIDERS.filter((s) => s.group === g).map((s) => (
                <label key={s.key} className="block py-1 text-sm">
                  <span className="flex justify-between"><span>{s.label}</span><span className="tabular-nums text-muted">{Number(adj[s.key]).toFixed(s.step ? 2 : 0)}</span></span>
                  <input type="range" min={s.min} max={s.max} step={s.step ?? 1} value={Number(adj[s.key])} disabled={readOnly}
                    onChange={(e) => setAdj((a) => ({ ...a, [s.key]: Number(e.target.value) }))} onDoubleClick={() => setAdj((a) => ({ ...a, [s.key]: NEUTRAL[s.key] }))}
                    className="w-full accent-[var(--accent)]" aria-label={s.label} />
                </label>
              ))}
            </div>
          ))}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={adj.bw} onChange={(e) => setAdj((a) => ({ ...a, bw: e.target.checked }))} className="size-4 accent-ink" />Blanco y negro</label>
          {!readOnly && <div className="flex gap-2 border-t border-line pt-3">
            <Input value={styleName} onChange={(e) => setStyleName(e.target.value)} placeholder="Nombre de mi estilo" className="h-9" aria-label="Nombre del estilo" />
            <Button type="button" size="sm" variant="secondary" className="h-9" disabled={styleName.trim().length < 2} onClick={() => void saveStyle()}>Guardar estilo</Button>
          </div>}
          <p className="text-xs text-muted">Doble clic en un ajuste lo regresa a cero. El original se guarda: puedes volver a él cuando quieras.</p>
        </div>
      </div>
    </Dialog>
  );
}
