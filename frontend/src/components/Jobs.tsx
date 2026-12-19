import { Bell, KeyRound, MapPin, Plus, QrCode, RefreshCw, Shield, Zap } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "../app-context.tsx";
import { IS_DEPLOYED } from "../lib/config.ts";
import { friendlyError, listJobs, type Job } from "../lib/contract.ts";
import { L } from "../lib/i18n.ts";
import { JobCard } from "./JobCard.tsx";
import { AsyncButton, MonadLogo } from "./ui.tsx";

export function Jobs() {
  const { signer, jobsVersion, goTo } = useApp();
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [onlyMine, setOnlyMine] = useState(true);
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
  const involved = (j: Job) =>
    !!me &&
    (j.terms.client.toLowerCase() === me ||
      j.contractor.toLowerCase() === me ||
      j.terms.arbiter.toLowerCase() === me ||
      j.stakeholders.some((s) => s.account.toLowerCase() === me));

  const visible = (jobs ?? []).filter((j) => !onlyMine || involved(j));

  const pipeline = [
    {
      num: "01",
      icon: KeyRound,
      title: L("Kod 1 · Varış", "Code 1 · Arrival"),
      badge: "0 USDC",
      desc: L("Elden 12 karakter kod. Sadece varış kanıtı.", "12-char code in person. Arrival proof only."),
      cls: "",
    },
    {
      num: "02",
      icon: Bell,
      title: L("Kod 2 · Yoklama", "Code 2 · Roll call"),
      badge: "0 USDC",
      desc: L("Vardiya ortasında 15 dk zincir kilitli pencere.", "15-min window enforced at shift midpoint."),
      cls: "",
    },
    {
      num: "03",
      icon: QrCode,
      title: L("QR · Gün sonu", "QR · End of day"),
      badge: L("Tam pay ⚡", "Full share ⚡"),
      desc: L("256-bit giz. Okutulunca anında tam ödeme.", "256-bit secret. Instant full payout."),
      cls: "final",
    },
    {
      num: "04",
      icon: MapPin,
      title: L("Konum kanıtı", "Location proof"),
      badge: L("Gizlilik", "Private"),
      desc: L("Zincirde sadece mesafe ve tuzlu sha256 hash.", "Only distance & salted sha256 hash on-chain."),
      cls: "dark",
    },
  ];

  return (
    <div className="stack-lg">
      <section className="hero-bento">
        <div className="hero-copy">
          <span className="eyebrow">
            <MonadLogo size={14} /> MONAD EVM · PARALLEL ISOLATED ESCROWS
          </span>
          <h1>
            {L("Para aracıda değil.", "Not with a middleman.")}
            <br />
            <span className="accent">{L("İzole JobEscrow'da.", "In an isolated JobEscrow.")}</span>
          </h1>
          <p>
            {L(
              "Her kısa süreli iş kendi EVM escrow kontratını açar. Her çalışan kendi payını cüzdanıyla onaylar; saha adımları kodlar ve QR ile kanıtlanır, kapanış tek atomik işlemde biter.",
              "Every short-term gig deploys its own isolated EVM escrow contract. Workers sign off on their own shares, on-site steps are proven with codes and a QR, and closing settles atomically in one transaction.",
            )}
          </p>
        </div>

        <div className="hero-metrics">
          <div className="metric-card">
            <span className="metric-val tabular">0.6s</span>
            <span className="metric-lbl">
              <Zap size={12} /> {L("Finality · senkron receipt", "Finality · sync receipt")}
            </span>
          </div>
          <div className="metric-card highlight">
            <span className="metric-val tabular">0%</span>
            <span className="metric-lbl">
              <Shield size={12} /> {L("Protokol komisyonu", "Protocol fee")}
            </span>
          </div>
          <div className="metric-card">
            <span className="metric-val tabular">1:1</span>
            <span className="metric-lbl">{L("İş başına izole escrow", "Isolated escrow per job")}</span>
          </div>
        </div>
      </section>

      <div className="steps4">
        {pipeline.map((p) => {
          const Icon = p.icon;
          return (
            <div key={p.num} className={`step4 ${p.cls}`}>
              <div className="step4-top">
                <span className="step4-num mono">{p.num}</span>
                <span className="step4-badge">{p.badge}</span>
              </div>
              <div className="step4-title">
                <Icon size={16} />
                <span>{p.title}</span>
              </div>
              <p className="step4-desc">{p.desc}</p>
            </div>
          );
        })}
      </div>

      {!IS_DEPLOYED && (
        <div className="callout warn">
          <b>{L("Kontrat henüz deploy edilmedi.", "Contracts are not deployed yet.")}</b>{" "}
          {L(
            "contracts/ klasöründe deploy scriptini çalıştırdığında frontend/src/lib/deployments.json otomatik güncellenir.",
            "Run the deploy script in contracts/ to automatically populate frontend/src/lib/deployments.json.",
          )}
        </div>
      )}

      <div className="list-bar">
        <div className="row" style={{ gap: 12 }}>
          <span className="section-title">{L("İşler", "Jobs")}</span>
          {jobs && <span className="count-pill tabular">{visible.length}</span>}
          <label className="toggle-pill small">
            <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} />
            <span>{L("yalnızca benimkiler", "only mine")}</span>
          </label>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <AsyncButton className="btn secondary sm" onClick={load}>
            <RefreshCw size={14} /> {L("Yenile", "Refresh")}
          </AsyncButton>
          <button className="btn sm" onClick={() => goTo("create")}>
            <Plus size={15} /> {L("Yeni iş", "New job")}
          </button>
        </div>
      </div>

      {error && (
        <div className="callout err">
          {L("Kontrat okunamadı", "Could not read contract")}: {error}{" "}
          <button className="btn ghost sm" onClick={load}>
            {L("Tekrar dene", "Try again")}
          </button>
        </div>
      )}

      {jobs === null && !error && (
        <div className="card empty">{L("İşler Monad'dan okunuyor…", "Reading jobs from Monad…")}</div>
      )}

      {jobs && visible.length === 0 && (
        <div className="card empty-hero">
          <p className="muted" style={{ margin: 0 }}>
            {onlyMine
              ? L("Bu hesabın dahil olduğu bir iş henüz yok.", "This account is not part of any job yet.")
              : L("Henüz iş oluşturulmamış.", "No jobs created yet.")}
          </p>
          <button className="btn" onClick={() => goTo("create")}>
            <Plus size={16} /> {L("İhaleci olarak iş oluştur", "Create a job as contractor")}
          </button>
        </div>
      )}

      <div className="grid">
        {visible.map((j) => (
          <JobCard key={String(j.id)} job={j} onChange={load} />
        ))}
      </div>
    </div>
  );
}
