import { Check, RefreshCw, Sparkles, Wallet, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AppCtx, type AppState, type Tab, type Telemetry } from "./app-context.tsx";
import { CreateJob } from "./components/CreateJob.tsx";
import { Jobs } from "./components/Jobs.tsx";
import { Ramp } from "./components/Ramp.tsx";
import { AsyncButton, CopyButton, MonadLogo, RoleIcon, useToast } from "./components/ui.tsx";
import {
  connectEvmWallet,
  getBalances,
  sendGasTo,
  setTxTelemetryHandler,
  shortAddr,
  type Balances,
  type Signer,
} from "./lib/chain.ts";
import { CONTRACT_ADDRESS, explorerAddress, IS_DEPLOYED, IS_LOCAL } from "./lib/config.ts";
import { faucetUsdc, friendlyError } from "./lib/contract.ts";
import { getLang, L, setLang, subscribeLang } from "./lib/i18n.ts";
import { TRY_PER_USDC } from "./lib/ramp.ts";
import { allRoles, loadDemoSigners, roleText } from "./lib/wallet.ts";

const LS_ACTIVE = "tik.monad.active";

export default function App() {
  const lang = useSyncExternalStore(subscribeLang, getLang);
  return <AppInner key={lang} />;
}

function AppInner() {
  const lang = getLang();
  const toast = useToast();
  const [demo] = useState(loadDemoSigners);
  const roles = allRoles();
  const [wallet, setWallet] = useState<Signer | null>(null);
  const [activeKey, setActiveKey] = useState<string>(() => {
    try {
      return localStorage.getItem(LS_ACTIVE) ?? "contractor";
    } catch {
      return "contractor";
    }
  });
  const [tab, setTab] = useState<Tab>("jobs");
  const [balances, setBalances] = useState<Balances | null>(null);
  const [lastTelemetry, setLastTelemetry] = useState<Telemetry | null>(null);
  const [jobsVersion, setJobsVersion] = useState(0);
  const [setupMsg, setSetupMsg] = useState<string | null>(null);
  const setupRunning = useRef(false);

  useEffect(() => {
    setTxTelemetryHandler((info) => setLastTelemetry(info));
    return () => setTxTelemetryHandler(null);
  }, []);

  const signer: Signer | null = activeKey === "wallet" ? wallet : (demo[activeKey] ?? null);

  const selectRole = useCallback((key: string) => {
    setActiveKey(key);
    try {
      localStorage.setItem(LS_ACTIVE, key);
    } catch {
      /* ignore */
    }
  }, []);

  const refreshBalances = useCallback(async () => {
    if (!signer) return setBalances(null);
    try {
      setBalances(await getBalances(signer.address));
    } catch {
      setBalances(null);
    }
  }, [signer]);

  useEffect(() => {
    setBalances(null);
    refreshBalances();
  }, [refreshBalances]);

  const nameOf = useCallback(
    (address: string) => {
      const lower = address.toLowerCase();
      const role = roles.find((r) => demo[r.key]?.address.toLowerCase() === lower);
      if (role) return roleText(role).label;
      if (wallet && wallet.address.toLowerCase() === lower) return L("Cüzdanım", "My wallet");
      return shortAddr(address);
    },
    [demo, wallet, roles],
  );

  const prepareAll = useCallback(async () => {
    if (setupRunning.current) return;
    setupRunning.current = true;
    const accounts = Object.values(demo);
    try {
      let fundedCount = 0;
      for (const [i, s] of accounts.entries()) {
        setSetupMsg(`${i + 1}/${accounts.length} · ${nameOf(s.address)}`);
        const bal = await getBalances(s.address);
        if (bal.rawMon < 50_000_000_000_000_000n) {
          const tx = await sendGasTo(s.address, "0.2", wallet);
          if (tx) fundedCount++;
        } else {
          fundedCount++;
        }
      }
      if (fundedCount === 0) {
        toast(
          "err",
          L(
            "Gas göndermek için MetaMask bağla veya .env içine VITE_SPONSOR_KEY ekle.",
            "Connect MetaMask (or set VITE_SPONSOR_KEY) to fund demo accounts.",
          ),
        );
        return;
      }

      const client = demo.client;
      if (client && IS_DEPLOYED) {
        const cBal = await getBalances(client.address);
        if (cBal.rawUsdc < 5_000_000n) {
          setSetupMsg(L("1000 Test USDC yükleniyor…", "Minting 1000 Test USDC…"));
          await faucetUsdc(client, client.address, "1000");
        }
      }
      toast("ok", L("Hazır! Gas + 1000 Test USDC tanımlandı.", "Ready! Gas + 1000 Test USDC funded."));
    } catch (e) {
      toast("err", friendlyError(e));
    } finally {
      setupRunning.current = false;
      setSetupMsg(null);
      await refreshBalances();
    }
  }, [demo, wallet, nameOf, toast, refreshBalances]);

  const needsSetup = balances !== null && balances.rawMon === 0n;

  const ctx: AppState = useMemo(
    () => ({
      signer,
      activeKey,
      selectRole,
      demo,
      wallet,
      balances,
      refreshBalances,
      prepareAll,
      setupMsg,
      needsSetup,
      tryPerUsdc: TRY_PER_USDC,
      nameOf,
      lastTelemetry,
      jobsVersion,
      bumpJobs: () => setJobsVersion((v) => v + 1),
      goTo: setTab,
    }),
    [signer, activeKey, selectRole, demo, wallet, balances, refreshBalances, prepareAll, setupMsg, needsSetup, nameOf, lastTelemetry, jobsVersion],
  );

  const contractLink = explorerAddress(CONTRACT_ADDRESS);

  return (
    <AppCtx.Provider value={ctx}>
      <div className="bg-glow" aria-hidden="true" />

      {/* Phantom-style airy floating top navbar */}
      <header className="nav-wrap">
        <nav className="nav">
          <button type="button" className="brand" onClick={() => setTab("jobs")}>
            <MonadLogo size={32} />
            <span className="brand-name">TIK</span>
            <span className="brand-tag">Monad</span>
          </button>

          <div className="nav-tabs" role="tablist">
            {(
              [
                ["jobs", L("İşler", "Jobs")],
                ["create", L("Yeni İş", "New Job")],
                ["ramp", "TRY ⇄ USDC"],
              ] as [Tab, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={tab === k}
                className={`nav-tab ${tab === k ? "active" : ""}`}
                onClick={() => setTab(k)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="nav-right">
            <span className="speed-pill tabular" title="Monad synchronous receipt">
              <Zap size={12} />
              {lastTelemetry ? `${lastTelemetry.latencyMs} ms` : "0.6s"}
            </span>
            <div className="lang" role="group" aria-label="Language">
              {(["tr", "en"] as const).map((l) => (
                <button key={l} type="button" className={lang === l ? "active" : ""} onClick={() => setLang(l)}>
                  {l.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        </nav>
      </header>

      {/* Single clean Role & Balance pill dock (no duplicate headers!) */}
      <div className="dock-wrap">
        <div className="dock">
          <div className="role-pills" role="radiogroup" aria-label={L("Aktif rol", "Active role")}>
            {roles.map((r) => {
              const active = activeKey === r.key;
              return (
                <button
                  key={r.key}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={`rpill ${active ? "active" : ""}`}
                  onClick={() => selectRole(r.key)}
                >
                  <RoleIcon role={r.key} size={14} />
                  <span>{roleText(r).label}</span>
                  {active && <Check size={12} strokeWidth={3} />}
                </button>
              );
            })}
            {wallet ? (
              <button
                type="button"
                className={`rpill ${activeKey === "wallet" ? "active" : ""}`}
                onClick={() => selectRole("wallet")}
              >
                <Wallet size={14} />
                <span>{shortAddr(wallet.address)}</span>
              </button>
            ) : (
              <AsyncButton
                className="rpill connect"
                onClick={async () => {
                  try {
                    const w = await connectEvmWallet();
                    setWallet(w);
                    selectRole("wallet");
                    toast("ok", `${L("Cüzdan bağlandı", "Connected")}: ${shortAddr(w.address)}`);
                  } catch (e) {
                    toast("err", friendlyError(e));
                  }
                }}
              >
                <Wallet size={14} />
                <span>MetaMask</span>
              </AsyncButton>
            )}
          </div>

          <div className="bal-pill">
            {setupMsg ? (
              <span className="row" style={{ gap: 6, fontSize: 12 }}>
                <span className="spinner" /> {setupMsg}
              </span>
            ) : needsSetup ? (
              <AsyncButton className="btn btn-pill sm" onClick={prepareAll}>
                <Sparkles size={13} /> {L("Demo'yu Hazırla", "Set Up Demo")}
              </AsyncButton>
            ) : (
              <>
                <span className="bal-usdc tabular">
                  {balances ? `${Number(balances.usdc).toFixed(2)} USDC` : "…"}
                </span>
                <span className="bal-sep">·</span>
                <span className="bal-mon tabular">
                  {balances ? `${Number(balances.mon).toFixed(2)} ${IS_LOCAL ? "ETH" : "MON"}` : ""}
                </span>
                {signer && <CopyButton text={signer.address} title={shortAddr(signer.address)} />}
                <AsyncButton className="icon-btn" onClick={refreshBalances} title={L("Yenile", "Refresh")}>
                  <RefreshCw size={13} />
                </AsyncButton>
              </>
            )}
          </div>
        </div>
      </div>

      <main className="main">
        {tab === "jobs" && <Jobs />}
        {tab === "create" && <CreateJob />}
        {tab === "ramp" && <Ramp />}
      </main>

      <footer className="footer">
        <MonadLogo size={18} />
        <span>TIK · Monad</span>
        <span className="dot">·</span>
        <span>{L("%0 komisyon · İzole JobEscrow", "0% fee · Isolated JobEscrow")}</span>
        {contractLink && (
          <>
            <span className="dot">·</span>
            <a href={contractLink} target="_blank" rel="noreferrer" className="mono">
              MonadVision ↗
            </a>
          </>
        )}
      </footer>
    </AppCtx.Provider>
  );
}
