import cors from "cors";
import express, { type Application } from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { router } from "./app/routes/index.js";

const app: Application = express();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
app.use(
  "/uploads/documents",
  express.static(path.join(__dirname, "../uploads/documents")),
);

app.use("/api/v1", router);

app.get("/", (_req, res) => {
  res.json({
    status: "OK",
    message: "IVAC Server is running",
    timestamp: new Date(),
  });
});

export default app;
