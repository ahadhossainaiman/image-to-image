import { wixClient, isWixConfigured } from "./client";
import { mapWixProductToArtwork, mapWixCollectionToCategory } from "./types";
import type { Artwork, Category } from "@/data/catalog";
import type { products } from "@wix/stores";

type WixCategoryPosition = {
  id: string;
  parentCategory?: { id?: string; index?: number };
  createdDate?: string;
};

type WixCategoryPage = {
  categories?: WixCategoryPosition[];
  pagingMetadata?: { cursors?: { next?: string } };
};

type WixCategoryItemsPage = {
  items?: { catalogItemId: string }[];
  pagingMetadata?: { cursors?: { next?: string } };
};

export async function getCategoryProductOrder(collectionId: string): Promise<string[] | null> {
  if (!isWixConfigured()) return null;

  const ids: string[] = [];
  const url = `https://www.wixapis.com/categories/v1/categories/${encodeURIComponent(collectionId)}/list-items`;
  try {
    let cursor: string | undefined;
    do {
      const response = await wixClient.fetchWithAuth(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          treeReference: { appNamespace: "@wix/stores" },
          useCategoryArrangement: true,
          cursorPaging: cursor ? { cursor } : { limit: 100 },
        }),
      });
      if (!response.ok) throw new Error(`Wix Categories returned HTTP ${response.status}`);
      const page: WixCategoryItemsPage = await response.json();
      for (const item of page.items ?? []) ids.push(item.catalogItemId);
      cursor = page.pagingMetadata?.cursors?.next;
    } while (cursor);
    return ids;
  } catch (error) {
    console.warn(`Wix Headless: Failed to read product order for category '${collectionId}':`, error);
    return null;
  }
}

export function orderArtworksByProductIds(artworks: Artwork[], productIds: readonly string[]): Artwork[] {
  const positions = new Map(productIds.map((id, index) => [id, index]));
  const position = (artwork: Artwork) => positions.get(artwork.wixProductId ?? "") ?? Number.MAX_SAFE_INTEGER;
  return [...artworks].sort((a, b) => position(a) - position(b));
}

async function getCategoryDisplayOrder(): Promise<Map<string, number>> {
  const positions = new Map<string, WixCategoryPosition>();
  try {
    // Catalog V3 exposes the dashboard's category tree for the same collection IDs.
    let cursor: string | undefined;
    do {
      const response = await wixClient.fetchWithAuth("https://www.wixapis.com/categories/v1/categories/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          treeReference: { appNamespace: "@wix/stores" },
          query: { cursorPaging: cursor ? { cursor } : { limit: 1000 } },
        }),
      });
      if (!response.ok) throw new Error(`Wix Categories returned HTTP ${response.status}`);
      const page: WixCategoryPage = await response.json();
      for (const category of page.categories ?? []) positions.set(category.id, category);
      cursor = page.pagingMetadata?.cursors?.next;
    } while (cursor);
  } catch (error) {
    console.warn("Wix Headless: Failed to query category display order:", error);
    return new Map();
  }

  const siblings = new Map<string | undefined, WixCategoryPosition[]>();
  for (const category of positions.values()) {
    const parentId = category.parentCategory?.id;
    const groupId = parentId && positions.has(parentId) ? parentId : undefined;
    const group = siblings.get(groupId) ?? [];
    group.push(category);
    siblings.set(groupId, group);
  }

  const order = new Map<string, number>();
  function visit(parentId?: string) {
    const children = siblings.get(parentId) ?? [];
    children.sort((a, b) => {
      const aIndex = a.parentCategory?.index ?? Number.MAX_SAFE_INTEGER;
      const bIndex = b.parentCategory?.index ?? Number.MAX_SAFE_INTEGER;
      return aIndex - bIndex || (a.createdDate ?? "").localeCompare(b.createdDate ?? "") || a.id.localeCompare(b.id);
    });
    for (const { id } of children) {
      order.set(id, order.size);
      visit(id);
    }
  }
  visit();
  return order;
}

type WixQueryPage<T> = {
  items: T[];
  hasNext: () => boolean;
  next: () => Promise<WixQueryPage<T>>;
};

async function collectQueryItems<T>(page: WixQueryPage<T>): Promise<T[]> {
  const items = [...page.items];
  while (page.hasNext()) {
    page = await page.next();
    items.push(...page.items);
  }
  return items;
}

function orderMushroomArtworks(artworks: Artwork[]): Artwork[] {
  const numbered = artworks.flatMap((artwork, index) => {
    const code = [artwork.reference, artwork.slug, artwork.title]
      .map((value) => /^mush[\s-]*(\d+)$/i.exec(value.trim()))
      .find(Boolean);
    return code ? [{ artwork, index, number: Number(code[1]) }] : [];
  });
  const sorted = [...numbered].sort((a, b) => a.number - b.number);
  const ordered = [...artworks];
  // Keep other collections' works in their Wix positions in the combined gallery.
  numbered.forEach(({ index }, position) => {
    ordered[index] = sorted[position]!.artwork;
  });
  return ordered;
}

/**
 * Fetches all published artworks.
 */
