import { catchAsync } from "@/app/utils/catchAsync.js";
import { sendResponse } from "@/app/utils/sendResponse.js";
import { Request, Response } from "express";
import { ClientService } from "./client.service.js";

const CreateClient = catchAsync(async (req: Request, res: Response) => {
  const payload = {
    ...req.body,
    files: (req.files as Express.Multer.File[])?.map((file) => file.path),
  };
  const result = await ClientService.CreateClient(payload);
  sendResponse(res, {
    statusCode: 201,
    success: true,
    message: "Client created successfully",
    data: result,
  });
});

export const ClientController = { CreateClient };
