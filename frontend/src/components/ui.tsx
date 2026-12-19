import {
  BriefcaseBusiness,
  Building2,
  Check,
  CircleAlert,
  Copy,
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

/** Soft Phantom-style rounded Monad diamond emblem */
export function MonadLogo({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="18" fill="url(#tikGrad)" />
      <path
        d="M32 14.5C35 14.5 49.5 29 49.5 32C49.5 35 35 49.5 32 49.5C29 49.5 14.5 35 14.5 32C14.5 29 29 14.5 32 14.5Z"
        fill="#FFFFFF"
      />
      <path
        d="M32 22.8C33.6 22.8 41.2 30.4 41.2 32C41.2 33.6 33.6 41.2 32 41.2C30.4 41.2 22.8 33.6 22.8 32C22.8 30.4 30.4 22.8 32 22.8Z"
        fill="#7C63FF"
      />
      <defs>
        <linearGradient id="tikGrad" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop stopColor="#AB9FF2" />
          <stop offset="1" stopColor="#7C63FF" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/** One-click clipboard copy button with checkmark confirmation */
export function CopyButton({ text, title, className = "" }: { text: string; title?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={`copy-btn ${copied ? "copied" : ""} ${className}`}
      title={title ?? L("Kopyala", "Copy")}
      aria-label={title ?? L("Kopyala", "Copy")}
      onClick={(e) => {
        e.stopPropagation();
        navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1400);
        });
      }}
    >
      {copied ? <Check size={13} strokeWidth={2.6} /> : <Copy size={13} />}
    </button>
  );
}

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
              <span className="toast-icon-wrap">
                <I size={15} className="toast-icon" />
              </span>
              <div className="toast-body">
                <span>{t.text}</span>
                {(t.latencyMs !== undefined || t.hash) && (
                  <div className="toast-meta">
                    {t.latencyMs !== undefined && (
                      <span className="sync-pill">
                        <Zap size={10} /> {t.latencyMs} ms{t.syncUsed ? " · sync" : ""}
                      </span>
                    )}
                    {t.hash &&
                      (link ? (
                        <a href={link} target="_blank" rel="noreferrer">
                          MonadVision ↗
                        </a>
                      ) : (
                        <span className="mono">{t.hash.slice(0, 10)}…</span>
                      ))}
                  </div>
                )}
              </div>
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

export function roleColorClass(role: string | undefined): string {
  switch (role) {
    case "client":
      return "rc-client";
    case "contractor":
      return "rc-contractor";
    case "w1":
    case "w2":
      return "rc-worker";
    case "arbiter":
      return "rc-arbiter";
    default:
      return "rc-default";
  }
}

export function RoleIcon({ role, size = 18 }: { role: string | undefined; size?: number }) {
  const I = (role && ROLE_ICONS[role]) || (role ? UserRound : Wallet);
  return <I size={size} strokeWidth={2} aria-hidden="true" />;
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
