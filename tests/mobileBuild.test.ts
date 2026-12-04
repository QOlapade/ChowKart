import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { apiUrl, DEFAULT_MOBILE_API_ORIGIN, resolveApiBaseUrl } from '../src/lib/apiBase.js';
import { corsHeadersFor, isAllowedCorsOrigin } from '../server/cors.js';

const ROOT = path.resolve(import.meta.dirname, '..');

test('apiUrl keeps relative paths on web and routes Capacitor native builds to Vercel backend', () => {
  assert.equal(resolveApiBaseUrl({ envBaseUrl: '', isNative: false }), '');
  assert.equal(apiUrl('/api/chowie/chat', { envBaseUrl: '', isNative: false }), '/api/chowie/chat');

  assert.equal(
    resolveApiBaseUrl({ envBaseUrl: '', isNative: true }),
    DEFAULT_MOBILE_API_ORIGIN
  );
  assert.equal(
    apiUrl('/api/chowie/chat', { envBaseUrl: '', isNative: true }),
    'https://chowkart-chi.vercel.app/api/chowie/chat'
  );
  assert.equal(
    apiUrl('api/account/delete', { envBaseUrl: 'https://staging.chowkart.app/', isNative: false }),
    'https://staging.chowkart.app/api/account/delete'
  );
});

test('CORS allowlist permits Capacitor Android/iOS origins and rejects arbitrary third-party origins', () => {
  assert.equal(isAllowedCorsOrigin('https://localhost'), true);
  assert.equal(isAllowedCorsOrigin('http://localhost'), true);
  assert.equal(isAllowedCorsOrigin('capacitor://localhost'), true);
  assert.equal(isAllowedCorsOrigin('https://chowkart-chi.vercel.app'), true);
  assert.equal(isAllowedCorsOrigin('https://evil.example.com'), false);
  assert.equal(isAllowedCorsOrigin(null), false);

  const okHeaders = corsHeadersFor('https://localhost');
  assert.equal(okHeaders['Access-Control-Allow-Origin'], 'https://localhost');
  assert.equal(okHeaders['Vary'], 'Origin');
  assert.ok(okHeaders['Access-Control-Allow-Headers'].includes('Authorization'));

  const blockedHeaders = corsHeadersFor('https://evil.example.com');
  assert.deepEqual(blockedHeaders, {});
});

test('Capacitor Android & iOS projects, permissions, and GitHub Actions APK workflow are wired', () => {
  const capConfig = JSON.parse(fs.readFileSync(path.join(ROOT, 'capacitor.config.json'), 'utf8'));
  assert.equal(capConfig.appId, 'app.chowkart.mobile');
  assert.equal(capConfig.appName, 'ChowKart');
  assert.equal(capConfig.webDir, 'dist');
  assert.equal(capConfig.server.androidScheme, 'https');

  const manifest = fs.readFileSync(
    path.join(ROOT, 'android/app/src/main/AndroidManifest.xml'),
    'utf8'
  );
  assert.ok(manifest.includes('android.permission.INTERNET'));
  assert.ok(manifest.includes('android.permission.ACCESS_FINE_LOCATION'));

  const plist = fs.readFileSync(path.join(ROOT, 'ios/App/App/Info.plist'), 'utf8');
  assert.ok(plist.includes('NSLocationWhenInUseUsageDescription'));

  const workflow = fs.readFileSync(
    path.join(ROOT, '.github/workflows/mobile-build.yml'),
    'utf8'
  );
  assert.ok(workflow.includes('assembleDebug'));
  assert.ok(workflow.includes('ChowKart-Android-APK'));
  assert.ok(workflow.includes('ChowKart-iOS-Xcode-Project'));
  assert.equal(workflow.match(/vars\.VITE_SUPABASE_URL/g)?.length, 2);
  assert.equal(workflow.match(/vars\.VITE_SUPABASE_ANON_KEY/g)?.length, 2);
  assert.equal(workflow.match(/secrets\.VITE_SUPABASE_URL/g)?.length, 2);
  assert.equal(workflow.match(/secrets\.VITE_SUPABASE_ANON_KEY/g)?.length, 2);
  assert.equal(workflow.match(/URL="\$\{VAR_URL:-\$SECRET_URL\}"/g)?.length, 2);
  assert.equal(workflow.match(/KEY="\$\{VAR_KEY:-\$SECRET_KEY\}"/g)?.length, 2);
  assert.doesNotMatch(workflow, /secrets\.VITE_SUPABASE_URL \|\| vars\.VITE_SUPABASE_URL/);
  assert.equal(workflow.match(/exit 1/g)?.length, 2);
});
