import { NextFunction, Request, Response } from 'express';
import { currentUserId } from '../middleware/authenticate';
import { LoadSuggestionService } from '../../services/laundry/LoadSuggestionService';

// Only reads the user from the token and calls the service. No business rules here.
export class SuggestedLoadsController {
  constructor(private readonly service: LoadSuggestionService) {}

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      res.json(await this.service.suggest(currentUserId(req)));
    } catch (err) {
      next(err);
    }
  };
}
