import "dotenv/config";
import type { Server } from "http";
import app from "./app.js";
import { connectDB } from "./app/config/DBConnect.js";

let server: Server;
const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    await connectDB();

    server = app.listen(PORT, () => {
      console.log(`✓ Server is running on PORT ${PORT}`);
    });
  } catch (err) {
    console.error("Error starting server:", err);
  }
};

startServer();
// (async () => {
//   await startServer();
//     await seedAdmin();
//     await startMonthlyTargetCron();
// })();

process.on("unhandledRejection", () => {
  console.error("Unhandled Rejection detected. Shutting down gracefully...");
  if (server) {
    server.close(() => {
      process.exit(1);
    });
  }
  process.exit(1);
});

process.on("uncaughtException", () => {
  console.error("Uncaught Exception detected. Shutting down gracefully...");
  if (server) {
    server.close(() => {
      process.exit(1);
    });
  }
  process.exit(1);
});

process.on("SIGTERM", () => {
  console.error("SIGTERM received. Shutting down gracefully...");
  if (server) {
    server.close(() => {
      process.exit(1);
    });
  }
  process.exit(1);
});
