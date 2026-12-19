/**
 * Paddle Billing client configuration.
 *
 * Reads ONLY public browser-safe variables (NEXT_PUBLIC_*).
 * Server-side Paddle API keys must NEVER be imported or referenced here.
 *
 * Fails loudly when NEXT_PUBLIC_PADDLE_ENVIRONMENT is unset or invalid, or when
 * the client-side token is missing or mismatched with the chosen environment.
 */

export function getPaddleClientConfig() {
  const rawEnv = process.env.NEXT_PUBLIC_PADDLE_ENVIRONMENT?.trim();

  if (rawEnv !== 'sandbox' && rawEnv !== 'production') {
    throw new Error(
      'NEXT_PUBLIC_PADDLE_ENVIRONMENT must be explicitly set to "sandbox" or "production" in .env.local.'
    );
  }

  const token = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN?.trim();

  if (!token) {
    throw new Error(
      `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN is not set. Add your Paddle ${rawEnv} client-side token (${rawEnv === 'sandbox' ? 'test_...' : 'live_...'}) to .env.local and restart the server.`
    );
  }

  const expectedPrefix = rawEnv === 'sandbox' ? 'test_' : 'live_';
  if (!token.startsWith(expectedPrefix)) {
    throw new Error(
      `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN must start with "${expectedPrefix}" when NEXT_PUBLIC_PADDLE_ENVIRONMENT is "${rawEnv}".`
    );
  }

  return {
    environment: rawEnv,
    token,
  };
}
