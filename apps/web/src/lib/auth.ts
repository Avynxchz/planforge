import { cookies } from "next/headers";
import {
  createUserSession,
  getUserBySessionToken,
  resolveServerSavedKey,
  revokeSessionByToken,
  SESSION_COOKIE_NAME,
  type SessionUser
} from "./auth-store.ts";
import { generateId } from "./crypto.ts";

export const GUEST_COOKIE_NAME = "pf_guest_id";
const GUEST_ID_RE = /^guest_[a-z0-9_]{8,64}$/i;
const GUEST_TTL_SEC = 60 * 60 * 24 * 90;

export {
  createUserSession,
  getUserBySessionToken,
  resolveServerSavedKey,
  revokeSessionByToken,
  SESSION_COOKIE_NAME,
  type SessionUser
};

function isSecureCookie(): boolean {
  return process.env.NODE_ENV === "production" && process.env.PLANFORGE_ALLOW_HTTP_COOKIES !== "true";
}

export async function getGuestId(): Promise<string | null> {
  try {
    const store = await cookies();
    const raw = store.get(GUEST_COOKIE_NAME)?.value?.trim() || "";
    return GUEST_ID_RE.test(raw) ? raw : null;
  } catch {
    return null;
  }
}

export async function getOrCreateGuestId(): Promise<string> {
  const existing = await getGuestId();
  if (existing) return existing;
  const fresh = generateId("guest");
  try {
    const store = await cookies();
    store.set(GUEST_COOKIE_NAME, fresh, {
      httpOnly: true,
      sameSite: "lax",
      secure: isSecureCookie(),
      path: "/",
      maxAge: GUEST_TTL_SEC
    });
  } catch {
    // Non-request context fallback
  }
  return fresh;
}

export async function setSessionCookie(token: string, expiresAt: Date): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureCookie(),
    path: "/",
    expires: expiresAt
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureCookie(),
    path: "/",
    maxAge: 0
  });
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  try {
    const store = await cookies();
    const token = store.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;
    return await getUserBySessionToken(token);
  } catch {
    return null;
  }
}
