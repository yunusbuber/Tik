import { Check, Plus, RefreshCw, Wallet, X, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AppCtx, type AppState, type Tab, type Telemetry } from "./app-context.tsx";
import { CreateJob } from "./components/CreateJob.tsx";
import { Jobs } from "./components/Jobs.tsx";
import { Ramp } from "./components/Ramp.tsx";
import { AsyncButton, RoleIcon, useToast } from "./components/ui.tsx";
import { connectEvmWallet, getBalances, sendGasTo, setTxTelemetryHandler, shortAddr, type Balances, type Signer } from "./lib/chain.ts";
import { CHAIN_ID, CONTRACT_ADDRESS, IS_DEPLOYED, NETWORK_NAME, explorerAddress } from "./lib/config.ts";
import { faucetUsdc, friendlyError } from "./lib/contract.ts";
import { getLang, L, locale, setLang, subscribeLang } from "./lib/i18n.ts";
import { TRY_PER_USDC } from "./lib/ramp.ts";
import { addCustomRole, allRoles, loadDemoSigners, removeCustomRole, roleText } from "./lib/wallet.ts";

const LS_ACTIVE = "ekisler.monad.active";

export default function App() {
  const lang = useSyncExternalStore(subscribeLang, getLang);
  return <AppInner key={lang} />;
}

