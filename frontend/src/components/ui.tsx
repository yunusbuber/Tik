import {
  BriefcaseBusiness,
  Building2,
  Check,
  CircleAlert,
  Info,
  Languages,
  Scale,
  UserRound,
  Video,
  Wallet,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { explorerTx } from "../lib/config.ts";
import { L } from "../lib/i18n.ts";

type ToastKind = "info" | "ok" | "err";

interface ToastMeta {
  hash?: string;
  latencyMs?: number;
  syncUsed?: boolean;
}

interface Toast extends ToastMeta {
  id: number;
  kind: ToastKind;
  text: string;
}

const ToastCtx = createContext<(kind: ToastKind, text: string, meta?: ToastMeta) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((kind: ToastKind, text: string, meta?: ToastMeta) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, kind, text, ...meta }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "err" ? 9000 : 6500);
  }, []);

  const Icon = { ok: Check, err: CircleAlert, info: Info };
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => {
          const I = Icon[t.kind];
          const link = t.hash ? explorerTx(t.hash) : "";
          return (
            <div key={t.id} className={`toast ${t.kind}`}>
              <I size={17} className="toast-icon" />
              <span>
                {t.text}
                {t.latencyMs !== undefined && (
                  <span className="sync-pill">
                    <Zap size={11} /> {t.latencyMs} ms{t.syncUsed ? " · sync" : ""}
                  </span>
                )}
                {t.hash &&
                  (link ? (
                    <>
                      {" "}
                      <a href={link} target="_blank" rel="noreferrer">
                        {L("MonadVision ↗", "MonadVision ↗")}
                      </a>
                    </>
                  ) : (
                    <span className="mono small" style={{ opacity: 0.75, marginLeft: 6 }}>
                      {t.hash.slice(0, 10)}…
                    </span>
                  ))}
              </span>
            </div>
          );
        })}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);

export function AsyncButton({
  onClick,
  children,
  className = "btn",
  disabled,
  title,
  type = "button",
}: {
  onClick: () => Promise<unknown>;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
  title?: string;
  type?: "button" | "submit";
}) {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  return (
    <button
      type={type}
      className={className}
      disabled={disabled || busy}
      title={title}
      onClick={async () => {
        if (running.current) return;
        running.current = true;
        setBusy(true);
        try {
          await onClick();
        } finally {
          running.current = false;
          setBusy(false);
        }
      }}
    >
      {busy && <span className="spinner" />}
      {children}
    </button>
  );
}

const ROLE_ICONS: Record<string, LucideIcon> = {
  client: Building2,
  contractor: BriefcaseBusiness,
  w1: Languages,
  w2: Video,
  arbiter: Scale,
  wallet: Wallet,
};

export function RoleIcon({ role, size = 18 }: { role: string | undefined; size?: number }) {
  const I = (role && ROLE_ICONS[role]) || (role ? UserRound : Wallet);
  return <I size={size} strokeWidth={1.9} aria-hidden="true" />;
}

export function TxChip({ hash, label }: { hash?: string; label?: string }) {
  if (!hash) return null;
  const url = explorerTx(hash);
  const text = label ?? `tx ${hash.slice(0, 8)}…`;
  return url ? (
    <a className="call-chip" href={url} target="_blank" rel="noreferrer">
      <span className="chain-dot" aria-hidden="true" />
      {text} ↗
    </a>
  ) : (
    <span className="call-chip">
      <span className="chain-dot" aria-hidden="true" />
      {text}
    </span>
  );
}
