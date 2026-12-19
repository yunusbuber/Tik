import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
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
import { AsyncButton, useToast } from "./ui.tsx";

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

  if (!signer) return <div className="card empty">{L("Önce bir rol seç.", "Pick a role first.")}</div>;

  const depNum = Number(tryInput);
  const depQuote = depNum > 0 ? quoteTryToUsdc(depNum) : null;
  const wNum = Number(usdcInput);
  const wQuote = wNum > 0 ? quoteUsdcToTry(wNum) : null;
  const ibanOk = isValidTrIban(iban);
  const tooMuch = balances ? wNum > Number(balances.usdc) : false;

  const doDeposit = async () => {
    if (!depQuote || !IS_DEPLOYED) return;
    try {
      const tx = await faucetUsdc(signer, signer.address, depQuote.netUsdc.toFixed(6));
      saveRampTx({
        id: `${Date.now()}`,
        direction: "deposit",
        account: signer.address,
        amountIn: `${depNum.toFixed(2)} TRY`,
        amountOut: `${depQuote.netUsdc.toFixed(2)} USDC`,
        txHash: tx.hash,
        at: new Date().toISOString(),
      });
      setHistory(loadRampHistory(signer.address));
      await refreshBalances();
      toast("ok", L(`${depQuote.netUsdc.toFixed(2)} USDC yüklendi!`, `${depQuote.netUsdc.toFixed(2)} USDC minted!`), {
        hash: tx.hash,
        latencyMs: tx.latencyMs,
        syncUsed: tx.syncUsed,
      });
    } catch (e) {
      toast("err", friendlyError(e));
    }
  };

  const doWithdraw = async () => {
    if (!wQuote || !ibanOk || tooMuch || !IS_DEPLOYED) return;
    try {
      const tx = await burnUsdc(signer, usdcInput);
      saveRampTx({
        id: `${Date.now()}`,
        direction: "withdraw",
        account: signer.address,
        amountIn: `${wNum.toFixed(2)} USDC`,
        amountOut: `₺${wQuote.netTry.toFixed(2)}`,
        txHash: tx.hash,
        at: new Date().toISOString(),
        iban: iban.replace(/\s+/g, "").toUpperCase(),
      });
      setHistory(loadRampHistory(signer.address));
      setUsdcInput("");
      await refreshBalances();
      toast("ok", L(`₺${wQuote.netTry.toFixed(2)} IBAN'a gönderildi!`, `₺${wQuote.netTry.toFixed(2)} sent to IBAN!`), {
        hash: tx.hash,
        latencyMs: tx.latencyMs,
        syncUsed: tx.syncUsed,
      });
    } catch (e) {
      toast("err", friendlyError(e));
    }
  };

  return (
    <div className="page-wide">
      <div className="hero-clean compact">
        <h1>TRY ⇄ USDC</h1>
        <p>{L("Monad Testnet üzerinde anında yatır, IBAN'a anında çek.", "Instant deposit and IBAN withdrawal on Monad Testnet.")}</p>
      </div>

      <div className="two-col">
        <section className="card stack">
          <div className="row">
            <span className="ico-circle ok">
              <ArrowDownLeft size={17} />
            </span>
            <h3 style={{ margin: 0 }}>{L("TL Yatır → USDC", "TRY → USDC")}</h3>
          </div>

          <label className="field">
            <input className="input-big tabular" inputMode="decimal" value={tryInput} onChange={(e) => setTryInput(e.target.value.replace(",", "."))} />
            <div className="row" style={{ gap: 6 }}>
              {TRY_PRESETS.map((v) => (
                <button key={v} type="button" className={`preset-pill ${tryInput === v ? "active" : ""}`} onClick={() => setTryInput(v)}>
                  ₺{Number(v).toLocaleString(locale())}
                </button>
              ))}
            </div>
          </label>

          {depQuote && (
            <div className="quote-line">
              <span>{L("Alacağın", "You get")}</span>
              <b className="tabular">{depQuote.netUsdc.toFixed(2)} USDC</b>
            </div>
          )}

          <AsyncButton className="btn btn-pill btn-lg btn-block" disabled={!IS_DEPLOYED || !depQuote} onClick={doDeposit}>
            {L("Anında USDC Al", "Mint Test USDC")}
          </AsyncButton>
        </section>

        <section className="card stack">
          <div className="row">
            <span className="ico-circle purple">
              <ArrowUpRight size={17} />
            </span>
            <h3 style={{ margin: 0 }}>{L("USDC → IBAN", "USDC → TRY")}</h3>
          </div>

          <label className="field">
            <div className="row" style={{ flexWrap: "nowrap" }}>
              <input
                className="input-big tabular"
                style={{ flex: 1 }}
                inputMode="decimal"
                placeholder="0.00"
                value={usdcInput}
                onChange={(e) => setUsdcInput(e.target.value.replace(",", "."))}
              />
              <button
                type="button"
                className="btn soft sm btn-pill"
                disabled={!balances || Number(balances.usdc) <= 0}
                onClick={() => setUsdcInput(balances?.usdc ?? "")}
              >
                MAX
              </button>
            </div>
            <input className="mono" value={iban} onChange={(e) => setIban(e.target.value)} />
            {!ibanOk && <span className="small" style={{ color: "var(--err)" }}>{L("Geçerli TR IBAN gir", "Enter a valid TR IBAN")}</span>}
            {tooMuch && <span className="small" style={{ color: "var(--err)" }}>{L("Yetersiz bakiye", "Insufficient balance")}</span>}
          </label>

          {wQuote && (
            <div className="quote-line">
              <span>{L("IBAN'a geçecek", "You get")}</span>
              <b className="tabular">₺{wQuote.netTry.toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b>
            </div>
          )}

          <AsyncButton className="btn btn-pill btn-lg btn-block" disabled={!IS_DEPLOYED || !wQuote || !ibanOk || tooMuch} onClick={doWithdraw}>
            {L("TL Olarak Çek", "Withdraw as TRY")}
          </AsyncButton>
        </section>
      </div>

      {history.length > 0 && (
        <section className="card" style={{ marginTop: 18 }}>
          <h3 style={{ margin: "0 0 12px" }}>{L("Son İşlemler", "Recent Activity")}</h3>
          <div className="log-list">
            {history.map((h) => {
              const link = explorerTx(h.txHash);
              return (
                <div key={h.id} className="log-row small">
                  <span className={`pill ${h.direction === "deposit" ? "ok" : "purple"}`}>
                    {h.direction === "deposit" ? "TRY → USDC" : "USDC → TRY"}
                  </span>
                  <span className="tabular">{h.amountIn} → <b>{h.amountOut}</b></span>
                  <div className="spacer" />
                  {link ? (
                    <a href={link} target="_blank" rel="noreferrer" className="mono">
                      {h.txHash.slice(0, 8)}… ↗
                    </a>
                  ) : (
                    <span className="mono muted">{h.txHash.slice(0, 8)}…</span>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
