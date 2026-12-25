"use client";

import { AREA_NAMES } from "../lib/areas";
import { useLanguage } from "./language";
import { createContext, useEffect, useState, type FormEvent } from "react";
export const ManualAccount = createContext(false);

export async function apiFetch(
  path: "/api/khidmat" | `/api/users${string}` | "/api/tasks",
  options: RequestInit = {},
) {
  const headers = new Headers(options.headers);
  const response = await fetch(path, {
    ...options,
    headers,
    cache: "no-store",
    redirect: "error",
  });
  if (response.status === 401) {
    window.dispatchEvent(new Event("session-ended"));
  }
  return response;
}

async function manual(
  method: string,
  body?: Record<string, FormDataEntryValue>,
) {
  const path =
    method === "GET"
      ? "me"
      : method === "DELETE"
        ? "logout"
        : body?.action === "signup"
          ? "signup"
          : "login";
  const response = await fetch("/api/auth/" + path, {
    method: method === "GET" ? "GET" : "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body:
      body &&
      JSON.stringify({
        ...body,
        terms: body.terms === "on",
        remember: body.remember === "on",
      }),
  });
  if (method === "GET" && response.status === 401) return "";
  const data = await readAuth(response);
  if (method !== "DELETE" && !data.user?.email)
    throw Error("Missing session. Please sign in again.");
  return data.user?.email ?? "";
}
async function readAuth(response: Response) {
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw Error(
      data?.error ||
        "Sign-in service unavailable (" + response.status + "). Please retry.",
    );
  if (!data) throw Error("Unexpected sign-in response. Please refresh.");
  return data;
}
export default function Account({ children }: { children: React.ReactNode }) {
  const { t, roman, toggleLanguage } = useLanguage();
  const [reset, setReset] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const token =
      new URLSearchParams(location.hash.slice(1)).get("reset") ||
      new URLSearchParams(location.search).get("token");
    if (token) {
      setReset(token);
      history.replaceState(null, "", "/?login=1");
    }
  }, []);
  async function recover(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        reset ? "/api/auth/reset-password" : "/api/auth/forgot-password",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...Object.fromEntries(new FormData(event.currentTarget)),
            token: reset,
          }),
        },
      );
      const data = await readAuth(response);
      if (!response.ok) throw Error(data.error);
      setNotice(data.message || "Password updated. Sign in again.");
      setReset(null);
      setSignup(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Try again.");
    } finally {
      setBusy(false);
    }
  }
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [signup, setSignup] = useState(false);
  useEffect(() => {
    setSignup(location.pathname === "/signup");
    if (location.pathname === "/forgot-password") setReset("");
  }, []);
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
        const saved = await manual("GET");
        if (generation === current) {
          setLocal(!!saved);
          setEmail(saved);
        }
      } catch (err) {
        if (generation !== current) return;
        setError(err instanceof Error ? err.message : "Please sign in again.");
      } finally {
        if (generation === current) setBusy(false);
      }
    };
    void restore();
    return () => {
      generation++;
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
      if (signup && fields.confirmPassword !== fields.password)
        throw Error(
          t("Passwords do not match.", "Dono passwords ek jaise likhein."),
        );
      const address = await manual("POST", {
        ...fields,
        action: signup ? "signup" : "login",
      });
      form.reset();
      setLocal(true);
      setEmail(address);
      window.history.replaceState(
        null,
        "",
        "/?login=1" +
          (new URLSearchParams(location.search).has("service")
            ? "&service=" +
              Number(new URLSearchParams(location.search).get("service"))
            : ""),
      );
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
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header>
        <div className="bar">
          <strong>
            <i />
            Khidmat
          </strong>
          <button className="locale" onClick={toggleLanguage}>
            {roman ? "English" : "Roman Urdu"}
          </button>
          {email && (
            <nav>
              <a href="/?login=1">Dashboard</a>
              <a href="/">{t("Home", "Pehla safha")}</a>
            </nav>
          )}
          {email && (
            <div className="account">
              <span>{email}</span>
              <button disabled={busy} onClick={toggle}>
                {t("Sign out", "Logout karein")}
              </button>
              {error && <p role="alert">{error}</p>}
            </div>
          )}
        </div>
      </header>
      {email ? (
        <ManualAccount.Provider key={email} value={local}>
          {children}
        </ManualAccount.Provider>
      ) : (
        <main className="auth-card">
          <h1>
            {reset !== null
              ? t("Reset password", "Password badlein")
              : signup
                ? t("Create your account", "Apna account banayein")
                : t("Sign in to Khidmat", "Khidmat mein login karein")}
          </h1>
          {reset !== null ? (
            <form onSubmit={recover}>
              <label>
                {!reset && (
                  <>
                    Email
                    <input
                      required
                      type="email"
                      autoComplete="email"
                      name="email"
                    />
                  </>
                )}
              </label>
              {reset && (
                <label>
                  New password
                  <input
                    name="password"
                    type="password"
                    required
                    minLength={8}
                    maxLength={128}
                    autoComplete="new-password"
                  />
                </label>
              )}
              {error && <p role="alert">{error}</p>}
              <button className="primary" disabled={busy}>
                {reset
                  ? t("Update password", "Password badlein")
                  : t("Email reset link", "Reset link bhejein")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setReset(null);
                  setError("");
                }}
              >
                Back to login
              </button>
            </form>
          ) : (
            <>
              {notice && <p role="status">{notice}</p>}
              <form onSubmit={submit} key={signup ? "signup" : "login"}>
                {signup && (
                  <label>
                    {t("Full name", "Poora naam")}
                    <input
                      name="name"
                      autoComplete="name"
                      required
                      maxLength={100}
                    />
                  </label>
                )}
                {signup && (
                  <>
                    <label>
                      {t("Phone", "Phone number")}
                      <input
                        type="tel"
                        name="phone"
                        required
                        placeholder="0300 1234567"
                        autoComplete="tel"
                      />
                    </label>
                    <label>
                      {t("Your role", "Aap ka kirdar")}
                      <select name="role" required defaultValue="">
                        <option disabled value="">
                          Choose a role
                        </option>
                        <option value="DONOR">Donor</option>
                        <option value="RECEIVER">Receiver</option>
                        <option value="VOLUNTEER">Volunteer</option>
                      </select>
                    </label>
                    <label>
                      {t("Karachi area", "Karachi ka ilaqa")}
                      <select name="area" required defaultValue="">
                        <option value="" disabled>
                          Select area
                        </option>
                        {AREA_NAMES.map((a) => (
                          <option key={a}>{a}</option>
                        ))}
                      </select>
                    </label>
                    <label className="accept">
                      <input type="checkbox" name="terms" required />I agree to
                      the{" "}
                      <a href="/privacy" target="_blank">
                        terms and privacy policy
                      </a>
                    </label>
                  </>
                )}
                <label>
                  Email
                  <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    maxLength={254}
                  />
                </label>
                <label>
                  Password
                  <input
                    key={String(signup)}
                    name="password"
                    type="password"
                    required
                    autoComplete={signup ? "new-password" : "current-password"}
                    minLength={8}
                    maxLength={128}
                    placeholder={
                      signup
                        ? t("At least 8 characters", "Kam az kam 8 huroof")
                        : t("Enter your password", "Apna password likhein")
                    }
                  />
                </label>
                {error && <p role="alert">{error}</p>}
                {signup ? (
                  <label>
                    Confirm password
                    <input
                      name="confirmPassword"
                      type="password"
                      autoComplete="new-password"
                      required
                    />
                  </label>
                ) : (
                  <label className="accept">
                    <input name="remember" type="checkbox" />
                    Remember me
                  </label>
                )}
                <button className="primary" disabled={busy}>
                  {busy
                    ? "Please wait…"
                    : signup
                      ? t("Create account", "Account banayein")
                      : t("Sign in", "Login karein")}
                </button>
              </form>
              {!signup && (
                <button
                  onClick={() => {
                    setReset("");
                    setError("");
                    setNotice("");
                  }}
                >
                  {t("Forgot password?", "Password bhool gaye?")}
                </button>
              )}
              <button
                className="switch-mode"
                disabled={busy}
                onClick={() => {
                  setError("");
                  setSignup(!signup);
                  history.replaceState(null, "", signup ? "/login" : "/signup");
                }}
              >
                {signup
                  ? t(
                      "Already have an account? Sign in",
                      "Pehle se account hai? Login karein",
                    )
                  : t(
                      "New to Khidmat? Sign up with email",
                      "Naye hain? Email se account banayein",
                    )}
              </button>
            </>
          )}
        </main>
      )}
    </>
  );
}
