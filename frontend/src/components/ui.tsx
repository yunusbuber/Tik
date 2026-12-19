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

/** Signature Monad rotated rounded-diamond mark */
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
      <rect width="64" height="64" rx="16" fill="url(#monadGrad)" />
      <path
        d="M32 13.5C35.2 13.5 50.5 28.8 50.5 32C50.5 35.2 35.2 50.5 32 50.5C28.8 50.5 13.5 35.2 13.5 32C13.5 28.8 28.8 13.5 32 13.5Z"
        fill="#FAF9F6"
      />
      <path
        d="M32 21.8C33.8 21.8 42.2 30.2 42.2 32C42.2 33.8 33.8 42.2 32 42.2C30.2 42.2 21.8 33.8 21.8 32C21.8 30.2 30.2 21.8 32 21.8Z"
        fill="#0B0B0F"
      />
      <defs>
        <linearGradient id="monadGrad" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop stopColor="#836EF9" />
          <stop offset="1" stopColor="#5B3FF5" />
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
