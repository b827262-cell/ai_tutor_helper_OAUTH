export { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";

// Generate login URL at runtime so redirect URI reflects the current origin.
export const getLoginUrl = () => {
  const oauthPortalUrl = import.meta.env.VITE_OAUTH_PORTAL_URL;
  const appId = import.meta.env.VITE_APP_ID;
  
  // Local development can sign in without the external OAuth portal.
  if (!oauthPortalUrl || !appId) {
    if (import.meta.env.DEV) {
      return "/api/dev-login";
    }
    return "#";
  }
  
  const redirectUri = `${window.location.origin}/api/oauth/callback`;
  const state = btoa(redirectUri);

  const url = new URL(`${oauthPortalUrl}/app-auth`);
  url.searchParams.set("appId", appId);
  url.searchParams.set("redirectUri", redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("type", "signIn");

  return url.toString();
};

const isGoogleOAuthConfigured = () => Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);

export const isGoogleLoginEnabled = () => isGoogleOAuthConfigured();

const sanitizeRedirectTarget = (path?: string) => {
  if (!path || path === "#" || !path.startsWith("/")) {
    return "/";
  }

  if (path.startsWith("//")) {
    return "/";
  }

  return path;
};

export const getGoogleLoginUrl = (redirectTo = "/") => {
  if (!isGoogleOAuthConfigured()) {
    return undefined;
  }

  const safeRedirect = sanitizeRedirectTarget(redirectTo);
  const url = new URL("/api/auth/google", window.location.origin);
  url.searchParams.set("redirectTo", safeRedirect);
  return url.toString();
};

