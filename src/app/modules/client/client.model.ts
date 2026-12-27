import mongoose, { Schema, type InferSchemaType } from "mongoose";

const clientSchema = new Schema(
  {
    phone: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    password: {
      type: String,
      required: true,
      minlength: 6,
    },
    files: [
      {
        type: String,
        required: true,
      },
    ],
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

export type TClient = InferSchemaType<typeof clientSchema>;

export const Client =
  mongoose.models.Client || mongoose.model("Client", clientSchema);
