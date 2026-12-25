import type { Request, Response } from "express";
import { getRequiredChannels } from "../server/simple-config.ts";

export default function handler(req: Request, res: Response): void {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET").status(405).json({ error: "Method not allowed" });
    return;
  }
  try {
    const channels = getRequiredChannels();
    res.status(200).json({ channels, ready: channels.length === 2 });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Kanal sozlamasi noto'g'ri." });
  }
}
