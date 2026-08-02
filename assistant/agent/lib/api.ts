import { z } from "zod";

/**
 * Shared WealthPilot REST client for the agent's tools.
 *
 * Auth: service-account login. The assistant signs in to the WealthPilot API
 * with WEALTHPILOT_EMAIL / WEALTHPILOT_PASSWORD (assistant/.env.local), lazily
 * mints a JWT via POST /auth/login, caches it module-level, and re-logins once
 * when the API answers 401 (expired/rotated token).
 *
 * All helpers are non-throwing: failures come back as
 * `{ error: true, status, message }` so the model can react instead of crashing
 * the turn.
 */

const API_URL = process.env.WEALTHPILOT_API_URL ?? "http://localhost:4000/api";

export interface ApiErrorResult {
  error: true;
  status: number;
  message: string;
}

export const scopeSchema = z
  .enum(["me", "family"])
  .optional()
  .describe(
    "Data scope: 'me' (default) for the current user only, 'family' to aggregate across family members.",
  );

export function qs(params: Record<string, string | number | undefined>): string {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined);
  if (entries.length === 0) return "";
  return `?${entries.map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join("&")}`;
}

function errorResult(status: number, message: string): ApiErrorResult {
  return { error: true, status, message };
}

function parseBody(text: string): unknown {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return text;
  }
}

function messageFrom(body: unknown, fallback: string): string {
  if (typeof body === "object" && body !== null && "message" in body) {
    const m = (body as { message: unknown }).message;
    if (typeof m === "string") return m;
    if (Array.isArray(m)) return m.join("; ");
  }
  return fallback;
}

let cachedToken: string | null = null;

async function login(): Promise<string | ApiErrorResult> {
  const email = process.env.WEALTHPILOT_EMAIL;
  const password = process.env.WEALTHPILOT_PASSWORD;
  if (!email || !password) {
    return errorResult(
      0,
      "The assistant's WealthPilot service account is not configured. Set WEALTHPILOT_EMAIL and WEALTHPILOT_PASSWORD in assistant/.env.local and restart the assistant.",
    );
  }
  try {
    const res = await fetch(`${API_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const body = parseBody(await res.text());
    if (!res.ok) {
      return errorResult(
        res.status,
        `WealthPilot login failed for the assistant service account: ${messageFrom(body, res.statusText)}`,
      );
    }
    const token =
      typeof body === "object" && body !== null && "accessToken" in body
        ? (body as { accessToken: unknown }).accessToken
        : null;
    if (typeof token !== "string" || token.length === 0) {
      return errorResult(0, "WealthPilot login response did not include an accessToken.");
    }
    cachedToken = token;
    return token;
  } catch (err) {
    return errorResult(
      0,
      `Could not reach the WealthPilot API at ${API_URL}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

/**
 * Calls the WealthPilot REST API with the service-account JWT.
 * Never throws — errors come back as {error, status, message} so the model can react.
 */
export async function apiFetch(path: string, init?: RequestInit): Promise<unknown> {
  let token = cachedToken ?? (await login());
  if (typeof token !== "string") return token; // login error result

  const doFetch = async (jwt: string) => {
    const res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${jwt}`,
        ...(init?.headers as Record<string, string> | undefined),
      },
    });
    return { res, body: parseBody(await res.text()) };
  };

  try {
    let { res, body } = await doFetch(token);

    // Token expired or rotated — re-login once and retry.
    if (res.status === 401) {
      cachedToken = null;
      token = await login();
      if (typeof token !== "string") return token;
      ({ res, body } = await doFetch(token));
    }

    if (!res.ok) {
      return errorResult(res.status, messageFrom(body, res.statusText));
    }
    return body;
  } catch (err) {
    return errorResult(
      0,
      `Could not reach the WealthPilot API at ${API_URL}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

export function apiPost(path: string, body: unknown): Promise<unknown> {
  return apiFetch(path, { method: "POST", body: JSON.stringify(body) });
}

export function apiPatch(path: string, body: unknown): Promise<unknown> {
  return apiFetch(path, { method: "PATCH", body: JSON.stringify(body) });
}
