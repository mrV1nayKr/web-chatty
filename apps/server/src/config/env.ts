import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().default(4000),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  // Supabase Auth (identity provider). JWTs are verified via JWKS by default;
  // set SUPABASE_JWT_SECRET only if the project still uses the legacy HS256 secret.
  SUPABASE_URL: z.string().url("SUPABASE_URL must be a valid URL"),
  SUPABASE_JWT_SECRET: z.string().optional(),
  CLIENT_ORIGIN: z.string().default("http://localhost:3000"),
  // WebRTC TURN server (optional). Provide a coturn/managed TURN URL + credentials.
  // Credentials are only served to authenticated users via /api/calls/ice-servers.
  TURN_URLS: z.string().optional(), // comma-separated turn:/turns: URLs
  TURN_USERNAME: z.string().optional(),
  TURN_CREDENTIAL: z.string().optional(),
  COOKIE_SECURE: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment configuration:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = {
  port: parsed.data.PORT,
  nodeEnv: parsed.data.NODE_ENV,
  mongodbUri: parsed.data.MONGODB_URI,
  supabaseUrl: parsed.data.SUPABASE_URL.replace(/\/+$/, ""),
  supabaseJwtSecret: parsed.data.SUPABASE_JWT_SECRET,
  clientOrigins: parsed.data.CLIENT_ORIGIN.split(",").map((o) => o.trim()).filter(Boolean),
  turnUrls: parsed.data.TURN_URLS?.split(",").map((u) => u.trim()).filter(Boolean) ?? [],
  turnUsername: parsed.data.TURN_USERNAME,
  turnCredential: parsed.data.TURN_CREDENTIAL,
  cookieSecure: parsed.data.COOKIE_SECURE,
} as const;
