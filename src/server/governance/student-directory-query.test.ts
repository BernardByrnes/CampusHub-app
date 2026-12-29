import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { emptyDirectoryFilters } from "@/domain/governance/student-directory";
import { studentDirectoryPageQuery } from "./student-directory-query";

const tenant = "10000000-0000-4000-8000-000000000001";
const admin = "10000000-0000-4000-8000-000000000002";
const alternate = "10000000-0000-4000-8000-000000000003";
const anchor = "10000000-0000-4000-8000-000000000004";
const compile = (input: Parameters<typeof studentDirectoryPageQuery>[2]) =>
  new PgDialect().sqlToQuery(studentDirectoryPageQuery(tenant, [admin, alternate], input));

describe("private student membership directory query", () => {
  it("projects only minimal columns and enforces tenant and bounded size in SQL", () => {
    const { sql, params } = compile(emptyDirectoryFilters);
    expect(sql).toContain("m.tenant_id = $1::uuid");
    expect(sql).toContain("u.id = m.identity_subject_id");
    expect(sql).toContain("c.tenant_id = m.tenant_id");
    expect(sql).toContain("p.tenant_id = m.tenant_id");
    expect(sql).toContain("order by lower(btrim(u.name)) collate \"C\" asc, m.id asc");
    expect(sql).not.toMatch(/offset|email|password|secret|count\(|select\s+\*/i);
    expect(params).toEqual([tenant, admin, alternate, 21]);
  });
  it("binds literal search and same-filter current-tenant exact anchor for both page directions", () => {
    const filters = { ...emptyDirectoryFilters, name: "Al%pha_", status: "verified" } as const;
    const next = compile({ ...filters, cursor: { direction: "next", anchor } });
    const prev = compile({ ...filters, cursor: { direction: "previous", anchor } });
    expect(next.sql).not.toContain(filters.name);
    expect(next.params).toEqual([tenant, admin, alternate, "verified", "Al\\%pha\\_%", tenant, admin, alternate, "verified", "Al\\%pha\\_%", anchor, 21]);
    expect(next.sql).toContain('collate "C", m.id) >');
    expect(prev.sql).toContain('collate "C", m.id) <');
    expect(prev.sql).toContain('collate "C" desc, m.id desc');
  });
});
