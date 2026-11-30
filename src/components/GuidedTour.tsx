import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Sparkles, X } from "lucide-react";
import { Button, cx } from "@/components/ui";

/**
 * Recorrido guiado: resalta partes de la pantalla (elementos con `data-tour="…"`)
 * y explica cada una en una tarjeta. Se puede saltar en cualquier momento (botón,
 * tecla Esc o clic fuera). Si el elemento no se ve (por ejemplo, el menú lateral en
 * el teléfono), la tarjeta aparece sola, centrada abajo.
 */
export interface TourStep {
  /** Valor de `data-tour` del elemento a resaltar. Sin él, la tarjeta va centrada. */
  target?: string;
  /** Otro elemento a usar si el primero no se ve (ej. el botón ☰ del teléfono). */
  fallback?: string;
  /** El elemento está en el menú lateral (en el teléfono hay que abrirlo). */
  menu?: boolean;
  /** Sección del menú que debe verse abierta en este paso. */
  group?: string;
  title: string;
  body: React.ReactNode;
}

const PAD = 8;
const CARD_W = 380;

function findVisible(sel?: string): HTMLElement | null {
  if (!sel) return null;
  for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${sel}"]`)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && el.offsetParent !== null) return el;
  }
  return null;
}

export function GuidedTour({ steps, onClose, onStep }: { steps: TourStep[]; onClose: (completed: boolean) => void; onStep?: (step: TourStep) => void }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [vw, setVw] = useState(() => window.innerWidth);
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardH, setCardH] = useState(220);
  const step = steps[i]!;
  const last = i === steps.length - 1;

  const measure = useCallback(() => {
    setVw(window.innerWidth);
    const el = findVisible(step.target) ?? findVisible(step.fallback);
    setRect(el ? el.getBoundingClientRect() : null);
  }, [step.target, step.fallback]);

  // Al cambiar de paso: llevar el elemento a la vista y medirlo
  // (si el paso necesita el menú abierto, se abre primero y se espera a que aparezca)
  useLayoutEffect(() => { onStep?.(step); }, [i]);   // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const show = () => {
      const el = findVisible(step.target) ?? findVisible(step.fallback);
      if (el) el.scrollIntoView({ block: "nearest", inline: "nearest" });
      measure();
    };
    show();
    const t = [setTimeout(show, 90), setTimeout(measure, 320), setTimeout(measure, 600)];   // después de abrir el menú y desplazar
    return () => t.forEach(clearTimeout);
  }, [i, measure, step.target, step.fallback]);

  useEffect(() => {
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => { window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure, true); };
  }, [measure]);

  useLayoutEffect(() => { if (cardRef.current) setCardH(cardRef.current.offsetHeight); }, [i, vw, rect]);
  useEffect(() => { cardRef.current?.focus(); }, [i]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose(false);
      else if (e.key === "ArrowRight") setI((x) => Math.min(steps.length - 1, x + 1));
      else if (e.key === "ArrowLeft") setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, steps.length]);

  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const mobile = vw < 640;
  // Posición de la tarjeta: a la derecha del elemento si está en el menú lateral; si no, abajo o arriba.
  let pos: React.CSSProperties;
  if (!rect || mobile) {
    pos = mobile ? { left: 12, right: 12, bottom: 12 } : { left: "50%", top: "50%", transform: "translate(-50%, -50%)", width: CARD_W + 40 };
    if (mobile && rect && rect.bottom > vh - cardH - 40) pos = { left: 12, right: 12, top: 12 };
  } else if (rect.right + CARD_W + 32 < vw && rect.left < vw / 2) {
    pos = { left: rect.right + PAD + 16, top: Math.max(12, Math.min(rect.top + rect.height / 2 - cardH / 2, vh - cardH - 12)), width: CARD_W };
  } else {
    const left = Math.max(12, Math.min(rect.left + rect.width / 2 - CARD_W / 2, vw - CARD_W - 12));
    pos = rect.bottom + cardH + 24 < vh ? { left, top: rect.bottom + PAD + 12, width: CARD_W } : { left, top: Math.max(12, rect.top - PAD - 12 - cardH), width: CARD_W };
  }

  return (
    <div className="fixed inset-0 z-[90] print:hidden" aria-live="polite">
      {/* Fondo oscuro con un "hueco" sobre el elemento resaltado */}
      {rect ? (
        <div className="pointer-events-none fixed rounded-2xl ring-2 ring-orange transition-all duration-300 ease-out"
          style={{ left: rect.left - PAD, top: rect.top - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2, boxShadow: "0 0 0 9999px rgb(1 32 80 / 0.62)" }} />
      ) : <div className="fixed inset-0 bg-[rgb(1_32_80/0.62)] transition-opacity" />}
      <div className="fixed inset-0" onClick={() => onClose(false)} aria-hidden />

      <div ref={cardRef} role="dialog" aria-modal="true" aria-labelledby="tour-title" tabIndex={-1}
        className="animate-rise fixed rounded-2xl bg-card p-5 shadow-[var(--shadow-pop)] outline-none sm:p-6" style={pos}>
        <button onClick={() => onClose(false)} className="absolute right-3 top-3 rounded-lg p-1.5 text-muted hover:bg-ink/5 hover:text-ink" aria-label="Cerrar recorrido">
          <X className="size-4" />
        </button>
        <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">
          <Sparkles className="size-3.5" />Recorrido · {i + 1} de {steps.length}
        </div>
        <h2 id="tour-title" className="pr-6 font-display text-xl font-semibold leading-snug">{step.title}</h2>
        <div className="mt-2 text-[14.5px] leading-relaxed text-ink-soft">{step.body}</div>

        <div className="mt-4 flex gap-1" aria-hidden>
          {steps.map((_, k) => <span key={k} className={cx("h-1.5 flex-1 rounded-full transition-colors", k <= i ? "bg-orange" : "bg-ink/10")} />)}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {!last && <button onClick={() => onClose(false)} className="mr-auto text-sm font-medium text-muted underline-offset-4 hover:text-ink hover:underline">Saltar recorrido</button>}
          {last && <span className="mr-auto" />}
          {i > 0 && <Button variant="secondary" size="sm" icon={<ArrowLeft className="size-4" />} onClick={() => setI(i - 1)}>Atrás</Button>}
          {last
            ? <Button variant="accent" size="sm" icon={<Check className="size-4" />} onClick={() => onClose(true)}>Empezar a usarlo</Button>
            : <Button variant="accent" size="sm" onClick={() => setI(i + 1)}>{i === 0 ? "Comenzar" : "Siguiente"}<ArrowRight className="ml-1 size-4" /></Button>}
        </div>
      </div>
    </div>
  );
}
