import "dotenv/config";
import mongoose from "mongoose";

export const connectDB = async () => {
  const mongoUri = process.env.DB_ATLAS;
  if (!mongoUri) {
    throw new Error("MongoDB URI not found in environment variables");
  }
  await mongoose.connect(mongoUri);
  console.log("Connected to MongoDB");
};
