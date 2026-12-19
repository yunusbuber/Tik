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

/**
 * Custom TIK brand lockup: bold geometric "TIK" letters sliced diagonally
 * from top-left to bottom-right (\) with a crisp Phantom lavender line.
 */
export function TikLogo({
  tone = "light",
  height = 34,
}: {
  tone?: "light" | "dark";
  height?: number;
}) {
  const fg = tone === "dark" ? "#FFFDF8" : "#3C315B";
  const cut = tone === "dark" ? "#1C1C1C" : "#F5F2FF";
  const slash = "#AB9FF2";
  const width = Math.round(height * 3.1);

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 124 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="TIK"
      className="tik-logo-svg"
    >
      <text
        x="62"
        y="30"
        textAnchor="middle"
        fontFamily="Plus Jakarta Sans, Inter, sans-serif"
        fontWeight="800"
        fontSize="31"
        letterSpacing="4"
        fill={fg}
      >
        TIK
      </text>
      {/* Cutout creates a razor-clean break through T, I, and K */}
      <line x1="12" y1="5" x2="112" y2="35" stroke={cut} strokeWidth="6" strokeLinecap="round" />
      <line x1="12" y1="5" x2="112" y2="35" stroke={slash} strokeWidth="3.2" strokeLinecap="round" />
    </svg>
  );
}

/** Compact rounded-square TIK mark with top-left → bottom-right diagonal slash */
export function TikMark({ size = 56 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="18" fill="#AB9FF2" />
      <text
        x="32"
        y="40"
        textAnchor="middle"
        fontFamily="Plus Jakarta Sans, Inter, sans-serif"
        fontWeight="800"
        fontSize="22"
        letterSpacing="1.5"
        fill="#3C315B"
      >
        TIK
      </text>
      <line x1="9" y1="13" x2="55" y2="51" stroke="#AB9FF2" strokeWidth="5.2" strokeLinecap="round" />
      <line x1="9" y1="13" x2="55" y2="51" stroke="#FFFDF8" strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  );
}

/** Alias kept compact for footer/small icon uses */
export function MonadLogo({ size = 24 }: { size?: number; className?: string }) {
  return <TikMark size={size} />;
}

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
              <I size={15} className="toast-icon" />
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

export function RoleIcon({ role, size = 16 }: { role: string | undefined; size?: number }) {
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
