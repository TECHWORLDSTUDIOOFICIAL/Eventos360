import { useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  AlertTriangle, ArrowLeft, Check, ClipboardCopy, Copy, Eye, Heart, ImagePlus, Images, Link2, MessageCircle, MessageSquare, Pencil, Plus, Send, Sparkles, Star, Trash2, Upload, Wand2, X,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { formatDate, plural } from "@/lib/format";
import { workspacePath } from "@/lib/modalities";
import { useCustomers, waNumber } from "@/lib/pro";
import { PRESETS, prepareUpload, type Adjust } from "@/lib/photo";
import {
  GALLERY_STATUS, LINK_KINDS, bytesText, galleryUrl, linkKind, photoPath, publicGalleryLink, remaining, removeFiles, uploadFile,
  useGalleries, useGalleryFeedback, useGalleryPhotos, useGalleryStorage, useInvalidateGalleries, usePhotoStyles, type Gallery, type GalleryLink, type GalleryPhoto,
} from "@/lib/galleries";
import { useWorkspace } from "@/layouts/WorkspaceShell";
import { CustomerSelect } from "@/components/QuickCreate";
import { Alert, Badge, Button, Card, CardHeader, Dialog, EmptyState, Field, Input, PageHeader, Select, Spinner, Textarea, cx } from "@/components/ui";
import { PhotoEditor, saveEdit } from "./PhotoEditor";

export default function DeliverablesPage() {
  const { itemId } = useParams();
  return itemId ? <GalleryDetail id={itemId} /> : <GalleryList />;
}

function StorageMeter() {
  const { ws } = useWorkspace();
  const { data } = useGalleryStorage(ws.id);
  if (!data) return null;
  const limit = data.limit_mb ? data.limit_mb * 1e6 : null;
  const pct = limit ? Math.min(100, (Number(data.used_bytes) / limit) * 100) : 0;
  return (
    <Card className="mb-5 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">Espacio para galerías</span>
        <span className="tabular-nums text-muted">{bytesText(Number(data.used_bytes))} {limit ? `de ${bytesText(limit)}` : "(sin límite)"}</span>
      </div>
      {limit && <div className="mt-2 h-2 rounded-full bg-line"><div className={cx("h-2 rounded-full", pct > 90 ? "bg-danger" : pct > 70 ? "bg-warn" : "bg-[var(--accent)]")} style={{ width: `${Math.max(1, pct)}%` }} /></div>}
      <p className="mt-2 text-xs text-muted">Las galerías vencen a más tardar 7 días después de entregarlas y sus fotos se borran solas, liberando el espacio. Para originales en resolución completa o video, agrega un enlace de Drive, YouTube u otro.</p>
    </Card>
  );
}

function GalleryList() {
  const { ws, readOnly } = useWorkspace();
  const { data, isLoading } = useGalleries(ws.id);
  const { data: customers } = useCustomers(ws.id);
  const [creating, setCreating] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="animate-rise">
      <PageHeader title="Galerías y entregas" description="Sube las fotos, edítalas con filtros, y entrégalas con un enlace privado donde el cliente elige sus favoritas y descarga."
        actions={!readOnly && <Button variant="accent" icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>Nueva galería</Button>} />
      <StorageMeter />
      {isLoading ? <Spinner /> : !data?.length ? (
        <Card><EmptyState icon={<Images className="size-6" />} title="Aún no tienes galerías" action={!readOnly && <Button variant="accent" onClick={() => setCreating(true)}>Crear la primera</Button>}>
          Crea una galería por cada entrega (boda, quince años, sesión). Puedes ponerle fecha prometida para no atrasarte.
        </EmptyState></Card>
      ) : (
        <Card><ul className="divide-y divide-line">
          {data.map((g) => {
            const late = g.status === "draft" && g.due_date && g.due_date < today;
            return (
              <li key={g.id}><Link to={workspacePath(ws.kind, ws.id, `m/deliverables/${g.id}`)} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-paper sm:px-5">
                <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-paper">
                  {g.cover_photo_id ? <img src={galleryUrl(`${ws.id}/${g.id}/t/${g.cover_photo_id}.jpg`)} alt="" className="size-full object-cover" loading="lazy" /> : <Images className="size-5 text-faint" />}
                </span>
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{g.title}</span>
                  <span className="block truncate text-xs text-muted">{[customers?.find((c) => c.id === g.customer_id)?.name, plural(g.photos_count, "foto", "fotos"), g.bytes_total ? bytesText(g.bytes_total) : null].filter(Boolean).join(" · ")}</span></span>
                {g.status === "draft" && g.due_date && <span className={cx("text-xs", late ? "font-semibold text-danger" : "text-muted")}>{late ? "Atrasada · " : "Prometida "}{formatDate(`${g.due_date}T12:00:00Z`, { timeZone: "UTC" })}</span>}
                {g.status === "published" && <span className="text-xs text-muted">vence en {remaining(g.expires_at)}</span>}
                {g.submitted_at && <Badge tone="info"><Heart className="mr-1 inline size-3" />Selección recibida</Badge>}
                <Badge tone={GALLERY_STATUS[g.status].tone}>{GALLERY_STATUS[g.status].label}</Badge>
              </Link></li>
            );
          })}
        </ul></Card>
      )}
      {creating && <NewGalleryDialog onClose={() => setCreating(false)} />}
    </div>
  );
}

