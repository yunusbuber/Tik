import { ArrowDownLeft, ArrowUpRight, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { useApp } from "../app-context.tsx";
import { IS_DEPLOYED, explorerTx } from "../lib/config.ts";
import { burnUsdc, faucetUsdc, friendlyError } from "../lib/contract.ts";
import { L, locale } from "../lib/i18n.ts";
import {
  isValidTrIban,
  loadRampHistory,
  quoteTryToUsdc,
  quoteUsdcToTry,
  sampleTestIban,
  saveRampTx,
  type RampTx,
} from "../lib/ramp.ts";
import { AsyncButton, MonadLogo, useToast } from "./ui.tsx";

const TRY_PRESETS = ["500", "1000", "2500", "5000"];

export function Ramp() {
  const { signer, balances, refreshBalances } = useApp();
  const toast = useToast();
  const [tryInput, setTryInput] = useState("1000");
  const [usdcInput, setUsdcInput] = useState("");
  const [iban, setIban] = useState(sampleTestIban);
  const [history, setHistory] = useState<RampTx[]>([]);

  useEffect(() => {
    setHistory(signer ? loadRampHistory(signer.address) : []);
  }, [signer]);

  if (!signer) {
    return <div className="card empty">{L("Önce bir hesap seç.", "Pick an account first.")}</div>;
  }

  const depNum = Number(tryInput);
  const depQuote = depNum > 0 ? quoteTryToUsdc(depNum) : null;
  const wNum = Number(usdcInput);
  const wQuote = wNum > 0 ? quoteUsdcToTry(wNum) : null;
  const ibanOk = isValidTrIban(iban);
  const tooMuch = balances ? wNum > Number(balances.usdc) : false;

  const doDeposit = async () => {
    if (!depQuote || !IS_DEPLOYED) return;
    try {
      const amountUsdc = depQuote.netUsdc.toFixed(6);
      const tx = await faucetUsdc(signer, signer.address, amountUsdc);
      const entry: RampTx = {
        id: `${Date.now()}`,
        direction: "deposit",
        account: signer.address,
        amountIn: `${depNum.toFixed(2)} TRY`,
        amountOut: `${depQuote.netUsdc.toFixed(2)} USDC`,
        txHash: tx.hash,
        at: new Date().toISOString(),
      };
      saveRampTx(entry);
      setHistory(loadRampHistory(signer.address));
      await refreshBalances();
      toast(
        "ok",
        L(
          `${depQuote.netUsdc.toFixed(2)} Test USDC hesabına yüklendi`,
          `${depQuote.netUsdc.toFixed(2)} Test USDC minted to your account`,
        ),
        { hash: tx.hash, latencyMs: tx.latencyMs, syncUsed: tx.syncUsed },
      );
    } catch (e) {
      toast("err", friendlyError(e));
    }
  };

  const doWithdraw = async () => {
    if (!wQuote || !ibanOk || tooMuch || !IS_DEPLOYED) return;
    try {
      const tx = await burnUsdc(signer, usdcInput);
      const entry: RampTx = {
        id: `${Date.now()}`,
        direction: "withdraw",
        account: signer.address,
        amountIn: `${wNum.toFixed(2)} USDC`,
        amountOut: `₺${wQuote.netTry.toFixed(2)}`,
        txHash: tx.hash,
        at: new Date().toISOString(),
        iban: iban.replace(/\s+/g, "").toUpperCase(),
      };
      saveRampTx(entry);
      setHistory(loadRampHistory(signer.address));
      setUsdcInput("");
      await refreshBalances();
      toast(
        "ok",
        L(
          `₺${wQuote.netTry.toFixed(2)} IBAN'ına gönderildi (simüle)`,
          `₺${wQuote.netTry.toFixed(2)} sent to your IBAN (simulated)`,
        ),
        { hash: tx.hash, latencyMs: tx.latencyMs, syncUsed: tx.syncUsed },
      );
    } catch (e) {
      toast("err", friendlyError(e));
    }
  };

  return (
    <div className="stack-lg">
      <div className="hero-bento ramp-hero">
        <div className="hero-copy">
          <span className="eyebrow">
            <MonadLogo size={14} /> MONAD TESTNET · INSTANT TRY ⇄ USDC BRIDGE
          </span>
          <h1>
            {L("Tek tıkla TL gir.", "One-click TRY in.")}{" "}
            <span className="accent">{L("Anında çek.", "Instant TRY out.")}</span>
          </h1>
          <p>
            {L(
              "Monad Testnet üzerinde doğrudan zincir içi akış: MockUSDC.faucet() ile anında TL → USDC yatırma ve MockUSDC.burn() ile doğrulanmış TR IBAN'ına çekme. Her işlem gerçek bir Monad tx hash'i üretir.",
              "Direct on-chain Monad Testnet rail: deposit TRY → USDC via MockUSDC.faucet() and withdraw USDC → TRY to a validated TR IBAN via MockUSDC.burn(). Every action produces a real Monad transaction hash.",
            )}
          </p>
        </div>
        <div className="hero-metrics">
          <div className="metric-card highlight">
            <span className="metric-val tabular">₺{quoteTryToUsdc(1).rate.toFixed(2)}</span>
            <span className="metric-lbl">1 USDC {L("gösterge kur", "indicative rate")}</span>
          </div>
          <div className="metric-card">
            <span className="metric-val tabular">0.25%</span>
            <span className="metric-lbl">
              <Zap size={12} /> {L("Sandbox spread", "Sandbox spread")}
            </span>
          </div>
        </div>
      </div>

      <div className="grid-2">
        <section className="card stack">
          <div className="row">
            <span className="ramp-ico in">
              <ArrowDownLeft size={18} />
            </span>
            <h3 style={{ margin: 0 }}>{L("TL yatır → Test USDC al", "Pay TRY → get Test USDC")}</h3>
            <div className="spacer" />
            <span className="fn-tag">MockUSDC.faucet()</span>
          </div>

          <label className="field">
            {L("Tutar (TRY)", "Amount (TRY)")}
            <input inputMode="decimal" value={tryInput} onChange={(e) => setTryInput(e.target.value.replace(",", "."))} />
            <span className="row" style={{ gap: 6 }}>
              {TRY_PRESETS.map((v) => (
                <button
                  key={v}
                  type="button"
                  className={`pill-preset ${tryInput === v ? "active" : ""}`}
                  onClick={() => setTryInput(v)}
                >
                  ₺{Number(v).toLocaleString(locale())}
                </button>
              ))}
            </span>
          </label>

          {depQuote && (
            <div className="summary-box">
              <div className="summary-row">
                <span>{L("Alacağın", "You receive")}</span>
                <b className="tabular">{depQuote.netUsdc.toFixed(2)} USDC</b>
              </div>
              <div className="summary-row">
                <span>{L("Kur", "Rate")}</span>
                <span className="tabular">1 USDC = ₺{depQuote.rate.toFixed(2)}</span>
              </div>
              <div className="summary-row">
                <span>{L("Spread (%0,25)", "Spread (0.25%)")}</span>
                <span className="tabular">₺{depQuote.feeTry.toFixed(2)}</span>
              </div>
            </div>
          )}

          <AsyncButton className="btn btn-lg" disabled={!IS_DEPLOYED || !depQuote} onClick={doDeposit}>
            {L("Anında USDC al (sandbox)", "Instant USDC deposit (sandbox)")}
          </AsyncButton>
        </section>

        <section className="card stack">
          <div className="row">
            <span className="ramp-ico out">
              <ArrowUpRight size={18} />
            </span>
            <h3 style={{ margin: 0 }}>{L("USDC → TL olarak IBAN'a çek", "USDC → withdraw to IBAN in TRY")}</h3>
            <div className="spacer" />
            <span className="fn-tag">MockUSDC.burn()</span>
          </div>

          <label className="field">
            {L("Tutar (USDC)", "Amount (USDC)")}
            <span className="row" style={{ flexWrap: "nowrap" }}>
              <input
                style={{ flex: 1 }}
                inputMode="decimal"
                placeholder="0.00"
                value={usdcInput}
                onChange={(e) => setUsdcInput(e.target.value.replace(",", "."))}
              />
              <button
                type="button"
                className="btn secondary sm"
                disabled={!balances || Number(balances.usdc) <= 0}
                onClick={() => setUsdcInput(balances?.usdc ?? "")}
              >
                MAX
              </button>
            </span>
            {tooMuch && (
              <span className="small" style={{ color: "var(--err)", fontWeight: 500 }}>
                {L("Bakiye", "Balance")}: {Number(balances?.usdc ?? 0).toFixed(2)} USDC
              </span>
            )}
          </label>

          <label className="field">
            IBAN
            <input className="mono" value={iban} onChange={(e) => setIban(e.target.value)} />
            {!ibanOk && (
              <span className="small" style={{ color: "var(--err)", fontWeight: 500 }}>
                {L("Geçerli bir TR IBAN gir", "Enter a valid TR IBAN")}
              </span>
            )}
          </label>

          {wQuote && (
            <div className="summary-box">
              <div className="summary-row">
                <span>{L("IBAN'a geçecek", "You receive")}</span>
                <b className="tabular">
                  ₺{wQuote.netTry.toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </b>
              </div>
              <div className="summary-row">
                <span>{L("Ücret", "Fee")}</span>
                <span className="tabular">{wQuote.feeUsdc.toFixed(4)} USDC</span>
              </div>
            </div>
          )}

          <AsyncButton className="btn btn-lg" disabled={!IS_DEPLOYED || !wQuote || !ibanOk || tooMuch} onClick={doWithdraw}>
            {L("TL olarak çek (sandbox)", "Withdraw as TRY (sandbox)")}
          </AsyncButton>
        </section>
      </div>

      <section className="card">
        <div className="row" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>{L("Ramp işlem geçmişi", "Ramp transaction history")}</h3>
          <span className="count-pill tabular">{history.length}</span>
        </div>
        {!history.length ? (
          <div className="empty small">{L("Henüz işlem yok.", "No transactions yet.")}</div>
        ) : (
          <div className="table-wrap">
            <table className="tx">
              <thead>
                <tr>
                  <th>{L("Yön", "Direction")}</th>
                  <th>{L("Giren", "In")}</th>
                  <th>{L("Çıkan", "Out")}</th>
                  <th>{L("Zaman", "Time")}</th>
                  <th>Tx</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => {
                  const link = explorerTx(h.txHash);
                  return (
                    <tr key={h.id}>
                      <td>
                        <span className={`badge ${h.direction === "deposit" ? "ok" : "primary"}`}>
                          {h.direction === "deposit" ? "TRY → USDC" : "USDC → TRY"}
                        </span>
                      </td>
                      <td className="tabular">{h.amountIn}</td>
                      <td className="tabular" style={{ fontWeight: 600 }}>
                        {h.amountOut}
                      </td>
                      <td className="muted">{new Date(h.at).toLocaleString(locale())}</td>
                      <td className="mono">
                        {link ? (
                          <a href={link} target="_blank" rel="noreferrer">
                            {h.txHash.slice(0, 10)}… ↗
                          </a>
                        ) : (
                          `${h.txHash.slice(0, 10)}…`
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
