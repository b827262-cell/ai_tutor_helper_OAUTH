#!/usr/bin/env node
/**
 * Post-build script: Remove manus-runtime injected script from index.html
 * The vite-plugin-manus-runtime injects ~360KB of JS into index.html even in production,
 * which causes deployment timeouts. This script removes it after build.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const indexPath = path.resolve(__dirname, '../dist/public/index.html');

if (!fs.existsSync(indexPath)) {
  console.log('index.html not found, skipping postbuild cleanup');
  process.exit(0);
}

let html = fs.readFileSync(indexPath, 'utf-8');
const originalSize = Buffer.byteLength(html, 'utf-8');

// Remove the manus-runtime script tag (id="manus-runtime") and its content
// It's a large inline script injected by vite-plugin-manus-runtime
html = html.replace(/<script[^>]*id="manus-runtime"[^>]*>[\s\S]*?<\/script>/g, '');

const newSize = Buffer.byteLength(html, 'utf-8');
fs.writeFileSync(indexPath, html, 'utf-8');

console.log(`✓ Postbuild cleanup: index.html reduced from ${Math.round(originalSize/1024)}KB to ${Math.round(newSize/1024)}KB`);
