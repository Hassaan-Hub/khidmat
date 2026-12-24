"use client";

import { createContext, useEffect, useState, type FormEvent } from "react";
import { getApps, initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from "firebase/auth";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

const configured = Object.values(config).every(value => value?.trim());
function auth() {
  return getAuth(getApps()[0] ?? initializeApp(config));
}

export const ManualAccount = createContext(false);

export async function apiFetch(path: "/api/khidmat" | `/api/users${string}` | "/api/tasks", options: RequestInit = {}) {
  const client = configured ? auth() : null;
  const user = client?.currentUser;
  const headers = new Headers(options.headers);
  if (user) headers.set("Authorization", "Bearer " + await user.getIdToken());
  if (client?.currentUser !== user) throw new Error("Account changed.");
  const response = await fetch(path, { ...options, headers, cache: "no-store", redirect: "error" });
  if (client?.currentUser !== user) throw new Error("Account changed.");
  if (response.status === 401 || response.status === 403 && user) {
    if (client && user) await signOut(client);
    else window.dispatchEvent(new Event("session-ended"));
  }
  return response;
}

async function manual(method: string, body?: Record<string, FormDataEntryValue>) {
  const response = await fetch("/api/auth/manual", {
    method, cache: "no-store", headers: { "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data.email as string;
}

export default function Account({ children }: { children: React.ReactNode }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [signup, setSignup] = useState(false);
  const [local, setLocal] = useState(false);

  useEffect(() => {
    let generation = 0;
    function clear() {
      setEmail("");
      setLocal(false);
      setBusy(false);
    }
    window.addEventListener("session-ended", clear);
    const restore = async () => {
      const current = ++generation;
      setEmail("");
      setBusy(true);
      try {
        const user = configured ? auth().currentUser : null;
        if (!user) {
          const saved = await manual("GET");
          if (generation === current) {
            setLocal(!!saved);
            setEmail(saved);
          }
          return;
        }
        const token = await user.getIdToken();
        if (generation !== current) return;
        const response = await fetch("/api/auth/google", {
          method: "POST", headers: { Authorization: "Bearer " + token },
        });
        const result = await response.json();
        if (generation !== current) return;
        if (!response.ok) throw new Error(result.error);
        setLocal(false);
        setEmail(result.email);
      } catch (err) {
        if (generation !== current) return;
        setError(err instanceof Error ? err.message : "Please sign in again.");
        if (configured && auth().currentUser) await signOut(auth());
      } finally {
        if (generation === current) setBusy(false);
      }
    };
    const unsubscribe = configured ? onAuthStateChanged(auth(), restore) : undefined;
    if (!configured) void restore();
    return () => {
      generation++;
      unsubscribe?.();
      window.removeEventListener("session-ended", clear);
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    try {
      const fields = Object.fromEntries(new FormData(form));
      const address = await manual("POST", { ...fields, action: signup ? "signup" : "login" });
      form.reset();
      setLocal(true);
      setEmail(address);
      setSignup(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function toggle() {
    setBusy(true);
    setError("");
    try {
      if (local) {
        await manual("DELETE");
        setEmail("");
        setLocal(false);
      } else if (email) {
        await signOut(auth());
      } else {
        if (!configured) throw new Error("Google sign-in is not configured.");
        await signInWithPopup(auth(), new GoogleAuthProvider());
      }
    } catch (err) {
      const code = err instanceof Error && "code" in err ? err.code : "";
      if (code !== "auth/popup-closed-by-user")
        setError(code ? "Google sign-in failed (" + code + ")." : "Couldn’t complete the request. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <header><div className="bar"><strong><i/>Khidmat</strong>
      {email && <nav><a href="/?login=1">Dashboard</a><a href="/">Home</a></nav>}
      {email && <div className="account">
        <span>{email}</span>
        <button disabled={busy} onClick={toggle}>Sign out</button>
        {error && <p role="alert">{error}</p>}
      </div>}
    </div></header>
    {email ? <ManualAccount.Provider key={email} value={local}>{children}</ManualAccount.Provider> :
      <main className="auth-card">
        <h1>{signup ? "Create your account" : "Sign in to Khidmat"}</h1>
        <button className="google-login" disabled={busy} onClick={toggle}>Continue with Google</button>
        <div className="divider">or use email</div>
        <form onSubmit={submit}>
          {signup && <label>Full name<input name="name" autoComplete="name" required maxLength={100}/></label>}
          <label>Email<input name="email" type="email" autoComplete="email" required maxLength={254}/></label>
          <label>Password<input key={String(signup)} name="password" type="password" required
            autoComplete={signup ? "new-password" : "current-password"} minLength={8} maxLength={128}
            placeholder={signup ? "At least 8 characters" : "Enter your password"}/></label>
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>{busy ? "Please wait…" : signup ? "Create account" : "Sign in"}</button>
        </form>
        <button className="switch-mode" disabled={busy} onClick={() => { setError(""); setSignup(!signup); }}>
          {signup ? "Already have an account? Sign in" : "New to Khidmat? Sign up with email"}
        </button>
      </main>}
  </>;
}

