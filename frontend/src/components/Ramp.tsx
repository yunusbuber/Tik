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
      toast("ok", L(`${depQuote.netUsdc.toFixed(2)} Test USDC hesabına yüklendi`, `${depQuote.netUsdc.toFixed(2)} Test USDC minted to your account`), {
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
      toast("ok", L(`₺${wQuote.netTry.toFixed(2)} IBAN'ına gönderildi (simüle)`, `₺${wQuote.netTry.toFixed(2)} sent to your IBAN (simulated)`), {
        hash: tx.hash,
        latencyMs: tx.latencyMs,
        syncUsed: tx.syncUsed,
      });
    } catch (e) {
      toast("err", friendlyError(e));
    }
  };

  return (
    <div className="stack">
      <div className="hero">
        <span className="eyebrow">{L("Türk Lirası köprüsü · Monad testnet", "Turkish lira ramp · Monad testnet")}</span>
        <h1>{L("Tek tıkla TL gir, tek tıkla TL çık.", "One-click TRY in, one-click TRY out.")}</h1>
        <p>
          {L(
            "Stellar'daki dış mock anchor yerine basitleştirilmiş zincir içi akış: MockUSDC faucet() ile TL → USDC yatırma ve burn() ile IBAN'a TL çekme. Her işlem gerçek Monad işlem hash'i üretir.",
            "Simplified from the external Stellar mock anchor: deposit TRY → USDC via MockUSDC.faucet() and withdraw USDC → TRY via MockUSDC.burn(). Every step records a real Monad transaction hash.",
          )}
        </p>
      </div>

      <div className="grid-2">
        <section className="card stack">
          <h3 style={{ margin: 0 }} className="row">
            <ArrowDownLeft size={18} />
            {L("TL yatır → Test USDC al", "Pay TRY → get Test USDC")}
            <span className="sep-tag">faucet()</span>
          </h3>
          <label className="field">
            {L("Tutar (TRY)", "Amount (TRY)")}
            <input inputMode="decimal" value={tryInput} onChange={(e) => setTryInput(e.target.value.replace(",", "."))} />
          </label>
          {depQuote && (
            <dl className="kv">
              <dt>{L("Alacağın", "You receive")}</dt>
              <dd>{depQuote.netUsdc.toFixed(2)} USDC</dd>
              <dt>{L("Kur", "Rate")}</dt>
              <dd>1 USDC = ₺{depQuote.rate.toFixed(2)}</dd>
              <dt>{L("Spread (%0,25)", "Spread (0.25%)")}</dt>
              <dd>₺{depQuote.feeTry.toFixed(2)}</dd>
            </dl>
          )}
          <AsyncButton disabled={!IS_DEPLOYED || !depQuote} onClick={doDeposit}>
            {L("Anında USDC al (sandbox)", "Instant USDC deposit (sandbox)")}
          </AsyncButton>
        </section>

        <section className="card stack">
          <h3 style={{ margin: 0 }} className="row">
            <ArrowUpRight size={18} />
            {L("USDC → TL olarak IBAN'a çek", "USDC → withdraw to IBAN in TRY")}
            <span className="sep-tag">burn()</span>
          </h3>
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
                {L("Tümü", "All")}
              </button>
            </span>
            {tooMuch && (
              <span className="small" style={{ color: "var(--err)" }}>
                {L("Bakiye", "Balance")}: {Number(balances?.usdc ?? 0).toFixed(2)} USDC
              </span>
            )}
          </label>
          <label className="field">
            IBAN
            <input className="mono" value={iban} onChange={(e) => setIban(e.target.value)} />
            {!ibanOk && (
              <span className="small" style={{ color: "var(--err)" }}>
                {L("Geçerli bir TR IBAN gir", "Enter a valid TR IBAN")}
              </span>
            )}
          </label>
          {wQuote && (
            <dl className="kv">
              <dt>{L("IBAN'a geçecek", "You receive")}</dt>
              <dd>₺{wQuote.netTry.toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</dd>
              <dt>{L("Ücret", "Fee")}</dt>
              <dd>{wQuote.feeUsdc.toFixed(4)} USDC</dd>
            </dl>
          )}
          <AsyncButton disabled={!IS_DEPLOYED || !wQuote || !ibanOk || tooMuch} onClick={doWithdraw}>
            {L("TL olarak çek (sandbox)", "Withdraw as TRY (sandbox)")}
          </AsyncButton>
        </section>
      </div>

      <section className="card">
        <h3 style={{ margin: "0 0 10px" }}>{L("Ramp işlem geçmişi", "Ramp transaction history")}</h3>
        {!history.length ? (
          <div className="empty small">{L("Henüz işlem yok.", "No transactions yet.")}</div>
        ) : (
          <div className="table-wrap">
            <table className="tx">
              <thead>
                <tr>
                  <th>{L("Tür", "Type")}</th>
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
                      <td>{h.direction === "deposit" ? "TRY → USDC" : "USDC → TRY"}</td>
                      <td>{h.amountIn}</td>
                      <td>{h.amountOut}</td>
                      <td>{new Date(h.at).toLocaleString(locale())}</td>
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
