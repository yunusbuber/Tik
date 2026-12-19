import { ArrowRight, Plus, RefreshCw, Sparkles, Zap } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "../app-context.tsx";
import { IS_DEPLOYED } from "../lib/config.ts";
import { friendlyError, JobStatus, listJobs, type Job } from "../lib/contract.ts";
import { L } from "../lib/i18n.ts";
import { JobCard } from "./JobCard.tsx";
import { AsyncButton } from "./ui.tsx";

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function Jobs() {
  const { signer, activeKey, selectRole, demo, jobsVersion, goTo, needsSetup, prepareAll, nameOf } = useApp();
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [onlyMine, setOnlyMine] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!IS_DEPLOYED) {
      setJobs([]);
      return;
    }
    try {
      setJobs(await listJobs());
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 8_000);
    return () => clearInterval(t);
  }, [load, jobsVersion]);

  const me = signer?.address.toLowerCase();
  const visible = (jobs ?? []).filter(
    (j) =>
      !onlyMine ||
      (!!me &&
        (same(j.terms.client, me) ||
          same(j.contractor, me) ||
          same(j.terms.arbiter, me) ||
          j.stakeholders.some((s) => same(s.account, me)))),
  );

  // Compute the single clearest next action so anyone understands TIK in 10 seconds
  const latest = jobs?.[0];
  const roleKeyOf = (addr: string) =>
    Object.entries(demo).find(([, s]) => same(s.address, addr))?.[0] ?? null;

  let guide: { step: string; text: string; action?: () => void; btn?: string; isAsync?: boolean } | null = null;
  if (!IS_DEPLOYED) {
    guide = {
      step: L("Kurulum", "Setup"),
      text: L(
        "Kontrat henüz deploy edilmedi. contracts/ içinde deploy scriptini çalıştır.",
        "Contracts not deployed yet. Run the deploy script in contracts/.",
      ),
    };
  } else if (needsSetup) {
    guide = {
      step: L("Adım 1", "Step 1"),
      text: L(
        "Demo hesaplarına tek tıkla gas ve 1000 Test USDC yükle.",
        "Fund all demo accounts with gas and 1000 Test USDC in one click.",
      ),
      action: prepareAll,
      btn: L("Demo'yu Hazırla", "Set Up Demo"),
      isAsync: true,
    };
  } else if (jobs && jobs.length === 0) {
    guide = {
      step: L("Adım 2", "Step 2"),
      text: L(
        "İhaleci olarak ilk işi oluştur (20 USDC · 40/30/30 hazır gelir).",
        "Create your first job as Contractor (pre-filled: 20 USDC · 40/30/30).",
      ),
      action: () => {
        selectRole("contractor");
        goTo("create");
      },
      btn: L("İlk İşi Oluştur", "Create First Job"),
    };
  } else if (latest) {
    if (latest.status === JobStatus.PendingApproval) {
      const pending = latest.stakeholders.find((s) => !s.accepted);
      const pendingKey = pending ? roleKeyOf(pending.account) : null;
      const onPending = pendingKey && activeKey === pendingKey;
      guide = {
        step: L("Adım 3", "Step 3"),
        text: onPending
          ? L("Aşağıdaki yeşil 'Payımı Onayla' butonuna tıkla.", "Click the green 'Accept My Share' button below.")
          : L(
              `${pending ? nameOf(pending.account) : "Çalışan"} payını onaylamalı — onay olmadan para yatırılamaz.`,
              `${pending ? nameOf(pending.account) : "Worker"} must accept their share before funding is unlocked.`,
            ),
        action: !onPending && pendingKey ? () => selectRole(pendingKey) : undefined,
        btn: pending ? `${nameOf(pending.account)} →` : undefined,
      };
    } else if (latest.status === JobStatus.Approved) {
      const onClient = activeKey === "client";
      guide = {
        step: L("Adım 4", "Step 4"),
        text: onClient
          ? L("Harika! Aşağıdan parayı izole JobEscrow'a kilitle.", "Nice! Lock the USDC into the isolated JobEscrow below.")
          : L("Tüm paylar onaylandı. Şimdi İşveren parayı escrow'a kilitlesin.", "All shares accepted. Now Employer locks funds in escrow."),
        action: !onClient ? () => selectRole("client") : undefined,
        btn: L("İşveren'e Geç →", "Switch to Employer →"),
      };
    } else if (latest.status === JobStatus.Funded && latest.commitments.length === 0) {
      const onCont = activeKey === "contractor";
      guide = {
        step: L("Adım 5", "Step 5"),
        text: onCont
          ? L("Aşağıdan saha kodlarını oluştur (sadece hash zincire yazılır).", "Generate on-site codes below (only hashes go on-chain).")
          : L("Para kilitlendi! Şimdi İhaleci Kod 1 ve Ödeme QR'ını oluştursun.", "Funds locked! Now Contractor generates Code 1 & Payment QR."),
        action: !onCont ? () => selectRole("contractor") : undefined,
        btn: L("İhaleci'ye Geç →", "Switch to Contractor →"),
      };
    } else if (latest.status === JobStatus.Funded) {
      const unpaidWorker = latest.stakeholders.find((s) => !same(s.account, latest.contractor) && !s.released);
      const wKey = unpaidWorker ? roleKeyOf(unpaidWorker.account) : null;
      const onW = wKey && activeKey === wKey;
      guide = {
        step: L("Adım 6", "Step 6"),
        text: onW
          ? L("Kod 1 ile varışını kanıtla (0 USDC), ardından Ödeme QR ile tam payını al ⚡", "Enter Code 1 (0 USDC), then scan End-of-Day QR for instant payout ⚡")
          : L("Kodlar hazır! Çalışana geçip Kod 1 ve Gün Sonu QR ödemesini dene.", "Codes ready! Switch to a worker to test Code 1 & instant QR payout."),
        action: !onW && wKey ? () => selectRole(wKey) : undefined,
        btn: unpaidWorker ? `${nameOf(unpaidWorker.account)} →` : undefined,
      };
    } else if (latest.status === JobStatus.Completed) {
      guide = {
        step: L("Tamamlandı", "Done"),
        text: L("Ödemeler dağıtıldı! Kazancı TRY ⇄ USDC sekmesinden IBAN'a çekebilirsin.", "All paid! Withdraw earned USDC to a TR IBAN anytime."),
        action: () => goTo("ramp"),
        btn: "TRY ⇄ USDC →",
      };
    }
  }

  return (
    <div className="page-narrow">
      {/* Phantom-inspired airy centered hero */}
      <section className="hero-clean">
        <span className="eyebrow-pill">
          <Zap size={12} /> Monad · 0.6s · {L("%0 komisyon", "0% fee")}
        </span>
        <h1>
          {L("Kısa işlerde", "Short-term gigs,")}
          <br />
          <span className="purple">{L("tık diye ödeme.", "paid in a tick.")}</span>
        </h1>
        <p>
          {L(
            "Para aracıda değil, her işin kendi akıllı kontratında.",
            "Funds stay in an isolated smart contract — never with a middleman.",
          )}
        </p>
      </section>

      {/* Single crystal-clear Next Step card */}
      {guide && (
        <section className="guide-card">
          <div className="guide-left">
            <span className="guide-step">{guide.step}</span>
            <p className="guide-text">{guide.text}</p>
          </div>
          {guide.action &&
            guide.btn &&
            (guide.isAsync ? (
              <AsyncButton className="btn btn-pill" onClick={async () => guide!.action!()}>
                <Sparkles size={15} /> {guide.btn}
              </AsyncButton>
            ) : (
              <button type="button" className="btn btn-pill" onClick={guide.action}>
                <span>{guide.btn}</span>
                {!guide.btn.includes("→") && <ArrowRight size={15} />}
              </button>
            ))}
        </section>
      )}

      {/* Clean toolbar */}
      <div className="list-bar">
        <div className="row" style={{ gap: 10 }}>
          <h2 className="section-title">{L("İşler", "Jobs")}</h2>
          {jobs && <span className="count-pill tabular">{visible.length}</span>}
          <label className="mini-toggle">
            <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} />
            <span>{L("Sadece benimkiler", "Only mine")}</span>
          </label>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <AsyncButton className="btn soft sm btn-pill" onClick={load}>
            <RefreshCw size={13} /> {L("Yenile", "Refresh")}
          </AsyncButton>
          <button type="button" className="btn btn-pill sm" onClick={() => goTo("create")}>
            <Plus size={14} /> {L("Yeni İş", "New Job")}
          </button>
        </div>
      </div>

      {error && (
        <div className="callout err">
          {error}{" "}
          <button className="btn soft sm" onClick={load}>
            {L("Tekrar dene", "Retry")}
          </button>
        </div>
      )}

      {jobs === null && !error && (
        <div className="card empty">{L("Yükleniyor…", "Loading jobs…")}</div>
      )}

      {jobs && visible.length === 0 && (
        <div className="card empty-clean">
          <p className="muted" style={{ margin: 0 }}>
            {L("Henüz iş yok. 2 saniyede ilk işini oluştur.", "No jobs yet. Create your first one in 2 seconds.")}
          </p>
          <button type="button" className="btn btn-pill" onClick={() => { selectRole("contractor"); goTo("create"); }}>
            <Plus size={15} /> {L("Yeni İş Oluştur", "Create Job")}
          </button>
        </div>
      )}

      <div className="stack-lg">
        {visible.map((j) => (
          <JobCard key={String(j.id)} job={j} onChange={load} />
        ))}
      </div>
    </div>
  );
}
