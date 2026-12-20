import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import { env } from "../config/env.js";
import { unauthorized } from "./errors.js";

export interface SupabaseAuthPayload extends JWTPayload {
  sub: string;
  email?: string;
  user_metadata?: {
    username?: string;
    full_name?: string;
    avatar_url?: string;
    [key: string]: unknown;
  };
}

const jwks = createRemoteJWKSet(new URL(`${env.supabaseUrl}/auth/v1/.well-known/jwks.json`));
const issuer = `${env.supabaseUrl}/auth/v1`;
const hsKey = env.supabaseJwtSecret ? new TextEncoder().encode(env.supabaseJwtSecret) : null;

/**
 * Verify a Supabase access token.
 * Uses the project's JWKS endpoint (asymmetric keys) by default, or the legacy
 * HS256 JWT secret when SUPABASE_JWT_SECRET is configured.
 */
export async function verifySupabaseToken(token: string): Promise<SupabaseAuthPayload> {
  try {
    const { payload } = hsKey
      ? await jwtVerify(token, hsKey, { issuer, audience: "authenticated" })
      : await jwtVerify(token, jwks, { issuer, audience: "authenticated" });
    if (!payload.sub) throw new Error("missing sub");
    return payload as SupabaseAuthPayload;
  } catch {
    throw unauthorized("Invalid or expired token");
  }
}
