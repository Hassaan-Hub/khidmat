"use client";
import { useState, useEffect } from "react";
import {
  Sun,
  Moon,
  HandHeart,
  Utensils,
  HeartPulse,
  Bike,
  MapPin,
  Truck,
  Sparkles,
  ChartNoAxesCombined,
  ArrowUpRight,
  ArrowRight,
} from "lucide-react";
import { Notices, MemberList, Pin, type Member, type Notice } from "./Tools";
import { useLanguage, urduWords } from "./language";
import { Reports, Activity, ItemTools, type Issue } from "./Activity";
import { foodTypes, needs, restrictions } from "../lib/boardFood";
import AreaMap from "./AreaMap";
import { centres, distance } from "../lib/boardAreas";
import Account, { apiFetch } from "./Account";

const services = [
  "Donate food",
  "Request food",
  "Medical help",
  "Volunteer",
  "Nearby pickups",
  "Track delivery",
  "Smart match",
  "Community impact",
];
const icons = [
  Utensils,
  HandHeart,
  HeartPulse,
  Bike,
  MapPin,
  Truck,
  Sparkles,
  ChartNoAxesCombined,
];
const actions: Record<string, Record<string, string>> = {
  Volunteer: {
    Available: "claim",
    Claimed: "pickup",
    "Picked up": "drive",
    "In transit": "deliver",
  },
  Receiver: { Pending: "cancel", Delivered: "confirm" },
  Donor: { Available: "cancel" },
  Admin: { Pending: "approve", Approved: "complete" },
};
const labels: Record<string, string> = {
  claim: "Match & claim",
  pickup: "Confirm pickup",
  drive: "Start delivery",
  deliver: "Mark delivered",
  confirm: "Confirm receipt",
  cancel: "Cancel",
  approve: "Approve",
  complete: "Complete",
};
type Row = {
  medicalType?: string;
  donorType?: string;
  packaging?: string;
  notes?: string;
  urgency?: string;
  urgent?: boolean;
  category?: string;
  allergens?: string[];
  specified?: boolean;
  timeline?: { state: string; at: string }[];
  km?: number;
  precise?: boolean;
  updatedAt: string;
  method?: string;
  id: string;
  title: string;
  kind: string;
  count: number;
  area: string;
  start: string;
  end: string;
  state: string;
  contact?: string;
  destination?: string;
  photo?: string;
  hasAttachment?: boolean;
};

