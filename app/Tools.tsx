"use client";
import { useState } from "react";
import { MapPin, Bell, ShieldCheck } from "lucide-react";

export type Member = {
  _id: string;
  name: string;
  email: string;
  khidmatRole?: string;
  isSuspended?: boolean;
  moderation?: { reason: string }[];
};
export type Notice = {
  at: string;
  kind: string;
  state: string;
  unread: boolean;
};
type Command = (payload: Record<string, unknown>) => Promise<void>;

export function MemberList({
  members,
  run,
  busy,
}: {
  members: Member[];
  run: Command;
  busy: boolean;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const visible = members.filter(
    (m) =>
      (!filter || m.khidmatRole === filter) &&
      (m.name + " " + m.email)
        .toLowerCase()
        .includes(query.toLowerCase().trim()),
  );
  return (
    <details className="updates">
      <summary>
        <ShieldCheck size={16} /> Manage accounts · {members.length}
      </summary>
      <div className="view-tools">
        <input
          aria-label="Search accounts"
          placeholder="Name or email"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          aria-label="Account role"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="">All roles</option>
          {["Donor", "Volunteer", "Receiver"].map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      </div>
      {visible.map((m) => (
        <section key={m._id}>
          <div>
            <b>{m.name}</b>
            <p>
              {m.email} · {m.khidmatRole || "Onboarding"}
            </p>
            <small>{m.moderation?.at(-1)?.reason}</small>
          </div>
          <button
            disabled={busy}
            onClick={() => {
              const action = m.isSuspended ? "restore" : "suspend";
              const reason = prompt(
                "Reason to " +
                  action +
                  " " +
                  m.email +
                  "? This will be logged.",
              );
              if (reason?.trim()) void run({ action, id: m._id, reason });
            }}
          >
            {m.isSuspended ? "Restore" : "Suspend"}
          </button>
        </section>
      ))}
      {!visible.length && <p>No matching accounts.</p>}
    </details>
  );
}

export function Notices({ history, run }: { history: Notice[]; run: Command }) {
  return (
    <details className="updates">
      <summary>
        <Bell size={16} /> Notifications ·{" "}
        {history.filter((h) => h.unread).length} unread
      </summary>
      {history.length ? (
        <>
          <div className="view-tools">
            <button onClick={() => run({ action: "read" })}>
              Mark all read
            </button>
            <button onClick={() => run({ action: "clear" })}>
              Clear history
            </button>
          </div>
          {history.map((n, index) => (
            <p key={index}>
              {n.unread ? "● " : ""}
              {n.kind} · {n.state} ·{" "}
              {new Date(n.at).toLocaleString("en-PK", {
                timeZone: "Asia/Karachi",
              })}
            </p>
          ))}
        </>
      ) : (
        <p>No notifications yet.</p>
      )}
    </details>
  );
}

export function Pin() {
  const [point, setPoint] = useState<number[]>();
  const [feedback, setFeedback] = useState("");
  return (
    <div>
      <button
        type="button"
        onClick={() => {
          if (point) {
            setPoint(undefined);
            setFeedback("");
            return;
          }
          if (!navigator.geolocation) {
            setFeedback("Location unavailable. Area selection will work.");
            return;
          }
          setFeedback("Locating…");
          navigator.geolocation.getCurrentPosition(
            (p) => {
              setPoint([p.coords.latitude, p.coords.longitude]);
              setFeedback("GPS added for distance matching.");
            },
            () => setFeedback("Using your selected area instead."),
            { timeout: 9000, enableHighAccuracy: true },
          );
        }}
      >
        <MapPin size={17} />
        {point ? "Remove my location" : "Use my current location (optional)"}
      </button>
      <small role="status">{feedback}</small>
      {point && (
        <input type="hidden" name="point" value={JSON.stringify(point)} />
      )}
    </div>
  );
}
