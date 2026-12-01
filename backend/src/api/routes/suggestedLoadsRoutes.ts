import { Router } from 'express';
import { SuggestedLoadsController } from '../controllers/SuggestedLoadsController';

// Mounted at /laundry/suggested-loads (see app.ts), after the auth middleware.
export function suggestedLoadsRoutes(controller: SuggestedLoadsController): Router {
  const router = Router();
  router.get('/', controller.list);
  return router;
}