function Board() {
  const [waiting, setWaiting] = useState(false);
  const [volunteers, setVolunteers] = useState<
    { _id: string; name: string; email: string; verifiedVolunteer?: boolean }[]
  >([]);
  const { t, roman } = useLanguage();
  const word = (key: string) => (roman ? (urduWords[key] ?? key) : key);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [role, setRole] = useState("");
  const [preview, setPreview] = useState<{ id: string; photo: string }>();
  async function attachment(id: string) {
    if (preview?.id === id) {
      setPreview(undefined);
      return;
    }
    setError("");
    try {
      const response = await apiFetch("/api/khidmat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "attachment", id }),
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error);
      setPreview({ id, photo: data.image });
    } catch {
      setError("Private document unavailable. Refresh and retry.");
    }
  }
  const [totals, setTotals] = useState<{
    records: number;
    trips: number;
    portions: number;
  }>();
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [district, setDistrict] = useState("");
  const [stage, setStage] = useState("");
  const [showMap, setShowMap] = useState(false);
  const [position, setPosition] = useState<number[] | null>(null);
  const visible = rows.filter(
    (r) =>
      (!searchTerm ||
        (r.title + " " + r.area + " " + r.kind)
          .toLowerCase()
          .includes(searchTerm.toLowerCase().trim())) &&
      (!district || r.area === district) &&
      (!stage || r.state === stage),
  );
  if (position)
    visible.sort(
      (a, b) =>
        distance(position, centres[a.area]) -
        distance(position, centres[b.area]),
    );
  const [match, setMatch] = useState<{
    choice: string;
    id: string;
    method: string;
    km: number;
    servings: number;
    available: number;
    until: string;
    precise: boolean;
  }>();
  const [analytics, setAnalytics] = useState<{
    deliveries: { _id: string; meals: number; trips: number }[];
    services: { _id: string; total: number }[];
  }>();
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!role) return;
    const service = new URLSearchParams(location.search).get("service");
    if (!service) return;
    if (role === "Donor" && service === "0") setMode("Donation");
    if (role === "Receiver" && service === "1") setMode("Food");
    if (role === "Receiver" && service === "2") setMode("Medical");
    if (role === "Volunteer" && service === "4") setShowMap(true);
    window.history.replaceState(null, "", "/?login=1");
  }, [role]);
  async function run(body?: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      const response = await apiFetch(
        "/api/khidmat",
        body
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                ...body,
                point:
                  typeof body.point === "string"
                    ? JSON.parse(body.point)
                    : undefined,
              }),
            }
          : {},
      );
      const result = await response.json();
      if (!response.ok) {
        setMatch(undefined);
        throw Error(result.error);
      }
      if (result.suggestion) {
        setMatch({ ...result.suggestion, id: body?.id });
        return;
      }
      setMatch(undefined);
      if (result.ok) {
        await run();
        return;
      }
      setWaiting(!!result.waiting);
      setVolunteers(result.volunteers || []);
      setRole(result.role);
      setHistory(result.history ?? []);
      setMembers(result.accounts ?? []);
      setIssues(result.issues ?? []);
      setPreview(undefined);
      setAnalytics(result.analytics);
      setTotals(result.totals);
      setRows(result.rows);
      setMode("");
      setLoaded(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please retry.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void run();
  }, []);
  const [history, setHistory] = useState<Notice[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  useEffect(() => {
    if (!role || busy || mode) return;
    let closed = false;
    const refresh = async () => {
      if (document.hidden || closed) return;
      try {
        const response = await apiFetch("/api/khidmat");
        if (closed) return;
        if (!response.ok) {
          if ([401, 403].includes(response.status)) {
            setRows([]);
            setHistory([]);
            setVolunteers([]);
            setMembers([]);
            setIssues([]);
            setError("Session unavailable. Sign in again.");
          }
          return;
        }
        const data = await response.json();
        if (closed) return;
        setHistory(data.history ?? []);
        setMembers(data.accounts ?? []);
        setIssues(data.issues ?? []);
        setAnalytics(data.analytics);
        setTotals(data.totals);
        setRows(data.rows);
        setWaiting(!!data.waiting);
        setVolunteers(data.volunteers || []);
      } catch {
        if (!closed) setError("Updates paused. Refresh to reconnect.");
      }
    };
    const timer = setInterval(refresh, 20000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      closed = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [role, busy, mode, rows]);
  async function submit(form: HTMLFormElement) {
    const data = new FormData(form);
    const file = data.get("photo");
    const allergens = data.getAll("allergens");
    data.delete("allergens");
    data.delete("photo");
    for (const field of ["start", "end"]) {
      const value = data.get(field);
      if (value)
        data.set(field, new Date(String(value) + "+05:00").toISOString());
    }
    if (file instanceof File && file.size) {
      if (file.size > 2000000) {
        setError("Choose an image under 2 MB.");
        return;
      }
      const reader = new FileReader();
      reader.onload = () =>
        void run({
          ...Object.fromEntries(data),
          allergens,
          photo: reader.result,
          kind: mode,
          action: "create",
        });
      try {
        const image = await createImageBitmap(file);
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, 1100 / Math.max(image.width, image.height));
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas
          .getContext("2d")!
          .drawImage(image, 0, 0, canvas.width, canvas.height);
        image.close();
        canvas.toBlob(
          (blob) => {
            if (blob) reader.readAsDataURL(blob);
            else setError("Try another image.");
          },
          "image/jpeg",
          0.8,
        );
      } catch {
        setError("Choose a valid image.");
      }
    } else
      await run({
        ...Object.fromEntries(data),
        allergens,
        kind: mode,
        action: "create",
      });
  }
  return (
    <main className="kh board">
      {error && <p role="alert">{error}</p>}
      {!loaded ? (
        <button onClick={() => run()}>{busy ? "Loading…" : "Retry"}</button>
      ) : !role ? (
        <>
          <h1>
            {t(
              "How will you use Khidmat?",
              "Aap Khidmat kaise istemal karenge?",
            )}
          </h1>
          <p>Choose your role carefully. It is saved permanently.</p>
          {["Donor", "Volunteer", "Receiver"].map((r, i) => (
            <button
              className="choice"
              disabled={busy}
              key={r}
              onClick={() => run({ action: "role", role: r })}
            >
              {word(r)} ·{" "}
              {
                [
                  t("Share food", "Khana baantein"),
                  t("Collect and deliver meals", "Khana ghar tak pohanchayein"),
                  t("Request private assistance", "Raazdaari se madad lein"),
                ][i]
              }
            </button>
          ))}
        </>
      ) : (
        <>
          <section>
            <h1>{word(role)} dashboard</h1>
            <button onClick={() => run()} disabled={busy}>
              {t("Refresh", "Dobara dekhein")}
            </button>
          </section>
          {totals && (
            <div className="summary-grid">
              {[
                [t("Records", "Record"), totals.records],
                [
                  t("Confirmed deliveries", "Tasdeeq shuda deliveries"),
                  totals.trips,
                ],
                [t("Servings shared", "Khanay ke hissay"), totals.portions],
              ].map(([name, num]) => (
                <div key={name}>
                  <b>{num}</b>
                  <span>{name}</span>
                </div>
              ))}
            </div>
          )}
          <p hidden>
            {rows.length} records ·{" "}
            {rows
              .filter((r) => r.state === "Confirmed" && r.kind === "Donation")
              .reduce((n, r) => n + r.count, 0)}{" "}
            servings confirmed
          </p>
          {role === "Admin" && <Reports issues={issues} run={run} />}{" "}
          {role === "Admin" && analytics && (
            <details className="updates">
              <summary>{t("Platform totals", "Platform ke adaad")}</summary>
              <p>
                {analytics.services
                  .map((s) => word(s._id) + " · " + s.total)
                  .join(" / ")}
              </p>
              <h3>
                {t(
                  "Completed deliveries by month",
                  "Mahana mukammal deliveries",
                )}
              </h3>
              {analytics.deliveries.map((d) => (
                <p key={d._id}>
                  {d._id} · {d.trips} {t("trips", "safar")} · {d.meals}{" "}
                  {t("servings", "hissay")}
                </p>
              ))}
              {!analytics.deliveries.length && (
                <p>
                  {t(
                    "Awaiting the first confirmed delivery.",
                    "Pehli delivery ka intezaar hai.",
                  )}
                </p>
              )}
            </details>
          )}
          {!!rows.length && <Activity rows={rows} />}
          {!waiting && <Notices history={history} run={run} />}
          {role === "Admin" && (
            <MemberList members={members} run={run} busy={busy} />
          )}
          {waiting && (
            <article>
              <h2>{t("Verification pending", "Tasdeeq ka intezaar")}</h2>
              <p>
                Once an administrator approves your account, refresh this page
                to see available pickups.
              </p>
            </article>
          )}
          {role === "Admin" && (
            <article>
              <h2>{t("Volunteer verification", "Razakaron ki tasdeeq")}</h2>
              {volunteers.length === 0 && <p>No volunteer applications yet.</p>}
              {volunteers.map((v) => (
                <section key={v._id}>
                  <p>
                    {v.name} · {v.email}
                  </p>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() =>
                      run({
                        action: v.verifiedVolunteer ? "revoke" : "verify",
                        id: v._id,
                      })
                    }
                  >
                    {v.verifiedVolunteer ? "Revoke access" : "Verify volunteer"}
                  </button>
                </section>
              ))}
            </article>
          )}
          {role === "Volunteer" && !waiting && (
            <p>
              Claim a pickup to match a compatible request in the nearby area.
              Check dietary needs before pickup.
            </p>
          )}
          {(role === "Donor"
            ? ["Donation"]
            : role === "Receiver"
              ? ["Food", "Medical"]
              : []
          ).map((m) => (
            <button key={m} className="primary" onClick={() => setMode(m)}>
              {m === "Donation"
                ? t("Donate food", "Khana dein")
                : t("Request " + m.toLowerCase(), word(m) + " maangein")}
            </button>
          ))}
          {mode && (
            <form
              key={mode}
              className="panel"
              onSubmit={(e) => {
                e.preventDefault();
                void submit(e.currentTarget);
              }}
            >
              <section>
                <h2>
                  {word(mode)} {t("details", "ki tafseel")}
                </h2>
                <button type="button" onClick={() => setMode("")}>
                  Close
                </button>
              </section>
              <label>
                {mode === "Donation"
                  ? t(
                      "Food, packaging and allergens",
                      "Khana, packing aur allergy ki tafseel",
                    )
                  : t("Private request details", "Madad ki private tafseel")}
                <input name="title" required maxLength={300} />
              </label>
              {mode === "Donation" ? (
                <>
                  <label>
                    {t("Donor type", "Khana dene wale ki qisam")}
                    <select name="donorType">
                      {[
                        "Individual",
                        "Restaurant",
                        "Wedding hall",
                        "Bakery",
                        "Shop",
                        "Caterer",
                        "Community kitchen",
                      ].map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t("Packaging", "Packing")}
                    <select name="packaging">
                      <option>Sealed boxes</option>
                      <option>Covered trays</option>
                      <option>Original packets</option>
                      <option>Other</option>
                    </select>
                  </label>
                  <label>
                    {t(
                      "Private pickup instructions",
                      "Pickup ki niji hidayaat",
                    )}
                    <input name="notes" maxLength={300} />
                  </label>
                </>
              ) : (
                <label>
                  {t("Urgency", "Kitni jaldi chahiye?")}
                  <select name="urgency">
                    <option value="Normal">{t("Normal", "Aam")}</option>
                    <option value="Urgent">{t("Urgent", "Fori")}</option>
                  </select>
                </label>
              )}

              {mode === "Donation" && (
                <>
                  <label>
                    Food photo · Share only food, without people or private
                    information
                    <input
                      name="photo"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                    />
                  </label>
                  <label>
                    {t(
                      "Pickup from (Karachi time)",
                      "Khana lene ka waqt (Karachi)",
                    )}
                    <input type="datetime-local" name="start" required />
                  </label>
                </>
              )}
              {mode === "Medical" && (
                <label>
                  {t("Support type", "Madad ki qisam")}
                  <select name="medicalType">
                    {[
                      "General support",
                      "Medication",
                      "Hospital visit",
                      "Cost assistance",
                      "Equipment",
                    ].map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </label>
              )}
              {mode === "Medical" && (
                <label>
                  Optional private supporting photo (under 2 MB). Hide ID
                  numbers. Only you and the reviewing admin can open it for 7
                  days.
                  <input
                    type="file"
                    name="photo"
                    accept="image/jpeg,image/png,image/webp"
                  />
                </label>
              )}
              {mode !== "Medical" && (
                <>
                  <label>
                    {t("Category", "Qisam")}
                    <select name="category">
                      {(mode === "Donation" ? foodTypes : needs).map((cat) => (
                        <option key={cat}>{cat}</option>
                      ))}
                    </select>
                  </label>
                  <fieldset>
                    <legend>
                      {mode === "Donation"
                        ? t("Contains", "Is mein shamil hai")
                        : t(
                            "Avoid these allergens",
                            "In cheezon se allergy hai",
                          )}
                    </legend>
                    <div className="food-tags">
                      {restrictions.map((a) => (
                        <label key={a}>
                          <input type="checkbox" name="allergens" value={a} />
                          {a}
                        </label>
                      ))}
                    </div>
                    {mode === "Donation" && (
                      <label className="review-check">
                        <input type="checkbox" name="specified" value="yes" />
                        {t(
                          "I checked the ingredients and selected all known allergens.",
                          "Maine tamam maloom allergy ki cheezein chun li hain.",
                        )}
                      </label>
                    )}
                  </fieldset>
                </>
              )}
              {mode !== "Medical" ? (
                <label>
                  Servings
                  <input
                    name="count"
                    type="number"
                    min="1"
                    max="10000"
                    required
                  />
                </label>
              ) : (
                <input type="hidden" name="count" value="1" />
              )}
              <label>
                {t("Needed or available until", "Aakhri waqt")}
                <input
                  type="datetime-local"
                  name="end"
                  aria-label="Deadline in Karachi time"
                  required
                />
              </label>
              <label>
                {t("Karachi area", "Karachi ka ilaqa")}
                <select name="area">
                  {[
                    "Gulshan-e-Iqbal",
                    "DHA",
                    "Clifton",
                    "Saddar",
                    "Malir",
                    "Korangi",
                    "North Nazimabad",
                    "Gulistan-e-Johar",
                    "Nazimabad",
                    "Landhi",
                    "North Karachi",
                    "PECHS",
                    "Bahadurabad",
                    "Scheme 33",
                    "Orangi Town",
                  ].map((area) => (
                    <option key={area}>{area}</option>
                  ))}
                </select>
              </label>
              <label>
                {t("Private address", "Niji pata")}
                <input name="address" required />
              </label>
              <label>
                {t("Contact number", "Phone number")}
                <input type="tel" name="phone" required />
              </label>
              <Pin />
              <button disabled={busy} className="primary">
                {t("Submit " + mode.toLowerCase(), "Jama karein")}
              </button>
            </form>
          )}
          <div className="view-tools">
            <label>
              {t("Search", "Talaash")}
              <input
                type="search"
                placeholder={t("Food or area", "Khana ya ilaqa")}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </label>
            <label>
              {t("Area", "Ilaqa")}
              <select
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
              >
                <option value="">{t("All areas", "Tamam ilaqay")}</option>
                {Array.from(new Set(rows.map((r) => r.area))).map((area) => (
                  <option key={area}>{area}</option>
                ))}
              </select>
            </label>
            <label>
              {t("Status", "Haalat")}
              <select value={stage} onChange={(e) => setStage(e.target.value)}>
                <option value="">{t("All statuses", "Tamam halat")}</option>
                {Array.from(new Set(rows.map((r) => r.state))).map((state) => (
                  <option key={state}>{state}</option>
                ))}
              </select>
            </label>
            <button onClick={() => setShowMap(!showMap)}>
              {showMap
                ? t("Hide map", "Naqsha band karein")
                : t("Area map", "Ilaqay ka naqsha")}
            </button>
            {role === "Volunteer" && (
              <button
                onClick={() =>
                  navigator.geolocation?.getCurrentPosition(
                    (p) => setPosition([p.coords.latitude, p.coords.longitude]),
                    () =>
                      setError(
                        "Location unavailable. Select your area instead.",
                      ),
                  )
                }
              >
                {t("Nearest first", "Qareebi pehle")}
              </button>
            )}
            <button
              onClick={() => {
                setSearchTerm("");
                setDistrict("");
                setStage("");
                setPosition(null);
              }}
            >
              Clear
            </button>
          </div>
          {showMap && (
            <>
              <p>Approximate area centres only. Select a marker to filter.</p>
              <AreaMap areas={rows.map((r) => r.area)} select={setDistrict} />
            </>
          )}
          <details className="updates">
            <summary>Recent updates · {rows.length}</summary>
            {[...rows]
              .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
              .slice(0, 6)
              .map((r) => (
                <p key={r.id}>
                  {word(r.kind)} · {word(r.state)} ·{" "}
                  {new Date(r.updatedAt).toLocaleString("en-PK", {
                    timeZone: "Asia/Karachi",
                  })}
                </p>
              ))}
          </details>
          {!visible.length && rows.length > 0 && (
            <p>
              {t(
                "No records match these filters.",
                "In filters mein koi record nahi mila.",
              )}
            </p>
          )}
          <div className="records">
            {visible.map((r) => {
              const action =
                role === "Admin" && r.kind !== "Medical"
                  ? null
                  : actions[role]?.[r.state];
              return (
                <article key={r.id}>
                  {r.hasAttachment && (
                    <button onClick={() => attachment(r.id)}>
                      {preview?.id === r.id
                        ? "Hide attachment"
                        : "Open private attachment"}
                    </button>
                  )}
                  {r.hasAttachment && preview?.id === r.id && (
                    <img
                      src={preview.photo}
                      alt="Private medical document"
                      style={{ height: "auto", objectFit: "contain" }}
                    />
                  )}
                  {r.photo && <img src={r.photo} alt="Donated food" />}
                  <section>
                    <b>{word(r.kind)}</b>
                    <span>{word(r.state)}</span>
                  </section>
                  <h2>{r.title}</h2>
                  {r.donorType && (
                    <p>
                      {r.donorType} · {r.packaging}
                    </p>
                  )}
                  {r.notes && (
                    <p>
                      {t("Pickup note", "Pickup ki hidaayat")} · {r.notes}
                    </p>
                  )}
                  {(r.urgent || r.urgency === "Urgent") && (
                    <b>{t("Urgent request", "Fori madad")}</b>
                  )}
                  {r.medicalType && <p>{r.medicalType}</p>}
                  {r.category && <p>{r.category}</p>}
                  {r.kind === "Donation" && !r.specified && (
                    <p>
                      {t(
                        "Allergens unknown. Check before pickup.",
                        "Allergy ki tafseel pickup se pehle poochein.",
                      )}
                    </p>
                  )}
                  {!!r.allergens?.length && (
                    <p>
                      {r.kind === "Donation"
                        ? t("Contains", "Shamil hai")
                        : t("Avoid", "Parhez")}
                      : {r.allergens.join(", ")}
                    </p>
                  )}
                  {action === "claim" && (
                    <>
                      <button
                        disabled={busy}
                        onClick={() => run({ action: "preview", id: r.id })}
                      >
                        {t("Preview match", "Jor dekhein")}
                      </button>
                      {match?.id === r.id && (
                        <div className="suggestion" role="status">
                          <b>{match.method}</b>
                          <p>
                            {match.servings} / {match.available}{" "}
                            {t("servings requested", "hisson ki darkhwast")} ·{" "}
                            {match.km} km {match.precise ? "GPS" : "approx."}
                          </p>
                          <p>
                            {t(
                              "Compatible serving count and pickup time. Availability is rechecked at claim.",
                              "Waqt aur miqdaar munasib hain. Claim par dobara check hoga.",
                            )}
                          </p>
                          <small>
                            {t("Needed by", "Aakhri waqt")}{" "}
                            {new Date(match.until).toLocaleString("en-PK", {
                              timeZone: "Asia/Karachi",
                            })}
                          </small>
                        </div>
                      )}
                    </>
                  )}
                  <p>
                    {r.area}{" "}
                    {position &&
                      " · " +
                        distance(position, centres[r.area]).toFixed(1) +
                        " km to area centre"}{" "}
                    {r.km !== undefined &&
                      " · " + r.km + " km estimated distance"}{" "}
                    {r.kind !== "Medical" && " · " + r.count + " servings"}
                  </p>
                  {r.kind === "Donation" && (
                    <p>
                      {t(
                        "Pickup from (Karachi time)",
                        "Khana lene ka waqt (Karachi)",
                      )}{" "}
                      {new Date(r.start).toLocaleString("en-PK", {
                        timeZone: "Asia/Karachi",
                      })}
                    </p>
                  )}
                  <p>
                    {t("Until", "Aakhri waqt")}{" "}
                    {new Date(r.end).toLocaleString("en-PK", {
                      timeZone: "Asia/Karachi",
                    })}
                  </p>
                  {r.method && (
                    <p>
                      Matched by {r.method} · Nearby area and compatible
                      servings
                    </p>
                  )}
                  {role === "Volunteer" && r.state === "Claimed" && (
                    <button
                      disabled={busy}
                      onClick={() => run({ action: "release", id: r.id })}
                    >
                      Release pickup
                    </button>
                  )}
                  <ItemTools item={r} run={run} busy={busy} role={role} />
                  {r.contact && <p>{r.contact}</p>}
                  {r.destination && <p>Deliver to {r.destination}</p>}
                  {action && (
                    <button
                      disabled={
                        busy ||
                        (action === "pickup" &&
                          Date.parse(r.start) > Date.now())
                      }
                      className="primary"
                      onClick={() =>
                        run({
                          action,
                          id: r.id,
                          ...(action === "claim" && match?.id === r.id
                            ? { choice: match.choice }
                            : {}),
                        })
                      }
                    >
                      {action === "claim" && match?.id === r.id
                        ? t("Confirm this match", "Is jor ki tasdeeq karein")
                        : word(labels[action])}
                    </button>
                  )}
                  {role === "Admin" &&
                    r.kind === "Medical" &&
                    r.state === "Pending" && (
                      <button
                        onClick={() => run({ action: "reject", id: r.id })}
                      >
                        Reject
                      </button>
                    )}
                </article>
              );
            })}
          </div>
          {!waiting && !visible.length && (
            <p>{t("No activity yet.", "Abhi koi record nahi hai.")}</p>
          )}
        </>
      )}
    </main>
  );
}

export default function Home() {
  const [urdu, setUrdu] = useState(false);
  const [night, setNight] = useState(false);
  const [impact, setImpact] = useState<{
    families: number;
    deliveries: number;
    servings: number;
  }>();
  useEffect(() => {
    setUrdu(localStorage.getItem("language") === "ur");
    setNight(
      localStorage.getItem("theme") === "dark" ||
        (!localStorage.getItem("theme") &&
          matchMedia("(prefers-color-scheme:dark)").matches),
    );
    if (!(
      new URLSearchParams(location.search).get("login") === "1" ||
      location.pathname !== "/" ||
      location.pathname !== "/"
    ))
      void fetch("/api/impact")
        .then((r) => (r.ok ? r.json() : null))
        .then(setImpact)
        .catch(() => setImpact(undefined));
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("night", night);
  }, [night]);
  const [login, setLogin] = useState<boolean | null>(null);
  useEffect(
    () =>
      setLogin(
        location.search.includes("login=1") || location.pathname !== "/",
      ),
    [],
  );
  if (login === null)
    return (
      <main aria-busy="true" className="start-view">
        Khidmat
      </main>
    );
  if (login)
    return (
      <Account>
        <Board />
      </Account>
    );
  return (
    <div className="kh">
      <header>
        <div className="bar">
          <strong>
            <HandHeart size={34} />
            Khidmat
          </strong>
          <nav>
            <a href="#services">{urdu ? "Sahuliyat" : "Services"}</a>
            <a href="#how">{urdu ? "Kaise kaam karta hai" : "How it works"}</a>
            <a href="#faq">FAQs</a>
          </nav>
          <button
            onClick={() => {
              localStorage.setItem("language", urdu ? "en" : "ur");
              setUrdu(!urdu);
            }}
          >
            {urdu ? "English" : "Roman Urdu"}
          </button>
          <button
            className="theme-toggle"
            aria-label={night ? "Switch to light theme" : "Switch to dark theme"}
            title={night ? "Switch to light theme" : "Switch to dark theme"}
            onClick={() => {
              localStorage.setItem("theme", night ? "light" : "dark");
              setNight(!night);
            }}
          >
            {night ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}
          </button>
          <a className="cta" href="/?login=1">
            {urdu ? "Login karein" : "Sign in"} <ArrowUpRight size={18} />
          </a>
        </div>
      </header>
      <main>
        <div className="hero">
          <div>
            <b>
              <MapPin size={16} /> Karachi, Pakistan
            </b>
            <h1>
              {urdu ? "Khana baantein." : "Share a meal."}
              <br />
              <em>{urdu ? "Zindagi badlein." : "Change a life."}</em>
            </h1>
            <p>
              {urdu
                ? "Karachi mein apna bacha hua khana zarooratmand gharon tak volunteers ki madad se pohanchayein."
                : "Share extra food with families across Karachi. Our volunteers collect meals and deliver them to your neighbourhood."}
            </p>
            <div className="buttons">
              <a className="cta" href="/?login=1">
                {urdu ? "Khana dein" : "Donate food"} <ArrowRight size={18} />
              </a>
              <a href="/?login=1">{urdu ? "Madad lein" : "Request help"}</a>
            </div>
          </div>
          <img src="/food-sharing.png" alt="People sharing a freshly prepared meal" />
        </div>
        <h2 id="services">
          {urdu
            ? "Aap ko kis cheez ki zaroorat hai?"
            : "How can we help you today?"}
        </h2>
        <div className="services">
          {services.map((name, i) => {
            const Icon = icons[i];
            return (
              <a
                key={
                  urdu
                    ? [
                        "Khana dein",
                        "Khana maangein",
                        "Tibbi madad",
                        "Volunteer banein",
                        "Qareebi pickups",
                        "Delivery dekhein",
                        "Smart match",
                        "Hamari khidmat",
                      ][i]
                    : name
                }
                href={
                  i === 6
                    ? "#match"
                    : i === 7
                      ? "#impact"
                      : "/?login=1&service=" + i
                }
              >
                <Icon />
                {urdu
                  ? [
                      "Khana dein",
                      "Khana maangein",
                      "Tibbi madad",
                      "Volunteer banein",
                      "Qareebi pickups",
                      "Delivery dekhein",
                      "Smart match",
                      "Hamari khidmat",
                    ][i]
                  : name}
              </a>
            );
          })}
        </div>
        <div className="story">
          <section className="info-card" id="how">
          <h2>{urdu ? "Kaise kaam karta hai" : "How it works"}</h2>
          <p>
            {urdu
              ? "Khana aur pickup ka waqt batayein. Ghar walay private darkhwast dete hain. Razakar khana pohanchata hai aur ghar walay tasdeeq karte hain."
              : "Share a meal and its pickup window. Families request help privately. A volunteer collects the food and the family confirms receipt."}
          </p>
          </section>
          <section className="info-card" id="match">
          <h2>{urdu ? "Qareebi zaroorat" : "Smart matching"}</h2>
          <p>
            We look for a nearby family whose serving needs and timing fit the
            donation.
          </p>
          </section>
          <section className="impact-card" id="impact">
          <h2>{urdu ? "Hamari khidmat" : "Community impact"}</h2>
          <p>
            {impact ? (
              <span className="numbers">
                <span>{impact.servings} servings confirmed</span>
                <span>{impact.deliveries} deliveries</span>
                <span>{impact.families} families helped</span>
              </span>
            ) : (
              "Check your dashboard for delivery progress."
            )}
          </p>
          </section>
          <section className="faq-card" id="faq">
          <h2>FAQs</h2>
          <details>
            <summary>
              {urdu ? "Mera pata kaun dekh sakta hai?" : "Who sees my address?"}
            </summary>
            {urdu
              ? "Delivery ke dauran sirf muqarrar razakar aur tibbi darkhwast par admin aap ka pata dekh sakte hain."
              : "Your assigned volunteer can see addresses during delivery. Medical requests are visible to authorized admins."}
          </details>
          <details>
            <summary>
              {urdu
                ? "Tibbi madad kaise milegi?"
                : "How do I request medical help?"}
            </summary>
            {urdu
              ? "Receiver chun kar tibbi madad ki darkhwast jama karein."
              : "Choose Receiver and submit a private medical request for admin review."}
          </details>
          </section>
        </div>
      </main>
      <footer>
        Khidmat · Karachi, Pakistan{" "}
        <a href="#faq">{urdu ? "Sawalat" : "FAQs"}</a>{" "}
        <a href="/?login=1">
          {urdu ? "Masla report karein" : "Report a problem"}
        </a>{" "}
        <a href="/privacy">{urdu ? "Raazdaari" : "Privacy & terms"}</a>
      </footer>
    </div>
  );
}
