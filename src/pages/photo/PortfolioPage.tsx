import { useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, ExternalLink, Globe, ImagePlus, Images, MessageCircle, Plus, Star, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { compressImage, publicMediaUrl } from "@/lib/events";
import { plural } from "@/lib/format";
import { portfolioUrl, useAlbums, useInvalidatePhoto, usePortfolioPhotos, type Album } from "@/lib/photoSessions";
import { useWorkspace } from "@/layouts/WorkspaceShell";
import { Alert, Badge, Button, Card, CardHeader, Dialog, EmptyState, Field, Input, PageHeader, Spinner, Textarea } from "@/components/ui";

const MAX_EDGE = 2048;

/** Portafolio público: álbumes de tus mejores trabajos con un enlace para compartir. */
export default function PortfolioPage() {
  const { ws, readOnly, canManage } = useWorkspace();
  const { data: albums, isLoading } = useAlbums(ws.id);
  const { data: photos } = usePortfolioPhotos(ws.id);
  const qc = useQueryClient();
  const { data: token } = useQuery({
    queryKey: ["portfolio-token", ws.id],
    queryFn: async () => { const { data } = await supabase.from("workspaces").select("portfolio_token").eq("id", ws.id).single(); return (data as { portfolio_token: string | null } | null)?.portfolio_token ?? null; },
  });
  const [editing, setEditing] = useState<Album | "new" | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function toggleLink(enable: boolean) {
    setErr(null);
    const { error } = await supabase.rpc("portfolio_public_link", { p_ws: ws.id, p_enable: enable });
    if (error) return setErr(error.message);
    await qc.invalidateQueries({ queryKey: ["portfolio-token", ws.id] });
  }
  const link = token ? portfolioUrl(token) : null;
  const total = photos?.length ?? 0;
  const album = albums?.find((a) => a.id === open);
  return (
    <div className="animate-rise">
      <PageHeader title="Portafolio" description="Tus mejores trabajos en una página pública. Compártela en Instagram, Facebook o WhatsApp: quien la vea puede pedirte una cotización ahí mismo."
        actions={!readOnly && <Button variant="accent" icon={<Plus className="size-4" />} onClick={() => setEditing("new")}>Nuevo álbum</Button>} />
      <Card className="mb-5">
        <CardHeader title="Página pública" description={link ? "Activa. Muestra los álbumes públicos que tengan fotos, tus mini-sesiones abiertas y un formulario de consulta." : "Desactivada. Actívala cuando tengas al menos un álbum con fotos."}
          action={canManage && !readOnly && (link
            ? <Button size="sm" variant="secondary" onClick={() => void toggleLink(false)}>Desactivar</Button>
            : <Button size="sm" variant="accent" icon={<Globe className="size-4" />} onClick={() => void toggleLink(true)}>Activar página</Button>)} />
        {link && (
          <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3">
            <Input readOnly value={link} onFocus={(e) => e.target.select()} className="h-9 min-w-0 flex-1 text-xs" aria-label="Enlace del portafolio" />
            <Button size="sm" variant="secondary" className="h-9" icon={<Copy className="size-4" />} onClick={() => { void navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); }}>{copied ? "Copiado" : "Copiar"}</Button>
            <a href={`https://wa.me/?text=${encodeURIComponent(`Mira nuestro trabajo: ${link}`)}`} target="_blank" rel="noreferrer"><Button size="sm" variant="secondary" className="h-9" icon={<MessageCircle className="size-4 text-[#1f8b4c]" />}>WhatsApp</Button></a>
            <a href={link} target="_blank" rel="noreferrer"><Button size="sm" variant="ghost" className="h-9" icon={<ExternalLink className="size-4" />}>Ver página</Button></a>
          </div>
        )}
        {err && <div className="px-5 pb-4"><Alert tone="danger">{err}</Alert></div>}
      </Card>
      <p className="mb-3 text-sm text-muted">{plural(total, "foto", "fotos")} de 300 · se guardan a {MAX_EDGE} px, suficiente para verse nítidas en pantallas grandes.</p>
      {isLoading ? <Spinner /> : !albums?.length ? (
        <Card><EmptyState icon={<Images className="size-6" />} title="Aún no tienes álbumes" action={!readOnly && <Button variant="accent" onClick={() => setEditing("new")}>Crear el primero</Button>}>
          Organiza por tipo de trabajo: Bodas, Quince años, Familia, Producto… Sube entre 10 y 30 de tus mejores fotos por álbum.
        </EmptyState></Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {albums.map((a) => {
            const ph = (photos ?? []).filter((p) => p.album_id === a.id);
            const cover = publicMediaUrl(ph[0]?.path);
            return (
              <button key={a.id} type="button" onClick={() => setOpen(a.id)} className="group overflow-hidden rounded-2xl border border-line bg-white text-left shadow-sm transition hover:shadow-md">
                <div className="relative aspect-[4/3] bg-paper">{cover ? <img src={cover} alt="" loading="lazy" className="size-full object-cover transition group-hover:scale-[1.02]" /> : <div className="grid size-full place-items-center text-muted"><ImagePlus className="size-7" /></div>}</div>
                <div className="flex items-start justify-between gap-2 p-4">
                  <div className="min-w-0"><div className="truncate font-semibold">{a.title}</div><div className="text-xs text-muted">{a.category ? `${a.category} · ` : ""}{plural(ph.length, "foto", "fotos")}</div></div>
                  {!a.is_public && <Badge tone="neutral">Oculto</Badge>}
                </div>
              </button>
            );
          })}
        </div>
      )}
      {album && <AlbumDialog album={album} onClose={() => setOpen(null)} onEdit={() => { setEditing(album); setOpen(null); }} />}
      {editing && <AlbumForm album={editing === "new" ? null : editing} onClose={() => setEditing(null)} onCreated={(id) => setOpen(id)} />}
    </div>
  );
}

