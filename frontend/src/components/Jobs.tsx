import { ArrowRight, Check, Lock, Plus, RefreshCw, ShieldCheck, Sparkles, Zap } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "../app-context.tsx";
import { IS_DEPLOYED } from "../lib/config.ts";
import { friendlyError, JobStatus, listJobs, type Job } from "../lib/contract.ts";
import { L } from "../lib/i18n.ts";
import { JobCard } from "./JobCard.tsx";
import { AsyncButton, TikMark } from "./ui.tsx";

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

  // Dynamic single next step wired into the hero pill button
  const latest = jobs?.[0];
  const roleKeyOf = (addr: string) =>
    Object.entries(demo).find(([, s]) => same(s.address, addr))?.[0] ?? null;

  let heroHint = L(
    "Kısa süreli işlerde para aracıda değil, her işin kendi izole kontratında.",
    "Short-term gig funds stay in an isolated smart contract — never with a middleman.",
  );
  let heroCta = L("Yeni İş Oluştur", "Create a Job");
  let heroAction: () => void = () => {
    selectRole("contractor");
    goTo("create");
  };
  let heroAsync = false;

  if (needsSetup) {
    heroHint = L(
      "Başlamak için tek tıkla demo hesaplarına gas ve 1000 Test USDC yükle.",
      "One click to fund all demo accounts with gas and 1000 Test USDC.",
    );
    heroCta = L("Demo'yu Hazırla", "Set Up Demo");
    heroAction = prepareAll;
    heroAsync = true;
  } else if (latest) {
    if (latest.status === JobStatus.PendingApproval) {
      const pending = latest.stakeholders.find((s) => !s.accepted);
      const pendingKey = pending ? roleKeyOf(pending.account) : null;
      if (pendingKey && activeKey !== pendingKey) {
        heroHint = L(
          `${nameOf(pending!.account)} payını onaylamalı — onay olmadan fonlama kilitlidir.`,
          `${nameOf(pending!.account)} must accept their share before funding unlocks.`,
        );
        heroCta = `${nameOf(pending!.account)} →`;
        heroAction = () => selectRole(pendingKey);
      } else {
        heroHint = L(
          "Aşağıdaki 'Payımı Onayla' butonuna tıkla.",
          "Click 'Accept My Share' on the job card below.",
        );
        heroCta = L("İşe Git", "View Job");
        heroAction = () => document.getElementById("jobs-list")?.scrollIntoView({ behavior: "smooth" });
      }
    } else if (latest.status === JobStatus.Approved) {
      heroHint = L(
        "Tüm paylar onaylandı. İşveren şimdi parayı JobEscrow'a kilitleyebilir.",
        "All shares accepted. Employer can now lock funds in JobEscrow.",
      );
      if (activeKey !== "client") {
        heroCta = L("İşveren'e Geç", "Switch to Employer");
        heroAction = () => selectRole("client");
      } else {
        heroCta = L("Aşağıdan Kilitle", "Lock Funds Below");
        heroAction = () => document.getElementById("jobs-list")?.scrollIntoView({ behavior: "smooth" });
      }
    } else if (latest.status === JobStatus.Funded && latest.commitments.length === 0) {
      heroHint = L(
        "Para kilitlendi! İhaleci şimdi Kod 1 ve Ödeme QR'ını oluştursun.",
        "Funds locked! Contractor can now generate Code 1 & Payment QR.",
      );
      if (activeKey !== "contractor") {
        heroCta = L("İhaleci'ye Geç", "Switch to Contractor");
        heroAction = () => selectRole("contractor");
      } else {
        heroCta = L("Kodları Oluştur", "Create Codes Below");
        heroAction = () => document.getElementById("jobs-list")?.scrollIntoView({ behavior: "smooth" });
      }
    } else if (latest.status === JobStatus.Funded) {
      const unpaid = latest.stakeholders.find((s) => !same(s.account, latest.contractor) && !s.released);
      const wKey = unpaid ? roleKeyOf(unpaid.account) : null;
      heroHint = L(
        "Kodlar hazır! Çalışan Kod 1 ile varışını kanıtlasın, QR ile tam payını alsın.",
        "Codes ready! Worker checks in with Code 1 and claims full payout via QR.",
      );
      if (wKey && activeKey !== wKey) {
        heroCta = `${nameOf(unpaid!.account)} →`;
        heroAction = () => selectRole(wKey);
      } else {
        heroCta = L("Aşağıdan Devam Et", "Continue Below");
        heroAction = () => document.getElementById("jobs-list")?.scrollIntoView({ behavior: "smooth" });
      }
    } else if (latest.status === JobStatus.Completed) {
      heroHint = L(
        "İş tamamlandı! Kazancını TRY ⇄ USDC sekmesinden IBAN'a çekebilirsin.",
        "Job complete! Withdraw earned USDC to a TR IBAN anytime.",
      );
      heroCta = "TRY ⇄ USDC →";
      heroAction = () => goTo("ramp");
    }
  }

  const showShowcase = !jobs || jobs.length === 0;

  return (
    <div className="ph-stack-page">
      {/* Studio-grade Dark Architectural Hero Stage */}
      <section className="ph-hero-stage">
        <div className="ph-hero-ambient" aria-hidden="true" />
        <div className="ph-hero-grid" aria-hidden="true" />

        <div className="ph-hero-content">
          <span className="ph-hero-eyebrow">
            <Zap size={12} /> {L("Monad üzerinde anında iş ödemesi", "Built on Monad · 0.6s Finality · 0% Fee")}
          </span>
          <h1 className="ph-hero-title">
            {L("Kısa işlerde tık diye,", "Your home for instant,")}
            <br />
            {L("aracısız ödeme.", "trust-free gig pay.")}
          </h1>
          <p className="ph-hero-sub">{heroHint}</p>

          {heroAsync ? (
            <AsyncButton className="ph-hero-cta" onClick={async () => heroAction()}>
              <Sparkles size={17} />
              <span>{heroCta}</span>
            </AsyncButton>
          ) : (
            <button type="button" className="ph-hero-cta" onClick={heroAction}>
              <span>{heroCta}</span>
              <ArrowRight size={17} />
            </button>
          )}
        </div>

        <div className="ph-hero-trust">
          <span>
            <Lock size={12} /> {L("İzole JobEscrow", "Isolated JobEscrow")}
          </span>
          <span className="sep">·</span>
          <span>
            <ShieldCheck size={12} /> {L("Çalışan imzalı pay", "Worker-signed shares")}
          </span>
          <span className="sep">·</span>
          <span className="mono">eth_sendRawTransactionSync</span>
        </div>
      </section>

      {/* Authentic TIK 3-Card Solid-Fill Showcase (#AB9FF2, #1C1C1C, #E9E8EA) */}
      {showShowcase && (
        <section className="ph-bento-3" aria-label={L("Nasıl çalışır", "How it works")}>
          {/* Card 1: Periwinkle */}
          <div className="ph-card-solid ph-c-lav">
            <div className="ph-card-head">
              <span className="ph-step-idx mono">01</span>
              <h3>{L("Payını onayla, güvenle başla.", "Sign your share before funding.")}</h3>
            </div>
            <div className="ph-mini-phone">
              <div className="ph-mini-toast">
                <span className="ph-ok-dot">
                  <Check size={10} strokeWidth={3} />
                </span>
                <span>{L("Çevirmen %30 onayladı", "Interpreter signed 30%")}</span>
              </div>
              <div className="ph-mini-amt tabular">
                20.00 <small>USDC</small>
              </div>
              <div className="ph-mini-split">
                <i style={{ width: "40%", background: "#AB9FF2" }} />
                <i style={{ width: "30%", background: "#2DD4A0" }} />
                <i style={{ width: "30%", background: "#60A5FA" }} />
              </div>
              <div className="ph-mini-sub">40% · 30% · 30% · {L("%0 ücret", "0% fee")}</div>
            </div>
          </div>

          {/* Card 2: Charcoal */}
          <div className="ph-card-solid ph-c-dark">
            <div className="ph-card-head">
              <span className="ph-step-idx mono dark">02</span>
              <h3>{L("Kod 1 ile gel, QR ile al.", "Check in once, claim via QR.")}</h3>
            </div>
            <div className="ph-flow-preview">
              <div className="ph-code-chip mono">K7M2-QX9F-4B3T</div>
              <div className="ph-mark-wrap">
                <TikMark size={64} />
              </div>
              <div className="ph-qr-chip">
                <Zap size={12} /> {L("Gün Sonu QR · 0.6s", "End-of-Day QR · 0.6s")}
              </div>
            </div>
          </div>

          {/* Card 3: Warm Stone */}
          <div className="ph-card-solid ph-c-stone">
            <div className="ph-card-head">
              <span className="ph-step-idx mono stone">03</span>
              <h3>{L("İş bitince tek tıkla hesabında.", "Settled in one atomic tx.")}</h3>
            </div>
            <div className="ph-receipt-card">
              <div className="ph-receipt-top">
                <span className="mono small muted">{L("ÖDEME MAKBUZU", "PAYOUT RECEIPT")}</span>
                <span className="ph-receipt-badge">
                  <Check size={11} strokeWidth={3} /> {L("Ödendi", "Paid")}
                </span>
              </div>
              <div className="ph-receipt-amt tabular">
                <small>$</small>20.00
              </div>
              <div className="ph-receipt-rows">
                <div>
                  <span>{L("İhaleci", "Lead")}</span>
                  <b className="tabular">8.00 USDC</b>
                </div>
                <div>
                  <span>{L("Çalışanlar", "Crew")}</span>
                  <b className="tabular">12.00 USDC</b>
                </div>
                <div>
                  <span>{L("Komisyon", "Fee")}</span>
                  <b style={{ color: "#059669" }}>0.00 USDC</b>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Jobs Section */}
      <section id="jobs-list" className="ph-jobs-section">
        <div className="ph-section-head">
          <div className="row" style={{ gap: 10 }}>
            <h2>{L("İşler", "Jobs")}</h2>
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
            <button
              type="button"
              className="btn btn-pill sm"
              onClick={() => {
                selectRole("contractor");
                goTo("create");
              }}
            >
              <Plus size={14} /> {L("Yeni İş", "New Job")}
            </button>
          </div>
        </div>

        {error && (
          <div className="callout err">
            {error}{" "}
            <button className="btn soft sm btn-pill" onClick={load}>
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
              {L("Henüz aktif iş yok. 2 saniyede ilk işini aç.", "No active jobs yet. Create one in 2 seconds.")}
            </p>
            <button
              type="button"
              className="btn btn-pill"
              onClick={() => {
                selectRole("contractor");
                goTo("create");
              }}
            >
              <Plus size={15} /> {L("İlk İşi Oluştur", "Create First Job")}
            </button>
          </div>
        )}

        <div className="stack-lg">
          {visible.map((j) => (
            <JobCard key={String(j.id)} job={j} onChange={load} />
          ))}
        </div>
      </section>
    </div>
  );
}
