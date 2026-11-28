import { query } from "./db.ts";
import { errStatus } from "./http.ts";
import { fromPG } from "./pgerr.ts";

export type Product = {
  _id: string;
  abbr: string;
  nameVi: string;
  nameEn: string;
  descriptionVi: string;
  descriptionEn: string;
  imgSrc: string;
  gallery: string[];
  tags: string[];
  badge?: string;
  category: string;
  featured: boolean;
  createdAt: string;
  updatedAt: string;
};

export type NewProduct = Omit<Product, "_id" | "createdAt" | "updatedAt" | "badge"> & { badge: string };

const COLUMNS = `id, abbr, name_vi, name_en, description_vi, description_en, img_src,
	gallery, tags, COALESCE(badge, '') AS badge, category, featured, created_at, updated_at`;

function mapProduct(r: any): Product {
  const p: Product = {
    _id: r.id,
    abbr: r.abbr,
    nameVi: r.name_vi,
    nameEn: r.name_en,
    descriptionVi: r.description_vi,
    descriptionEn: r.description_en,
    imgSrc: r.img_src,
    gallery: r.gallery ?? [],
    tags: r.tags ?? [],
    category: r.category,
    featured: r.featured,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
  };
  if (r.badge !== "") p.badge = r.badge; // omitted when empty, like Go's omitempty
  return p;
}

// All products, newest first.
export async function listProducts(): Promise<Product[]> {
  try {
    const r = await query(`SELECT ${COLUMNS} FROM products ORDER BY created_at DESC, id`);
    return r.rows.map(mapProduct);
  } catch (e) {
    throw fromPG(e);
  }
}

// Inserts p; a duplicate abbr yields a 409.
export async function createProduct(p: NewProduct, createdBy: string): Promise<Product> {
  try {
    const r = await query(
      `INSERT INTO products
		(abbr, name_vi, name_en, description_vi, description_en, img_src, gallery, tags, badge, category, featured, created_by)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NULLIF($9,''),$10,$11,$12) RETURNING ${COLUMNS}`,
      [p.abbr, p.nameVi, p.nameEn, p.descriptionVi, p.descriptionEn, p.imgSrc, p.gallery, p.tags, p.badge, p.category, p.featured, createdBy],
    );
    return mapProduct(r.rows[0]);
  } catch (e) {
    if ((e as { code?: string })?.code === "23505") throw errStatus(409, "Product abbr already exists");
    throw fromPG(e);
  }
}

// Removes a product and reports whether it existed.
export async function deleteProduct(id: string): Promise<boolean> {
  try {
    const r = await query("DELETE FROM products WHERE id = $1", [id]);
    return (r.rowCount ?? 0) > 0;
  } catch (e) {
    throw fromPG(e);
  }
}

// Whether any product (img or gallery) or device row still points at url.
export async function productImageInUse(url: string): Promise<boolean> {
  try {
    const r = await query(
      `SELECT EXISTS (SELECT 1 FROM products WHERE img_src = $1 OR $1 = ANY(gallery))
         OR EXISTS (SELECT 1 FROM devices WHERE img_src = $1) AS used`,
      [url],
    );
    return r.rows[0].used === true;
  } catch (e) {
    throw fromPG(e);
  }
}
