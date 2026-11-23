import { z } from "zod";

const postgresConnectionString = z
  .string()
  .trim()
  .min(1, "DATABASE_URL is required")
  .refine(
    (value) => {
      try {
        const protocol = new URL(value).protocol;
        return protocol === "postgres:" || protocol === "postgresql:";
      } catch {
        return false;
      }
    },
    "DATABASE_URL must be a valid PostgreSQL connection URL",
  );

function isExplicitAuthOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      url.username === "" &&
      url.password === "" &&
      url.pathname === "/" &&
      url.search === "" &&
      url.hash === ""
    );
  } catch {
    return false;
  }
}

export const serverEnvSchema = z.object({
  DATABASE_URL: postgresConnectionString,
  DATABASE_MIGRATION_URL: postgresConnectionString.optional(),
  AUDIT_INTEGRITY_KEY: z.string().trim().min(1).optional(),
  AUDIT_INTEGRITY_KEY_VERSION: z
    .string()
    .trim()
    .regex(/^\d+$/, "AUDIT_INTEGRITY_KEY_VERSION must be a positive integer")
    .optional(),
  AUDIT_INTEGRITY_KEYRING: z.string().trim().min(1).optional(),
  CAMPUSHUB_AUTH_ENGINEERING_MODE: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  CAMPUSHUB_AUTH_URL: z
    .string()
    .trim()
    .url()
    .refine(
      isExplicitAuthOrigin,
      "CAMPUSHUB_AUTH_URL must be an explicit HTTP or HTTPS origin",
    )
    .optional(),
  CAMPUSHUB_AUTH_SECRET: z.string().trim().min(32).optional(),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
}).superRefine((environment, context) => {
  if (!environment.CAMPUSHUB_AUTH_ENGINEERING_MODE) {
    return;
  }

  if (!environment.CAMPUSHUB_AUTH_URL) {
    context.addIssue({
      code: "custom",
      path: ["CAMPUSHUB_AUTH_URL"],
      message: "CAMPUSHUB_AUTH_URL is required when engineering Auth is enabled",
    });
  }

  if (!environment.CAMPUSHUB_AUTH_SECRET) {
    context.addIssue({
      code: "custom",
      path: ["CAMPUSHUB_AUTH_SECRET"],
      message: "CAMPUSHUB_AUTH_SECRET is required when engineering Auth is enabled",
    });
  }

  if (environment.NODE_ENV === "production") {
    context.addIssue({
      code: "custom",
      path: ["CAMPUSHUB_AUTH_ENGINEERING_MODE"],
      message: "Engineering Auth mode cannot be enabled in production",
    });
  }
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function parseServerEnv(
  rawEnvironment: Readonly<Record<string, string | undefined>>,
): ServerEnv {
  return serverEnvSchema.parse(rawEnvironment);
}