export async function getArtworks({ throwOnError = false } = {}): Promise<Artwork[]> {
  if (!isWixConfigured()) {
    return [];
  }

  try {
    const firstPage = await wixClient.products.queryProducts().limit(100).find();
    const items = await collectQueryItems(firstPage);
    return orderMushroomArtworks(items.filter(Boolean).map(mapWixProductToArtwork).filter((a) => a.published));
  } catch (error) {
    if (throwOnError) throw error;
    console.warn("Wix Headless: Failed to query products:", error);
    return [];
  }
}

/** Fetches the three most recently created public works for the homepage. */
export async function getLatestArtworks(): Promise<Artwork[]> {
  if (!isWixConfigured()) return [];

  const limit = 3;
  try {
    let page = await wixClient.products.queryProducts().descending("numericId").limit(limit).find();
    const artworks: Artwork[] = [];
    for (;;) {
      const published = page.items.filter(Boolean).map(mapWixProductToArtwork).filter((artwork) => artwork.published);
      artworks.push(...published.slice(0, limit - artworks.length));
      if (artworks.length === limit || !page.hasNext()) return artworks;
      page = await page.next();
    }
  } catch (error) {
    console.warn("Wix Headless: Failed to query the latest products:", error);
    return [];
  }
}

/**
 * Fetches a single artwork by its slug.
 */
export async function getArtworkBySlug(slug: string): Promise<Artwork | undefined> {
  if (!isWixConfigured()) {
    return undefined;
  }

  try {
    const response = await wixClient.products.queryProducts().eq("slug", slug).limit(1).find();
    const product = response.items?.[0] ??
      (await wixClient.products.queryProducts().eq("_id", slug).limit(1).find()).items?.[0];
    if (!product) return undefined;

    if (product._id && product.visible !== false && product.manageVariants && !product.variants?.length) {
      try {
        const variants: NonNullable<products.Product["variants"]> = [];
        const limit = 100;
        for (let offset = 0; ; offset += limit) {
          const page = await wixClient.products.queryProductVariants(product._id, { paging: { limit, offset } });
          const batch = page.variants ?? [];
          variants.push(...batch);
          if (batch.length < limit || (page.totalResults != null && variants.length >= page.totalResults)) break;
        }
        return mapWixProductToArtwork({ ...product, variants });
      } catch (error) {
        console.warn(`Wix Headless: Error fetching variants for '${slug}':`, error);
      }
    }

    return mapWixProductToArtwork(product);
  } catch (error) {
    console.warn(`Wix Headless: Error fetching product '${slug}':`, error);
    return undefined;
  }
}

/**
 * Fetches public collections in Wix Dashboard display order.
 */
export async function getCategories(): Promise<Category[]> {
  if (!isWixConfigured()) {
    return [];
  }

  try {
    const [items, order] = await Promise.all([
      wixClient.collections.queryCollections().limit(50).find().then(collectQueryItems),
      getCategoryDisplayOrder(),
    ]);
    return items.filter(Boolean).map(mapWixCollectionToCategory)
      .filter((c) => c.published)
      .sort((a, b) => {
        const aIndex = order.get(a.wixCollectionId ?? "") ?? Number.MAX_SAFE_INTEGER;
        const bIndex = order.get(b.wixCollectionId ?? "") ?? Number.MAX_SAFE_INTEGER;
        return aIndex - bIndex;
      });
  } catch (error) {
    console.warn("Wix Headless: Failed to query collections:", error);
    return [];
  }
}

/**
 * Fetches a single category by its slug.
 */
export async function getCategoryBySlug(slug: string): Promise<Category | undefined> {
  if (!isWixConfigured()) {
    return undefined;
  }

  try {
    const response = await wixClient.collections.getCollectionBySlug(slug);
    if (response.collection) {
      return mapWixCollectionToCategory(response.collection);
    }
    return undefined;
  } catch (error) {
    console.warn(`Wix Headless: Error fetching category '${slug}':`, error);
    return undefined;
  }
}

export async function getCategoryBySlugOrId(slugOrId: string): Promise<Category | undefined> {
  const isCollectionId = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(slugOrId);
  if (!isWixConfigured() || !isCollectionId) {
    return getCategoryBySlug(slugOrId);
  }

  try {
    const collection = await wixClient.collections.getCollection(slugOrId);
    if (collection?.slug && collection.visible !== false) {
      return mapWixCollectionToCategory(collection);
    }
  } catch (error) {
    console.warn(`Wix Headless: Error fetching collection '${slugOrId}':`, error);
  }
  return undefined;
}

/**
 * Fetches all artworks within a specific collection/category.
 */
export async function getArtworksByCategory(category: Category): Promise<Artwork[]> {
  if (category.wixCollectionId && isWixConfigured()) {
    try {
      const [items, productIds] = await Promise.all([
        wixClient.products.queryProducts().hasSome("collectionIds", [category.wixCollectionId]).limit(100).find().then(collectQueryItems),
        getCategoryProductOrder(category.wixCollectionId),
      ]);
      const artworks = items.filter(Boolean).map(mapWixProductToArtwork).filter((a) => a.published);
      if (productIds?.length) return orderArtworksByProductIds(artworks, productIds);
      return category.slug === "the-mushroom-woodlands-1" ? orderMushroomArtworks(artworks) : artworks;
    } catch (error) {
      console.warn(`Wix Headless: Error fetching artworks for category '${category.slug}':`, error);
    }
  }
  return [];
}
