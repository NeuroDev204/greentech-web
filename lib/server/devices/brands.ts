import { query } from "../db.ts";
import { fromPG } from "../pgerr.ts";

export type Brand = { _id: string; name: string; deviceCount: number };

async function run(sql: string, params: unknown[] = []) {
  try {
    return await query(sql, params);
  } catch (e) {
    throw fromPG(e);
  }
}

// All brands alphabetically (accent-insensitive), with their live-device count.
export async function listBrands(): Promise<Brand[]> {
  const r = await run(`SELECT b.id, b.name,
		(SELECT count(*) FROM devices d WHERE d.brand_id = b.id AND d.deleted_at IS NULL) AS n
		FROM brands b
		ORDER BY lower(f_unaccent(b.name)), b.name, b.id`);
  return r.rows.map((x) => ({ _id: x.id, name: x.name, deviceCount: Number(x.n) }));
}

// Duplicate names (case/accent-insensitive) map to 409 CONFLICT via fromPG.
export async function createBrand(name: string): Promise<Brand> {
  const r = await run("INSERT INTO brands (name) VALUES ($1) RETURNING id, name", [name]);
  return { _id: r.rows[0].id, name: r.rows[0].name, deviceCount: 0 };
}
