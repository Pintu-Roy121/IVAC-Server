import { catchAsync } from "@/app/utils/catchAsync.js";
import { sendResponse } from "@/app/utils/sendResponse.js";
import { Request, Response } from "express";
import { ScrapService } from "./scrap.service.js";

const crateScrap = catchAsync(async (req: Request, res: Response) => {
  // const endpoint = "https://api.ivacbd.com/iams/api/v1/auth/sign-in_v5";
  // const payload = {
  //   phone: req?.body.phone,
  //   password: req?.body.password,
  //   c: "1.0cW2W5HloD6I8jRVXL1t4Q4SJ1d5gKshpD7J0oF2rcXYREZ4RpTtWtlg8JEQZkB4u4bdKi2KO3qvaMzFzTJHGknpQJmBhfUUQ9Cnwt6CP0rvmvFKDbd8NGHEhxjsjfwDcVxNZay1sGZCnFH3F2cNi1x1ssHeMAaOCLzcUheG-7-NNBF4L_4Ov5G7i4UnueKAI3K3Z5B3toWTEZJFF8b-RIqHqAitmW5nzPQNYjZzDELCG17i_C1gn1Da6gr7xA9Rblz23dZQYvC1s56BgAq2vKLaKYB6lEUSwicK4ucwl5JwJXOChrv32ml5eUYrT1yDF0zDhVDhTkC5NsfFMBUbQ3JW64pWLgF0QRxYTnJzMaK33c2m8XemeSBwsaPqmcIYT7hn7FNxdzBfdBrG6d8ApQx7-JXARx6-LXhisYPLFXqYBlucau4yl5AJWB9Q1HjzF-Z7NKNGRUDXO-f-6BIRBLX_bGC1Ai_8m4TdPajY1BhGYOiBS_rkJpQx_mqj6RDku3_DItd_UVVX8agjrOxb3WUrF5tN1QP0sVvNCKSsHWYOPCC6tLS81o90B0CIlgpFBCQ5ukuJaDHgsLIhPjS8nOspUmOvct__1wux0iuz4EA6maang-AiaFpufiNQaxCN.y0YtAOX4yM9elI95M8M30A.d2fb5bce26e617366ef2ef54f5ee5b6537c2d84608661361ccfd22d9a152ab64",
  // };
  // console.log(payload);
  const result = await ScrapService.crateScrap(req, res);
  // const response = await axios.post(endpoint, payload, {
  //   headers: {
  //     "Content-Type": "application/json",
  //     Accept: "application/json",
  //   },
  // });

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Successfully",
    data: result,
  });
});

export const ScrapController = {
  crateScrap,
};
