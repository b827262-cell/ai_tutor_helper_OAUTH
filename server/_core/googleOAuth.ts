import { randomBytes } from "node:crypto";
import { google } from "googleapis";
import type { Request, Response } from "express";

import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import * as db from "../db";
import { ENV } from "./env";
import { getSessionCookieOptions } from "./cookies";
import { sdk } from "./sdk";

const GOOGLE_OAUTH_STATE_COOKIE = "google_oauth_state";
const GOOGLE_OAUTH_NONCE_COOKIE = "google_oauth_nonce";
const GOOGLE_OAUTH_REDIRECT_COOKIE = "google_oauth_redirect";
const GOOGLE_OAUTH_FLOW_TTL_MS = 5 * 60 * 1000;
const GOOGLE_OPENID_SCOPES = ["openid", "email", "profile"] as const;
const GOOGLE_ALLOWED_ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);

function getQueryParam(req: Request, key: string): string | undefined {
  const value = req.query[key];
  return typeof value === "string" ? value : undefined;
}

function isGoogleOAuthConfigured(): boolean {
  return Boolean(ENV.googleClientId && ENV.googleClientSecret);
}

function getCookieValue(req: Request, name: string): string | undefined {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) {
    return undefined;
  }

  const prefix = `${name}=`;
  const found = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));

  if (!found) {
    return undefined;
  }

  return decodeURIComponent(found.slice(prefix.length));
}

function sanitizeRedirectPath(raw?: string): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
    return "/";
  }

  return raw;
}

function getGoogleRedirectUri(req: Request): string {
  if (ENV.googleRedirectUri) {
    return ENV.googleRedirectUri;
  }

  if (ENV.clientUrl) {
    const base = ENV.clientUrl.replace(/\/$/, "");
    return `${base}/api/auth/google/callback`;
  }

  const host = req.get("host");
  if (!host) {
    return "/api/auth/google/callback";
  }

  const forwardedProto = req.headers["x-forwarded-proto"];
  const proto = typeof forwardedProto === "string"
    ? forwardedProto.split(",")[0]?.trim()
    : req.protocol;

  const scheme = proto && proto.length > 0 ? proto : "http";
  return `${scheme}://${host}/api/auth/google/callback`;
}

function clearGoogleOAuthCookies(req: Request, res: Response) {
  const cookieOptions = getSessionCookieOptions(req);
  res.clearCookie(GOOGLE_OAUTH_STATE_COOKIE, cookieOptions);
  res.clearCookie(GOOGLE_OAUTH_NONCE_COOKIE, cookieOptions);
  res.clearCookie(GOOGLE_OAUTH_REDIRECT_COOKIE, cookieOptions);
}

function newRandomToken(): string {
  return randomBytes(24).toString("base64url");
}

function safeStringValue(value: unknown): string | undefined {
  if (typeof value !== "string" || value.trim().length === 0) {
    return undefined;
  }
  return value;
}

export async function handleGoogleLoginStart(req: Request, res: Response) {
  if (!isGoogleOAuthConfigured()) {
    res.status(503).json({ error: "Google OAuth is not configured" });
    return;
  }

  const redirectTo = sanitizeRedirectPath(getQueryParam(req, "redirectTo") || "/");
  const callbackUri = getGoogleRedirectUri(req);
  const state = newRandomToken();
  const nonce = newRandomToken();

  const oauthClient = new google.auth.OAuth2(
    ENV.googleClientId,
    ENV.googleClientSecret,
    callbackUri
  );

  const authUrl = oauthClient.generateAuthUrl({
    scope: [...GOOGLE_OPENID_SCOPES],
    access_type: "offline",
    prompt: "select_account",
    state,
    nonce,
  });

  const cookieOptions = getSessionCookieOptions(req);
  res.cookie(GOOGLE_OAUTH_STATE_COOKIE, state, {
    ...cookieOptions,
    maxAge: GOOGLE_OAUTH_FLOW_TTL_MS,
  });
  res.cookie(GOOGLE_OAUTH_NONCE_COOKIE, nonce, {
    ...cookieOptions,
    maxAge: GOOGLE_OAUTH_FLOW_TTL_MS,
  });
  res.cookie(GOOGLE_OAUTH_REDIRECT_COOKIE, encodeURIComponent(redirectTo), {
    ...cookieOptions,
    maxAge: GOOGLE_OAUTH_FLOW_TTL_MS,
  });

  res.redirect(authUrl);
}

