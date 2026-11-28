import { useState, type FormEvent } from "react";
import { Plus, Printer, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { formatMoney } from "@/lib/format";
import { Alert, Button, Field, Input, Select, Textarea } from "@/components/ui";

export interface PrintProductPub { id: string; name: string; price: number; currency: string }
interface Line { key: number; photo: string; product: string; qty: number }

/** Carrito de impresiones de la galería pública: parte de las favoritas del cliente. */
export default function PublicPrintCart({ token, pin, products, photos, thumb, locale, onClose, onDone }: {
  token: string; pin: string; products: PrintProductPub[]; photos: { id: string; name: string }[]; thumb: (id: string) => string; locale: string;
  onClose: () => void; onDone: (text: string) => void;
}) {
  const [lines, setLines] = useState<Line[]>(() => photos.map((p, i) => ({ key: i, photo: p.id, product: products[0]!.id, qty: 1 })));
  const [f, setF] = useState({ name: "", phone: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const price = (id: string) => products.find((p) => p.id === id);
  const cur = products[0]!.currency;
  const total = lines.reduce((t, l) => t + Number(price(l.product)?.price ?? 0) * l.qty, 0);
  const upd = (k: number, v: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === k ? { ...l, ...v } : l)));
  async function send(e: FormEvent) {
    e.preventDefault();
    if (!lines.length) return setError("Agrega al menos una foto.");
    setBusy(true); setError(null);
    const { data } = await supabase.rpc("public_gallery_print_order", { p_token: token, p_pin: pin || null, p_name: f.name, p_phone: f.phone, p_notes: f.notes,
      p_items: lines.map((l) => ({ photo_id: l.photo, product_id: l.product, qty: l.qty })) });
    setBusy(false);
    const r = data as { ok: boolean; message?: string; items?: number; total?: number; currency?: string } | null;
    if (!r?.ok) return setError(r?.message ?? "No se pudo enviar el pedido.");
    onDone(`¡Pedido enviado! ${r.items} impresiones por ${formatMoney(Number(r.total), r.currency ?? cur, locale)}. El fotógrafo te contactará para confirmar el pago y la entrega.`);
  }
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50" role="dialog" aria-label="Pedir impresiones">
      <form onSubmit={send} className="flex h-full w-full max-w-lg flex-col bg-white shadow-xl">
        <div className="flex items-center gap-2 border-b border-line px-5 py-4">
          <Printer className="size-5 text-[var(--accent)]" /><h2 className="flex-1 font-display text-xl font-semibold">Pedir impresiones</h2>
          <button type="button" onClick={onClose} className="rounded p-1 text-muted hover:text-ink" aria-label="Cerrar"><X className="size-5" /></button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <p className="text-sm text-muted">Estas son tus favoritas. Elige el tamaño y la cantidad de cada una; puedes pedir la misma foto en otro tamaño.</p>
          <ul className="space-y-2">{lines.map((l) => {
            const ph = photos.find((p) => p.id === l.photo);
            return (
              <li key={l.key} className="flex items-center gap-2 rounded-xl border border-line p-2">
                <img src={thumb(l.photo)} alt="" className="size-14 shrink-0 rounded-lg object-cover" />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="truncate text-xs text-muted">{ph?.name}</div>
                  <div className="flex gap-1.5">
                    <Select value={l.product} onChange={(e) => upd(l.key, { product: e.target.value })} className="h-9 min-w-0 flex-1 text-sm" aria-label={`Tamaño de ${ph?.name}`}>
                      {products.map((p) => <option key={p.id} value={p.id}>{p.name} · {formatMoney(Number(p.price), p.currency, locale)}</option>)}</Select>
                    <Input type="number" min="1" max="100" value={l.qty} onChange={(e) => upd(l.key, { qty: Math.max(1, Math.min(100, Number(e.target.value) || 1)) })} className="h-9 w-16 text-sm" aria-label={`Cantidad de ${ph?.name}`} />
                  </div>
                </div>
                <div className="flex flex-col gap-1">
                  <button type="button" onClick={() => setLines((ls) => [...ls, { ...l, key: Date.now() }])} className="rounded p-1 text-muted hover:text-ink" aria-label="Otro tamaño"><Plus className="size-4" /></button>
                  <button type="button" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="rounded p-1 text-muted hover:text-danger" aria-label="Quitar"><X className="size-4" /></button>
                </div>
              </li>);
          })}</ul>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tu nombre">{(id) => <Input id={id} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
            <Field label="Teléfono / WhatsApp">{(id) => <Input id={id} type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="8888 8888" />}</Field>
          </div>
          <Field label="Notas" optional>{(id) => <Textarea id={id} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className="min-h-14" placeholder="Acabado, dirección de entrega…" />}</Field>
          {error && <Alert tone="danger">{error}</Alert>}
        </div>
        <div className="flex items-center gap-3 border-t border-line px-5 py-4">
          <div className="flex-1"><div className="text-xs text-muted">Total estimado</div><div className="text-lg font-semibold tabular-nums">{formatMoney(total, cur, locale)}</div></div>
          <Button type="submit" variant="accent" loading={busy} disabled={!lines.length}>Enviar pedido</Button>
        </div>
      </form>
    </div>
  );
}