function AlbumForm({ album, onClose, onCreated }: { album: Album | null; onClose: () => void; onCreated: (id: string) => void }) {
  const { ws } = useWorkspace();
  const invalidate = useInvalidatePhoto();
  const { data: albums } = useAlbums(ws.id);
  const [f, setF] = useState({ title: album?.title ?? "", category: album?.category ?? "", description: album?.description ?? "", is_public: album?.is_public ?? true });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (f.title.trim().length < 2) return setError("Escribe el nombre del álbum.");
    setBusy(true); setError(null);
    const row = { title: f.title.trim(), category: f.category.trim() || null, description: f.description.trim() || null, is_public: f.is_public };
    const res = album ? await supabase.from("portfolio_albums").update(row).eq("id", album.id).select("id").single()
      : await supabase.from("portfolio_albums").insert({ ...row, workspace_id: ws.id, sort: (albums?.length ?? 0) }).select("id").single();
    setBusy(false);
    if (res.error) return setError(res.error.message);
    await invalidate(); onClose();
    if (!album) onCreated((res.data as { id: string }).id);
  }
  async function remove() {
    if (!album || !confirm("¿Eliminar el álbum y sus fotos del portafolio?")) return;
    const { data: ph } = await supabase.from("portfolio_photos").select("path").eq("album_id", album.id);
    const paths = ((ph ?? []) as { path: string }[]).map((p) => p.path);
    if (paths.length) await supabase.storage.from("event-media").remove(paths);
    await supabase.from("portfolio_albums").delete().eq("id", album.id); await invalidate(); onClose();
  }
  return (
    <Dialog open onClose={onClose} title={album ? "Editar álbum" : "Nuevo álbum"}
      footer={<>{album && <Button variant="ghost" className="mr-auto text-danger" icon={<Trash2 className="size-4" />} onClick={() => void remove()}>Eliminar</Button>}
        <Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="album-form" variant="accent" loading={busy}>Guardar</Button></>}>
      <form id="album-form" onSubmit={submit} className="space-y-4">
        <Field label="Nombre del álbum">{(id) => <Input id={id} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Ej. Boda de Ana y Luis" autoFocus />}</Field>
        <Field label="Categoría" optional>{(id) => <Input id={id} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} placeholder="Bodas, Quince años, Familia…" />}</Field>
        <Field label="Descripción" optional>{(id) => <Textarea id={id} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className="min-h-16" />}</Field>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={f.is_public} onChange={(e) => setF({ ...f, is_public: e.target.checked })} className="mt-0.5 size-4 accent-ink" />
          <span>Mostrar en la página pública<span className="block text-xs text-muted">Desmárcalo para preparar el álbum sin que se vea todavía.</span></span></label>
        {error && <Alert tone="danger">{error}</Alert>}
      </form>
    </Dialog>
  );
}

