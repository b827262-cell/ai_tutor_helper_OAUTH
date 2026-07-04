import { Express } from 'express';
import { getTokenFromCode } from './googleDrive';

/**
 * 註冊 Google Drive OAuth 路由
 * 處理 OAuth 回調並將 token 傳遞給前端
 */
export function registerGoogleDriveRoutes(app: Express) {
  /**
   * OAuth 回調端點
   * Google 會重新導向到這個 URL，並帶上 code 參數
   */
  app.get('/api/google-drive/callback', async (req, res) => {
    try {
      const { code, error } = req.query;

      // 如果用戶拒絕授權
      if (error) {
        console.error('[Google Drive OAuth] User denied access:', error);
        return res.send(`
          <html>
            <body>
              <h1>授權失敗</h1>
              <p>您已拒絕授權 Google Drive 存取權限。</p>
              <script>
                // 通知父視窗授權失敗
                if (window.opener) {
                  window.opener.postMessage({ 
                    type: 'google-drive-auth-error', 
                    error: '${error}' 
                  }, '*');
                  window.close();
                }
              </script>
            </body>
          </html>
        `);
      }

      // 如果沒有 code 參數
      if (!code || typeof code !== 'string') {
        console.error('[Google Drive OAuth] Missing authorization code');
        return res.status(400).send('Missing authorization code');
      }

      console.log('[Google Drive OAuth] Received authorization code');

      // 使用 code 換取 token
      const tokens = await getTokenFromCode(code);
      console.log('[Google Drive OAuth] Successfully obtained tokens');

      // 返回 HTML 頁面，使用 postMessage 將 token 傳遞給前端
      res.send(`
        <html>
          <body>
            <h1>授權成功！</h1>
            <p>正在返回應用程式...</p>
            <script>
              // 通知父視窗授權成功
              if (window.opener) {
                window.opener.postMessage({
                  type: 'google-drive-auth-success',
                  accessToken: '${tokens.accessToken}',
                  refreshToken: '${tokens.refreshToken || ''}',
                  expiresAt: '${tokens.expiresAt?.toISOString() || ''}'
                }, '*');
                window.close();
              } else {
                document.body.innerHTML = '<h1>授權成功！</h1><p>請關閉此視窗並返回應用程式。</p>';
              }
            </script>
          </body>
        </html>
      `);
    } catch (error) {
      console.error('[Google Drive OAuth] Error handling callback:', error);
      res.status(500).send(`
        <html>
          <body>
            <h1>授權失敗</h1>
            <p>處理授權時發生錯誤，請稍後再試。</p>
            <script>
              if (window.opener) {
                window.opener.postMessage({ 
                  type: 'google-drive-auth-error', 
                  error: 'Internal server error' 
                }, '*');
                window.close();
              }
            </script>
          </body>
        </html>
      `);
    }
  });
}
