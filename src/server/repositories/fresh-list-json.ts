import "server-only";
import { sql, type SQL, type SQLWrapper } from "drizzle-orm";

/** Aggregate only explicit fields. Each caller supplies its existing exact
 * tenant + candidate-ID predicates and deterministic child order. No broad
 * joined row multiplication, client values as identifiers, or cached results.
 * PostgreSQL returns the two independent child sets in one current statement. */
export function orderedScopedRowsJson(
  table: SQLWrapper,
  fields: Readonly<Record<string, SQLWrapper>>,
  scope: SQL,
  order: readonly SQLWrapper[],
): SQL<unknown> {
  const args=Object.entries(fields).flatMap(([name,column])=>[sql`${name}::text`,sql`${column}`]);
  return sql`coalesce((
    select jsonb_agg(jsonb_build_object(${sql.join(args,sql`, `)}) order by ${sql.join([...order],sql`, `)})
    from ${table} where ${scope}
  ), '[]'::jsonb)`;
}

/** pg normally maps timestamp columns to Date. JSON transport needs that one
 * explicit conversion before the exact existing canonical row validators.
 * The shape must be exactly the declared projection, not an arbitrary object. */
export function decodeScopedJsonRows<T>(
  value: unknown,
  fields: Readonly<Record<string, SQLWrapper>>,
  dateFields: Readonly<Record<string, boolean>>,
): T[] | null {
  if (!Array.isArray(value)) return null;
  const expected=Object.keys(fields);
  const out:T[]=[];
  for (const raw of value) {
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
    const row=raw as Record<string,unknown>;
    if (Object.keys(row).length!==expected.length || expected.some(key=>!Object.hasOwn(row,key))) return null;
    const copy={...row};
    for (const [key,nullable] of Object.entries(dateFields)) {
      const field=row[key];
      if (field===null && nullable) continue;
      if (typeof field!=="string" || !/^\d{4,}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(field)) return null;
      const date=new Date(field);
      if (!Number.isFinite(date.getTime())) return null;
      copy[key]=date;
    }
    out.push(copy as T);
  }
  return out;
}
