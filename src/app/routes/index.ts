import { Router, type IRouter } from "express";
import { ClientRoutes } from "../modules/client/client.route.js";
import { ScrapRoutes } from "../modules/scrap/scrap.route.js";
import { UploadRoutes } from "../modules/upload/upload.route.js";

export const router: IRouter = Router();

const moduleRoutes = [
  {
    path: "/auth",
    route: () => {},
  },
  {
    path: "/client",
    route: ClientRoutes,
  },
  {
    path: "/scrap",
    route: ScrapRoutes,
  },
  {
    path: "/upload",
    route: UploadRoutes,
  },
];

moduleRoutes.forEach((route) => {
  router.use(route.path, route.route);
});
