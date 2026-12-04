import express from 'express';
import { errorHandler } from './api/middleware/errorHandler';
import { ItemController } from './api/controllers/ItemController';
import { itemRoutes } from './api/routes/itemRoutes';
import { InMemoryItemRepository } from './repositories/implementations/InMemoryItemRepository';
import { ItemService } from './services/items/ItemService';
import { LaundryController } from './api/controllers/LaundryController';
import { laundryRoutes } from './api/routes/laundryRoutes';
import { InMemoryLoadRepository } from './repositories/implementations/InMemoryLoadRepository';
import { SqliteLoadRepository } from './repositories/implementations/SqliteLoadRepository';
import { initLoadSchema } from './repositories/implementations/sqlite/loadSchema';
import { ILoadRepository } from './repositories/interfaces/ILoadRepository';
import { LaundryService } from './services/laundry/LaundryService';
import { LoadSuggestionService } from './services/laundry/LoadSuggestionService';
import { SuggestedLoadsController } from './api/controllers/SuggestedLoadsController';
import { suggestedLoadsRoutes } from './api/routes/suggestedLoadsRoutes';
import { createIroningModule } from './services/ironing/ironingModule';
import { Clock } from './domain/Clock';
import { SystemClock } from './domain/Clock';
import {
  createRecurringModule,
  RecurringModule,
} from './services/recurring/recurringModule';
import Database from 'better-sqlite3';
import { SqliteItemRepository } from './repositories/implementations/SqliteItemRepository';
import fs from 'fs';
import path from 'path';
import { createOutfitModule } from './services/outfits/outfitModule';
import { createWearLogModule } from './services/wearlog/wearLogModule';
import { createAuthModule } from './services/auth/authModule';

export interface CreateAppOptions {
  clock?: Clock;
  recurring?: RecurringModule;
  db?: Database.Database;
}

function createLoadRepository(db?: Database.Database): ILoadRepository {
  if (!db) return new InMemoryLoadRepository();
  initLoadSchema(db);
  return new SqliteLoadRepository(db);
}

// The pages sit next to backend/. The path differs by one level between `npm run dev`
// (src/) and `npm start` (dist/src/), so take whichever folder exists.
function frontendDir(): string {
  const candidates = [path.resolve(__dirname, '../../frontend'), path.resolve(__dirname, '../../../frontend')];
  return candidates.find((dir) => fs.existsSync(dir)) ?? candidates[0];
}

export function createApp(options: CreateAppOptions = {}) {
  const app = express();
  app.use(express.json());
  app.use(express.static(frontendDir()));

  // Auth: /auth and /health are public. Everything registered after this block needs a valid token.
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    throw new Error('JWT_SECRET is not set. Copy .env.example to .env and set it.');
  }
  const auth = createAuthModule({
    secret: jwtSecret,
    db: options.db,
    hashRounds: Number(process.env.BCRYPT_ROUNDS) || undefined,
    clock: options.clock,
  });
  app.use('/auth', auth.router);

  // Everything below needs a valid token. /health and /auth stay public.
  app.get('/health', (_req, res) => res.json({ status: 'ok' }));
  app.use(auth.authenticate);

  // Wiring (composition root): each module adds its repo -> service -> controller here.
  const itemRepo = options.db
  ? new SqliteItemRepository(options.db)
  : new InMemoryItemRepository();
  const itemService = new ItemService(itemRepo);
  app.use('/items', itemRoutes(new ItemController(itemService)));
  // Laundry and ironing are the only modules that change item status, via the state machine.
  // Ironing owns the care rules and the ironing queue that Laundry depends on.
  const ironing = createIroningModule({ items: itemService });
  const laundryService = new LaundryService(
    itemRepo,
    createLoadRepository(options.db),
    itemService,
    ironing.careRules,
    ironing.queue
  );
  // Smart wash scheduling: read-only suggestions, mounted before /laundry so the paths cannot clash.
  app.use(
    '/laundry/suggested-loads',
    suggestedLoadsRoutes(new SuggestedLoadsController(new LoadSuggestionService(laundryService, ironing.careRules)))
  );
  app.use('/laundry', laundryRoutes(new LaundryController(laundryService)));
  app.use('/ironing', ironing.router);
  const outfits = createOutfitModule({ items: itemService, db: options.db });
  app.use('/outfits', outfits.router);
  const wearLog = createWearLogModule({ items: itemService, outfits: outfits.service, clock: options.clock ?? new SystemClock(), db: options.db });
  // Deleting an item also removes it from loads, outfits and wear logs, which keep item ids without a foreign key.
  for (const cleaner of [laundryService, outfits.service, wearLog.service]) itemService.registerCleaner(cleaner);
    app.use(
    '/wearlog',
    wearLog.router
  );

  const recurring =
    options.recurring ??
    createRecurringModule({
      clock: options.clock ?? new SystemClock(),
      enableDemoRoutes: false,
      intervalMs: 60 * 60 * 1000,
      logger: { error: (message, error) => console.error(message, error) },
    });
  app.use('/recurring-tasks', recurring.taskRouter);
  app.use('/occurrences', recurring.occurrenceRouter);
  app.use('/reminders', recurring.reminderRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: { message: 'Not found' } });
  });
  app.use(errorHandler);
  return app;
}