function NewGalleryDialog({ onClose }: { onClose: () => void }) {
  const { ws } = useWorkspace();
  const navigate = useNavigate();
  const invalidate = useInvalidateGalleries();
  const [f, setF] = useState({ title: "", customer_id: "", due_date: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (f.title.trim().length < 2) return setError("Escribe un nombre para la galería.");
    setBusy(true);
    const { data, error: err } = await supabase.from("galleries").insert({ workspace_id: ws.id, title: f.title.trim(), customer_id: f.customer_id || null, due_date: f.due_date || null }).select("id").single();
    setBusy(false);
    if (err) return setError(err.message);
    await invalidate();
    navigate(workspacePath(ws.kind, ws.id, `m/deliverables/${(data as { id: string }).id}`));
  }
  return (
    <Dialog open onClose={onClose} title="Nueva galería"
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="gallery-form" variant="accent" loading={busy}>Crear y subir fotos</Button></>}>
      <form id="gallery-form" onSubmit={submit} className="space-y-3">
        <Field label="Nombre de la galería">{(id) => <Input id={id} value={f.title} onChange={(e) => setF((s) => ({ ...s, title: e.target.value }))} placeholder="Ej. Boda Ana y Luis" autoFocus />}</Field>
        <Field label="Cliente" optional>{(id) => <CustomerSelect id={id} value={f.customer_id} onChange={(v) => setF((s) => ({ ...s, customer_id: v }))} emptyLabel="—" />}</Field>
        <Field label="Fecha prometida de entrega" optional hint="Te avisa si se atrasa.">{(id, d) => <Input id={id} aria-describedby={d} type="date" value={f.due_date} onChange={(e) => setF((s) => ({ ...s, due_date: e.target.value }))} />}</Field>
        {error && <Alert tone="danger">{error}</Alert>}
      </form>
    </Dialog>
  );
}

