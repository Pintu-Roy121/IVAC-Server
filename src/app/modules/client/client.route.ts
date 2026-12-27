import { multerUpload } from "@/app/config/multer.config.js";
import { validateRequest } from "@/app/middlewares/validateRequest.js";
import { type IRouter, Router } from "express";
import { ClientController } from "./client.controller.js";
import { Client } from "./client.model.js";

const router: IRouter = Router();

router.post(
  "/create-client",
  multerUpload.array("files", 5),
  validateRequest(Client),
  ClientController.CreateClient,
);

export const ClientRoutes = router;
