import type { NextFunction, Request, Response } from "express";
import type { Model } from "mongoose";

export const validateRequest =
  (model: Model<any>) =>
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (req.body.data) {
        req.body = JSON.parse(req.body.data);
      }

      const document = new model(req.body);

      await document.validate();

      req.body = document.toObject();

      next();
    } catch (error) {
      next(error);
    }
  };
