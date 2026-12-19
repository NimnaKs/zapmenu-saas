/**
 * Server-only Paddle Node SDK helper.
 * NEVER import this file from any 'use client' module.
 */

import { Environment, Paddle } from '@paddle/paddle-node-sdk';

export function getPaddleServerEnvironment() {
  const raw = (process.env.PADDLE_ENVIRONMENT || process.env.NEXT_PUBLIC_PADDLE_ENVIRONMENT || '').trim();
  if (raw === 'sandbox') return Environment.sandbox;
  if (raw === 'production') return Environment.production;
  throw new Error(
    'PADDLE_ENVIRONMENT (or NEXT_PUBLIC_PADDLE_ENVIRONMENT) must be explicitly set to "sandbox" or "production".'
  );
}

export function getPaddleWebhookSecret() {
  const secret = process.env.PADDLE_WEBHOOK_SECRET?.trim();
  if (!secret) {
    throw new Error(
      'PADDLE_WEBHOOK_SECRET is not set. Add your Paddle notification destination signing secret (pdl_ntfset_...) to .env.local.'
    );
  }
  return secret;
}

export function getPaddleApiKey() {
  const apiKey = process.env.PADDLE_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'PADDLE_API_KEY is not set. Add your Paddle server-side API key to .env.local.'
    );
  }
  return apiKey;
}

let cachedClient = null;
let cachedKey = '';

export function getPaddleServerClient() {
  const environment = getPaddleServerEnvironment();
  const apiKey = getPaddleApiKey();
  const cacheKey = `${environment}:${apiKey}`;
  if (cachedClient && cachedKey === cacheKey) {
    return cachedClient;
  }
  cachedClient = new Paddle(apiKey, { environment });
  cachedKey = cacheKey;
  return cachedClient;
}

/**
 * Verifies a Paddle webhook signature against the raw request body using the
 * official Paddle SDK (`paddle.webhooks.unmarshal`).
 *
 * Note: Uses PADDLE_WEBHOOK_SECRET (the notification signing secret), never the API key.
 */
export async function verifyPaddleWebhook(rawBody, signature) {
  if (typeof rawBody !== 'string' || rawBody.length === 0) {
    throw new Error('Missing raw webhook request body.');
  }
  if (typeof signature !== 'string' || signature.trim().length === 0) {
    throw new Error('Missing Paddle-Signature header.');
  }

  const secret = getPaddleWebhookSecret();
  const environment = getPaddleServerEnvironment();
  // unmarshal verifies HMAC-SHA256 locally with `secret`; pass PADDLE_API_KEY if present,
  // or a non-network placeholder so signature verification never confuses API key with signing secret.
  const apiKey = process.env.PADDLE_API_KEY?.trim() || 'webhook-verify-only';
  const paddle = new Paddle(apiKey, { environment });

  return paddle.webhooks.unmarshal(rawBody, secret, signature);
}
