/**
 * Other modules keep item ids (outfits, wear logs, laundry loads) without a foreign key, so
 * Items cannot delete an item on its own. Each of those modules registers one of these with
 * ItemService, and ItemService calls them before it deletes the item (Dependency Inversion:
 * Items knows this small interface, not the modules).
 */
export interface ItemReferenceCleaner {
  removeItem(userId: number, itemId: number): Promise<void>;
}
