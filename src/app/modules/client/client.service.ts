import { Client } from "./client.model.js";

const CreateClient = async (payload: {
  phone: string;
  password: string;
  files?: string[];
}) => {
  //   const hashedPassword = await bcrypt.hash(payload.password, 10);

  return await Client.create({
    phone: payload.phone,
    password: payload.password,
    files: payload.files || [],
  });
};

export const ClientService = { CreateClient };
