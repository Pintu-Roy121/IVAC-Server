import { multerUpload } from "@/app/config/multer.config.js";
import { type IRouter, Router } from "express";
import { UploadController } from "./upload.controller.js";

const router: IRouter = Router();

router.post(
  "/document",
  multerUpload.array("files", 10),
  UploadController.uploadDocument,
);

export const UploadRoutes = router;
