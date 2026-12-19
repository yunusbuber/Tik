import { Bell, Shield, X } from "lucide-react";
import { useMemo, useState } from "react";
import { isAddress, type Address } from "viem";
import { useApp } from "../app-context.tsx";
import { IS_DEPLOYED } from "../lib/config.ts";
import { createJob, friendlyError } from "../lib/contract.ts";
import { L, locale } from "../lib/i18n.ts";
import { allRoles, roleText } from "../lib/wallet.ts";
import { AsyncButton, useToast } from "./ui.tsx";

const SEGMENT_COLORS = ["#6E54FF", "#10B981", "#0EA5E9", "#F59E0B", "#EC4899", "#8B5CF6"];

interface Row {
  who: string;
  custom: string;
  percent: string;
}

const WORK_PRESETS = (): [string, number][] => [
  [L("2 dk (demo)", "2 min (demo)"), 2],
  [L("4 saat", "4 hours"), 240],
  [L("8 saat", "8 hours"), 480],
  [L("12 saat", "12 hours"), 720],
];

const DEADLINE_PRESETS = (): [string, number][] => [
  [L("3 dk (demo)", "3 min (demo)"), 3 * 60],
  [L("1 gün", "1 day"), 24 * 3600],
  [L("3 gün", "3 days"), 3 * 24 * 3600],
  [L("1 hafta", "1 week"), 7 * 24 * 3600],
];