function AppInner() {
  const lang = getLang();
  const toast = useToast();
  const [demo, setDemo] = useState(loadDemoSigners);
  const [roles, setRoles] = useState(allRoles);
  const [newRole, setNewRole] = useState<string | null>(null);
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

  const selectAccount = (key: string) => {
    setActiveKey(key);
    try {
      localStorage.setItem(LS_ACTIVE, key);
    } catch {
      /* ignore */
    }
  };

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

  const ctx: AppState = useMemo(
    () => ({
      signer,
      demo,
      wallet,
      balances,
      refreshBalances,
      tryPerUsdc: TRY_PER_USDC,
      nameOf,
      lastTelemetry,
      jobsVersion,
      bumpJobs: () => setJobsVersion((v) => v + 1),
      goTo: setTab,
    }),
    [signer, demo, wallet, balances, refreshBalances, nameOf, lastTelemetry, jobsVersion],
  );

  const prepareAll = async () => {
    if (setupRunning.current) return;
    setupRunning.current = true;
    const accounts = Object.values(demo);
    try {
      let fundedCount = 0;
      for (const [i, s] of accounts.entries()) {
        setSetupMsg(L(`Hazırlanıyor ${i + 1}/${accounts.length} · ${nameOf(s.address)}`, `Funding ${i + 1}/${accounts.length} · ${nameOf(s.address)}`));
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
            "Demo hesaplarına gas göndermek için MetaMask bağla veya .env içine VITE_SPONSOR_KEY ekle.",
            "Connect MetaMask (or set VITE_SPONSOR_KEY) to fund demo accounts with MON gas.",
          ),
        );
        return;
      }

      const client = demo.client;
      if (client && IS_DEPLOYED) {
        const cBal = await getBalances(client.address);
        if (cBal.rawUsdc < 5_000_000n) {
          setSetupMsg(L("İşverene 1000 Test USDC mint ediliyor…", "Minting 1000 Test USDC to Employer…"));
          await faucetUsdc(client, client.address, "1000");
        }
      }
      toast("ok", L("Demo hesapları hazır: gas + 1000 Test USDC", "Demo accounts ready: gas + 1000 Test USDC"));
    } catch (e) {
      toast("err", friendlyError(e));
    } finally {
      setupRunning.current = false;
      setSetupMsg(null);
      await refreshBalances();
    }
  };

  const createRole = async () => {
    const label = (newRole ?? "").trim();
    if (!label) return;
    const role = addCustomRole(label);
    const signers = loadDemoSigners();
    setDemo(signers);
    setRoles(allRoles());
    setNewRole(null);
    selectAccount(role.key);
    try {
      await sendGasTo(signers[role.key].address, "0.2", wallet);
      await refreshBalances();
      toast("ok", L(`${label} rolü eklendi`, `${label} role added`));
    } catch (e) {
      toast("err", friendlyError(e));
    }
  };

  const deleteRole = (key: string) => {
    removeCustomRole(key);
    setRoles(allRoles());
    if (activeKey === key) selectAccount("contractor");
  };

  const activeRole = roles.find((r) => r.key === activeKey);
  const tryValue = balances ? Number(balances.usdc) * TRY_PER_USDC : null;
  const contractLink = explorerAddress(CONTRACT_ADDRESS);

  return (
    <AppCtx.Provider value={ctx}>
      <div className="band">
        <header className="topbar-inner">
          <div className="brand">
            <div className="brand-mark">Eİ</div>
            <div>
              <div className="brand-name">Ek İşler</div>
              <div className="brand-sub">{L("Monad · kısa süreli işlerde güvenli ödeme", "Monad · safe pay for short-term gigs")}</div>
            </div>
          </div>
          <div className="spacer" />
          {lastTelemetry && (
            <span className="telemetry-pill" title="Latest transaction confirmation latency">
              <Zap size={12} /> {lastTelemetry.latencyMs} ms{lastTelemetry.syncUsed ? " · sync" : ""}
            </span>
          )}
          {contractLink ? (
            <a className="net-pill" href={contractLink} target="_blank" rel="noreferrer">
              {NETWORK_NAME} · {CHAIN_ID} · {shortAddr(CONTRACT_ADDRESS)} ↗
            </a>
          ) : (
            <span className="net-pill">
              {NETWORK_NAME} · {CHAIN_ID}
            </span>
          )}
          <div className="lang" role="group" aria-label="Language">
            {(["tr", "en"] as const).map((l) => (
              <button key={l} className={lang === l ? "active" : ""} onClick={() => setLang(l)}>
                {l.toUpperCase()}
              </button>
            ))}
          </div>
        </header>

        <div className="band-grid">
          <div id="roles">
            <div className="roles" role="radiogroup" aria-label={L("Aktif rol", "Active role")}>
              {roles.map((r) => {
                const active = activeKey === r.key;
                return (
                  <button
                    key={r.key}
                    role="radio"
                    aria-checked={active}
                    className={`role ${active ? "active" : ""}`}
                    onClick={() => selectAccount(r.key)}
                  >
                    <span className="role-top">
                      <span className="role-icon">
                        <RoleIcon role={r.key} />
                      </span>
                      {active && (
                        <span className="role-check">
                          <Check size={12} strokeWidth={3} /> {L("Seçili", "Active")}
                        </span>
                      )}
                    </span>
                    <span className="name">{roleText(r).label}</span>
                    {r.custom && (
                      <span
                        className="role-remove"
                        role="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteRole(r.key);
                        }}
                      >
                        <X size={13} />
                      </span>
                    )}
                  </button>
                );
              })}

              {newRole === null ? (
                <button className="role add" onClick={() => setNewRole("")}>
                  <span className="role-icon">
                    <Plus size={18} />
                  </span>
                  <span className="name">{L("Rol ekle", "Add role")}</span>
                </button>
              ) : (
                <form
                  className="role add editing"
                  onSubmit={(e) => {
                    e.preventDefault();
                    createRole();
                  }}
                >
                  <input
                    autoFocus
                    maxLength={28}
                    placeholder={L("ör. Garson", "e.g. Waiter")}
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value)}
                  />
                  <span className="row" style={{ gap: 6 }}>
                    <button className="btn sm" type="submit" disabled={!newRole.trim()}>
                      {L("Ekle", "Add")}
                    </button>
                    <button className="btn ghost sm" type="button" onClick={() => setNewRole(null)}>
                      {L("Vazgeç", "Cancel")}
                    </button>
                  </span>
                </form>
              )}
            </div>

            <div className="row" style={{ marginTop: 12 }}>
              <span className="small" style={{ color: "var(--on-ink-muted)" }}>
                {L("veya", "or")}
              </span>
              {wallet ? (
                <button
                  className={`acct ${activeKey === "wallet" ? "active" : ""}`}
                  onClick={() => selectAccount("wallet")}
                >
                  <Wallet size={15} /> {L("Cüzdanım", "My wallet")} · {shortAddr(wallet.address)}
                </button>
              ) : (
                <AsyncButton
                  className="acct connect"
                  onClick={async () => {
                    try {
                      const w = await connectEvmWallet();
                      setWallet(w);
                      selectAccount("wallet");
                      toast("ok", `${L("Cüzdan bağlandı", "Wallet connected")}: ${shortAddr(w.address)}`);
                    } catch (e) {
                      toast("err", friendlyError(e));
                    }
                  }}
                >
                  <Wallet size={15} /> {L("MetaMask / EVM cüzdan bağla", "Connect MetaMask / EVM wallet")}
                </AsyncButton>
              )}
            </div>
          </div>

          <div className="balance-card">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <span className="label">{L("Bakiye", "Balance")}</span>
              <span className="who small">{signer ? nameOf(signer.address) : "—"}</span>
            </div>
            <div className="big">
              {balances ? Number(balances.usdc).toFixed(2) : "…"}
              <small>USDC</small>
            </div>
            <div className="try">
              {tryValue !== null ? `≈ ₺${tryValue.toLocaleString(locale(), { maximumFractionDigits: 2 })}` : " "}
            </div>
            {setupMsg && (
              <div className="setup-msg" role="status">
                <span className="spinner" /> {setupMsg}
              </div>
            )}
            <div className="foot">
              {signer && <span className="mono">{shortAddr(signer.address)}</span>}
              {balances && <span>· {Number(balances.mon).toFixed(3)} {CHAIN_ID === 31337 ? "ETH" : "MON"}</span>}
              <div className="spacer" />
              <AsyncButton className="btn ghost sm" onClick={prepareAll} title={L("Demo hesaplarını hazırla", "Fund demo accounts")}>
                {L("Hazırla", "Set up")}
              </AsyncButton>
              <AsyncButton className="btn ghost sm" onClick={refreshBalances} title={L("Yenile", "Refresh")}>
                <RefreshCw size={14} />
              </AsyncButton>
            </div>
          </div>
        </div>
      </div>

      <div className="rolebar" role="status">
        <div className="rolebar-inner">
          <RoleIcon role={activeRole?.key} size={16} />
          <span>
            {L("Şu an ", "Viewing as ")}
            <b>{activeRole ? roleText(activeRole).label : L("Cüzdanım", "My wallet")}</b>
          </span>
          <div className="spacer" />
          <span className="mono small" style={{ opacity: 0.8 }}>
            eth_sendRawTransactionSync
          </span>
        </div>
      </div>

      <main className="shell">
        <nav className="tabs" role="tablist">
          {(
            [
              ["jobs", L("İşler", "Jobs")],
              ["create", L("Yeni iş", "New job")],
              ["ramp", "TRY ⇄ USDC"],
            ] as [Tab, string][]
          ).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={`tab ${tab === k ? "active" : ""}`} onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
        </nav>

        {tab === "jobs" && <Jobs />}
        {tab === "create" && <CreateJob />}
        {tab === "ramp" && <Ramp />}

        <footer className="small muted" style={{ marginTop: 48, textAlign: "center" }}>
          {L(
            "Ek İşler · Monad Blitz Kayseri 2026 · Para aracıda değil, her işin izole JobEscrow kontratında durur.",
            "Ek İşler · Monad Blitz Kayseri 2026 · Funds sit in each job's isolated JobEscrow contract, never with a middleman.",
          )}
        </footer>
      </main>
    </AppCtx.Provider>
  );
}
