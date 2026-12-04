import "server-only";
import { asc } from "drizzle-orm";
import { getDb, schema } from "../db";

/** Options du formulaire véhicule : catégories nommées « Famille › Sous-catégorie », équipements avec leur famille. */
export async function vehicleFormOptions() {
  const db = await getDb();
  const [cats, features] = await Promise.all([
    db.select().from(schema.categories).orderBy(asc(schema.categories.sortOrder), asc(schema.categories.name)),
    db.select({ value: schema.features.id, label: schema.features.name, group: schema.features.group }).from(schema.features).orderBy(asc(schema.features.sortOrder), asc(schema.features.name)),
  ]);
  const roots = cats.filter((c) => !c.parentId);
  const categories = roots.flatMap((r) => [
    { value: r.id, label: r.name },
    ...cats.filter((c) => c.parentId === r.id).map((c) => ({ value: c.id, label: `${r.name} › ${c.name}` })),
  ]);
  const orphans = cats.filter((c) => c.parentId && !roots.some((r) => r.id === c.parentId)).map((c) => ({ value: c.id, label: c.name }));
  return { categories: [...categories, ...orphans], features };
}
