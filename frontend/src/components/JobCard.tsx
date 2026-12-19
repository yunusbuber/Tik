import {
  Bell,
  Check,
  Circle,
  FileCode2,
  Gavel,
  KeyRound,
  Lock,
  MapPin,
  QrCode,
  ScanLine,
  ShieldCheck,
  TriangleAlert,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Address } from "viem";
import { useApp } from "../app-context.tsx";
import { cameraMessage, cameraSupport, requestCameraAccess } from "../lib/camera.ts";
import type { Signer, TxResult } from "../lib/chain.ts";
import {
  CODE_ARRIVAL,
  CODE_FINAL,
  CODE_LENGTH,
  CODES,
  commitReading,
  decodeQr,
  distanceM,
  encodeQr,
  formatCode,
  loadCodes,
  makeCodes,
  normalizeCode,
  saveCodes,
  saveReading,
} from "../lib/codes.ts";
import { CONTRACT_ADDRESS, explorerAddress } from "../lib/config.ts";
import {
  acceptJob,
  ALERT_LEFT_AREA,
  ALERT_REPORTED_ABSENT,
  arbiterConfirmArrival,
  arbiterRelease,
  checkIn,
  claimPayment,
  completeJob,
  confirmPresenceAll,
  depositJob,
  friendlyError,
  fromE6,
  fromUnits,
  getEscrowMilestones,
  JobStatus,
  presenceWindow,
  refundJob,
  releaseJob,
  resolveDisputeToClient,
  setCodes,
  shareOf,
  statusLabel,
  submitLocation,
  type EscrowMilestone,
  type Job,
  type Stakeholder,
} from "../lib/contract.ts";
import { invalidateActivity, jobActivity, type Activity } from "../lib/events.ts";
import { L, locale } from "../lib/i18n.ts";
import { Modal, QrImage, QrScanner } from "./Qr.tsx";
import { AsyncButton, CopyButton, TxChip, useToast } from "./ui.tsx";

const SEGMENT_COLORS = ["#6E54FF", "#10B981", "#0EA5E9", "#F59E0B", "#EC4899", "#8B5CF6"];

const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
const pct = (n: number) => L(`%${n.toLocaleString("tr-TR")}`, `${n}%`);
const clock = (ms: number) => new Date(ms).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
const hhmm = (ts: number) => clock(ts * 1000);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const lastAlert = (job: Job, worker: string, kind: number) =>
  [...job.alerts].reverse().find((a) => same(a.worker, worker) && a.kind === kind);

function useActivity(job: Job) {
  const sig = `${job.status}|${job.commitments.length}|${job.stakeholders
    .map((s) => `${s.accepted}${s.arrived}${s.checks}${s.released}${s.disputed}`)
    .join(",")}|${job.alerts.length}|${job.locations.length}|${job.clientRefundApproved}${job.contractorRefundApproved}`;
  const [list, setList] = useState<Activity[] | null>(null);
  useEffect(() => {
    let off = false;
    jobActivity(job.id).then((l) => !off && setList(l));
    return () => {
      off = true;
    };
  }, [job.id, sig]);
  return list;
}

function useRun(onChange: () => Promise<void>) {
  const toast = useToast();
  const { refreshBalances } = useApp();
  return async (label: string, fn: () => Promise<TxResult>) => {
    try {
      const tx = await fn();
      toast("ok", label, { hash: tx.hash, latencyMs: tx.latencyMs, syncUsed: tx.syncUsed });
      invalidateActivity();
      await Promise.all([onChange(), refreshBalances()]);
      return true;
    } catch (e) {
      toast("err", friendlyError(e));
      return false;
    }
  };
}

async function askFieldPermissions() {
  try {
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      await Notification.requestPermission();
    }
  } catch {
    /* ignore */
  }
  await requestCameraAccess();
  try {
    await new Promise<void>((resolve) =>
      navigator.geolocation.getCurrentPosition(
        () => resolve(),
        () => resolve(),
        { timeout: 6_000 },
      ),
    );
  } catch {
    /* ignore */
  }
}

function notify(title: string, body: string) {
  try {
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      new Notification(title, { body });
    }
  } catch {
    /* ignore */
  }
}

