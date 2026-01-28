import { describe, it, expect } from 'vitest';
import { createOAuth2Client, getAuthUrl } from './googleDrive';

describe('Google Drive OAuth Configuration', () => {
  it('should have valid Google OAuth credentials', () => {
    // 驗證環境變數是否存在
    expect(process.env.GOOGLE_CLIENT_ID).toBeDefined();
    expect(process.env.GOOGLE_CLIENT_SECRET).toBeDefined();
    
    // 驗證環境變數格式是否正確
    expect(process.env.GOOGLE_CLIENT_ID).toContain('.apps.googleusercontent.com');
    expect(process.env.GOOGLE_CLIENT_SECRET).toMatch(/^GOCSPX-/);
  });

  it('should create OAuth2 client successfully', () => {
    // 驗證是否能成功創建 OAuth2 客戶端
    const oauth2Client = createOAuth2Client();
    expect(oauth2Client).toBeDefined();
    
    // 驗證 OAuth2 客戶端的配置
    expect(oauth2Client._clientId).toBe(process.env.GOOGLE_CLIENT_ID);
    expect(oauth2Client._clientSecret).toBe(process.env.GOOGLE_CLIENT_SECRET);
  });

  it('should generate valid auth URL', () => {
    // 生成授權 URL
    const authUrl = getAuthUrl();
    
    // 驗證 URL 格式
    expect(authUrl).toContain('https://accounts.google.com/o/oauth2/v2/auth');
    expect(authUrl).toContain('client_id=');
    expect(authUrl).toContain('scope=');
    expect(authUrl).toContain('access_type=offline');
  });
});
