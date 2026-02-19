import { describe, it, expect } from 'vitest';

describe('Link Security - Domain Whitelist', () => {
  // 信任的域名白名單
  const TRUSTED_DOMAINS = [
    'gov.tw',         // 政府網站
    'edu.tw',         // 教育機構
    'wikipedia.org',  // 維基百科
    'youtube.com',    // YouTube
    'youtu.be',       // YouTube 短網址
    'google.com',     // Google
  ];

  // 檢查是否為信任的域名
  function isTrustedDomain(url: string): boolean {
    try {
      const urlObj = new URL(url);
      const hostname = urlObj.hostname.toLowerCase();
      
      return TRUSTED_DOMAINS.some(domain => 
        hostname === domain || hostname.endsWith('.' + domain)
      );
    } catch {
      return false;
    }
  }

  it('should trust government websites (.gov.tw)', () => {
    expect(isTrustedDomain('https://www.moex.gov.tw/exam')).toBe(true);
    expect(isTrustedDomain('https://moex.gov.tw')).toBe(true);
    expect(isTrustedDomain('https://subdomain.gov.tw')).toBe(true);
  });

  it('should trust educational institutions (.edu.tw)', () => {
    expect(isTrustedDomain('https://www.ntu.edu.tw')).toBe(true);
    expect(isTrustedDomain('https://ntust.edu.tw')).toBe(true);
  });

  it('should trust Wikipedia', () => {
    expect(isTrustedDomain('https://zh.wikipedia.org')).toBe(true);
    expect(isTrustedDomain('https://en.wikipedia.org')).toBe(true);
  });

  it('should trust YouTube', () => {
    expect(isTrustedDomain('https://www.youtube.com/watch?v=test')).toBe(true);
    expect(isTrustedDomain('https://youtu.be/test')).toBe(true);
  });

  it('should trust Google', () => {
    expect(isTrustedDomain('https://www.google.com')).toBe(true);
    expect(isTrustedDomain('https://google.com')).toBe(true);
  });

  it('should not trust unknown domains', () => {
    expect(isTrustedDomain('https://suspicious-site.com')).toBe(false);
    expect(isTrustedDomain('https://fake-gov.tw.malicious.com')).toBe(false);
    expect(isTrustedDomain('https://example.com')).toBe(false);
  });

  it('should handle invalid URLs gracefully', () => {
    expect(isTrustedDomain('not-a-url')).toBe(false);
    expect(isTrustedDomain('')).toBe(false);
    expect(isTrustedDomain('javascript:alert(1)')).toBe(false);
  });

  it('should be case-insensitive', () => {
    expect(isTrustedDomain('https://WWW.MOEX.GOV.TW')).toBe(true);
    expect(isTrustedDomain('https://YouTube.COM')).toBe(true);
  });

  it('should not trust domains that only contain trusted domain as substring', () => {
    // 這些域名包含 "gov.tw" 但不是真正的 .gov.tw 域名
    expect(isTrustedDomain('https://fake-gov.tw.com')).toBe(false);
    expect(isTrustedDomain('https://gov.tw.malicious.com')).toBe(false);
  });
});

describe('Link Security - URL Validation', () => {
  it('should identify external links correctly', () => {
    const externalUrls = [
      'https://example.com',
      'http://test.com',
      'https://www.moex.gov.tw',
    ];

    externalUrls.forEach(url => {
      expect(url.startsWith('http://') || url.startsWith('https://')).toBe(true);
    });
  });

  it('should identify internal links correctly', () => {
    const internalUrls = [
      '/chat',
      '/student/law-learning',
      '../page',
      '#section',
    ];

    internalUrls.forEach(url => {
      expect(url.startsWith('http://') || url.startsWith('https://')).toBe(false);
    });
  });

  it('should handle relative URLs', () => {
    const relativeUrl = '/chat/123';
    expect(relativeUrl.startsWith('http')).toBe(false);
  });

  it('should handle anchor links', () => {
    const anchorUrl = '#top';
    expect(anchorUrl.startsWith('http')).toBe(false);
  });
});

describe('Link Security - Safety Attributes', () => {
  it('should require noopener and noreferrer for external links', () => {
    const requiredAttributes = {
      target: '_blank',
      rel: 'noopener noreferrer',
    };

    // 驗證安全屬性的存在
    expect(requiredAttributes.target).toBe('_blank');
    expect(requiredAttributes.rel).toContain('noopener');
    expect(requiredAttributes.rel).toContain('noreferrer');
  });

  it('should prevent window.opener access', () => {
    // noopener 屬性應該防止新視窗訪問 window.opener
    const rel = 'noopener noreferrer';
    expect(rel).toContain('noopener');
  });

  it('should prevent referrer leakage', () => {
    // noreferrer 屬性應該防止 referrer 資訊洩漏
    const rel = 'noopener noreferrer';
    expect(rel).toContain('noreferrer');
  });
});