function AlbumDialog({ album, onClose, onEdit }: { album: Album; onClose: () => void; onEdit: () => void }) {
  const { ws, readOnly } = useWorkspace();
  const invalidate = useInvalidatePhoto();
  const { data: all } = usePortfolioPhotos(ws.id);
  const photos = (all ?? []).filter((p) => p.album_id === album.id);
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function upload(files: File[]) {
    setError(null); setProgress({ done: 0, total: files.length });
    let sort = (photos.at(-1)?.sort ?? 0) + 1;
    for (const [i, file] of files.entries()) {
      try {
        const blob = await compressImage(file, MAX_EDGE, 0.86);
        const bmp = await createImageBitmap(blob);
        const path = `${ws.id}/portfolio/${crypto.randomUUID()}.webp`;
        const up = await supabase.storage.from("event-media").upload(path, blob, { contentType: "image/webp" });
        if (up.error) throw new Error(up.error.message.includes("exceeded") ? `${file.name}: la imagen es demasiado pesada.` : `${file.name}: no se pudo subir.`);
        const ins = await supabase.from("portfolio_photos").insert({ workspace_id: ws.id, album_id: album.id, path, width: bmp.width, height: bmp.height, sort: sort++ });
        if (ins.error) { await supabase.storage.from("event-media").remove([path]); throw new Error(ins.error.message); }
      } catch (e) { setError((e as Error).message); break; }
      setProgress({ done: i + 1, total: files.length });
    }
    setProgress(null); await invalidate();
  }
  async function remove(id: string, path: string) {
    await supabase.from("portfolio_photos").delete().eq("id", id);
    await supabase.storage.from("event-media").remove([path]); await invalidate();
  }
  async function makeCover(id: string) {
    const min = Math.min(...photos.map((p) => p.sort));
    await supabase.from("portfolio_photos").update({ sort: min - 1 }).eq("id", id); await invalidate();
  }
  return (
    <Dialog open onClose={onClose} title={album.title} wide
      footer={<>{!readOnly && <Button variant="ghost" className="mr-auto" onClick={onEdit}>Editar álbum</Button>}<Button variant="secondary" onClick={onClose}>Cerrar</Button></>}>
      <div className="space-y-4">
        {!readOnly && <>
          <input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp" className="hidden" aria-label="Subir fotos al álbum"
            onChange={(e) => { const fl = Array.from(e.target.files ?? []); e.target.value = ""; if (fl.length) void upload(fl); }} />
          <Button variant="accent" icon={<ImagePlus className="size-4" />} loading={!!progress} onClick={() => input.current?.click()}>
            {progress ? `Subiendo ${progress.done} de ${progress.total}…` : "Agregar fotos"}</Button>
        </>}
        {error && <Alert tone="danger">{error}</Alert>}
        {!photos.length ? <p className="py-8 text-center text-sm text-muted">Este álbum no tiene fotos. La primera foto es la portada.</p> : (
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">{photos.map((p, i) => (
            <li key={p.id} className="group relative aspect-square overflow-hidden rounded-lg bg-paper">
              <img src={publicMediaUrl(p.path)!} alt="" loading="lazy" className="size-full object-cover" />
              {i === 0 && <span className="absolute left-1.5 top-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white">Portada</span>}
              {!readOnly && <div className="absolute inset-x-0 bottom-0 flex justify-end gap-1 bg-gradient-to-t from-black/60 p-1.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                {i > 0 && <button type="button" onClick={() => void makeCover(p.id)} className="rounded bg-white/90 p-1" aria-label="Usar como portada"><Star className="size-3.5" /></button>}
                <button type="button" onClick={() => void remove(p.id, p.path)} className="rounded bg-white/90 p-1 text-danger" aria-label="Quitar foto"><Trash2 className="size-3.5" /></button>
              </div>}
            </li>))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
