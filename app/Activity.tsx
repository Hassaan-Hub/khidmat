"use client";
import { useState } from "react";
type Item = {
  id: string;
  kind: string;
  count: number;
  title: string;
  state: string;
  end: string;
  area: string;
  updatedAt: string;
  timeline?: { state: string; at: string }[];
};
type Run = (body: Record<string, unknown>) => Promise<void>;
export type Issue = {
  _id: string;
  itemId: string;
  reason: string;
  updatedAt: string;
};
const karachi = (time: string) =>
  new Date(time).toLocaleString("en-PK", { timeZone: "Asia/Karachi" });

export function Reports({ issues, run }: { issues: Issue[]; run: Run }) {
  return (
    <details className="updates">
      <summary>Open reports · {issues.length}</summary>
      {issues.map((issue) => (
        <section key={issue._id}>
          <div>
            <b>Record {issue.itemId.slice(-6)}</b>
            <p>{issue.reason}</p>
            <small>{karachi(issue.updatedAt)}</small>
          </div>
          <button onClick={() => run({ action: "resolve", id: issue._id })}>
            Resolve report
          </button>
        </section>
      ))}
      {!issues.length && <p>No open reports.</p>}
    </details>
  );
}
export function Activity({ rows }: { rows: Item[] }) {
  const [by, setBy] = useState<"area" | "state" | "kind">("state");
  const groups = new Map<string, number>();
  for (const r of rows) groups.set(r[by], (groups.get(r[by]) || 0) + 1);
  return (
    <details className="updates">
      <summary>Activity breakdown</summary>
      <select
        aria-label="Group records"
        value={by}
        onChange={(e) => setBy(e.target.value as typeof by)}
      >
        <option value="state">By status</option>
        <option value="area">By area</option>
        <option value="kind">By service</option>
      </select>
      {Array.from(groups)
        .sort((a, b) => b[1] - a[1])
        .map(([key, value]) => (
          <div className="statline" key={key}>
            <span>{key}</span>
            <meter min={0} max={rows.length} value={value} />
            <b>{value}</b>
          </div>
        ))}
    </details>
  );
}
export function ItemTools({
  item,
  run,
  role,
  busy,
}: {
  item: Item;
  run: Run;
  role: string;
  busy: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [report, setReport] = useState(false);
  const [sent, setSent] = useState(false);
  const editable =
    (role === "Donor" && item.state === "Available") ||
    (role === "Receiver" && item.kind === "Food" && item.state === "Pending");
  return (
    <>
      <small>Record {item.id.slice(-6)}</small>
      {!!item.timeline?.length && (
        <details>
          <summary>Progress</summary>
          {item.timeline.map((event, i) => (
            <p key={i}>
              {event.state} · {karachi(event.at)}
            </p>
          ))}
        </details>
      )}
      {editable && (
        <button onClick={() => setEditing(!editing)}>
          {editing ? "Close editor" : "Edit details"}
        </button>
      )}
      {editable && editing && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            await run({
              action: "edit",
              id: item.id,
              title: data.get("title"),
              count: data.get("count"),
              end: new Date(data.get("end") + "+05:00").toISOString(),
            });
            setEditing(false);
          }}
        >
          <label>
            Details
            <input
              name="title"
              defaultValue={item.title}
              required
              maxLength={300}
            />
          </label>
          <label>
            Servings
            <input
              name="count"
              type="number"
              min={1}
              max={10000}
              required
              defaultValue={item.count}
            />
          </label>
          <label>
            Deadline · Karachi
            <input
              name="end"
              type="datetime-local"
              required
              defaultValue={new Date(Date.parse(item.end) + 18000000)
                .toISOString()
                .slice(0, 16)}
            />
          </label>
          <button disabled={busy} className="primary">
            Save changes
          </button>
        </form>
      )}
      {role !== "Admin" && (
        <button onClick={() => setReport(!report)}>Report an issue</button>
      )}
      {report && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const reason = new FormData(e.currentTarget).get("reason");
            await run({ action: "report", id: item.id, reason });
            setReport(false);
            setSent(true);
          }}
        >
          <label>
            Describe the issue without personal details
            <input required maxLength={300} name="reason" />
          </label>
          <button disabled={busy}>Submit report</button>
        </form>
      )}
      {sent && <small>Check dashboard for any submission errors.</small>}
    </>
  );
}
