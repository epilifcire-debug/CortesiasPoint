import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Loader2, X } from "lucide-react";

/* ---------- Toast ---------- */
type Toast = { id: number; msg: string; tipo: "ok" | "error" };
const ToastCtx = createContext<(msg: string, tipo?: "ok" | "error") => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((msg: string, tipo: "ok" | "error" = "ok") => {
    const id = Date.now() + Math.random();
    setItems((t) => [...t, { id, msg, tipo }]);
    setTimeout(() => setItems((t) => t.filter((x) => x.id !== id)), tipo === "error" ? 6000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.tipo === "error" ? "error" : ""}`}>
            {t.tipo === "ok" ? <Check size={18} /> : <X size={18} />} {t.msg}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- Campo ---------- */
export function Field({ label, req, error, hint, children, className = "", htmlFor }: {
  label: string; req?: boolean; error?: string; hint?: string; children: ReactNode; className?: string; htmlFor?: string;
}) {
  return (
    <div className={`field ${className}`}>
      <label htmlFor={htmlFor}>{label}{req && <span className="req" aria-hidden>*</span>}</label>
      {children}
      {error ? <span className="field-error" role="alert">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </div>
  );
}

/* ---------- Botão com loading ---------- */
export function Btn({ loading, children, className = "btn", ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean }) {
  return (
    <button {...p} className={className} disabled={p.disabled || loading} aria-busy={loading || undefined}>
      {loading && <Loader2 size={16} className="spin" />}
      {children}
    </button>
  );
}

export function IconBtn({ label, danger, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; danger?: boolean }) {
  return <button type="button" {...p} aria-label={label} data-tip={label} className={`icon-btn ${danger ? "danger" : ""}`} />;
}

/* ---------- Foco preso + Esc ---------- */
function useOverlay(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    const el = ref.current!;
    const focaveis = () => [...el.querySelectorAll<HTMLElement>("button,[href],input,select,textarea,[tabindex]:not([tabindex='-1'])")].filter((x) => !x.hasAttribute("disabled"));
    (el.querySelector<HTMLElement>("[data-autofocus]") ?? focaveis()[0])?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); onClose(); }
      if (e.key === "Tab") {
        const f = focaveis(); if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    el.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { el.removeEventListener("keydown", onKey); document.body.style.overflow = ""; anterior?.focus(); };
  }, [onClose]);
  return ref;
}

/* ---------- Painel lateral ---------- */
export function Panel({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer: ReactNode }) {
  const ref = useOverlay(onClose);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="panel" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="panel-head"><h2>{title}</h2><IconBtn label="Fechar" onClick={onClose}><X size={20} /></IconBtn></div>
        <div className="panel-body">{children}</div>
        <div className="panel-foot">{footer}</div>
      </div>
    </div>
  );
}

/* ---------- Confirmação ---------- */
export function Confirm({ title, text, action, onConfirm, onClose }: {
  title: string; text: string; action: string; onConfirm: () => Promise<void>; onClose: () => void;
}) {
  const ref = useOverlay(onClose);
  const [loading, setLoading] = useState(false);
  return (
    <div className="dialog-wrap" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="cf-t" ref={ref}>
        <h2 id="cf-t">{title}</h2>
        <p>{text}</p>
        <div className="acts">
          <button className="btn" onClick={onClose} data-autofocus>Cancelar</button>
          <Btn className="btn btn-danger-solid" loading={loading} onClick={async () => {
            setLoading(true);
            try { await onConfirm(); onClose(); } finally { setLoading(false); }
          }}>{action}</Btn>
        </div>
      </div>
    </div>
  );
}

/* ---------- Estados ---------- */
export function Empty({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return <div className="empty"><h3>{title}</h3><p>{text}</p>{action}</div>;
}

export function ErrorBox({ msg, onRetry }: { msg: string; onRetry?: () => void }) {
  return (
    <div className="error-box" role="alert">
      <span>{msg}</span>
      {onRetry && <button className="btn" onClick={onRetry}>Tentar de novo</button>}
    </div>
  );
}

export function SkeletonRows({ cols, rows = 6 }: { cols: number; rows?: number }) {
  return (
    <tbody aria-hidden>
      {Array.from({ length: rows }).map((_, i) => (
        <tr key={i}>{Array.from({ length: cols }).map((_, j) => <td key={j}><div className="skeleton" style={{ width: `${50 + ((i + j) * 13) % 45}%` }} /></td>)}</tr>
      ))}
    </tbody>
  );
}

/* ---------- Atraso de loading (sem flicker < 1s) ---------- */
export function useDelayed(flag: boolean, ms = 300) {
  const [v, setV] = useState(false);
  useEffect(() => {
    if (!flag) { setV(false); return; }
    const t = setTimeout(() => setV(true), ms);
    return () => clearTimeout(t);
  }, [flag, ms]);
  return v;
}
