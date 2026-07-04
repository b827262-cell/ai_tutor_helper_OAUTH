import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import type { Express, Request, Response } from "express";
import * as db from "../db";
import { getSessionCookieOptions } from "./cookies";
import { handleGoogleLoginCallback, handleGoogleLoginStart } from "./googleOAuth";
import { sdk } from "./sdk";

function getQueryParam(req: Request, key: string): string | undefined {
  const value = req.query[key];
  return typeof value === "string" ? value : undefined;
}

export function registerOAuthRoutes(app: Express) {
  app.get("/api/dev-login", async (req: Request, res: Response) => {
    if (process.env.NODE_ENV !== "development") {
      res.status(404).json({ error: "Not found" });
      return;
    }

    try {
      const openId = "local-dev-admin";
      const name = "本機開發管理員";

      await db.upsertUser({
        openId,
        name,
        email: "dev-admin@local.test",
        loginMethod: "dev",
        role: "admin",
        lastSignedIn: new Date().toISOString(),
      });

      const sessionToken = await sdk.createSessionToken(openId, {
        name,
        expiresInMs: ONE_YEAR_MS,
      });

      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });
      res.redirect(302, "/");
    } catch (error) {
      console.error("[OAuth] Dev login failed", error);
      res.status(500).json({ error: "Dev login failed" });
    }
  });

  app.get("/api/oauth/callback", async (req: Request, res: Response) => {
    const code = getQueryParam(req, "code");
    const state = getQueryParam(req, "state");

    if (!code || !state) {
      res.status(400).json({ error: "code and state are required" });
      return;
    }

    try {
      const tokenResponse = await sdk.exchangeCodeForToken(code, state);
      const userInfo = await sdk.getUserInfo(tokenResponse.accessToken);

      if (!userInfo.openId) {
        res.status(400).json({ error: "openId missing from user info" });
        return;
      }

      await db.upsertUser({
        openId: userInfo.openId,
        name: userInfo.name || null,
        email: userInfo.email ?? null,
        loginMethod: userInfo.loginMethod ?? userInfo.platform ?? null,
        lastSignedIn: new Date().toISOString(),
      });

      // 封鎖檢查：若帳號已被封鎖，拒絕登入
      const existingUser = await db.getUserByOpenId(userInfo.openId);
      if (existingUser && (existingUser as any).isBanned === 1) {
        const reason = (existingUser as any).banReason || "您的帳號已被管理員封鎖";
        res.status(403).send(`
          <!DOCTYPE html><html lang="zh-TW"><head><meta charset="UTF-8"><title>帳號已封鎖</title>
          <style>body{font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#fef2f2;}
          .box{background:#fff;border:1px solid #fca5a5;border-radius:12px;padding:40px;max-width:480px;text-align:center;}
          h1{color:#dc2626;font-size:1.5rem;margin-bottom:12px;}p{color:#374151;line-height:1.6;}
          .reason{background:#fef2f2;border-radius:8px;padding:12px;margin:16px 0;color:#991b1b;font-size:0.9rem;}
          </style></head><body><div class="box">
          <h1>🚫 帳號已被封鎖</h1>
          <p>您的帳號已被管理員停用，無法登入系統。</p>
          <div class="reason">原因：${reason}</div>
          <p style="font-size:0.85rem;color:#6b7280;">如有疑問請聯繫管理員。</p>
          </div></body></html>
        `);
        return;
      }

      const sessionToken = await sdk.createSessionToken(userInfo.openId, {
        name: userInfo.name || "",
        expiresInMs: ONE_YEAR_MS,
      });

      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });

      res.redirect(302, "/");
    } catch (error) {
      console.error("[OAuth] Callback failed", error);
      res.status(500).json({ error: "OAuth callback failed" });
    }
  });

  app.get("/api/auth/google", async (req: Request, res: Response) => {
    await handleGoogleLoginStart(req, res);
  });

  app.get("/api/auth/google/callback", async (req: Request, res: Response) => {
    await handleGoogleLoginCallback(req, res);
  });
}