function GalleryDetail({ id }: { id: string }) {
  const { ws, readOnly, region } = useWorkspace();
  const navigate = useNavigate();
  const invalidate = useInvalidateGalleries();
  const { data: galleries, isLoading } = useGalleries(ws.id);
  const photos = useGalleryPhotos(id);
  const fb = useGalleryFeedback(id);
  const { data: customers } = useCustomers(ws.id);
  const [tab, setTab] = useState<"fotos" | "seleccion" | "ajustes">("fotos");
  const [error, setError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const g = galleries?.find((x) => x.id === id);
  if (isLoading) return <Spinner />;
  if (!g) return <EmptyState title="Galería no encontrada"><Link to={workspacePath(ws.kind, ws.id, "m/deliverables")} className="underline">Volver</Link></EmptyState>;
  const gallery = g;
  const editable = !readOnly && (gallery.status === "draft" || gallery.status === "published");
  const customer = customers?.find((c) => c.id === gallery.customer_id);
  const link = publicGalleryLink(gallery.token);
  const shareText = `Hola${customer ? ` ${customer.name.split(" ")[0]}` : ""}, ya están listas tus fotos de *${gallery.title}* 📸\n${link}${gallery.pin ? `\nPIN: ${gallery.pin}` : ""}\nDisponibles hasta el ${gallery.expires_at ? formatDate(gallery.expires_at, { timeZone: region.timezone }) : ""}. Descárgalas antes de esa fecha.`;
  async function remove() {
    if (!confirm(`¿Eliminar la galería "${gallery.title}" y sus ${gallery.photos_count} fotos? No se puede deshacer.`)) return;
    const { error: err } = await supabase.from("galleries").update({ status: "deleting" }).eq("id", gallery.id);
    if (err) return setError(err.message);
    await supabase.functions.invoke("galleries-cleanup", { body: {} });
    await invalidate();
    navigate(workspacePath(ws.kind, ws.id, "m/deliverables"));
  }
  const favCount = new Set((fb.data?.favorites ?? []).map((f) => f.photo_id)).size;

  return (
    <div className="animate-rise">
      <Link to={workspacePath(ws.kind, ws.id, "m/deliverables")} className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="size-4" />Galerías</Link>
      <PageHeader title={gallery.title}
        description={<span className="flex flex-wrap items-center gap-2"><Badge tone={GALLERY_STATUS[gallery.status].tone}>{GALLERY_STATUS[gallery.status].label}</Badge>
          {customer && <span>{customer.name}</span>}<span>{plural(gallery.photos_count, "foto", "fotos")} · {bytesText(gallery.bytes_total)}</span>
          {gallery.status === "published" && <span>· vence en {remaining(gallery.expires_at)} ({gallery.views} visitas, {gallery.downloads} descargas)</span>}</span>}
        actions={<>
          {gallery.status === "draft" && editable && <Button variant="accent" icon={<Send className="size-4" />} onClick={() => setPublishing(true)} disabled={!gallery.photos_count && !gallery.links.length}>Entregar al cliente</Button>}
          {gallery.status === "published" && <a href={link} target="_blank" rel="noreferrer"><Button variant="secondary" icon={<Eye className="size-4" />}>Ver como cliente</Button></a>}
        </>} />
      {error && <div className="mb-4"><Alert tone="danger" onClose={() => setError(null)}>{error}</Alert></div>}
      {gallery.status === "expired" && <div className="mb-4"><Alert tone="info" title="Galería vencida">Las fotos ya se borraron de Eventos360 para liberar espacio. Si necesitas entregarlas otra vez, crea una galería nueva.</Alert></div>}
      {gallery.status === "published" && (
        <Card className="mb-5 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Input readOnly value={link} onFocus={(e) => e.target.select()} className="h-10 min-w-0 flex-1 text-xs" aria-label="Enlace de la galería" />
            {gallery.pin && <span className="rounded-lg bg-paper px-3 py-2 text-sm">PIN <span className="font-mono font-semibold">{gallery.pin}</span></span>}
            <Button size="sm" variant="secondary" className="h-10" icon={<Copy className="size-4" />} onClick={() => void navigator.clipboard.writeText(shareText)}>Copiar mensaje</Button>
            <a href={`https://wa.me/${waNumber(customer?.phone)}?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer"><Button size="sm" variant="secondary" className="h-10" icon={<MessageCircle className="size-4 text-[#1f8b4c]" />}>WhatsApp</Button></a>
          </div>
          <p className="mt-2 text-xs text-muted">Disponible hasta el {gallery.expires_at && formatDate(gallery.expires_at, { timeZone: region.timezone, withTime: true })}. Después las fotos se borran solas.</p>
        </Card>
      )}
      <div className="mb-5 flex gap-1 overflow-x-auto border-b border-line" role="tablist">
        {([["fotos", `Fotos (${gallery.photos_count})`], ["seleccion", `Selección y comentarios${favCount ? ` (${favCount})` : ""}`], ["ajustes", "Entrega y enlaces"]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={cx("whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold", tab === k ? "border-[var(--accent)] text-[var(--accent)]" : "border-transparent text-muted hover:text-ink")}>{l}</button>
        ))}
      </div>
      {tab === "fotos" ? <PhotosTab gallery={gallery} photos={photos.data ?? []} loading={photos.isLoading} editable={editable} />
        : tab === "seleccion" ? <SelectionTab gallery={gallery} photos={photos.data ?? []} />
        : <SettingsTab gallery={gallery} editable={editable} onDelete={() => void remove()} />}
      {publishing && <PublishDialog gallery={gallery} onClose={() => setPublishing(false)} />}
    </div>
  );
}

function PhotosTab({ gallery, photos, loading, editable }: { gallery: Gallery; photos: GalleryPhoto[]; loading: boolean; editable: boolean }) {
  const { ws } = useWorkspace();
  const invalidate = useInvalidateGalleries();
  const { data: styles } = usePhotoStyles(ws.id);
  const input = useRef<HTMLInputElement>(null);
  const [section, setSection] = useState("");
  const [progress, setProgress] = useState<{ label: string; done: number; total: number } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<GalleryPhoto | null>(null);
  const [style, setStyle] = useState("");
  const sections = useMemo(() => [...new Set(photos.map((p) => p.section ?? ""))], [photos]);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    const list = [...files]; setErrors([]);
    const errs: string[] = [];
    let sort = photos.length;
    for (let i = 0; i < list.length; i++) {
      const file = list[i]!;
      setProgress({ label: `Preparando y subiendo ${file.name}`, done: i, total: list.length });
      try {
        const p = await prepareUpload(file);
        const { data, error } = await supabase.from("gallery_photos").insert({ workspace_id: ws.id, gallery_id: gallery.id, section: section.trim() || null, file_name: file.name.slice(0, 200),
          width: p.width, height: p.height, bytes: p.full.size + p.thumb.size, sort: sort++ }).select("id, gallery_id").single();
        if (error) { errs.push(`${file.name}: ${error.message}`); if (error.message.includes("No hay espacio")) break; continue; }
        const row = data as { id: string; gallery_id: string };
        try {
          await uploadFile(photoPath(row, ws.id, "full"), p.full);
          await uploadFile(photoPath(row, ws.id, "thumb"), p.thumb);
        } catch (e) {
          await supabase.from("gallery_photos").delete().eq("id", row.id);
          errs.push(`${file.name}: ${(e as Error).message}`);
        }
      } catch (e) { errs.push((e as Error).message); }
    }
    setProgress(null); setErrors(errs);
    if (input.current) input.current.value = "";
    await invalidate();
  }
  async function deleteSelected() {
    const list = photos.filter((p) => selected.includes(p.id));
    if (!list.length || !confirm(`¿Eliminar ${plural(list.length, "foto", "fotos")}?`)) return;
    await removeFiles(list.flatMap((p) => [photoPath(p, ws.id, "full"), photoPath(p, ws.id, "thumb"), photoPath(p, ws.id, "orig")]));
    await supabase.from("gallery_photos").delete().in("id", list.map((p) => p.id));
    setSelected([]); await invalidate();
  }
  async function moveSelected() {
    const name = prompt("¿A qué sección? (por ejemplo: Ceremonia, Fiesta). Déjalo vacío para quitar la sección.");
    if (name === null) return;
    await supabase.from("gallery_photos").update({ section: name.trim() || null }).in("id", selected);
    setSelected([]); await invalidate();
  }
  async function setCover() {
    if (selected.length !== 1) return;
    await supabase.from("galleries").update({ cover_photo_id: selected[0] }).eq("id", gallery.id);
    setSelected([]); await invalidate();
  }
  async function applyStyle() {
    const adj: Partial<Adjust> | undefined = style.startsWith("p:") ? PRESETS.find((p) => p.key === style.slice(2))?.adjust : styles?.find((s) => s.id === style.slice(2))?.params;
    const list = photos.filter((p) => selected.includes(p.id));
    if (!adj || !list.length) return;
    const errs: string[] = [];
    for (let i = 0; i < list.length; i++) {
      setProgress({ label: `Aplicando estilo a ${list[i]!.file_name}`, done: i, total: list.length });
      try { await saveEdit(list[i]!, ws.id, adj); } catch (e) { errs.push(`${list[i]!.file_name}: ${(e as Error).message}`); }
    }
    setProgress(null); setErrors(errs); setSelected([]); await invalidate();
  }
  const toggle = (pid: string) => setSelected((s) => (s.includes(pid) ? s.filter((x) => x !== pid) : [...s, pid]));

  return (
    <div className="space-y-4">
      {editable && (
        <Card className="p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Input list="gallery-sections" value={section} onChange={(e) => setSection(e.target.value)} placeholder="Sección (opcional): Ceremonia, Fiesta…" className="h-10 min-w-48 flex-1" aria-label="Sección de las fotos" />
            <datalist id="gallery-sections">{sections.filter(Boolean).map((s) => <option key={s} value={s} />)}</datalist>
            <input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => void upload(e.target.files)} aria-label="Subir fotos" />
            <Button variant="accent" className="h-10" icon={<Upload className="size-4" />} onClick={() => input.current?.click()} disabled={!!progress}>Subir fotos</Button>
          </div>
          <p className="mt-2 text-xs text-muted">Puedes elegir cientos a la vez. Se ajustan a 3600 px en alta calidad antes de subir (se ven perfectas e imprimen hasta 12×18 pulgadas).</p>
          {progress && <div className="mt-3"><div className="mb-1 flex justify-between text-xs"><span className="truncate">{progress.label}</span><span className="tabular-nums">{progress.done} de {progress.total}</span></div>
            <div className="h-2 rounded-full bg-line"><div className="h-2 rounded-full bg-[var(--accent)] transition-all" style={{ width: `${(progress.done / progress.total) * 100}%` }} /></div></div>}
          {errors.length > 0 && <div className="mt-3"><Alert tone="danger" title={`${plural(errors.length, "foto no se pudo", "fotos no se pudieron")} procesar`}>{errors.slice(0, 5).join(" · ")}</Alert></div>}
        </Card>
      )}
      {selected.length > 0 && editable && (
        <Card className="sticky top-2 z-10 flex flex-wrap items-center gap-2 p-3">
          <span className="text-sm font-semibold">{plural(selected.length, "seleccionada", "seleccionadas")}</span>
          <Select value={style} onChange={(e) => setStyle(e.target.value)} className="h-9 w-auto" aria-label="Estilo para aplicar">
            <option value="">Aplicar filtro…</option>
            <optgroup label="Filtros">{PRESETS.map((p) => <option key={p.key} value={`p:${p.key}`}>{p.name}</option>)}</optgroup>
            {!!styles?.length && <optgroup label="Mis estilos">{styles.map((s) => <option key={s.id} value={`s:${s.id}`}>{s.name}</option>)}</optgroup>}
          </Select>
          <Button size="sm" variant="secondary" className="h-9" icon={<Wand2 className="size-4" />} disabled={!style || !!progress} onClick={() => void applyStyle()}>Aplicar</Button>
          {selected.length === 1 && <Button size="sm" variant="secondary" className="h-9" icon={<Star className="size-4" />} onClick={() => void setCover()}>Portada</Button>}
          <Button size="sm" variant="secondary" className="h-9" onClick={() => void moveSelected()}>Sección</Button>
          <Button size="sm" variant="ghost" className="h-9 text-danger" icon={<Trash2 className="size-4" />} onClick={() => void deleteSelected()}>Eliminar</Button>
          <button className="ml-auto rounded p-1 text-muted" onClick={() => setSelected([])} aria-label="Quitar selección"><X className="size-4" /></button>
        </Card>
      )}
      {loading ? <Spinner /> : !photos.length ? (
        <Card><EmptyState icon={<ImagePlus className="size-6" />} title="Sin fotos todavía">{editable ? "Sube las fotos ya editadas en tu programa. Aquí puedes darles un filtro final si quieres." : "Esta galería no tiene fotos."}</EmptyState></Card>
      ) : sections.map((s) => (
        <section key={s || "_"}>
          <div className="mb-2 flex items-center justify-between"><h2 className="text-sm font-semibold text-muted">{s || "Sin sección"} · {photos.filter((p) => (p.section ?? "") === s).length}</h2>
            {editable && <button className="text-xs text-[var(--accent)]" onClick={() => setSelected((x) => [...new Set([...x, ...photos.filter((p) => (p.section ?? "") === s).map((p) => p.id)])])}>Seleccionar todas</button>}</div>
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 lg:grid-cols-6">
            {photos.filter((p) => (p.section ?? "") === s).map((p) => (
              <div key={p.id} className={cx("group relative aspect-square overflow-hidden rounded-lg bg-paper", selected.includes(p.id) && "ring-4 ring-[var(--accent)]")}>
                <img src={galleryUrl(photoPath(p, ws.id, "thumb"), p.version)} alt={p.file_name} loading="lazy" className="size-full object-cover" onClick={() => editable && toggle(p.id)} />
                {gallery.cover_photo_id === p.id && <span className="absolute left-1 top-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white">Portada</span>}
                {p.has_original && <span className="absolute bottom-1 left-1 rounded bg-black/60 p-1 text-white" title="Editada"><Sparkles className="size-3" /></span>}
                {editable && <>
                  <button onClick={() => toggle(p.id)} className={cx("absolute right-1 top-1 grid size-6 place-items-center rounded-full border-2 border-white", selected.includes(p.id) ? "bg-[var(--accent)]" : "bg-black/30")} aria-label={`Seleccionar ${p.file_name}`}>{selected.includes(p.id) && <Check className="size-3.5 text-white" />}</button>
                  <button onClick={() => setEditing(p)} className="absolute bottom-1 right-1 rounded-lg bg-black/60 px-2 py-1 text-[11px] font-semibold text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100" aria-label={`Editar ${p.file_name}`}><Pencil className="mr-1 inline size-3" />Editar</button>
                </>}
              </div>
            ))}
          </div>
        </section>
      ))}
      {editing && <PhotoEditor photo={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function SelectionTab({ gallery, photos }: { gallery: Gallery; photos: GalleryPhoto[] }) {
  const { ws, region } = useWorkspace();
  const { data, isLoading } = useGalleryFeedback(gallery.id);
  const [copied, setCopied] = useState<string | null>(null);
  if (isLoading) return <Spinner />;
  const byVisitor = (data?.favorites ?? []).reduce<Record<string, string[]>>((acc, f) => { (acc[f.visitor] ??= []).push(f.photo_id); return acc; }, {});
  const photo = (pid: string) => photos.find((p) => p.id === pid);
  function copyNames(visitor: string, ids: string[]) {
    const names = ids.map((i) => photo(i)?.file_name.replace(/\.[^.]+$/, "")).filter(Boolean).join(", ");
    void navigator.clipboard.writeText(names); setCopied(visitor); setTimeout(() => setCopied(null), 2000);
  }
  return (
    <div className="space-y-5">
      {gallery.submitted_at && <Alert tone="ok" title={`${gallery.submitted_by} envió su selección`}>El {formatDate(gallery.submitted_at, { timeZone: region.timezone, withTime: true })}.</Alert>}
      {!Object.keys(byVisitor).length ? <Card><EmptyState icon={<Heart className="size-6" />} title="Aún no hay favoritas">Cuando el cliente marque sus fotos favoritas en la galería, las verás aquí con los nombres de archivo para buscarlas en tu programa de edición.</EmptyState></Card>
        : Object.entries(byVisitor).map(([visitor, ids]) => (
          <Card key={visitor}>
            <CardHeader title={`${visitor} · ${plural(ids.length, "favorita", "favoritas")}${gallery.selection_limit ? ` de ${gallery.selection_limit}` : ""}`}
              description="Copia los nombres y pégalos en el buscador de Lightroom para encontrarlas."
              action={<Button size="sm" variant="secondary" icon={copied === visitor ? <Check className="size-4" /> : <ClipboardCopy className="size-4" />} onClick={() => copyNames(visitor, ids)}>{copied === visitor ? "Copiado" : "Copiar nombres"}</Button>} />
            <div className="grid grid-cols-4 gap-1.5 px-5 pb-5 sm:grid-cols-6 lg:grid-cols-8">
              {ids.map((i) => photo(i) && <img key={i} src={galleryUrl(photoPath(photo(i)!, ws.id, "thumb"), photo(i)!.version)} alt={photo(i)!.file_name} title={photo(i)!.file_name} className="aspect-square w-full rounded object-cover" loading="lazy" />)}
            </div>
          </Card>
        ))}
      {!!data?.comments.length && (
        <Card>
          <CardHeader title="Comentarios" />
          <ul className="divide-y divide-line">{data.comments.map((c) => (
            <li key={c.id} className="flex items-start gap-3 px-5 py-3 text-sm">
              {photo(c.photo_id) && <img src={galleryUrl(photoPath(photo(c.photo_id)!, ws.id, "thumb"), photo(c.photo_id)!.version)} alt="" className="size-14 shrink-0 rounded object-cover" />}
              <span><span className="font-semibold">{c.visitor}</span> <span className="text-xs text-muted">sobre {photo(c.photo_id)?.file_name}</span><span className="mt-0.5 block"><MessageSquare className="mr-1 inline size-3.5 text-muted" />{c.body}</span></span>
            </li>))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function SettingsTab({ gallery, editable, onDelete }: { gallery: Gallery; editable: boolean; onDelete: () => void }) {
  const invalidate = useInvalidateGalleries();
  const { modules } = useWorkspace();
  const hasPrints = modules.some((m) => m.module_key === "print_orders");
  const [f, setF] = useState({ title: gallery.title, message: gallery.message ?? "", pin: gallery.pin ?? "", allow_download: gallery.allow_download, allow_prints: gallery.allow_prints, watermark: gallery.watermark,
    selection_limit: gallery.selection_limit ? String(gallery.selection_limit) : "", expiry_days: String(gallery.expiry_days), due_date: gallery.due_date ?? "" });
  const [links, setLinks] = useState<GalleryLink[]>(gallery.links ?? []);
  const [newLink, setNewLink] = useState({ label: "", url: "" });
  const [msg, setMsg] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));
  function addLink() {
    const url = newLink.url.trim();
    if (!/^https:\/\/\S+\.\S+/.test(url)) return setMsg({ tone: "danger", text: "Pega un enlace completo que empiece con https://" });
    const kind = linkKind(url);
    setLinks((l) => [...l, { url, kind, label: newLink.label.trim() || (kind === "youtube" || kind === "vimeo" ? "Video" : kind === "otro" ? "Enlace" : `Fotos en ${LINK_KINDS[kind]!.label}`) }]);
    setNewLink({ label: "", url: "" }); setMsg(null);
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (f.pin && !/^\d{4,6}$/.test(f.pin)) return setMsg({ tone: "danger", text: "El PIN debe tener de 4 a 6 números." });
    setBusy(true); setMsg(null);
    const { error } = await supabase.from("galleries").update({ title: f.title.trim(), message: f.message.trim() || null, pin: f.pin || null, allow_download: f.allow_download, allow_prints: f.allow_prints, watermark: f.watermark,
      selection_limit: f.selection_limit ? Number(f.selection_limit) : null, expiry_days: Number(f.expiry_days), due_date: f.due_date || null, links }).eq("id", gallery.id);
    setBusy(false);
    if (error) return setMsg({ tone: "danger", text: error.message });
    setMsg({ tone: "ok", text: "Guardado." }); await invalidate();
  }
  return (
    <form onSubmit={save} className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
      <Card className="space-y-4 p-5">
        <Field label="Nombre de la galería">{(id) => <Input id={id} value={f.title} onChange={(e) => set("title", e.target.value)} disabled={!editable} />}</Field>
        <Field label="Mensaje para el cliente" optional>{(id) => <Textarea id={id} value={f.message} onChange={(e) => set("message", e.target.value)} disabled={!editable} className="min-h-20" placeholder="¡Gracias por elegirnos! Aquí están sus recuerdos…" />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="PIN de acceso" optional hint="4 a 6 números.">{(id, d) => <Input id={id} aria-describedby={d} inputMode="numeric" maxLength={6} value={f.pin} onChange={(e) => set("pin", e.target.value.replace(/\D/g, ""))} disabled={!editable} />}</Field>
          <Field label="Disponible por" hint={gallery.status === "published" ? "Ya entregada: solo se puede acortar." : "Máximo 7 días."}>{(id, d) => <Select id={id} aria-describedby={d} value={f.expiry_days} onChange={(e) => set("expiry_days", e.target.value)} disabled={!editable}>
            {[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{plural(n, "día", "días")}</option>)}</Select>}</Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Límite de favoritas" optional hint="Ej. 60 para el álbum.">{(id, d) => <Input id={id} aria-describedby={d} type="number" min="1" value={f.selection_limit} onChange={(e) => set("selection_limit", e.target.value)} disabled={!editable} />}</Field>
          <Field label="Fecha prometida" optional>{(id) => <Input id={id} type="date" value={f.due_date} onChange={(e) => set("due_date", e.target.value)} disabled={!editable} />}</Field>
        </div>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={f.allow_download} onChange={(e) => set("allow_download", e.target.checked)} disabled={!editable} className="mt-0.5 size-4 accent-ink" />
          <span>Permitir descargar las fotos<span className="block text-xs text-muted">Desactívalo para una galería solo de selección (prueba).</span></span></label>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={f.watermark} onChange={(e) => set("watermark", e.target.checked)} disabled={!editable} className="mt-0.5 size-4 accent-ink" />
          <span>Marca de agua con tu logo<span className="block text-xs text-muted">Se ve en la galería y va en las fotos que se descarguen. Útil para galerías de prueba antes del pago final.</span></span></label>
        {hasPrints && <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={f.allow_prints} onChange={(e) => set("allow_prints", e.target.checked)} disabled={!editable} className="mt-0.5 size-4 accent-ink" />
          <span>Permitir pedir impresiones<span className="block text-xs text-muted">El cliente elige tamaños y cantidades de sus favoritas; el pedido te llega a “Impresiones”.</span></span></label>}
      </Card>
      <Card className="space-y-4 p-5">
        <div>
          <h3 className="font-semibold">Enlaces externos</h3>
          <p className="text-sm text-muted">Originales en resolución completa (Google Drive, Dropbox, WeTransfer) o videos (YouTube, Vimeo). Aparecen como botones en la galería.</p>
        </div>
        {links.length > 0 && <ul className="space-y-2">{links.map((l, i) => (
          <li key={i} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-sm"><Link2 className="size-4 shrink-0 text-muted" />
            <span className="min-w-0 flex-1"><span className="block font-medium">{l.label}</span><span className="block truncate text-xs text-muted">{LINK_KINDS[l.kind]?.label} · {l.url}</span></span>
            {editable && <button type="button" onClick={() => setLinks(links.filter((_, j) => j !== i))} className="rounded p-1 text-muted hover:text-danger" aria-label={`Quitar ${l.label}`}><X className="size-4" /></button>}</li>))}
        </ul>}
        {editable && <div className="grid gap-2 sm:grid-cols-[1fr_1.4fr_auto]">
          <Input value={newLink.label} onChange={(e) => setNewLink((s) => ({ ...s, label: e.target.value }))} placeholder="Nombre (ej. Video de la boda)" className="h-10" aria-label="Nombre del enlace" />
          <Input value={newLink.url} onChange={(e) => setNewLink((s) => ({ ...s, url: e.target.value }))} placeholder="https://…" className="h-10" aria-label="Enlace" />
          <Button type="button" variant="secondary" className="h-10" onClick={addLink}>Agregar</Button>
        </div>}
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        {editable && <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-4">
          <Button type="button" variant="ghost" className="text-danger" icon={<Trash2 className="size-4" />} onClick={onDelete}>Eliminar galería</Button>
          <Button type="submit" variant="accent" loading={busy}>Guardar</Button>
        </div>}
      </Card>
    </form>
  );
}

function PublishDialog({ gallery, onClose }: { gallery: Gallery; onClose: () => void }) {
  const { region } = useWorkspace();
  const invalidate = useInvalidateGalleries();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const until = new Date(Date.now() + gallery.expiry_days * 864e5);
  async function publish() {
    setBusy(true);
    const { error: err } = await supabase.from("galleries").update({ status: "published" }).eq("id", gallery.id);
    setBusy(false);
    if (err) return setError(err.message);
    await invalidate(); onClose();
  }
  return (
    <Dialog open onClose={onClose} title="Entregar al cliente"
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button variant="accent" icon={<Send className="size-4" />} loading={busy} onClick={() => void publish()}>Entregar</Button></>}>
      <div className="space-y-3 text-sm">
        <p>Se activará el enlace privado{gallery.pin ? " con PIN" : ""} para que el cliente vea{gallery.allow_download ? ", elija y descargue" : " y elija"} sus fotos.</p>
        <Alert tone="warn" title={`Disponible hasta el ${formatDate(until.toISOString(), { timeZone: region.timezone, withTime: true })}`}>
          <span className="flex items-start gap-1.5"><AlertTriangle className="mt-0.5 size-4 shrink-0" />Después las {plural(gallery.photos_count, "foto se borra", "fotos se borran")} de Eventos360 automáticamente. Recuérdale al cliente descargarlas a tiempo. Puedes cambiar los días en “Entrega y enlaces”.</span>
        </Alert>
        {!gallery.pin && <p className="text-muted">Sin PIN: cualquiera con el enlace puede verla. Puedes ponerle uno en “Entrega y enlaces”.</p>}
        {error && <Alert tone="danger">{error}</Alert>}
      </div>
    </Dialog>
  );
}
