import multer from "multer";
import { CloudinaryStorage } from "multer-storage-cloudinary";
import { cloudinaryUpload } from "./cloudinary.config.js";

const storage = new CloudinaryStorage({
  cloudinary: cloudinaryUpload,
  params: async (req, file) => ({
    folder: "pdf",
    public_id: (req.body.fileName || file.originalname).replace(/\.pdf$/i, ""),
    resource_type: "image",
  }),
});

export const multerUpload = multer({ storage });
