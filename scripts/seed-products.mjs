// Dev only: inserts the two default Chemitek products when the products table is empty.
// Usage: DATABASE_URL=... [ADMIN_EMAIL=...] node scripts/seed-products.mjs
import pg from "pg";

if (process.env.APP_ENV === "production") {
  console.error("seed-products: refusing to run with APP_ENV=production");
  process.exit(1);
}
const { DATABASE_URL, ADMIN_EMAIL } = process.env;
if (!DATABASE_URL) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}

const INSERT = `INSERT INTO products
	(abbr, name_vi, name_en, description_vi, description_en, img_src, gallery, tags, badge, category, featured, created_by)
	VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true,$11)`;

const swp = "https://images.prismic.io/chemitek-website/aLrQzmGNHVfTOspk_SWPNEWEN.png?auto=format,compress";
const asa = "https://images.prismic.io/chemitek-website/aLrS4GGNHVfTOsrs_ASA.png?auto=format,compress";

const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 1 });
const c = await pool.connect();
try {
  await c.query("BEGIN");
  // Serialise concurrent runs so the emptiness check and insert are atomic.
  await c.query("LOCK TABLE products IN EXCLUSIVE MODE");
  const n = Number((await c.query("SELECT count(*) FROM products")).rows[0].count);
  if (n > 0) {
    await c.query("ROLLBACK");
    console.log("products table is not empty; nothing seeded");
  } else {
    const admin = (
      await c.query("SELECT id FROM users ORDER BY (email = $1) DESC, created_at LIMIT 1", [(ADMIN_EMAIL ?? "").toLowerCase()])
    ).rows[0];
    const by = admin?.id ?? null;
    await c.query(INSERT, [
      "SWP", "Solar Wash Protect", "Solar Wash Protect",
      "Dung dịch vệ sinh 2-trong-1 cô đặc, phân hủy sinh học, được chứng nhận cho tấm pin mặt trời...",
      "A 2-in-1 concentrated, biodegradable cleaning solution certified for PV panels...",
      swp, [swp, "https://images.prismic.io/chemitek-website/aLm8uWGNHVfTOqj8_SWP.png?auto=format,compress"],
      ["pH NEUTRAL", "ANTISTATIC", "BIODEGRADABLE", "18 PV APPROVED"], "BESTSELLER", "removal", by,
    ]);
    await c.query(INSERT, [
      "ASA", "Antistatic Solar Armor 2.0", "Antistatic Solar Armor 2.0",
      "Lớp phủ chống tĩnh điện – chống bám (Antistatic Solar Armor 2.0) bảo vệ tấm pin khỏi tích tụ bụi bẩn...",
      "An antistatic, antiadherent coating (Antistatic Solar Armor 2.0) that shields panels from soiling...",
      asa, [asa, "https://images.prismic.io/chemitek-website/aLm8o2GNHVfTOqju_ASA2.0.png?auto=format,compress"],
      ["TÜV SÜD", "ANTISTATIC", "LONG-LASTING", "NO-RINSE"], "+5% ENERGY", "coating", by,
    ]);
    await c.query("COMMIT");
    console.log("seeded default Chemitek products");
  }
} catch (e) {
  await c.query("ROLLBACK").catch(() => {});
  throw e;
} finally {
  c.release();
  await pool.end();
}
