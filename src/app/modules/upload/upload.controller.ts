import { catchAsync } from "@/app/utils/catchAsync.js";
import { sendResponse } from "@/app/utils/sendResponse.js";
import { Request, Response } from "express";

const uploadDocument = catchAsync(async (req: Request, res: Response) => {
  const files = req.files as Express.Multer.File[];

  const baseUrl = `${req.protocol}s://${req.get("host")}`;
  const fileUrls = files.map((file) => {
    const normalizedPath = file.path.replace(/\\/g, "/");
    return `${baseUrl}/${normalizedPath}`;
  });

  const urlsString = { urls: fileUrls };
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Documents uploaded successfully",
    data: urlsString,
  });
});

export const UploadController = {
  uploadDocument,
};