export function JobCard({ job, onChange }: { job: Job; onChange: () => Promise<void> }) {
  const { signer, nameOf, tryPerUsdc, balances, goTo } = useApp();
  const run = useRun(onChange);
  const activity = useActivity(job);
  const t = job.terms;
  const me = signer?.address ?? "";
  const isClient = !!me && same(me, t.client);
  const isContractor = !!me && same(me, job.contractor);
  const isArbiter = !!me && same(me, t.arbiter);
  const myStake = job.stakeholders.find((s) => !!me && same(s.account, me));
  const isWorker = !!myStake && !isContractor;
  const deadline = new Date(Number(t.deadline) * 1000);
  const deadlinePassed = Date.now() >= deadline.getTime();
  const total = fromUnits(t.totalAmount);
  const accepted = job.stakeholders.filter((s) => s.accepted).length;
  const venue = { lat: fromE6(t.venueLatE6), lng: fromE6(t.venueLngE6) };

  const seenAlerts = useRef<Set<string> | null>(null);
  useEffect(() => {
    const keys = job.alerts.map((a) => `${a.worker}:${a.kind}:${a.timestamp}`);
    if (seenAlerts.current === null) {
      seenAlerts.current = new Set(keys);
      return;
    }
    job.alerts.forEach((a, i) => {
      if (seenAlerts.current!.has(keys[i])) return;
      seenAlerts.current!.add(keys[i]);
      if (a.kind === ALERT_REPORTED_ABSENT && me && same(a.worker, me)) {
        notify(
          L("Çalışmıyorsun deniyor", "Reported as not working"),
          L("İhaleci şu an çalışmadığını bildirdi.", "The contractor reported you as not working."),
        );
      } else if (a.kind === ALERT_LEFT_AREA && isContractor) {
        notify(
          L("Çalışan alandan çıktı", "Worker left the venue"),
          L(`${nameOf(a.worker)} alandan ${a.distanceM} m uzakta.`, `${nameOf(a.worker)} is ${a.distanceM} m from venue.`),
        );
      }
    });
  }, [job, me, isContractor, nameOf]);

  const currentStep =
    job.status === JobStatus.PendingApproval
      ? 1
      : job.status === JobStatus.Approved
        ? 2
        : job.status === JobStatus.Funded
          ? 3
          : 4;

  const clientUsdc = isClient && balances ? Number(balances.usdc) : null;
  const insufficient = clientUsdc !== null && clientUsdc < Number(fromUnits(t.totalAmount, 6));
  const escrowLink = explorerAddress(job.escrow);

  const findTx = (kind: string, pred: (a: Activity) => boolean = () => true) =>
    activity?.filter((a) => a.kind === kind && pred(a)).at(-1)?.txHash;

  const STEPS: { label: string; tx?: string }[] = [
    { label: L("İş tanımlandı", "Job defined"), tx: findTx("JobCreated") },
    { label: `${L("Onaylar", "Approvals")} (${accepted}/${job.stakeholders.length})`, tx: findTx("JobAccepted") },
    { label: L("JobEscrow · aktif", "JobEscrow · live"), tx: findTx("JobFunded") },
    { label: L("Kapandı", "Closed"), tx: findTx("JobClosed") },
  ];

  const myRole = isClient
    ? L("işverensin", "employer")
    : isContractor
      ? L("ihalecisin", "contractor")
      : isWorker
        ? L("çalışansın", "worker")
        : isArbiter
          ? L("hakemsin", "arbiter")
          : "";

  return (
    <article className={`card job s${job.status}`}>
      <div className="job-head">
        <div>
          <div className="row" style={{ gap: 8 }}>
            <span className="job-id">JOB #{String(job.id)}</span>
            <span
              className={`badge ${
                job.status === JobStatus.Completed
                  ? "ok"
                  : job.status === JobStatus.Refunded
                    ? "err"
                    : job.status === JobStatus.Funded
                      ? "primary"
                      : "warn"
              }`}
            >
              {statusLabel(job.status)}
            </span>
            {myRole && <span className="myrole-pill">{myRole}</span>}
          </div>
          <div className="job-amount tabular">
            {total}
            <small>USDC</small>
            <span className="job-try">
              ≈ ₺{(Number(total) * tryPerUsdc).toLocaleString(locale(), { maximumFractionDigits: 0 })}
            </span>
          </div>
        </div>
        <div className="job-side">
          <div className="job-meta-item">
            <span className="k">{L("İşveren", "Employer")}</span>
            <span className="v">{nameOf(t.client)}</span>
          </div>
          <div className="job-meta-item">
            <span className="k">{L("Son tarih", "Deadline")}</span>
            <span className="v" style={{ color: deadlinePassed && job.status === JobStatus.Funded ? "var(--warn)" : undefined }}>
              {deadline.toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" })}
            </span>
          </div>
        </div>
      </div>

      {/* Proportional visual split bar */}
      <div className="share-bar-wrap" aria-label={L("Pay dağılımı", "Share distribution")}>
        <div className="share-bar">
          {job.stakeholders.map((s, idx) => (
            <div
              key={s.account}
              className="share-seg"
              style={{
                width: `${s.shareBps / 100}%`,
                background: SEGMENT_COLORS[idx % SEGMENT_COLORS.length],
              }}
              title={`${nameOf(s.account)}: ${s.shareBps / 100}% (${fromUnits(shareOf(job, s))} USDC)`}
            />
          ))}
        </div>
      </div>

      <div className="job-meta-strip small muted">
        <span>
          {L("Vardiya", "Shift")} <b>{clock(Number(t.workStart) * 1000)}–{clock(Number(t.workEnd) * 1000)}</b>
        </span>
        <span>·</span>
        <span>{L("%0 protokol ücreti", "0% protocol fee")}</span>
        <span>·</span>
        <span>
          {L("Hakem", "Arbiter")}: <b>{nameOf(t.arbiter)}</b>
        </span>
        <span>·</span>
        <a
          href={`https://www.openstreetmap.org/?mlat=${venue.lat}&mlon=${venue.lng}#map=16/${venue.lat}/${venue.lng}`}
          target="_blank"
          rel="noreferrer"
        >
          {L("konum", "venue")} ({t.radiusM} m)
        </a>
        <span>·</span>
        {escrowLink ? (
          <a href={escrowLink} target="_blank" rel="noreferrer" className="mono">
            JobEscrow {job.escrow.slice(0, 6)}…{job.escrow.slice(-4)} ↗
          </a>
        ) : (
          <span className="mono">
            JobEscrow {job.escrow.slice(0, 6)}…{job.escrow.slice(-4)}
          </span>
        )}
        <CopyButton text={job.escrow} title={L("JobEscrow adresini kopyala", "Copy JobEscrow address")} />
      </div>

      {job.status !== JobStatus.Refunded && (
        <div className="stepper">
          {STEPS.map((s, i) => (
            <div key={i} className={`step ${i < currentStep ? "done" : i === currentStep ? "current" : ""}`}>
              <div className="bar" />
              <div className="step-lbl">
                <span className="step-num mono">0{i + 1}</span>
                <span>{s.label}</span>
              </div>
              {i < currentStep && <TxChip hash={s.tx} />}
            </div>
          ))}
        </div>
      )}

      <ContractStage job={job} last={activity?.at(-1)?.txHash} />

      <div className="stake-list">
        {job.stakeholders.map((s, idx) => {
          const contractorRow = same(s.account, job.contractor);
          const color = SEGMENT_COLORS[idx % SEGMENT_COLORS.length];
          return (
            <div key={s.account} className={`stake ${me && same(s.account, me) ? "me" : ""}`}>
              <div className="stake-id">
                <span className="stake-dot" style={{ background: color }} aria-hidden="true" />
                <div>
                  <div className="who">
                    {nameOf(s.account)}
                    {contractorRow && (
                      <span className="role-mini">{L("ihaleci", "contractor")}</span>
                    )}
                  </div>
                  <div className="paybar">
                    <span style={{ width: s.released ? "100%" : "0%", background: color }} />
                  </div>
                </div>
              </div>
              <div className="tranches">
                {!contractorRow && (
                  <span className={`tranche ${s.arrived ? "paid" : "open"}`}>
                    {s.arrived ? <Check size={12} strokeWidth={3} /> : <Circle size={10} />}
                    {s.arrived ? L("geldi", "arrived") : L("gelmedi", "not arrived")}
                  </span>
                )}
                {!contractorRow && s.checks > 0 && (
                  <span className="tranche paid">
                    <Check size={12} strokeWidth={3} /> {L(`Kod 2 · ${s.checks}`, `Code 2 · ${s.checks}`)}
                  </span>
                )}
                <span className={`tranche ${s.released ? "paid" : s.disputed ? "disputed" : "open"}`}>
                  {s.released ? <Check size={12} strokeWidth={3} /> : s.disputed ? <Gavel size={12} /> : <Circle size={10} />}
                  {s.released ? L("ödendi", "paid") : s.disputed ? L("hakemde", "disputed") : L("ödenmedi", "unpaid")}
                </span>
              </div>
              <div className="stake-amt tabular">
                <div style={{ fontWeight: 700 }}>
                  {fromUnits(s.paid)} <span className="muted small">/ {fromUnits(shareOf(job, s))}</span>
                </div>
                <div className="small muted">
                  {pct(s.shareBps / 100)}
                  {!s.accepted && <span style={{ color: "var(--warn)" }}> · {L("onay bekliyor", "awaiting")}</span>}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="job-actions">
        {signer && job.status === JobStatus.PendingApproval && myStake && !myStake.accepted && (
          <AsyncButton
            className="btn ok"
            onClick={() =>
              run(L("Payını ve şartları onayladın.", "Share and terms accepted."), async () => {
                await askFieldPermissions();
                return acceptJob(signer, job.id);
              })
            }
          >
            <Check size={16} /> {L("Payımı ve şartları onayla", "Accept my share & terms")} · {pct(myStake.shareBps / 100)}
          </AsyncButton>
        )}

        {job.status === JobStatus.PendingApproval && isClient && (
          <div className="callout small row" style={{ gap: 8, width: "100%" }}>
            <Lock size={15} />
            <span>
              {L(
                "Tüm çalışanlar kendi payını onaylayana kadar fonlama kontrat tarafından engellenir (NotAllAccepted).",
                "Funding is blocked on-chain (NotAllAccepted) until every worker accepts their own share.",
              )}
            </span>
          </div>
        )}

        {signer && job.status === JobStatus.Approved && isClient && (
          <>
            <AsyncButton
              className="btn"
              disabled={insufficient}
              onClick={() =>
                run(L(`${total} USDC JobEscrow'a kilitlendi`, `${total} USDC locked in JobEscrow`), () =>
                  depositJob(signer, job),
                )
              }
            >
              <Lock size={15} /> {L("Parayı JobEscrow'a kilitle", "Lock money in JobEscrow")} · {total} USDC
            </AsyncButton>
            {insufficient && (
              <div className="callout warn small">
                {L("USDC bakiyen yetersiz", "Insufficient USDC")} ({clientUsdc?.toFixed(2)}).{" "}
                <button className="btn ghost sm" onClick={() => goTo("ramp")}>
                  {L("TL → USDC yükle →", "Top up TRY → USDC →")}
                </button>
              </div>
            )}
          </>
        )}

        {job.status === JobStatus.Approved && !isClient && (
          <div className="callout small" style={{ width: "100%" }}>
            {L("Tüm paylar onaylandı. İşverenin fonlaması bekleniyor.", "All shares accepted. Waiting for employer deposit.")}
          </div>
        )}
      </div>

      {signer && job.status === JobStatus.Funded && isContractor && (
        <ContractorPanel job={job} signer={signer} run={run} />
      )}
      {job.status === JobStatus.Funded && isClient && job.commitments.length === 0 && (
        <div className="callout warn small" style={{ marginTop: 12 }}>
          {L("İhaleci henüz saha kodlarını oluşturmadı.", "Contractor has not created on-site codes yet.")}
        </div>
      )}
      {signer && job.status === JobStatus.Funded && isWorker && myStake && (
        <WorkerPanel job={job} me={myStake} signer={signer} run={run} venue={venue} />
      )}
      {signer && job.status === JobStatus.Funded && isArbiter && (
        <ArbiterPanel job={job} signer={signer} run={run} />
      )}
      {signer && isArbiter && job.stakeholders.some((s) => s.disputed) && (
        <DisputePanel job={job} signer={signer} run={run} />
      )}

      <div className="job-actions">
        {signer && job.status === JobStatus.Funded && isClient && (
          <AsyncButton
            className="btn ok"
            onClick={() =>
              run(L("İş tek işlemde kapandı, paylar dağıtıldı", "Job closed atomically, all shares paid"), () =>
                completeJob(signer, job.id),
              )
            }
          >
            {L("İşi kapat · tek işlemde dağıt", "Close job · atomic payout")}
          </AsyncButton>
        )}

        {signer && job.status === JobStatus.Funded && (isClient || isContractor) && (
          <AsyncButton
            className="btn ghost sm"
            onClick={() =>
              run(
                L(
                  "İptal onayı kaydedildi (iki taraf onaylayınca uygulanır)",
                  "Cancellation approval recorded (executes when both sign)",
                ),
                () => refundJob(signer, job.id),
              )
            }
          >
            {L("Karşılıklı iptal", "Mutual refund")}
            {job.clientRefundApproved || job.contractorRefundApproved ? " (1/2)" : ""}
          </AsyncButton>
        )}

        {signer && job.status === JobStatus.Funded && deadlinePassed && (
          <AsyncButton
            className="btn secondary"
            onClick={() =>
              run(L("Son tarih dağıtımı tamamlandı", "Deadline payout executed"), () => releaseJob(signer, job.id))
            }
          >
            {L("Son tarih doldu · dağıtımı başlat", "Deadline passed · execute payout")}
          </AsyncButton>
        )}

        {job.status === JobStatus.Completed && myStake && myStake.released && (
          <div className="callout ok small" style={{ width: "100%" }}>
            {L(`${fromUnits(myStake.paid)} USDC hesabına geçti (%0 ücret).`, `${fromUnits(myStake.paid)} USDC received (0% fee).`)}{" "}
            <button className="btn ghost sm" onClick={() => goTo("ramp")}>
              {L("TL olarak çek →", "Withdraw as TRY →")}
            </button>
          </div>
        )}
      </div>

      <ChainLog job={job} activity={activity} />
    </article>
  );
}

function ContractStage({ job, last }: { job: Job; last?: string }) {
  const fns: [string, string][] =
    job.status === JobStatus.PendingApproval
      ? [["acceptJob(jobId)", L("çalışan", "worker")]]
      : job.status === JobStatus.Approved
        ? [["deposit(jobId)", L("işveren", "employer")]]
        : job.status === JobStatus.Funded
          ? [
              ...(job.commitments.length === 0
                ? ([["setCodes(jobId, hashes)", L("ihaleci", "contractor")]] as [string, string][])
                : []),
              ["checkIn(jobId, code)", L("çalışan", "worker")],
              ["confirmPresenceAll(jobId, absent)", L("ihaleci", "contractor")],
              ["claim(jobId, secret)", L("çalışan", "worker")],
              ["submitLocation(jobId, dist, hash)", L("çalışan", "worker")],
              ["completeAndSplit(jobId)", L("işveren", "employer")],
              ["releaseAfterDeadline(jobId)", L("herkes", "anyone")],
            ]
          : [["getJob(jobId)", L("salt okunur", "read-only")]];

  const ekLink = explorerAddress(CONTRACT_ADDRESS);
  return (
    <div className="contract-stage">
      <div className="row" style={{ gap: 8 }}>
        <FileCode2 size={15} className="violet-ico" />
        <b>{L("Monad kontrat · bu aşama", "Monad contract · this stage")}</b>
        {ekLink ? (
          <a className="mono small" href={ekLink} target="_blank" rel="noreferrer">
            EkIsler {CONTRACT_ADDRESS.slice(0, 6)}…{CONTRACT_ADDRESS.slice(-4)} ↗
          </a>
        ) : (
          <span className="mono small">
            EkIsler {CONTRACT_ADDRESS.slice(0, 6)}…{CONTRACT_ADDRESS.slice(-4)}
          </span>
        )}
        <div className="spacer" />
        {last && <TxChip hash={last} />}
      </div>
      <div className="fns">
        {fns.map(([f, who]) => (
          <span key={f} className="fn">
            <code>{f}</code>
            <span className="who">{who}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function ChainLog({ job, activity }: { job: Job; activity: Activity[] | null }) {
  const { nameOf } = useApp();
  const describe = (a: Activity): string => {
    const who = a.worker ? nameOf(a.worker) : "";
    const amount = typeof a.data.amount === "bigint" ? `${fromUnits(a.data.amount)} USDC` : "";
    const byArbiter = a.data.byArbiter ? L(" · hakem kararı", " · by arbiter") : "";
    switch (a.kind) {
      case "JobCreated":
        return L("İş oluşturuldu · izole JobEscrow açıldı", "Job created · isolated JobEscrow deployed");
      case "JobAccepted":
        return L(`${who} payını onayladı`, `${who} accepted their share`);
      case "JobFunded":
        return L(`${amount} JobEscrow'a kilitlendi`, `${amount} locked in JobEscrow`);
      case "CodesSet":
        return L("Saha kodu sha256 özetleri yazıldı", "Contractor saved sha256 code commitments");
      case "CheckedIn":
        return L(`${who} · Kod 1 · geldi${byArbiter}`, `${who} · Code 1 · arrived${byArbiter}`);
      case "PaymentReleased":
        return L(`${who} · ödeme · ${amount}${byArbiter}`, `${who} · paid · ${amount}${byArbiter}`);
      case "PresenceChecked":
        return a.data.present
          ? L(`Kod 2 · ${who} çalışıyor`, `Code 2 · ${who} working`)
          : L(`Kod 2 · ${who} çalışmıyor bildirildi`, `Code 2 · ${who} reported absent`);
      case "LocationSubmitted":
        return L(`${who} konum kanıtı · ${a.data.distanceM} m`, `${who} location proof · ${a.data.distanceM} m`);
      case "AlertRaised":
        return Number(a.data.kind) === ALERT_LEFT_AREA
          ? L(`Uyarı · ${who} alandan çıktı`, `Alert · ${who} left venue`)
          : L(`Uyarı · ${who} çalışmıyor`, `Alert · ${who} reported absent`);
      case "RefundRequested":
        return L("Karşılıklı iptal onayı kaydedildi", "Mutual refund consent recorded");
      case "JobClosed":
        return Number(a.data.status) === JobStatus.Refunded
          ? L("İş iptal edildi", "Job refunded")
          : L("İş atomik olarak kapandı", "Job closed atomically");
      default:
        return a.kind;
    }
  };

  return (
    <details className="chainlog">
      <summary>
        <ShieldCheck size={15} className="violet-ico" /> {L("Zincir kaydı", "On-chain record")}
        <span className="muted small"> · {activity === null ? "…" : L(`${activity.length} olay`, `${activity.length} events`)}</span>
      </summary>
      {activity && activity.length === 0 && (
        <div className="small muted" style={{ padding: "8px 0" }}>
          {L("Son blok penceresinde olay bulunamadı.", "No events found in the recent block window.")}
        </div>
      )}
      <ol>
        {(activity ?? []).map((a, i) => (
          <li key={`${a.txHash}-${i}`}>
            <span className="t mono">#{String(a.blockNumber)}</span>
            <span className="d">
              {describe(a)} <TxChip hash={a.txHash} />
            </span>
          </li>
        ))}
      </ol>
      <div className="small muted">
        {L("İş", "Job")} #{String(job.id)} · JobEscrow <span className="mono">{job.escrow.slice(0, 10)}…</span>
      </div>
    </details>
  );
}

function ContractorPanel({ job, signer, run }: { job: Job; signer: Signer; run: ReturnType<typeof useRun> }) {
  const { nameOf } = useApp();
  const codes = loadCodes(job.id);
  const [open, setOpen] = useState<{ idx: number; kind: number } | null>(null);
  const workers = job.stakeholders.map((s, idx) => ({ s, idx })).filter(({ s }) => !same(s.account, job.contractor));
  const openItem = open && workers.find((w) => w.idx === open.idx);
  const ready = job.commitments.length > 0;

  const { from, to } = presenceWindow(job);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);
  const windowOpen = now >= from && now < to;
  const notYet = now < from;
  const roster = workers.filter(({ s }) => !s.released && !s.disputed);
  const answered = roster.length > 0 && roster.every(({ s }) => s.checks > 0 || !!lastAlert(job, s.account, ALERT_REPORTED_ABSENT));
  const [absent, setAbsent] = useState<string[]>([]);

  const create = async () => {
    const { codes: fresh, commitments } = await makeCodes(job.stakeholders.length);
    saveCodes(job.id, fresh);
    await run(L("Saha kodları hazır (sadece sha256 özetleri zincirde)", "On-site codes ready (only sha256 hashes on-chain)"), () =>
      setCodes(signer, job.id, commitments),
    );
  };

  return (
    <div className="panel">
      <div className="panel-title">
        <QrCode size={16} className="violet-ico" /> {L("Saha kontrolü · ihaleci paneli", "On-site control · contractor panel")}
      </div>

      {!ready && (
        <AsyncButton className="btn" onClick={create}>
          <KeyRound size={15} /> {L("Saha kodlarını oluştur (sha256)", "Create on-site codes (sha256)")}
        </AsyncButton>
      )}

      {ready && !codes && (
        <div className="stack" style={{ gap: 6 }}>
          <div className="callout warn small">
            {L("Kodlar başka cihazda oluşturulmuş. Yenilemek eski kodları geçersiz kılar.", "Codes live on another device. Recreating invalidates old codes.")}
          </div>
          <AsyncButton className="btn secondary sm" onClick={create}>
            {L("Kodları yenile", "Recreate codes")}
          </AsyncButton>
        </div>
      )}

      {ready && roster.length > 0 && (
        <div className={`callout ${windowOpen && !answered ? "warn" : ""}`}>
          {notYet && (
            <span className="small row" style={{ gap: 6 }}>
              <Bell size={14} /> {L(`Kod 2 yoklaması ${clock(from)}'de 15 dk açılır.`, `Code 2 roll call opens at ${clock(from)} for 15 min.`)}
            </span>
          )}
          {answered && (
            <span className="small row" style={{ gap: 6 }}>
              <Check size={14} /> {L("Kod 2 yoklaması kaydedildi.", "Code 2 roll call recorded.")}
            </span>
          )}
          {!notYet && !windowOpen && !answered && (
            <span className="small">{L("Kod 2 penceresi kapandı.", "Code 2 window closed.")}</span>
          )}
          {windowOpen && !answered && (
            <div className="stack" style={{ gap: 8 }}>
              <div className="row">
                <Bell size={15} />
                <b>{L("Kod 2 · yoklama zamanı", "Code 2 · roll call")}</b>
                <div className="spacer" />
                <span className="badge warn mono">{mmss(to - now)}</span>
              </div>
              {roster.map(({ s }) => (
                <label key={s.account} className="row small" style={{ gap: 6 }}>
                  <input
                    type="checkbox"
                    checked={absent.includes(s.account)}
                    onChange={(e) =>
                      setAbsent((prev) => (e.target.checked ? [...prev, s.account] : prev.filter((a) => a !== s.account)))
                    }
                  />
                  <b>{nameOf(s.account)}</b> {L("çalışmıyor", "not working")}
                </label>
              ))}
              <AsyncButton
                className={absent.length ? "btn secondary" : "btn ok"}
                onClick={() =>
                  run(L("Kod 2 yoklaması kaydedildi", "Code 2 roll call saved"), () =>
                    confirmPresenceAll(signer, job.id, absent as Address[]),
                  )
                }
              >
                <Users size={15} />
                {absent.length === 0 ? L("Hepsi çalışıyor", "Everyone working") : L(`${absent.length} kişiyi bildir`, `Report ${absent.length} absent`)}
              </AsyncButton>
            </div>
          )}
        </div>
      )}

      {ready &&
        workers.map(({ s, idx }) => {
          const left = lastAlert(job, s.account, ALERT_LEFT_AREA);
          return (
            <div key={s.account} className="worker-ctrl-row">
              <div className="row" style={{ justifyContent: "space-between" }}>
                <span style={{ fontWeight: 600 }}>{nameOf(s.account)}</span>
                <span className="row" style={{ gap: 6 }}>
                  <button
                    className="btn secondary sm"
                    disabled={!codes || s.arrived}
                    onClick={() => setOpen({ idx, kind: CODE_ARRIVAL })}
                  >
                    {s.arrived ? <Check size={14} /> : <KeyRound size={14} />}
                    {s.arrived ? L("Geldi", "Arrived") : L("Kod 1", "Code 1")}
                  </button>
                  <button
                    className="btn sm"
                    disabled={!codes || s.released || s.disputed}
                    onClick={() => setOpen({ idx, kind: CODE_FINAL })}
                  >
                    {s.released ? <Check size={14} /> : <QrCode size={14} />}
                    {s.released ? L("Ödendi", "Paid") : L("Gün sonu QR", "End-of-day QR")}
                  </button>
                </span>
              </div>
              {left && !s.released && (
                <div className="callout warn small row" style={{ gap: 6, marginTop: 6 }}>
                  <TriangleAlert size={14} /> {hhmm(left.timestamp)} · {L(`alandan çıktı (${left.distanceM} m)`, `left venue (${left.distanceM} m)`)}
                </div>
              )}
            </div>
          );
        })}

      {open && openItem && codes && open.kind === CODE_ARRIVAL && (
        <Modal title={`${L("Kod 1", "Code 1")} · ${nameOf(openItem.s.account)}`} onClose={() => setOpen(null)}>
          <div className="code-box">
            <div className="code-big">{formatCode(codes[openItem.idx * CODES + CODE_ARRIVAL])}</div>
            <CopyButton
              text={formatCode(codes[openItem.idx * CODES + CODE_ARRIVAL])}
              title={L("Kodu kopyala", "Copy code")}
              className="code-copy"
            />
          </div>
          <p className="small muted" style={{ textAlign: "center", margin: 0 }}>
            {L("Varış kanıtıdır, para hareket ettirmez.", "Proof of arrival only; moves no money.")}
          </p>
        </Modal>
      )}

      {open && openItem && codes && open.kind === CODE_FINAL && (
        <Modal title={`${L("Gün sonu QR'ı", "End-of-day QR")} · ${nameOf(openItem.s.account)}`} onClose={() => setOpen(null)}>
          {(() => {
            const payload = encodeQr({
              jobId: job.id,
              worker: openItem.s.account,
              secret: codes[openItem.idx * CODES + CODE_FINAL],
            });
            return (
              <>
                <QrImage text={payload} />
                <div className="qr-copy-row">
                  <span className="mono small truncate">{payload}</span>
                  <CopyButton text={payload} title={L("QR metnini kopyala", "Copy QR payload")} />
                </div>
                <p className="small muted" style={{ textAlign: "center", margin: 0 }}>
                  {L(
                    `Okutulunca ${fromUnits(shareOf(job, openItem.s))} USDC anında ödenir (%0 ücret).`,
                    `Scanning releases ${fromUnits(shareOf(job, openItem.s))} USDC immediately (0% fee).`,
                  )}
                </p>
              </>
            );
          })()}
        </Modal>
      )}
    </div>
  );
}

function WorkerPanel({
  job,
  me,
  signer,
  run,
  venue,
}: {
  job: Job;
  me: Stakeholder;
  signer: Signer;
  run: ReturnType<typeof useRun>;
  venue: { lat: number; lng: number };
}) {
  const toast = useToast();
  const [scanning, setScanning] = useState(false);
  const [typed, setTyped] = useState("");
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  const idx = job.stakeholders.findIndex((s) => same(s.account, me.account));
  const camSupport = cameraSupport();
  const demoCodes = loadCodes(job.id);
  const absent = lastAlert(job, me.account, ALERT_REPORTED_ABSENT);

  const applyTyped = async () => {
    const code = normalizeCode(typed);
    if (!code) return toast("err", L(`Kod ${CODE_LENGTH} karakter olmalı`, `Code must be ${CODE_LENGTH} characters`));
    if (await run(L("Kod 1 doğrulandı · varış zincirde", "Code 1 verified · arrival recorded"), () => checkIn(signer, job.id, code))) {
      setTyped("");
    }
  };

  const applyQr = async (text: string) => {
    const p = decodeQr(text);
    if (!p) return toast("err", L("Geçersiz Ek İşler QR", "Invalid Ek İşler QR"));
    if (p.jobId !== job.id) return toast("err", L(`Bu QR başka işe ait (#${p.jobId})`, `QR belongs to job #${p.jobId}`));
    if (!same(p.worker, me.account)) return toast("err", L("Bu QR başka çalışan için", "QR issued for another worker"));
    setScanning(false);
    await run(L("Payının tamamı hesabına geçti!", "Full share released to your account!"), () =>
      claimPayment(signer, job.id, p.secret),
    );
  };

  const dist = pos ? Math.round(distanceM(pos.lat, pos.lng, venue.lat, venue.lng)) : null;

  if (me.released)
    return (
      <div className="callout ok small" style={{ marginTop: 12 }}>
        {L("Payının tamamı ödendi.", "Your full share has been paid.")}
      </div>
    );
  if (me.disputed)
    return (
      <div className="callout err small" style={{ marginTop: 12 }}>
        {L("Payın hakem kararını bekliyor.", "Your share is awaiting arbiter resolution.")}
      </div>
    );

  return (
    <div className="panel">
      {absent && (
        <div className="callout err small row" style={{ gap: 6 }}>
          <Bell size={15} /> {hhmm(absent.timestamp)} · {L("İhaleci Kod 2'de çalışmadığını bildirdi.", "Contractor reported you absent in Code 2.")}
        </div>
      )}

      {!me.arrived ? (
        <>
          <div className="panel-title">
            <KeyRound size={16} className="violet-ico" /> {L("Kod 1 · varış kanıtı (para ödemez)", "Code 1 · arrival proof (moves no money)")}
          </div>
          <div className="row" style={{ flexWrap: "nowrap" }}>
            <input
              className="code-input"
              style={{ flex: 1 }}
              placeholder="K7M2-QX9F-4B3T"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && typed && applyTyped()}
            />
            <AsyncButton className="btn" disabled={!typed} onClick={applyTyped}>
              {L("Onayla", "Confirm")}
            </AsyncButton>
          </div>
          {demoCodes && (
            <button className="btn ghost sm" onClick={() => setTyped(formatCode(demoCodes[idx * CODES + CODE_ARRIVAL]))}>
              {L("Demo: Kod 1'i yapıştır", "Demo: paste Code 1")}
            </button>
          )}
        </>
      ) : (
        <>
          <div className="panel-title">
            <ScanLine size={16} className="violet-ico" /> {L("Gün sonu QR · tam ödeme", "End-of-day QR · full payout")}{" "}
            <span className="tabular">{fromUnits(shareOf(job, me))} USDC</span>
          </div>
          {camSupport !== "ok" && <div className="callout warn small">{cameraMessage(camSupport)}</div>}
          <div className="row">
            <button className="btn" onClick={() => setScanning(true)}>
              <ScanLine size={16} /> {L("QR okut", "Scan QR")}
            </button>
            {demoCodes && (
              <AsyncButton
                className="btn secondary sm"
                onClick={() => applyQr(encodeQr({ jobId: job.id, worker: me.account, secret: demoCodes[idx * CODES + CODE_FINAL] }))}
              >
                {L("Demo: Gün sonu QR'ını okut", "Demo: use end-of-day QR")}
              </AsyncButton>
            )}
          </div>
        </>
      )}

      <div className="loc-strip">
        <div className="panel-title" style={{ fontSize: 13 }}>
          <MapPin size={14} className="violet-ico" /> {L("Konum kanıtı (yalnızca mesafe + hash)", "Location proof (distance + hash only)")}
        </div>
        <div className="row" style={{ gap: 6 }}>
          <button
            className="btn secondary sm"
            onClick={() =>
              navigator.geolocation.getCurrentPosition(
                (p) => setPos({ lat: p.coords.latitude, lng: p.coords.longitude }),
                (e) => toast("err", friendlyError(e)),
              )
            }
          >
            {L("Konumumu al", "Get location")}
          </button>
          <button className="btn ghost sm" onClick={() => setPos({ lat: venue.lat + 0.0003, lng: venue.lng + 0.0002 })}>
            {L("Demo: ~40 m", "Demo: ~40 m")}
          </button>
          <AsyncButton
            className="btn ghost sm"
            onClick={() =>
              run(L("Alandan çıkış bildirildi (650 m)", "Left-venue proof recorded (650 m)"), async () => {
                const { reading, hash } = await commitReading({ lat: venue.lat + 0.0058, lng: venue.lng, at: Date.now() });
                saveReading(job.id, me.account, reading);
                return submitLocation(signer, job.id, 650, hash);
              })
            }
          >
            {L("Demo: alandan çık", "Demo: leave venue")}
          </AsyncButton>
          {pos && dist !== null && (
            <AsyncButton
              className="btn sm"
              onClick={() =>
                run(L(`Konum kanıtı gönderildi (${dist} m)`, `Location proof sent (${dist} m)`), async () => {
                  const { reading, hash } = await commitReading({ lat: pos.lat, lng: pos.lng, at: Date.now() });
                  saveReading(job.id, me.account, reading);
                  return submitLocation(signer, job.id, dist, hash);
                })
              }
            >
              {L(`Gönder (${dist} m)`, `Submit (${dist} m)`)}
            </AsyncButton>
          )}
        </div>
      </div>

      {scanning && (
        <Modal title={L("Gün sonu QR'ını okut", "Scan end-of-day QR")} onClose={() => setScanning(false)}>
          <QrScanner onResult={applyQr} />
        </Modal>
      )}
    </div>
  );
}

function ArbiterPanel({ job, signer, run }: { job: Job; signer: Signer; run: ReturnType<typeof useRun> }) {
  const { nameOf } = useApp();
  const workers = job.stakeholders.filter((s) => !same(s.account, job.contractor));
  return (
    <div className="panel">
      <div className="panel-title">
        <Gavel size={16} className="violet-ico" /> {L("Hakem paneli", "Arbiter panel")}
      </div>
      {job.locations.length === 0 && <div className="small muted">{L("Konum kanıtı yok.", "No location proofs yet.")}</div>}
      {workers.map((s) => {
        const proofs = job.locations.filter((l) => same(l.worker, s.account));
        if (!proofs.length) return null;
        const last = proofs[proofs.length - 1];
        const inside = last.distanceM <= job.terms.radiusM;
        return (
          <div key={s.account} className="worker-ctrl-row">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <span className="small">
                <b>{nameOf(s.account)}</b> · {last.distanceM} m ({inside ? L("alan içi", "inside") : L("alan dışı", "outside")})
              </span>
              <span className="row" style={{ gap: 6 }}>
                {!s.arrived && (
                  <AsyncButton
                    className="btn sm"
                    onClick={() => run(L("Geldi olarak işaretlendi", "Marked arrived"), () => arbiterConfirmArrival(signer, job.id, s.account))}
                  >
                    {L("Geldi işaretle", "Mark arrived")}
                  </AsyncButton>
                )}
                {!s.released && !s.disputed && (
                  <AsyncButton
                    className="btn secondary sm"
                    onClick={() => run(L("Pay serbest bırakıldı", "Share released"), () => arbiterRelease(signer, job.id, s.account))}
                  >
                    {L("Payı serbest bırak", "Release share")}
                  </AsyncButton>
                )}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function DisputePanel({ job, signer, run }: { job: Job; signer: Signer; run: ReturnType<typeof useRun> }) {
  const { nameOf } = useApp();
  const [milestones, setMilestones] = useState<EscrowMilestone[] | null>(null);
  const load = useCallback(() => getEscrowMilestones(job.escrow).then(setMilestones).catch(() => setMilestones(null)), [job.escrow]);
  useEffect(() => {
    load();
  }, [load, job]);

  const open = (milestones ?? [])
    .map((m, index) => ({ m, index }))
    .filter(({ m }) => m.disputed && !m.resolved && !m.released);

  return (
    <div className="panel">
      <div className="panel-title">
        <Gavel size={16} className="violet-ico" /> {L("JobEscrow anlaşmazlıkları", "JobEscrow disputes")}
      </div>
      {!milestones && <div className="small muted">{L("Okunuyor…", "Loading…")}</div>}
      {milestones && open.length === 0 && <div className="small muted">{L("Açık dispute yok.", "No open disputes.")}</div>}
      {open.map(({ m, index }) => (
        <div key={index} className="row" style={{ justifyContent: "space-between" }}>
          <span className="small">
            <b>{nameOf(m.receiver)}</b> · {fromUnits(m.amount)} USDC
          </span>
          <AsyncButton
            className="btn sm"
            onClick={async () => {
              await run(L("Tutar işverene iade edildi", "Refunded to employer"), () => resolveDisputeToClient(signer, job, index));
              await load();
            }}
          >
            {L("İşverene iade et", "Refund to employer")}
          </AsyncButton>
        </div>
      ))}
    </div>
  );
}
