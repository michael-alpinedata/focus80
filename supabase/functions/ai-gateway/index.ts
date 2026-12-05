/// <reference lib="deno.ns" />

import { createAiGateway } from "./logic.ts";
import { createExtendedContextLoader } from "./extended-context.ts";
import { createNextActionContextLoader } from "./next-action-context.ts";
import { createReplacementContextLoader } from "./replace-action-context.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");

const handler = createAiGateway({
  authenticate: async (token) => {
    if (!supabaseUrl || !supabaseAnonKey) {
      throw new Error("Auth configuration unavailable");
    }
    const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: supabaseAnonKey,
      },
    });
    if (response.status === 401 || response.status === 403) return null;
    if (!response.ok) throw new Error("Auth service unavailable");
    const user: unknown = await response.json();
    if (typeof user !== "object" || user === null || !("id" in user)) {
      return null;
    }
    return typeof user.id === "string" ? { id: user.id } : null;
  },
  loadNextActionContext: createNextActionContextLoader({
    supabaseUrl: supabaseUrl ?? "",
    anonKey: supabaseAnonKey ?? "",
    fetch,
  }),
  loadReplacementContext: createReplacementContextLoader({
    supabaseUrl: supabaseUrl ?? "",
    anonKey: supabaseAnonKey ?? "",
    fetch,
  }),
  loadExtendedContext: createExtendedContextLoader({
    supabaseUrl: supabaseUrl ?? "",
    anonKey: supabaseAnonKey ?? "",
    fetch,
  }),
  getApiKey: () => Deno.env.get("GROQ_API_KEY"),
  fetch,
  now: () => Date.now(),
  sleep: (milliseconds) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds)),
  timeoutSignal: () => AbortSignal.timeout(15_000),
  hash: async (value) => {
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(value),
    );
    return Array.from(
      new Uint8Array(digest),
      (byte) => byte.toString(16).padStart(2, "0"),
    ).join("");
  },
});

Deno.serve(handler);
