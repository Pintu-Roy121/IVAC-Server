/* eslint-disable @typescript-eslint/no-explicit-any */
import { v2 as cloudinary, type UploadApiResponse } from "cloudinary";
import "dotenv/config";
import Stream from "stream";

const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
const apiKey = process.env.CLOUDINARY_API_KEY;
const apiSecret = process.env.CLOUDINARY_API_SECRET;

if (!cloudName || !apiKey || !apiSecret) {
  throw new Error("Missing Cloudinary environment variables");
}

cloudinary.config({
  cloud_name: cloudName,
  api_key: apiKey,
  api_secret: apiSecret,
});

export const uploadBufferToCloudinary = async (
  buffer: Buffer,
  fileName: string,
): Promise<UploadApiResponse | undefined> => {
  try {
    return new Promise((resolve, reject) => {
      const public_Id = `pdf/${fileName}-${Date.now()}`;
      const bufferStream = new Stream.PassThrough();
      bufferStream.end();

      cloudinary.uploader
        .upload_stream(
          {
            resource_type: "auto",
            public_id: public_Id,
            folder: "pdf",
          },
          (error, result) => {
            if (error) {
              return reject(error);
            }
            resolve(result);
          },
        )
        .end(buffer);
    });
  } catch (error: any) {
    throw new Error("Cloudinary image upload failed");
  }
};

export const deleteImageFromCLoudinary = async (url: string) => {
  try {
    const regex = /\/v\d+\/(.*?)\.(jpg|jpeg|png|gif|webp)$/i;

    const match = url.match(regex);

    if (match && match[1]) {
      const public_id = match[1];
      await cloudinary.uploader.destroy(public_id);
      // console.log(`File ${public_id} is deleted from cloudinary`);
    }
  } catch (error: any) {
    throw new Error("Cloudinary image deletion failed");
  }
};

export const cloudinaryUpload = cloudinary;
