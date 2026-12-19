import { ArrowRight, Check, Plus, RefreshCw, Sparkles, Zap } from "lucide-react";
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

  // Single clearest next step wired straight into Phantom's iconic hero CTA pill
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
      "Adım 1: Tek tıkla demo hesaplarına gas ve 1000 Test USDC yükle.",
      "Step 1: Fund all demo accounts with gas and 1000 Test USDC in one click.",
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
          `${nameOf(pending!.account)} payını onaylamalı — onay olmadan para yatırılamaz.`,
          `${nameOf(pending!.account)} must accept their share before funding unlocks.`,
        );
        heroCta = `${nameOf(pending!.account)} →`;
        heroAction = () => selectRole(pendingKey);
      } else {
        heroHint = L(
          "Aşağıdaki yeşil 'Payımı Onayla' butonuna tıkla.",
          "Click the green 'Accept My Share' button on the job card below.",
        );
        heroCta = L("İşi Gör", "View Job");
        heroAction = () => document.getElementById("jobs-list")?.scrollIntoView({ behavior: "smooth" });
      }
    } else if (latest.status === JobStatus.Approved) {
      heroHint = L(
        "Tüm paylar onaylandı. İşveren şimdi parayı JobEscrow'a kilitleyebilir.",
        "All shares accepted. Employer can now lock funds into JobEscrow.",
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
      {/* Exact Phantom.com Dark Rounded Hero Stage */}
      <section className="ph-hero-stage">
        {/* Abstract Phantom-style geometric shapes */}
        <svg className="ph-hero-art" viewBox="0 0 1200 540" fill="none" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <path
            d="M-60 410C120 150 280 480 510 340C740 200 880 440 1280 180"
            stroke="rgba(255,255,255,0.06)"
            strokeWidth="36"
            strokeLinecap="round"
          />
          <ellipse cx="830" cy="40" rx="88" ry="155" fill="#4A3F73" opacity="0.72" />
          <circle cx="965" cy="365" r="145" fill="#8A7678" opacity="0.58" />
          <circle cx="490" cy="495" r="76" fill="#5D5A6B" opacity="0.62" />
          <circle cx="1185" cy="365" r="68" fill="#177552" opacity="0.78" />
        </svg>

        <div className="ph-hero-content">
          <span className="ph-hero-eyebrow">
            {L("Monad üzerinde anında iş ödemesi", "Monad · 0.6s Finality · 0% Fee")}
          </span>
          <h1 className="ph-hero-title">
            {L("Kısa işlerde tık diye,", "Your home for instant,")}
            <br />
            {L("aracısız ödeme.", "trust-free gig pay.")}
          </h1>
          <p className="ph-hero-sub">{heroHint}</p>

          {heroAsync ? (
            <AsyncButton className="ph-hero-cta" onClick={async () => heroAction()}>
              <Sparkles size={18} />
              <span>{heroCta}</span>
            </AsyncButton>
          ) : (
            <button type="button" className="ph-hero-cta" onClick={heroAction}>
              <span>{heroCta}</span>
              <ArrowRight size={18} />
            </button>
          )}
        </div>
      </section>

      {/* Phantom.com 3-Card Solid-Fill Showcase Row (#AB9FF2, #1C1C1C, #E9E8EA) */}
      {showShowcase && (
        <section className="ph-bento-3" aria-label={L("Nasıl çalışır", "How it works")}>
          {/* Card 1: Phantom Periwinkle #AB9FF2 */}
          <div className="ph-card-solid ph-c-lav">
            <h3>{L("Payını onayla, güvenle başla.", "Approve your share before funding.")}</h3>
            <div className="ph-mini-phone">
              <div className="ph-mini-toast">
                <span className="ph-ok-dot">
                  <Check size={11} strokeWidth={3} />
                </span>
                <span>{L("Pay %30 onaylandı", "30% share signed")}</span>
              </div>
              <div className="ph-mini-amt tabular">
                <small>$</small>20
              </div>
              <div className="ph-mini-sub">{L("JobEscrow · %0 ücret", "JobEscrow · 0% fee")}</div>
            </div>
          </div>

          {/* Card 2: Phantom Charcoal #1C1C1C */}
          <div className="ph-card-solid ph-c-dark">
            <h3>{L("Kod 1 ile gel, QR ile anında al.", "Check in with Code 1, claim via QR.")}</h3>
            <div className="ph-float-stage">
              <span className="ph-float-pill p1">{L("Kod 1 · 0 USDC", "Code 1")}</span>
              <div className="ph-center-mark">
                <TikMark size={64} />
              </div>
              <span className="ph-float-pill p2">
                <Zap size={12} /> {L("QR Ödeme", "QR Pay")}
              </span>
              <span className="ph-float-pill p3">Monad 0.6s</span>
            </div>
          </div>

          {/* Card 3: Phantom Warm Stone #E9E8EA */}
          <div className="ph-card-solid ph-c-stone">
            <h3>{L("İş bitince tek tıkla hesabında.", "Paid out in one atomic click.")}</h3>
            <div className="ph-payout-art">
              <span className="ph-ticket t-yes">yes</span>
              <span className="ph-ticket t-check">
                <Check size={15} strokeWidth={3} />
              </span>
              <div className="ph-big-num tabular">
                <small>$</small>20
              </div>
              <span className="ph-paid-caption">{L("Anında Ödendi", "Payout Claimed")}</span>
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
