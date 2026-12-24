"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, Search, Pencil, Trash2, Palette, Code2, Telescope, Megaphone, CalendarDays, X, ListChecks } from "lucide-react";
import { categories, statuses, priorities, type Task } from "../tasks";
import Account, { apiFetch } from "../Account";

const icons = [Palette, Code2, Telescope, Megaphone, CalendarDays];
const blank = { id: "", title: "", category: categories[0], status: statuses[0], priority: priorities[1] };

export default function Tasks(){return <Account><Board/></Account>}
function Board() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [filter, setFilter] = useState("All tasks");
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState(blank);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);

  async function request(method: string, task?: Task) {
    setBusy(true);
    setError("");
    try {
      const response = await apiFetch("/api/tasks", { method, body: JSON.stringify(task) });
      if (!response.ok) {
        setError(response.status === 503 ? await response.text() : "Couldn’t complete the request. Please try again.");
        return;
      }
      setTasks(await response.json());
      dialog.current?.close();
      if (method === "POST") {
        setFilter("All tasks");
        setQuery("");
      }
    } catch {
      setError("Couldn’t complete the request. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { void request("GET"); }, []);

  function open(task: Task, remove = false) {
    setDraft(task);
    setDeleting(remove);
    setError("");
    dialog.current?.showModal();
  }

  const matches = (task: Task, tab: string) => tab === "All tasks" || task.status === tab;
  const visible = tasks.filter(task => matches(task, filter) &&
    (task.title + " " + task.category).toLowerCase().includes(query.trim().toLowerCase()));
  const action = deleting ? "Delete task" : draft.id ? "Save changes" : "Create task";

  return <>
    <main>
      <section><h1>Task board</h1>
        <button className="primary" disabled={busy} onClick={() => open({...blank, status: filter === "All tasks" ? statuses[0] : filter})}><Plus size={19}/>Add task</button>
      </section>
      <section className="tools">
        <nav>{["All tasks", ...statuses].map(tab =>
          <button key={tab} aria-pressed={filter === tab} onClick={() => setFilter(tab)}>
            {tab}<small>{tasks.filter(task => matches(task, tab)).length}</small>
          </button>)}</nav>
        <label className="search"><Search size={18}/><input type="search" placeholder="Search tasks..." value={query} onChange={e => setQuery(e.target.value)}/></label>
      </section>
      {error && <p role="alert">{error} <button onClick={() => request("GET")}>Reload tasks</button></p>}
      <article>
        <div className="row head"><span>Task name</span><span>Priority</span><span>Status</span><span>Actions</span></div>
        {visible.map(task => {
          const index = categories.indexOf(task.category);
          const Icon = icons[index];
          return <div className="row" key={task.id}>
            <div className="name"><span className={"icon c"+index}><Icon size={20}/></span>
              <div>{task.title}<sub>{task.category}</sub></div></div>
            <span className={"priority p"+priorities.indexOf(task.priority)}><b/>{task.priority}</span>
            <select aria-label={"Status of "+task.title} className={"s"+statuses.indexOf(task.status)} disabled={busy}
              value={task.status} onChange={e => request("PUT", {...task, status:e.target.value})}>
              {statuses.map(s => <option key={s}>{s}</option>)}
            </select>
            <div className="actions">
              <button disabled={busy} aria-label={"Edit "+task.title} onClick={() => open(task)}><Pencil size={17}/></button>
              <button disabled={busy} aria-label={"Delete "+task.title} onClick={() => open(task,true)}><Trash2 size={17}/></button>
            </div>
          </div>;
        })}
        {!visible.length && <div className="empty"><ListChecks size={36}/>
          <h3>{busy ? "Loading…" : tasks.length || query ? "No matching tasks" : "No tasks yet"}</h3>
          {!busy && !tasks.length && !query && "Add your first task to get started."}</div>}
      </article>
    </main>
    <dialog ref={dialog} onCancel={e => { if (busy) e.preventDefault(); }}>
      <form onSubmit={e => {
        e.preventDefault();
        if (!busy && draft.title.trim()) request(deleting ? "DELETE" : draft.id ? "PUT" : "POST", draft);
      }}>
        <section><h2>{deleting ? "Delete task?" : draft.id ? "Edit task" : "New task"}</h2>
          <button type="button" disabled={busy} aria-label="Close" onClick={() => dialog.current?.close()}><X size={20}/></button></section>
        {deleting ? <p>“{draft.title}” will be permanently deleted.</p> : <>
          <label>Task name<input required maxLength={120} placeholder="What needs to be done?" value={draft.title} onChange={e => setDraft({...draft,title:e.target.value})}/></label>
          {Object.entries({category:categories,priority:priorities,status:statuses}).map(([field,options]) =>
            <label key={field}>{field}<select value={draft[field as keyof Task]} onChange={e => setDraft({...draft,[field]:e.target.value})}>
              {options.map(option => <option key={option}>{option}</option>)}
            </select></label>)}
        </>}
        {error && <p role="alert">{error}</p>}
        <button disabled={busy || !draft.title.trim()} className="primary">{action}</button>
      </form>
    </dialog>
  </>;
}

