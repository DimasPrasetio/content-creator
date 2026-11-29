// Brand = identitas & suara: Brands/<slug>/profile.json, logo.
import { existsSync } from "node:fs";
import path from "node:path";
import { DIRS, ENGINE, readJson } from "./paths.mjs";

/** Profil brand: Brands/<slug>/profile.json (null bila tidak ada). */
export const brandProfile = (slug) => (slug ? readJson(path.join(DIRS.brands, slug, "profile.json"), null) : null);

/** Cari file logo: Brands/<slug>/logo/<file>, lalu Engine/public/brand/<file>. */
export const findLogo = (file, slug) =>
  [slug && path.join(DIRS.brands, slug, "logo", file), path.join(ENGINE, "public", "brand", file)].find((f) => f && existsSync(f)) ?? null;
