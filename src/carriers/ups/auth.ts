export interface TokenResult {
  accessToken: string;
  expiresInSeconds: number;
}

export interface UpsAuthConfig {
  clientId: string;
  clientSecret: string;
  tokenUrl: string;
  /** Consider token expired this many ms before actual expiry (buffer). */
  cacheBufferMs: number;
}

export interface HttpClient {
  post(
    url: string,
    body: unknown,
    headers?: Record<string, string>
  ): Promise<{ status: number; data: unknown }>;
}

/**
 * Acquires and caches UPS OAuth 2.0 client_credentials token.
 * Transparent refresh: getValidToken() returns a valid token, refreshing if expired.
 */
export class UpsTokenManager {
  private readonly config: UpsAuthConfig;
  private readonly http: HttpClient;
  private cachedToken: string | null = null;
  private expiresAt: number = 0;

  constructor(config: UpsAuthConfig, http: HttpClient) {
    this.config = config;
    this.http = http;
  }

  /** Returns a valid access token, fetching or refreshing as needed. */
  async getValidToken(): Promise<string> {
    if (this.isTokenValid()) return this.cachedToken!;
    await this.refreshToken();
    return this.cachedToken!;
  }

  /** Force refresh (e.g. after 401). */
  async refreshToken(): Promise<void> {
    const { clientId, clientSecret, tokenUrl } = this.config;
    const body = new URLSearchParams({ grant_type: 'client_credentials' });
    const auth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');

    const { status, data } = await this.http.post(tokenUrl, body.toString(), {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${auth}`,
    });

    if (status !== 200) {
      const message = typeof data === 'object' && data !== null && 'error_description' in (data as Record<string, unknown>)
        ? (data as { error_description?: string }).error_description
        : `OAuth token request failed with status ${status}`;
      const err = new Error(message) as Error & { code?: string; statusCode?: number };
      err.code = 'AUTH_FAILURE';
      err.statusCode = status;
      throw err;
    }

    const parsed = data as Record<string, unknown>;
    const accessToken = parsed.access_token;
    const expiresIn = parsed.expires_in;

    if (typeof accessToken !== 'string') {
      throw new Error('AUTH_FAILURE: Invalid token response (missing access_token)');
    }
    const expiresInSeconds = typeof expiresIn === 'number' ? expiresIn : Number(expiresIn) || 3600;

    this.cachedToken = accessToken;
    this.expiresAt = Date.now() + expiresInSeconds * 1000 - this.config.cacheBufferMs;
  }

  private isTokenValid(): boolean {
    return Boolean(this.cachedToken && Date.now() < this.expiresAt);
  }

  /** Clear cached token (e.g. for tests). */
  clearCache(): void {
    this.cachedToken = null;
    this.expiresAt = 0;
  }
}
