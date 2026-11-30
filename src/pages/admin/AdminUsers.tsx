import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, FlaskConical, History, KeyRound, Lock, MessageCircle, Search, Unlock, UserCheck, Users } from "lucide-react";
import { supabase, callFunction } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { unwrap } from "@/lib/queries";
import { formatDate, plural, timeAgo } from "@/lib/format";
import { waNumber } from "@/lib/pro";
import type { PlatformRole } from "@/lib/types";
import { Alert, Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Spinner, cx } from "@/components/ui";
import { ConnectionsDialog } from "./ConnectionsDialog";
import { AccountTypeTabs, DeviceLine, seenTone, type AccountType, type DeviceInfo } from "./accountType";

interface UserRow {
  id: string; username: string; full_name: string; phone: string | null; is_disabled: boolean; must_change_password: boolean;
  created_at: string; platform_role: PlatformRole | null; workspaces: number;
  account_type: AccountType; last_seen_at: string | null; devices: DeviceInfo[];
}

export default function AdminUsers() {
  const qc = useQueryClient();
  const { profile } = useAuth();
  const [search, setSearch] = useState("");
  const [temp, setTemp] = useState<{ username: string; password: string; mustChange: boolean; name: string; phone: string | null } | null>(null);
  const [resetting, setResetting] = useState<UserRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [type, setType] = useState<AccountType>("real");
  const [historyOf, setHistoryOf] = useState<UserRow | null>(null);
  const [sort, setSort] = useState<"seen" | "created">("seen");
  const { data: all, isLoading } = useQuery({
    queryKey: ["admin-users", search],
    queryFn: async () => unwrap<UserRow[]>(await supabase.rpc("admin_list_users", { p_search: search || null })),
  });
  // Los administradores de la plataforma van con las cuentas reales (para poder ver su conexión), arriba.
  const counts = useMemo(() => ({ real: 0, demo: 0, test: 0, ...Object.fromEntries((["real", "demo", "test"] as const).map((k) => [k, (all ?? []).filter((u) => u.account_type === k).length])) }), [all]);
  const data = useMemo(() => (all ?? []).filter((u) => u.account_type === type).sort((a, b) =>
    sort === "seen" ? (b.last_seen_at ?? "").localeCompare(a.last_seen_at ?? "") : b.created_at.localeCompare(a.created_at)), [all, type, sort]);

  async function setTest(u: UserRow, test: boolean) {
    if (test && !confirm(`¿Marcar a @${u.username} como cuenta de prueba? Sus espacios dejarán de contar en el resumen.`)) return;
    setBusy(u.id); setError(null);
    const { error: err } = await supabase.rpc("admin_set_user_test", { p_user: u.id, p_test: test });
    setBusy(null);
    if (err) return setError(err.message);
    await Promise.all([qc.invalidateQueries({ queryKey: ["admin-users"] }), qc.invalidateQueries({ queryKey: ["admin-accounts"] }), qc.invalidateQueries({ queryKey: ["admin-metrics"] })]);
  }

  async function resetPassword(u: UserRow, password: string, mustChange: boolean) {
    setBusy(u.id); setError(null);
    try {
      const r = await callFunction<{ username: string; temporaryPassword: string; mustChange: boolean }>("admin-users",
        { action: "reset_password", userId: u.id, ...(password ? { password } : {}), mustChange }, true);
      setResetting(null);
      setTemp({ username: r.username, password: r.temporaryPassword, mustChange: r.mustChange, name: u.full_name, phone: u.phone });
      await qc.invalidateQueries({ queryKey: ["admin-users"] });
    } catch (e) { setError((e as Error).message); setResetting(null); } finally { setBusy(null); }
  }

  async function toggleDisabled(u: UserRow) {
    if (!u.is_disabled && !confirm(`¿Bloquear el acceso de @${u.username}?`)) return;
    setBusy(u.id); setError(null);
    try {
      await callFunction("admin-users", { action: "set_disabled", userId: u.id, disabled: !u.is_disabled }, true);
      await qc.invalidateQueries({ queryKey: ["admin-users"] });
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  }

  return (
    <div className="animate-rise">
      <PageHeader eyebrow="Administración" title="Usuarios" description="Restablece contraseñas olvidadas y bloquea accesos. Las cuentas no usan correo electrónico." />
      <AccountTypeTabs value={type} onChange={setType} counts={counts} />
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por usuario, nombre o teléfono" className="pl-10" />
        </div>
        <Select value={sort} onChange={(e) => setSort(e.target.value as "seen" | "created")} className="w-auto" aria-label="Ordenar">
          <option value="seen">Última conexión</option>
          <option value="created">Más recientes</option>
        </Select>
      </div>
      {error && <div className="mb-4"><Alert tone="danger" onClose={() => setError(null)}>{error}</Alert></div>}
      <Card>
        {isLoading ? <Spinner /> : !data.length ? (
          <EmptyState icon={<Users className="size-6" />} title="Sin usuarios en esta sección" />
        ) : (
          <ul className="divide-y divide-line">
            {data.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{u.full_name}</span>
                    <span className="text-sm text-muted">@{u.username}</span>
                    {u.platform_role && <Badge tone="info">{u.platform_role === "owner" ? "Propietario" : "Admin"}</Badge>}
                    {u.is_disabled && <Badge tone="danger">Bloqueado</Badge>}
                    {u.must_change_password && <Badge tone="warn">Contraseña temporal</Badge>}
                  </div>
                  <div className="text-xs text-muted">{u.phone ?? "Sin teléfono"} · {plural(u.workspaces, "espacio", "espacios")} · Alta {formatDate(u.created_at)}</div>
                </div>
                <div className="w-44 text-right">
                  <div className="text-[11px] uppercase tracking-wide text-faint">Última conexión</div>
                  <div className="flex items-center justify-end gap-1.5 text-sm font-medium" title={u.last_seen_at ? formatDate(u.last_seen_at, { withTime: true }) : "Nunca se ha conectado"}>
                    <span className={cx("size-2 rounded-full", seenTone(u.last_seen_at))} />{timeAgo(u.last_seen_at)}</div>
                  {u.devices[0] && (u.devices.length === 1 ? <DeviceLine d={u.devices[0]} className="max-w-full justify-end" /> : (
                    <details className="group relative">
                      <summary className="flex cursor-pointer list-none items-center justify-end gap-1"><DeviceLine d={u.devices[0]} /><span className="text-xs font-semibold text-[var(--accent)]">+{u.devices.length - 1}</span></summary>
                      <div className="absolute right-0 z-20 mt-1 w-72 rounded-xl border border-line bg-card p-3 text-left shadow-lg">
                        <div className="mb-2 text-xs font-semibold">Dispositivos usados</div>
                        <ul className="space-y-1.5">
                          {u.devices.map((d) => <li key={d.label} className="flex items-center justify-between gap-2"><DeviceLine d={{ ...d, label: d.label }} /><span className="shrink-0 text-[11px] text-faint">{timeAgo(d.last_seen_at)}</span></li>)}
                        </ul>
                      </div>
                    </details>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="ghost" icon={<History className="size-3.5" />} onClick={() => setHistoryOf(u)}>Historial</Button>
                {u.id !== profile?.id && (
                  <>
                    <Button size="sm" variant="secondary" icon={<KeyRound className="size-3.5" />} loading={busy === u.id} onClick={() => setResetting(u)}>Restablecer clave</Button>
                    <Button size="sm" variant="ghost" icon={u.is_disabled ? <Unlock className="size-3.5" /> : <Lock className="size-3.5" />} disabled={busy === u.id} onClick={() => void toggleDisabled(u)}>
                      {u.is_disabled ? "Desbloquear" : "Bloquear"}
                    </Button>
                    {u.account_type !== "demo" && !u.platform_role && (
                      <Button size="sm" variant="ghost" icon={u.account_type === "test" ? <UserCheck className="size-3.5" /> : <FlaskConical className="size-3.5" />} disabled={busy === u.id}
                        onClick={() => void setTest(u, u.account_type !== "test")}>{u.account_type === "test" ? "Es real" : "Es prueba"}</Button>
                    )}
                  </>
                )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {resetting && <ResetDialog user={resetting} busy={busy === resetting.id} onClose={() => setResetting(null)} onReset={(p, m) => void resetPassword(resetting, p, m)} />}
      {historyOf && <ConnectionsDialog title={`Conexiones de @${historyOf.username} · últimos 7 días`} userId={historyOf.id} onClose={() => setHistoryOf(null)} />}
      {temp && <ResultDialog temp={temp} onClose={() => setTemp(null)} />}
    </div>
  );
}

function ResetDialog({ user: u, busy, onClose, onReset }: { user: UserRow; busy: boolean; onClose: () => void; onReset: (password: string, mustChange: boolean) => void }) {
  const [mode, setMode] = useState<"auto" | "custom">("auto");
  const [password, setPassword] = useState("");
  const [mustChange, setMustChange] = useState(true);
  const [error, setError] = useState<string | null>(null);
  function submit() {
    if (mode === "custom") {
      if (password.length < 8 || password.length > 72) return setError("La contraseña debe tener entre 8 y 72 caracteres.");
      if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return setError("La contraseña debe incluir letras y números.");
    }
    onReset(mode === "custom" ? password : "", mustChange);
  }
  return (
    <Dialog open onClose={onClose} title={`Restablecer la contraseña de @${u.username}`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button variant="accent" icon={<KeyRound className="size-4" />} loading={busy} onClick={submit}>Restablecer</Button></>}>
      <p className="text-sm text-muted">{u.full_name}{u.phone ? ` · ${u.phone}` : ""}. Su contraseña actual dejará de funcionar de inmediato.</p>
      <div className="mt-4 space-y-2" role="radiogroup" aria-label="Nueva contraseña">
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-3 has-[:checked]:border-ink">
          <input type="radio" name="pw-mode" checked={mode === "auto"} onChange={() => setMode("auto")} className="mt-1" />
          <span><span className="block font-semibold">Generar una contraseña temporal</span><span className="text-sm text-muted">El sistema crea una segura y te la muestra para que se la envíes.</span></span>
        </label>
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-3 has-[:checked]:border-ink">
          <input type="radio" name="pw-mode" checked={mode === "custom"} onChange={() => setMode("custom")} className="mt-1" />
          <span><span className="block font-semibold">Escribir la contraseña</span><span className="text-sm text-muted">Por ejemplo, una que acordaste con el cliente por teléfono.</span></span>
        </label>
      </div>
      {mode === "custom" && <div className="mt-3"><Field label="Nueva contraseña" hint="De 8 a 72 caracteres, con letras y números.">{(id, d) =>
        <Input id={id} aria-describedby={d} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" spellCheck={false} className="font-mono" autoFocus />}</Field></div>}
      <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={mustChange} onChange={(e) => setMustChange(e.target.checked)} />Pedirle que cree su propia contraseña al entrar (recomendado)</label>
      {error && <div className="mt-3"><Alert tone="danger">{error}</Alert></div>}
    </Dialog>
  );
}

function ResultDialog({ temp, onClose }: { temp: { username: string; password: string; mustChange: boolean; name: string; phone: string | null }; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const text = `Hola ${temp.name.split(" ")[0]}, restablecimos tu acceso a Eventos360.\n\nUsuario: ${temp.username}\nContraseña: ${temp.password}\n\n${temp.mustChange ? "Al entrar, el sistema te pedirá crear tu propia contraseña." : "Te recomendamos cambiarla desde tu perfil."}`;
  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* sin portapapeles: el texto se puede seleccionar */ }
  }
  return (
    <Dialog open onClose={onClose} title="Contraseña restablecida" footer={<Button onClick={onClose}>Listo</Button>}>
      <p className="text-sm text-muted">Entrega estos datos solo al titular de la cuenta.{temp.mustChange ? " Al iniciar sesión se le pedirá crear una nueva contraseña." : ""}</p>
      <div className="mt-4 rounded-2xl border-2 border-dashed border-line-strong bg-paper p-5 text-center">
        <div className="text-sm text-muted">Usuario</div>
        <div className="font-mono text-lg font-semibold">{temp.username}</div>
        <div className="mt-3 text-sm text-muted">{temp.mustChange ? "Contraseña temporal" : "Contraseña"}</div>
        <div className="select-all break-all font-mono text-2xl font-semibold tracking-wider">{temp.password}</div>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <Button variant="secondary" icon={copied ? <Check className="size-4 text-ok" /> : <Copy className="size-4" />} onClick={() => void copy()}>{copied ? "Copiado" : "Copiar mensaje"}</Button>
        {temp.phone ? <a href={`https://wa.me/${waNumber(temp.phone)}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" className="block">
          <Button variant="secondary" className="w-full" icon={<MessageCircle className="size-4 text-[#1f8b4c]" />}>Enviar por WhatsApp</Button></a>
          : <p className="self-center text-xs text-muted">Esta cuenta no tiene teléfono registrado.</p>}
      </div>
    </Dialog>
  );
}
