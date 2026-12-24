"use client";

/** Client-side fetch helper that attaches the Firebase ID token when signed in. */

type TokenProvider = () => Promise<string | null>;

let tokenProvider: TokenProvider | null = null;

export function setAuthTokenProvider(provider: TokenProvider | null) {
  tokenProvider = provider;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  fields?: Record<string, string>;
  constructor(
    message: string,
    status: number,
    code?: string,
    fields?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit & { json?: unknown } = {},
): Promise<T> {
  const { json, ...init } = options;
  const headers = new Headers(init.headers);
  let body = init.body;
  if (json !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(json);
  }
  if (tokenProvider) {
    try {
      const token = await tokenProvider();
      if (token) headers.set("Authorization", `Bearer ${token}`);
    } catch {
      /* fall back to cookie session */
    }
  }
  let response: Response;
  try {
    response = await fetch(path, { ...init, body, headers, cache: "no-store" });
  } catch {
    throw new ApiError("Network error. Check your connection and try again.", 0);
  }
  const text = await response.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!response.ok) {
    const bodyObj = (data ?? {}) as {
      error?: string;
      code?: string;
      fields?: Record<string, string>;
    };
    throw new ApiError(
      bodyObj.error || "Something went wrong. Please try again.",
      response.status,
      bodyObj.code,
      bodyObj.fields,
    );
  }
  return data as T;
}

export function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "" || value === false) continue;
    search.set(key, String(value));
  }
  const str = search.toString();
  return str ? `?${str}` : "";
}
