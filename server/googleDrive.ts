import { google } from 'googleapis';
import { OAuth2Client } from 'google-auth-library';

/**
 * Google Drive 服務模組
 * 處理 OAuth 認證、檔案列表、檔案下載等功能
 */

// OAuth 設定（從環境變數讀取）
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const GOOGLE_REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3000/api/google-drive/callback';

// OAuth Scopes
const SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly', // 讀取 Drive 檔案
  'https://www.googleapis.com/auth/drive.metadata.readonly', // 讀取檔案 metadata
];

/**
 * 創建 OAuth2 客戶端
 */
export function createOAuth2Client(): OAuth2Client {
  return new google.auth.OAuth2(
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI
  );
}

/**
 * 取得 OAuth 授權 URL
 */
export function getAuthUrl(): string {
  const oauth2Client = createOAuth2Client();
  
  return oauth2Client.generateAuthUrl({
    access_type: 'offline', // 取得 refresh token
    scope: SCOPES,
    prompt: 'consent', // 強制顯示同意畫面（確保取得 refresh token）
  });
}

/**
 * 使用授權碼換取 token
 */
export async function getTokenFromCode(code: string) {
  const oauth2Client = createOAuth2Client();
  const { tokens } = await oauth2Client.getToken(code);
  
  return {
    accessToken: tokens.access_token!,
    refreshToken: tokens.refresh_token!,
    expiresAt: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
  };
}

/**
 * 使用 refresh token 更新 access token
 */
export async function refreshAccessToken(refreshToken: string) {
  const oauth2Client = createOAuth2Client();
  oauth2Client.setCredentials({ refresh_token: refreshToken });
  
  const { credentials } = await oauth2Client.refreshAccessToken();
  
  return {
    accessToken: credentials.access_token!,
    expiresAt: credentials.expiry_date ? new Date(credentials.expiry_date) : null,
  };
}

/**
 * 列出資料夾中的所有 PDF 檔案
 */
export async function listPdfFiles(accessToken: string, folderId: string) {
  const oauth2Client = createOAuth2Client();
  oauth2Client.setCredentials({ access_token: accessToken });
  
  const drive = google.drive({ version: 'v3', auth: oauth2Client });
  
  // 查詢資料夾中的 PDF 檔案
  const response = await drive.files.list({
    q: `'${folderId}' in parents and mimeType='application/pdf' and trashed=false`,
    fields: 'files(id, name, size, createdTime, modifiedTime)',
    pageSize: 1000, // 一次最多取得 1000 個檔案
  });
  
  return response.data.files || [];
}

/**
 * 下載檔案內容
 */
export async function downloadFile(accessToken: string, fileId: string): Promise<Buffer> {
  const oauth2Client = createOAuth2Client();
  oauth2Client.setCredentials({ access_token: accessToken });
  
  const drive = google.drive({ version: 'v3', auth: oauth2Client });
  
  const response = await drive.files.get(
    { fileId, alt: 'media' },
    { responseType: 'arraybuffer' }
  );
  
  return Buffer.from(response.data as ArrayBuffer);
}

/**
 * 取得資料夾資訊
 */
export async function getFolderInfo(accessToken: string, folderId: string) {
  const oauth2Client = createOAuth2Client();
  oauth2Client.setCredentials({ access_token: accessToken });
  
  const drive = google.drive({ version: 'v3', auth: oauth2Client });
  
  const response = await drive.files.get({
    fileId: folderId,
    fields: 'id, name, mimeType',
  });
  
  return response.data;
}

/**
 * 列出用戶的所有資料夾
 */
export async function listFolders(accessToken: string) {
  const oauth2Client = createOAuth2Client();
  oauth2Client.setCredentials({ access_token: accessToken });
  
  const drive = google.drive({ version: 'v3', auth: oauth2Client });
  
  const response = await drive.files.list({
    q: "mimeType='application/vnd.google-apps.folder' and trashed=false",
    fields: 'files(id, name)',
    pageSize: 100,
  });
  
  return response.data.files || [];
}
