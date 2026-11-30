import { describe, it } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { migrate } from "./migrate.ts";
import { newTestDb } from "./testdb.ts";
import { fromPG } from "./pgerr.ts";
import { AppError } from "./http.ts";

const sqlState = (p) => p.then(() => "", (e) => e.code);

async function newCategory(pool, name) {
  const r = await pool.query("INSERT INTO device_categories (name_vi) VALUES ($1) RETURNING id::text", [name]);
  return r.rows[0].id;
}
async function newBrand(pool, name) {
  const r = await pool.query("INSERT INTO brands (name) VALUES ($1) RETURNING id::text", [name]);
  return r.rows[0].id;
}
async function runMigrate(pool) {
  const c = await pool.connect();
  try {
    await migrate(c);
  } finally {
    c.release();
  }
}

describe("db", { skip: !process.env.TEST_DATABASE_URL }, () => {
  it("migrate is idempotent and builds the schema", async (t) => {
    const pool = await newTestDb(t);
    await runMigrate(pool);
    await runMigrate(pool);
    let r = await pool.query(`SELECT count(*)::int AS n FROM information_schema.columns
      WHERE table_name IN ('events','devices','device_categories') AND column_name = 'legacy_id'`);
    assert.equal(r.rows[0].n, 3);
    r = await pool.query(`SELECT count(*)::int AS n FROM information_schema.columns
      WHERE (table_name IN ('devices','device_categories') AND column_name IN ('deleted_at','deleted_by','en_status'))
         OR (table_name = 'devices' AND column_name = 'search_text')`);
    assert.equal(r.rows[0].n, 7);
    await pool.query("INSERT INTO device_categories (name_vi) VALUES ('a')");
  });

  it("migrate creates login_attempts", async (t) => {
    const pool = await newTestDb(t);
    const r = await pool.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'login_attempts'`);
    assert.deepEqual(r.rows.map((x) => x.column_name).sort(), ["at", "email", "id", "ip"]);
    const ix = await pool.query(`SELECT indexdef FROM pg_indexes WHERE tablename = 'login_attempts'`);
    const defs = ix.rows.map((x) => x.indexdef).join("\n");
    assert.match(defs, /\(email, at\)/);
    assert.match(defs, /\(ip, at\)/);
    await pool.query("INSERT INTO login_attempts (email, ip) VALUES ('a@b.c', '1.2.3.4')");
  });

  it("category unique ignores case, accents and trash", async (t) => {
    const pool = await newTestDb(t);
    const first = await newCategory(pool, "Biến tần");
    await assert.rejects(pool.query("INSERT INTO device_categories (name_vi) VALUES ('bien tan')"), (e) => {
      assert.equal(e.code, "23505");
      assert.equal(e.constraint, "device_categories_name_active_uidx");
      return true;
    });
    await pool.query("UPDATE device_categories SET deleted_at = now() WHERE id = $1", [first]);
    await pool.query("INSERT INTO device_categories (name_vi) VALUES ('BIẾN TẦN')");
  });

  it("duplicate guard blocks migration", async (t) => {
    const pool = await newTestDb(t);
    try {
      await pool.query("DROP INDEX device_categories_name_active_uidx");
      await newCategory(pool, "Pin");
      await newCategory(pool, "PIN");
      await assert.rejects(runMigrate(pool), (e) => /Pin/.test(e.message) && /PIN/.test(e.message));
    } finally {
      await pool.query("DELETE FROM device_categories WHERE name_vi IN ('Pin','PIN')");
      await runMigrate(pool);
    }
  });

  it("device needs an active category (GT001)", async (t) => {
    const pool = await newTestDb(t);
    const live = await newCategory(pool, "Live");
    const dead = await newCategory(pool, "Dead");
    await pool.query("UPDATE device_categories SET deleted_at = now() WHERE id = $1", [dead]);
    assert.equal(await sqlState(pool.query("INSERT INTO devices (name_vi, category_id) VALUES ('d', $1)", [dead])), "GT001");
    await pool.query("INSERT INTO devices (name_vi, category_id) VALUES ('d', $1)", [live]);
    await pool.query("INSERT INTO devices (name_vi, category_id, deleted_at) VALUES ('t', $1, now())", [dead]);
    assert.equal(await sqlState(pool.query("UPDATE devices SET deleted_at = NULL WHERE name_vi = 't'")), "GT001");
  });

  it("category with active devices cannot be trashed (GT002)", async (t) => {
    const pool = await newTestDb(t);
    const cat = await newCategory(pool, "Has devices");
    await pool.query("INSERT INTO devices (name_vi, category_id) VALUES ('d', $1)", [cat]);
    assert.equal(await sqlState(pool.query("UPDATE device_categories SET deleted_at = now() WHERE id = $1", [cat])), "GT002");
    await pool.query("UPDATE devices SET deleted_at = now() WHERE category_id = $1", [cat]);
    await pool.query("UPDATE device_categories SET deleted_at = now() WHERE id = $1", [cat]);
  });

  it("category delete vs device insert race", async (t) => {
    const pool = await newTestDb(t);
    const blocked = async (p) => {
      let settled = false;
      p.then(() => (settled = true), () => (settled = true));
      await new Promise((r) => setTimeout(r, 300));
      assert.equal(settled, false, "second transaction should be waiting on a lock");
    };
    const catA = await newCategory(pool, "Race A");
    const c1 = await pool.connect();
    try {
      await c1.query("BEGIN");
      await c1.query("INSERT INTO devices (name_vi, category_id) VALUES ('d', $1)", [catA]);
      const del = sqlState(pool.query("UPDATE device_categories SET deleted_at = now() WHERE id = $1", [catA]));
      await blocked(del);
      await c1.query("COMMIT");
      assert.equal(await del, "GT002");
    } finally {
      c1.release();
    }
    const catB = await newCategory(pool, "Race B");
    const c2 = await pool.connect();
    try {
      await c2.query("BEGIN");
      await c2.query("UPDATE device_categories SET deleted_at = now() WHERE id = $1", [catB]);
      const ins = sqlState(pool.query("INSERT INTO devices (name_vi, category_id) VALUES ('d', $1)", [catB]));
      await blocked(ins);
      await c2.query("COMMIT");
      assert.equal(await ins, "GT001");
    } finally {
      c2.release();
    }
  });

  it("search_text is unaccented", async (t) => {
    const pool = await newTestDb(t);
    const cat = await newCategory(pool, "C");
    const r = await pool.query(
      "INSERT INTO devices (name_vi, short_desc_vi, category_id) VALUES ('Đèn LED Năng Lượng', 'Bền', $1) RETURNING search_text",
      [cat],
    );
    assert.match(r.rows[0].search_text, /den led nang luong/);
    assert.match(r.rows[0].search_text, /ben/);
  });

  it("a timed-out statement becomes DB_TIMEOUT", async (t) => {
    const pool = await newTestDb(t);
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SET LOCAL statement_timeout = '150ms'");
      let err;
      try {
        await c.query("SELECT pg_sleep(2)");
      } catch (e) {
        err = e;
      }
      await c.query("ROLLBACK");
      const out = fromPG(err);
      assert.ok(out instanceof AppError);
      assert.equal(out.code, "DB_TIMEOUT");
      assert.equal(out.status, 503);
    } finally {
      c.release();
    }
  });

  it("migrate ignores a tiny statement_timeout", async (t) => {
    await newTestDb(t);
    const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1, statement_timeout: 1 });
    t.after(() => pool.end());
    await runMigrate(pool);
  });

  it("0003 columns", async (t) => {
    const pool = await newTestDb(t);
    let r = await pool.query(`SELECT count(*)::int AS n FROM information_schema.columns WHERE
      (table_name = 'devices' AND column_name IN ('brand_id','cost_price')) OR
      (table_name = 'device_categories' AND column_name = 'spec_type') OR
      (table_name = 'brands' AND column_name = 'name') OR
      (table_name = 'inverter_specs' AND column_name IN ('power_kw','phase','inverter_type'))`);
    assert.equal(r.rows[0].n, 7);
    r = await pool.query("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'devices' AND column_name = 'price'");
    assert.equal(r.rows[0].n, 0);
  });

  it("0006 markup_percent replaces markup and survives a re-run", async (t) => {
    const pool = await newTestDb(t);
    const cols = async () => (await pool.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'device_categories' AND column_name IN ('markup','markup_percent')")).rows.map((r) => r.column_name);
    assert.deepEqual(await cols(), ["markup_percent"]);
    const id = await newCategory(pool, "Biến tần");
    assert.equal((await pool.query("SELECT markup_percent::text AS p FROM device_categories WHERE id = $1", [id])).rows[0].p, "20.00");
    await pool.query("UPDATE device_categories SET markup_percent = 35 WHERE id = $1", [id]);
    await runMigrate(pool);
    assert.equal((await pool.query("SELECT markup_percent::text AS p FROM device_categories WHERE id = $1", [id])).rows[0].p, "35.00");
    assert.deepEqual(await cols(), ["markup_percent"]);
  });

  it("brand unique ignores case and accents", async (t) => {
    const pool = await newTestDb(t);
    await newBrand(pool, "Solis");
    assert.equal(await sqlState(pool.query("INSERT INTO brands (name) VALUES ('SOLIS')")), "23505");
  });

  it("inverter specs need an inverter category (GT003)", async (t) => {
    const pool = await newTestDb(t);
    const plain = await newCategory(pool, "Phụ kiện");
    const inv = await newCategory(pool, "Biến tần");
    await pool.query("UPDATE device_categories SET spec_type = 'inverter' WHERE id = $1", [inv]);
    const mk = async (name, cat) =>
      (await pool.query("INSERT INTO devices (name_vi, category_id) VALUES ($1, $2) RETURNING id::text", [name, cat])).rows[0].id;
    const plainDev = await mk("cáp", plain);
    const invDev = await mk("inv", inv);
    const ins = "INSERT INTO inverter_specs (device_id, power_kw, phase, inverter_type) VALUES ($1, 5, '1 pha', 'Hybrid')";
    assert.equal(await sqlState(pool.query(ins, [plainDev])), "GT003");
    await pool.query(ins, [invDev]);
    assert.equal(await sqlState(pool.query("UPDATE devices SET category_id = $2 WHERE id = $1", [invDev, plain])), "GT003");
    assert.equal(await sqlState(pool.query("UPDATE device_categories SET spec_type = NULL WHERE id = $1", [inv])), "GT003");
    await assert.rejects(
      pool.query("INSERT INTO inverter_specs (device_id, power_kw, phase, inverter_type) VALUES ($1, 0, 'x', 'y')", [invDev]),
    );
  });

  it("0007 battery specs need a battery category (GT003)", async (t) => {
    const pool = await newTestDb(t);
    const plain = await newCategory(pool, "Phụ kiện");
    const inv = await newCategory(pool, "Biến tần");
    const bat = await newCategory(pool, "Pin lưu trữ");
    await pool.query("UPDATE device_categories SET spec_type = 'inverter' WHERE id = $1", [inv]);
    await pool.query("UPDATE device_categories SET spec_type = 'battery' WHERE id = $1", [bat]);
    const mk = async (name, cat) =>
      (await pool.query("INSERT INTO devices (name_vi, category_id) VALUES ($1, $2) RETURNING id::text", [name, cat])).rows[0].id;
    const ins = "INSERT INTO battery_specs (device_id, capacity_kwh, voltage_v, battery_type, dod_percent) VALUES ($1, 10.24, 204.8, 'LFP', $2)";
    assert.equal(await sqlState(pool.query(ins, [await mk("cáp", plain), 95])), "GT003");
    assert.equal(await sqlState(pool.query(ins, [await mk("inv", inv), 95])), "GT003");
    const batDev = await mk("pin", bat);
    await pool.query(ins, [batDev, 95]);
    assert.equal(await sqlState(pool.query("UPDATE battery_specs SET dod_percent = 101 WHERE device_id = $1", [batDev])), "23514");
    await pool.query("UPDATE battery_specs SET dod_percent = NULL WHERE device_id = $1", [batDev]);
    assert.equal(await sqlState(pool.query("UPDATE devices SET category_id = $2 WHERE id = $1", [batDev, plain])), "GT003");
    assert.equal(await sqlState(pool.query("UPDATE device_categories SET spec_type = NULL WHERE id = $1", [bat])), "GT003");
    assert.equal(await sqlState(pool.query("UPDATE device_categories SET spec_type = 'solar' WHERE id = $1", [plain])), "23514");
  });

  it("device brand+name is unique including trash", async (t) => {
    const pool = await newTestDb(t);
    const cat = await newCategory(pool, "C");
    const b = await newBrand(pool, "Deye");
    await pool.query("INSERT INTO devices (name_vi, category_id, brand_id, deleted_at) VALUES ('SUN-5K', $1, $2, now())", [cat, b]);
    await assert.rejects(
      pool.query("INSERT INTO devices (name_vi, category_id, brand_id) VALUES ('sun-5k', $1, $2)", [cat, b]),
      (e) => e.code === "23505" && e.constraint === "devices_brand_name_uidx",
    );
  });
});
