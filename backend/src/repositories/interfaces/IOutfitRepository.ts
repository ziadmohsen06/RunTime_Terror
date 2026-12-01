import { NewOutfit, Outfit } from '../../domain/entities/Outfit';

export interface IOutfitRepository {
  create(outfit: NewOutfit): Promise<Outfit>;
  findAll(userId: number): Promise<Outfit[]>;
  /** Takes the item out of every outfit that has it. An outfit left with no items is deleted. */
  removeItem(itemId: number): Promise<void>;
}
