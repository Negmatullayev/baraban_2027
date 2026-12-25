import type { Request, Response } from "express";
import app, { ready } from "../server/index.ts";

export default async function handler(req: Request, res: Response): Promise<void> {
  await ready;
  app(req, res);
}
