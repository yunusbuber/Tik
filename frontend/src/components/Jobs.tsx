import { Plus, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "../app-context.tsx";
import { IS_DEPLOYED } from "../lib/config.ts";
import { friendlyError, listJobs, type Job } from "../lib/contract.ts";
import { L } from "../lib/i18n.ts";
import { JobCard } from "./JobCard.tsx";
import { AsyncButton } from "./ui.tsx";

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

  const steps: [string, string][] = [
    [L("Kod 1 · Varış", "Code 1 · Arrival"), ""],
    [L("Kod 2 · Yoklama", "Code 2 · Roll call"), ""],
    [L("QR · Gün sonu", "QR · End of day"), "final"],
    [L("Konum", "Location"), "dark"],
  ];

  return (
    <div className="stack">
      <section className="hero">
        <span className="eyebrow">Monad Blitz Kayseri · 0.6s Finality · Zero Middleman Custody</span>
        <h1>{L("Para aracıda değil, izole JobEscrow'da.", "Money sits in an isolated JobEscrow, not with a middleman.")}</h1>
        <p>
          {L(
            "Her iş kendi EVM escrow kontratına sahip — paralel yürütmede çakışma yok, protokol ücreti %0, kapanış tek atomik işlemde.",
            "Every job gets its own isolated EVM escrow — zero storage contention under parallel execution, 0% protocol fee, single atomic close.",
          )}
        </p>
      </section>

      <div className="steps4">
        {steps.map(([title, cls]) => (
          <div key={title} className={`step4 ${cls}`}>
            <span className="title">{title}</span>
          </div>
        ))}
      </div>

      {!IS_DEPLOYED && (
        <div className="callout warn">
          <b>{L("Kontrat henüz deploy edilmedi.", "Contracts are not deployed yet.")}</b>{" "}
          {L(
            "contracts klasöründe deploy scriptini çalıştırdığında frontend/src/lib/deployments.json otomatik güncellenir.",
            "Run the deploy script in contracts/ to automatically populate frontend/src/lib/deployments.json.",
          )}
        </div>
      )}

      <div className="row" style={{ marginTop: 8 }}>
        <span className="section-title">{L("İşler", "Jobs")}</span>
        <label className="row small muted" style={{ gap: 6, marginLeft: 8 }}>
          <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} />
          {L("yalnızca benimkiler", "only mine")}
        </label>
        <div className="spacer" />
        <AsyncButton className="btn ghost sm" onClick={load}>
          <RefreshCw size={15} /> {L("Yenile", "Refresh")}
        </AsyncButton>
        <button className="btn sm" onClick={() => goTo("create")}>
          <Plus size={16} /> {L("Yeni iş", "New job")}
        </button>
      </div>

      {error && (
        <div className="callout err">
          {L("Kontrat okunamadı", "Could not read contract")}: {error}{" "}
          <button className="btn ghost sm" onClick={load}>
            {L("Tekrar dene", "Try again")}
          </button>
        </div>
      )}

      {jobs === null && !error && <div className="empty">{L("İşler Monad'dan okunuyor…", "Reading jobs from Monad…")}</div>}

      {jobs && visible.length === 0 && (
        <div className="card empty">
          {onlyMine
            ? L("Bu hesabın dahil olduğu bir iş yok.", "This account is not part of any job yet.")
            : L("Henüz iş oluşturulmamış.", "No jobs created yet.")}{" "}
          <button className="btn ghost sm" onClick={() => goTo("create")}>
            {L("İhaleci olarak iş oluştur →", "Create a job as contractor →")}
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