function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function CreateJob() {
  const { signer, demo, wallet, nameOf, tryPerUsdc, bumpJobs, goTo } = useApp();
  const toast = useToast();

  const [clientWho, setClientWho] = useState("client");
  const [clientCustom, setClientCustom] = useState("");
  const [amount, setAmount] = useState("20");
  const [rows, setRows] = useState<Row[]>([
    { who: "w1", custom: "", percent: "30" },
    { who: "w2", custom: "", percent: "30" },
  ]);
  const [contractorPct, setContractorPct] = useState("40");
  const [deadline, setDeadline] = useState(() => toLocalInput(new Date(Date.now() + 24 * 3600 * 1000)));
  const [workStart, setWorkStart] = useState(() => toLocalInput(new Date()));
  const [workEnd, setWorkEnd] = useState(() => toLocalInput(new Date(Date.now() + 8 * 3600 * 1000)));
  const [arbiterWho, setArbiterWho] = useState("arbiter");
  const [arbiterCustom, setArbiterCustom] = useState("");
  const [venue, setVenue] = useState({ lat: "38.709600", lng: "35.524500", radius: "300" });

  const resolve = (who: string, custom: string) =>
    who === "custom" ? custom.trim() : who === "wallet" ? (wallet?.address ?? "") : (demo[who]?.address ?? "");

  const options = [
    ...allRoles().map((r) => ({ key: r.key, label: roleText(r).label })),
    ...(wallet ? [{ key: "wallet", label: L("Cüzdanım", "My wallet") }] : []),
    { key: "custom", label: L("Başka 0x adresi…", "Other 0x address…") },
  ];

  const stakeholders = useMemo(() => {
    if (!signer) return [];
    return [
      { address: signer.address, percent: Number(contractorPct), label: nameOf(signer.address) },
      ...rows.map((r) => {
        const address = resolve(r.who, r.custom);
        return {
          address,
          percent: Number(r.percent),
          label: address ? nameOf(address) : L("Çalışan", "Worker"),
        };
      }),
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signer, rows, contractorPct, demo, wallet, nameOf]);

  const totalPct = stakeholders.reduce((a, s) => a + (Number.isFinite(s.percent) ? s.percent : 0), 0);
  const clientAddr = resolve(clientWho, clientCustom);
  const arbiterAddr = resolve(arbiterWho, arbiterCustom);

  const problems: string[] = [];
  if (!IS_DEPLOYED)
    problems.push(
      L(
        "Kontrat adresi henüz yapılandırılmadı (deploy sonrası deployments.json güncellenir)",
        "Contract address not configured yet (run deploy script to populate deployments.json)",
      ),
    );
  if (!signer) problems.push(L("Önce bir hesap seç", "Pick an account first"));
  if (!isAddress(clientAddr)) problems.push(L("İşveren adresi geçersiz (0x…)", "Invalid employer EVM address (0x…)"));
  if (clientAddr && signer && clientAddr.toLowerCase() === signer.address.toLowerCase())
    problems.push(L("İşveren ile ihaleci aynı hesap olamaz", "Employer and contractor can't be the same account"));
  if (!(Number(amount) > 0)) problems.push(L("Tutar 0'dan büyük olmalı", "Amount must be greater than 0"));
  if (Math.abs(totalPct - 100) > 1e-9)
    problems.push(L(`Payların toplamı %100 olmalı (şu an %${totalPct})`, `Shares must total 100% (currently ${totalPct}%)`));
  if (stakeholders.some((s) => !(s.percent > 0)))
    problems.push(L("Her pay 0'dan büyük olmalı", "Every share must be greater than 0"));
  if (stakeholders.some((s) => !isAddress(s.address)))
    problems.push(L("Geçersiz çalışan adresi var (0x…)", "Invalid worker EVM address (0x…)"));
  if (new Set(stakeholders.map((s) => s.address.toLowerCase())).size !== stakeholders.length)
    problems.push(L("Aynı kişi iki kez eklenmiş", "Duplicate stakeholder address"));
  if (new Date(deadline).getTime() <= Date.now())
    problems.push(L("Son tarih gelecekte olmalı", "Deadline must be in the future"));
  const wsMs = new Date(workStart).getTime();
  const weMs = new Date(workEnd).getTime();
  if (!(weMs > wsMs)) problems.push(L("Çalışma bitişi başlangıçtan sonra olmalı", "Shift must end after it starts"));
  else if (weMs <= Date.now()) problems.push(L("Çalışma bitişi gelecekte olmalı", "Shift end must be in the future"));
  else if (weMs > new Date(deadline).getTime())
    problems.push(L("Çalışma bitişi son tarihi geçemez", "Shift cannot end after the deadline"));
  const wsSec = Math.floor(wsMs / 1000);
  const weSec = Math.floor(weMs / 1000);
  const kod2At = weMs > wsMs ? new Date((wsSec + Math.floor((weSec - wsSec) / 2)) * 1000) : null;
  if (!isAddress(arbiterAddr)) problems.push(L("Hakem adresi geçersiz (0x…)", "Invalid arbiter EVM address (0x…)"));
  else if (
    arbiterAddr.toLowerCase() === clientAddr.toLowerCase() ||
    (signer && arbiterAddr.toLowerCase() === signer.address.toLowerCase()) ||
    stakeholders.some((s) => s.address.toLowerCase() === arbiterAddr.toLowerCase())
  )
    problems.push(
      L(
        "Hakem; işveren, ihaleci ya da çalışanlardan biri olamaz",
        "Arbiter cannot be the employer, contractor, or a worker",
      ),
    );
  if (!Number.isFinite(Number(venue.lat)) || !Number.isFinite(Number(venue.lng)) || !(Number(venue.radius) > 0))
    problems.push(L("Etkinlik konumu geçersiz", "Invalid venue location"));

  const submit = async () => {
    if (!signer) return;
    try {
      const { jobId, tx } = await createJob(signer, {
        client: clientAddr as Address,
        arbiter: arbiterAddr as Address,
        totalUsdc: amount,
        shares: stakeholders.map((s) => ({
          account: s.address as Address,
          shareBps: Math.round(s.percent * 100),
        })),
        deadline: new Date(deadline),
        workStart: new Date(workStart),
        workEnd: new Date(workEnd),
        venue: { lat: Number(venue.lat), lng: Number(venue.lng), radiusM: Number(venue.radius) },
      });
      toast(
        "ok",
        L(`İş #${jobId} oluşturuldu · izole JobEscrow açıldı.`, `Job #${jobId} created · isolated JobEscrow deployed.`),
        { hash: tx.hash, latencyMs: tx.latencyMs, syncUsed: tx.syncUsed },
      );
      bumpJobs();
      goTo("jobs");
    } catch (e) {
      toast("err", friendlyError(e));
    }
  };

  return (
    <div className="grid-2">
      <section className="card stack">
        <div>
          <h2>{L("Yeni iş tanımla", "Define a new job")}</h2>
          <p className="muted small" style={{ margin: 0 }}>
            {L(
              "İhaleci olarak işi ve payları Monad'a yazarsın. Kontrat bu iş için ayrı bir JobEscrow açar. Tüm çalışanlar kendi cüzdanıyla payını onaylamadan işveren para kilitleyemez.",
              "As the contractor you write the job on Monad. The factory deploys an isolated JobEscrow for this job so parallel jobs never contend. The employer cannot deposit until every worker accepts their share.",
            )}
          </p>
        </div>

        <label className="field">
          {L("İhaleci (sen)", "Contractor (you)")}
          <input value={signer ? nameOf(signer.address) : ""} disabled />
        </label>

        <label className="field">
          {L("İşveren (ödemeyi yapan)", "Employer (who pays)")}
          <select value={clientWho} onChange={(e) => setClientWho(e.target.value)}>
            {options.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </select>
          {clientWho === "custom" && (
            <input className="mono" placeholder="0x…" value={clientCustom} onChange={(e) => setClientCustom(e.target.value)} />
          )}
        </label>

        <label className="field">
          {L("Toplam iş bedeli (USDC)", "Total job price (USDC)")}
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(",", "."))} />
          {Number(amount) > 0 && (
            <span className="small muted" style={{ fontWeight: 400 }}>
              ≈ ₺{(Number(amount) * tryPerUsdc).toLocaleString(locale(), { maximumFractionDigits: 0 })} ({L("gösterge kur", "indicative rate")})
            </span>
          )}
        </label>

        <label className="field">
          {L("Son tarih", "Deadline")}
          <input type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          <span className="row" style={{ gap: 6 }}>
            {DEADLINE_PRESETS().map(([l, s]) => (
              <button
                key={l}
                type="button"
                className="pill-preset"
                onClick={() => setDeadline(toLocalInput(new Date(Date.now() + s * 1000)))}
              >
                {l}
              </button>
            ))}
          </span>
        </label>

        <div className="field">
          {L("Çalışma saatleri", "Working hours")}
          <span className="row" style={{ gap: 6, fontWeight: 400 }}>
            <input type="datetime-local" value={workStart} onChange={(e) => setWorkStart(e.target.value)} />
            <span className="muted">→</span>
            <input type="datetime-local" value={workEnd} onChange={(e) => setWorkEnd(e.target.value)} />
          </span>
          <span className="row" style={{ gap: 6 }}>
            {WORK_PRESETS().map(([l, mins]) => (
              <button
                key={l}
                type="button"
                className="pill-preset"
                onClick={() => {
                  const now = Date.now();
                  setWorkStart(toLocalInput(new Date(now)));
                  setWorkEnd(toLocalInput(new Date(now + mins * 60_000)));
                }}
              >
                {l}
              </button>
            ))}
          </span>
          {kod2At && (
            <span className="small muted row" style={{ fontWeight: 400, gap: 6, flexWrap: "nowrap", alignItems: "flex-start" }}>
              <Bell size={14} style={{ flex: "none", marginTop: 2 }} className="violet-ico" />
              <span>
                {L(
                  `Kod 2 yoklaması ${kod2At.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })} itibarıyla 15 dk açılır (zincirde zorunlu).`,
                  `Code 2 roll call opens at ${kod2At.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })} for 15 min (enforced on-chain).`,
                )}
              </span>
            </span>
          )}
        </div>

        <div className="field">
          {L("Etkinlik konumu", "Venue location")}
          <span className="row" style={{ gap: 6, fontWeight: 400 }}>
            <input style={{ width: 118 }} value={venue.lat} onChange={(e) => setVenue({ ...venue, lat: e.target.value })} />
            <input style={{ width: 118 }} value={venue.lng} onChange={(e) => setVenue({ ...venue, lng: e.target.value })} />
            <input style={{ width: 76 }} value={venue.radius} onChange={(e) => setVenue({ ...venue, radius: e.target.value })} />
            <span className="muted">m</span>
          </span>
          <span className="row" style={{ gap: 6 }}>
            <button
              type="button"
              className="pill-preset"
              onClick={() => setVenue({ lat: "38.709600", lng: "35.524500", radius: "300" })}
            >
              Erciyes Teknopark, Kayseri
            </button>
            <button
              type="button"
              className="pill-preset"
              onClick={() => setVenue({ lat: "41.033900", lng: "28.977200", radius: "300" })}
            >
              Grand Pera, Beyoğlu
            </button>
            <button
              type="button"
              className="pill-preset"
              onClick={() =>
                navigator.geolocation.getCurrentPosition(
                  (p) => setVenue({ ...venue, lat: p.coords.latitude.toFixed(6), lng: p.coords.longitude.toFixed(6) }),
                  () => toast("err", L("Konum izni verilmedi", "Location permission denied")),
                )
              }
            >
              {L("Konumum", "My location")}
            </button>
          </span>
        </div>

        <label className="field">
          {L("Hakem (anlaşmazlık çözümü)", "Arbiter (dispute resolver)")}
          <select value={arbiterWho} onChange={(e) => setArbiterWho(e.target.value)}>
            {options.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </select>
          {arbiterWho === "custom" && (
            <input className="mono" placeholder="0x…" value={arbiterCustom} onChange={(e) => setArbiterCustom(e.target.value)} />
          )}
        </label>
      </section>

      <section className="card stack">
        <div>
          <h2>{L("Paylar", "Shares")}</h2>
          <p className="muted small" style={{ margin: 0 }}>
            {L(
              "Toplam %100 olmalı. Protokol ücreti %0. Yuvarlama artığı ihaleciye gider.",
              "Must total 100%. 0% protocol fee. Rounding remainder goes to the contractor.",
            )}
          </p>
        </div>

        {/* Live proportional split bar */}
        <div className="share-bar-wrap">
          <div className="share-bar live">
            {stakeholders.map((s, idx) => {
              const p = Number.isFinite(s.percent) && s.percent > 0 ? s.percent : 0;
              return (
                <div
                  key={idx}
                  className="share-seg"
                  style={{
                    width: `${totalPct > 0 ? (p / Math.max(totalPct, 100)) * 100 : 0}%`,
                    background: SEGMENT_COLORS[idx % SEGMENT_COLORS.length],
                  }}
                  title={`${s.label}: ${p}%`}
                />
              );
            })}
          </div>
          <div className="share-legend">
            {stakeholders.map((s, idx) => (
              <span key={idx} className="legend-item">
                <i style={{ background: SEGMENT_COLORS[idx % SEGMENT_COLORS.length] }} />
                {s.label} <b className="tabular">{Number.isFinite(s.percent) ? s.percent : 0}%</b>
              </span>
            ))}
          </div>
        </div>

        <div className="stake-list">
          <div className="stake me">
            <div className="stake-id">
              <span className="stake-dot" style={{ background: SEGMENT_COLORS[0] }} />
              <div style={{ fontWeight: 600 }}>
                {signer ? nameOf(signer.address) : "—"} <span className="role-mini">{L("ihaleci", "contractor")}</span>
              </div>
            </div>
            <div className="row" style={{ gap: 4 }}>
              %
              <input
                style={{ width: 68 }}
                inputMode="decimal"
                value={contractorPct}
                onChange={(e) => setContractorPct(e.target.value.replace(",", "."))}
              />
            </div>
            <div className="small muted tabular">
              {((Number(amount) * Number(contractorPct)) / 100 || 0).toFixed(2)} USDC
            </div>
          </div>

          {rows.map((r, i) => (
            <div className="stake" key={i}>
              <div className="stake-id">
                <span className="stake-dot" style={{ background: SEGMENT_COLORS[(i + 1) % SEGMENT_COLORS.length] }} />
                <div className="stack" style={{ gap: 6, flex: 1 }}>
                  <select
                    value={r.who}
                    onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, who: e.target.value } : x)))}
                  >
                    {options.map((o) => (
                      <option key={o.key} value={o.key}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  {r.who === "custom" && (
                    <input
                      className="mono"
                      placeholder="0x…"
                      value={r.custom}
                      onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, custom: e.target.value } : x)))}
                    />
                  )}
                </div>
              </div>
              <div className="row" style={{ gap: 4 }}>
                %
                <input
                  style={{ width: 68 }}
                  inputMode="decimal"
                  value={r.percent}
                  onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, percent: e.target.value.replace(",", ".") } : x)))}
                />
              </div>
              <div className="row" style={{ gap: 4 }}>
                <span className="small muted tabular">{((Number(amount) * Number(r.percent)) / 100 || 0).toFixed(2)} USDC</span>
                <button className="btn ghost sm icon" onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                  <X size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="row">
          <button
            type="button"
            className="btn secondary sm"
            onClick={() => setRows([...rows, { who: "custom", custom: "", percent: "0" }])}
          >
            + {L("Çalışan ekle", "Add worker")}
          </button>
          <div className="spacer" />
          <span className={`badge tabular ${Math.abs(totalPct - 100) < 1e-9 ? "ok" : "warn"}`}>
            {L(`Toplam %${totalPct}`, `Total ${totalPct}%`)}
          </span>
        </div>

        <div className="summary-box">
          <div className="summary-row">
            <span>{L("Toplam escrow", "Total escrow")}</span>
            <b className="tabular">{Number(amount || 0).toFixed(2)} USDC</b>
          </div>
          <div className="summary-row">
            <span>{L("Yaklaşık değer", "Estimated value")}</span>
            <b className="tabular">
              ≈ ₺{(Number(amount || 0) * tryPerUsdc).toLocaleString(locale(), { maximumFractionDigits: 0 })}
            </b>
          </div>
          <div className="summary-row">
            <span className="row" style={{ gap: 5 }}>
              <Shield size={13} className="violet-ico" /> {L("Protokol ücreti", "Protocol fee")}
            </span>
            <b style={{ color: "var(--ok)" }}>0%</b>
          </div>
        </div>

        {problems.length > 0 && (
          <div className="callout warn small">
            {problems.map((p) => (
              <div key={p}>• {p}</div>
            ))}
          </div>
        )}

        <AsyncButton className="btn btn-lg" disabled={problems.length > 0} onClick={submit}>
          {L("İşi zincire yaz · JobEscrow aç", "Write job on-chain · deploy JobEscrow")}
        </AsyncButton>
      </section>
    </div>
  );
}
