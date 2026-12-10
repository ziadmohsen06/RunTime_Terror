
import Database from 'better-sqlite3';
import { Item, NewItem } from '../../domain/entities/Item';
import { ItemStatus } from '../../domain/enums/ItemStatus';
import {
  IItemRepository,
  ItemFilter,
  ItemPatch,
} from '../interfaces/IItemRepository';

// Makes user text safe inside a LIKE pattern that uses ESCAPE '\': %, _ and \ match themselves.
function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => '\\' + char);
}

interface ItemRow {
  id: number;
  user_id: number;
  name: string;
  category: string;
  color: string;
  season: string;
  fabric: string;
  photo_url: string | null;
  status: string;
  created_at: string;
}

function mapItem(row: ItemRow): Item {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    category: row.category,
    color: row.color,
    season: row.season,
    fabric: row.fabric,
    photoUrl: row.photo_url ?? undefined,
    status: row.status as ItemStatus,
    createdAt: new Date(row.created_at),
  };
}

export class SqliteItemRepository implements IItemRepository {
  constructor(private readonly db: Database.Database) {}

  async create(data: NewItem): Promise<Item> {
    const result = this.db
      .prepare(
        `INSERT INTO items
          (user_id, name, category, color, season, fabric, photo_url, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        data.userId,
        data.name,
        data.category,
        data.color,
        data.season,
        data.fabric,
        data.photoUrl ?? null,
        ItemStatus.CLEAN,
        new Date().toISOString()
      );

    const item = await this.findById(Number(result.lastInsertRowid));

    if (!item) {
      throw new Error('Failed to load the created item');
    }

    return item;
  }

  async findAll(userId: number, filter: ItemFilter = {}): Promise<Item[]> {
    const conditions = ['user_id = ?'];
    const values: (string | number)[] = [userId];

    if (filter.category) {
      conditions.push('category = ? COLLATE NOCASE');
      values.push(filter.category);
    }

    if (filter.color) {
      // Contains, ignoring letter case ("Blue" finds "Light blue"). The search text stays a bound
      // parameter; %, _ and \ in it are escaped so they match themselves, not any text.
      conditions.push("color LIKE ? ESCAPE '\\'");
      values.push('%' + escapeLike(filter.color) + '%');
    }

    if (filter.fabric) {
      // Like color: contains, ignoring letter case, with the text taken literally.
      conditions.push("fabric LIKE ? ESCAPE '\\'");
      values.push('%' + escapeLike(filter.fabric) + '%');
    }

    if (filter.season) {
      // A season filter also finds items worn all year ("All Season").
      conditions.push("(season = ? COLLATE NOCASE OR season = 'All Season' COLLATE NOCASE)");
      values.push(filter.season);
    }

    if (filter.status) {
      conditions.push('status = ?');
      values.push(filter.status);
    }

    const rows = this.db
      .prepare(
        `SELECT * FROM items
         WHERE ${conditions.join(' AND ')}
         ORDER BY id`
      )
      .all(...values) as ItemRow[];

    return rows.map(mapItem);
  }

  async findById(id: number): Promise<Item | null> {
    const row = this.db
      .prepare('SELECT * FROM items WHERE id = ?')
      .get(id) as ItemRow | undefined;

    return row ? mapItem(row) : null;
  }

  async update(id: number, patch: ItemPatch): Promise<Item | null> {
    const columns: Record<keyof ItemPatch, string> = {
      name: 'name',
      category: 'category',
      color: 'color',
      season: 'season',
      fabric: 'fabric',
      photoUrl: 'photo_url',
    };
    const entries = (Object.keys(columns) as (keyof ItemPatch)[]).filter((key) => patch[key] !== undefined);
    if (entries.length > 0) {
      this.db
        .prepare(`UPDATE items SET ${entries.map((key) => `${columns[key]} = ?`).join(', ')} WHERE id = ?`)
        .run(...entries.map((key) => patch[key] ?? null), id);
    }
    return this.findById(id);
  }

  async delete(id: number): Promise<boolean> {
    return this.db.prepare('DELETE FROM items WHERE id = ?').run(id).changes > 0;
  }

  async updateStatus(
    id: number,
    status: ItemStatus
  ): Promise<Item | null> {
    const result = this.db
      .prepare('UPDATE items SET status = ? WHERE id = ?')
      .run(status, id);

    if (result.changes === 0) {
      return null;
    }

    return this.findById(id);
  }
}
