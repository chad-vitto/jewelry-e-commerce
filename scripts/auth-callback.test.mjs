import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const callbackPath = new URL('../app/auth/callback.tsx', import.meta.url);
const authStorePath = new URL('../store/authStore.ts', import.meta.url);

test('email callback preserves Router parameters when a cold-start URL is incomplete', async () => {
  const callback = await readFile(callbackPath, 'utf8');

  assert.match(callback, /Linking\.getInitialURL\(\)/);
  assert.match(callback, /Linking\.addEventListener\('url'/);
  assert.match(callback, /code: linkedParams\?\.code \?\? routerParams\.code/);
  assert.match(callback, /accessToken: linkedParams\?\.accessToken \?\? routerParams\.accessToken/);
  assert.match(callback, /refreshToken: linkedParams\?\.refreshToken \?\? routerParams\.refreshToken/);
});

test('email callback supports PKCE, signup and email OTP, and fragment sessions without logging credentials', async () => {
  const callback = await readFile(callbackPath, 'utf8');
  const authStore = await readFile(authStorePath, 'utf8');

  assert.match(callback, /tokenHash: value\('token_hash'\)/);
  assert.match(callback, /accessToken: value\('access_token'\)/);
  assert.match(callback, /refreshToken: value\('refresh_token'\)/);
  assert.match(authStore, /exchangeCodeForSession\(code\)/);
  assert.match(authStore, /type === 'email' \|\| type === 'signup' \? type : null/);
  assert.match(authStore, /verifyOtp\(\{[\s\S]*?token_hash: tokenHash,[\s\S]*?type: verifyType/);
  assert.match(authStore, /setSession\(\{[\s\S]*?access_token: accessToken,[\s\S]*?refresh_token: refreshToken/);
  assert.doesNotMatch(callback, /console\.(?:log|warn|error)\([^)]*\b(?:params|code|tokenHash|accessToken|refreshToken)\b/);
});
