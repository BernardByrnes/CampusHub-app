import { describe, expect, it } from "vitest";

import { parseServerEnv } from "./env-schema";

describe("server environment validation", () => {
  it("rejects missing DATABASE_URL", () => {
    expect(() => parseServerEnv({ NODE_ENV: "test" })).toThrow();
  });

  it("rejects non-PostgreSQL connection URLs", () => {
    expect(() =>
      parseServerEnv({
        DATABASE_URL: "https://example.invalid/database",
        NODE_ENV: "test",
      }),
    ).toThrow();
  });

  it("accepts a PostgreSQL URL and defaults NODE_ENV", () => {
    expect(
      parseServerEnv({
        DATABASE_URL: "postgresql://user:placeholder@localhost:5432/campushub",
      }),
    ).toEqual({
      DATABASE_URL: "postgresql://user:placeholder@localhost:5432/campushub",
      CAMPUSHUB_AUTH_ENGINEERING_MODE: false,
      NODE_ENV: "development",
    });
  });

  it("keeps engineering Auth disabled unless explicitly enabled with an origin and secret", () => {
    expect(() =>
      parseServerEnv({
        DATABASE_URL: "postgresql://user:placeholder@localhost:5432/campushub",
        CAMPUSHUB_AUTH_ENGINEERING_MODE: "true",
        NODE_ENV: "test",
      }),
    ).toThrow();

    expect(
      parseServerEnv({
        DATABASE_URL: "postgresql://user:placeholder@localhost:5432/campushub",
        CAMPUSHUB_AUTH_ENGINEERING_MODE: "true",
        CAMPUSHUB_AUTH_URL: "http://localhost:3000",
        CAMPUSHUB_AUTH_SECRET: "a".repeat(32),
        NODE_ENV: "test",
      }).CAMPUSHUB_AUTH_ENGINEERING_MODE,
    ).toBe(true);
  });

  it("rejects a path-bearing Auth URL and production engineering mode", () => {
    expect(() =>
      parseServerEnv({
        DATABASE_URL: "postgresql://user:placeholder@localhost:5432/campushub",
        CAMPUSHUB_AUTH_ENGINEERING_MODE: "true",
        CAMPUSHUB_AUTH_URL: "https://auth.example.invalid/path",
        CAMPUSHUB_AUTH_SECRET: "a".repeat(32),
        NODE_ENV: "test",
      }),
    ).toThrow();

    expect(() =>
      parseServerEnv({
        DATABASE_URL: "postgresql://user:placeholder@localhost:5432/campushub",
        CAMPUSHUB_AUTH_ENGINEERING_MODE: "true",
        CAMPUSHUB_AUTH_URL: "https://auth.example.invalid",
        CAMPUSHUB_AUTH_SECRET: "a".repeat(32),
        NODE_ENV: "production",
      }),
    ).toThrow();
  });
});
