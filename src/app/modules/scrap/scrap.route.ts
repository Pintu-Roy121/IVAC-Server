import { Router } from "express";
import { ScrapController } from "./scrap.controller.js";

const router = Router();

router.post(
  "/create-scrap",
  //   checkAuthorize(...Object.values(UserRole)),
  //   validateRequest(createScrapSchema),
  ScrapController.crateScrap,
);

export const ScrapRoutes = router;