export async function handleGoogleLoginCallback(req: Request, res: Response) {
  if (!isGoogleOAuthConfigured()) {
    res.status(503).json({ error: "Google OAuth is not configured" });
    return;
  }

  const state = getQueryParam(req, "state");
  const code = getQueryParam(req, "code");
  const googleError = getQueryParam(req, "error");

  if (googleError) {
    console.error("[Google OAuth] Callback returned error", googleError);
    res.status(400).json({ error: `Google OAuth error: ${googleError}` });
    return;
  }

  if (!code || !state) {
    res.status(400).json({ error: "code and state are required" });
    return;
  }

  const expectedState = getCookieValue(req, GOOGLE_OAUTH_STATE_COOKIE);
  if (!expectedState || expectedState !== state) {
    res.status(400).json({ error: "Invalid or missing OAuth state" });
    return;
  }

  const callbackUri = getGoogleRedirectUri(req);
  const oauthClient = new google.auth.OAuth2(
    ENV.googleClientId,
    ENV.googleClientSecret,
    callbackUri
  );

  try {
    const redirectTo = sanitizeRedirectPath(
      safeStringValue(
        decodeURIComponent(
          getCookieValue(req, GOOGLE_OAUTH_REDIRECT_COOKIE) || "%2F"
        )
      ) || "/"
    );
    const expectedNonce = getCookieValue(req, GOOGLE_OAUTH_NONCE_COOKIE);

    const { tokens } = await oauthClient.getToken({ code, redirect_uri: callbackUri });
    const idToken = tokens.id_token;

    if (!idToken) {
      res.status(400).json({ error: "Missing id_token in token response" });
      return;
    }

    const ticket = await oauthClient.verifyIdToken({
      idToken,
      audience: ENV.googleClientId,
    });
    const payload = ticket.getPayload();

    if (!payload) {
      res.status(400).json({ error: "Invalid Google ID token payload" });
      return;
    }

    if (!GOOGLE_ALLOWED_ISSUERS.has(payload.iss ?? "")) {
      res.status(400).json({ error: "Invalid Google token issuer" });
      return;
    }

    const aud = payload.aud as string | string[] | undefined;
    const audienceMatched =
      typeof aud === "string"
        ? aud === (ENV.googleClientId ?? "")
        : Array.isArray(aud)
          ? aud.includes(ENV.googleClientId ?? "")
          : false;

    if (!audienceMatched) {
      res.status(400).json({ error: "Invalid token audience" });
      return;
    }

    if (payload.email_verified !== true) {
      res.status(403).json({ error: "Google email is not verified" });
      return;
    }

    if (!payload.sub) {
      res.status(400).json({ error: "Google ID token missing subject" });
      return;
    }

    if (!expectedNonce || payload.nonce !== expectedNonce) {
      res.status(400).json({ error: "Invalid nonce" });
      return;
    }

    const email = safeStringValue(payload.email);
    if (!email) {
      res.status(400).json({ error: "Google account missing email" });
      return;
    }

    const openId = `google:${payload.sub}`;
    const name = safeStringValue(payload.name) ?? email.split("@")[0];

    await db.upsertUser({
      openId,
      name,
      email,
      loginMethod: "google",
      lastSignedIn: new Date().toISOString(),
    });

    const dbUser = await db.getUserByOpenId(openId);

    if (dbUser && dbUser.isBanned === 1) {
      res.status(403).send(`
        <!DOCTYPE html><html lang="zh-TW"><head><meta charset="UTF-8"><title>帳號已封鎖</title>
        <style>
          body{font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#fef2f2;}
          .box{background:#fff;border:1px solid #fca5a5;border-radius:12px;padding:40px;max-width:480px;text-align:center;}
          h1{color:#dc2626;font-size:1.5rem;margin-bottom:12px;}p{color:#374151;line-height:1.6;}
        </style>
        </head>
        <body>
          <div class="box">
            <h1>🚫 帳號已被封鎖</h1>
            <p>您的 Google 帳號已被管理員停用，無法登入系統。</p>
          </div>
        </body>
        </html>
      `);
      return;
    }

    const sessionToken = await sdk.createSessionToken(openId, {
      name,
      expiresInMs: ONE_YEAR_MS,
    });

    const cookieOptions = getSessionCookieOptions(req);
    res.cookie(COOKIE_NAME, sessionToken, {
      ...cookieOptions,
      maxAge: ONE_YEAR_MS,
    });

    clearGoogleOAuthCookies(req, res);
    res.redirect(302, redirectTo);
  } catch (error) {
    console.error("[Google OAuth] Callback failed", error);
    if (!res.headersSent) {
      clearGoogleOAuthCookies(req, res);
      return res.status(500).json({ error: "Google OAuth callback failed" });
    }
  } finally {
    if (!res.headersSent) {
      clearGoogleOAuthCookies(req, res);
    }
  }
}

export function isGoogleOAuthRouteReady() {
  return isGoogleOAuthConfigured();
}
