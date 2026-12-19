import { NextResponse } from 'next/server';
import { verifyPaddleWebhook } from '../../../../lib/server/paddle.js';
import { processPaddleEvent } from '../../../../lib/server/paddle-webhook-handlers.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request) {
  // Always read the raw request body as text before verifying the HMAC signature.
  const rawBody = await request.text();
  const signature = request.headers.get('paddle-signature') || '';

  if (!rawBody || !signature) {
    return NextResponse.json(
      { error: 'Missing raw request body or Paddle-Signature header.' },
      { status: 400 }
    );
  }

  let event;
  try {
    event = await verifyPaddleWebhook(rawBody, signature);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid webhook signature.';
    const isConfigError =
      message.includes('PADDLE_WEBHOOK_SECRET') || message.includes('PADDLE_ENVIRONMENT');
    return NextResponse.json(
      { error: isConfigError ? 'Webhook verification is not configured.' : 'Invalid Paddle webhook signature.' },
      { status: isConfigError ? 500 : 401 }
    );
  }

  try {
    const result = await processPaddleEvent(event);
    return NextResponse.json({ received: true, ...result }, { status: 200 });
  } catch (err) {
    console.error('[paddle-webhook] Failed to process event:', event?.eventType, err);
    // Return 500 so Paddle retries delivery with exponential backoff.
    return NextResponse.json(
      { error: 'Failed to persist Paddle webhook event.' },
      { status: 500 }
    );
  }
}
