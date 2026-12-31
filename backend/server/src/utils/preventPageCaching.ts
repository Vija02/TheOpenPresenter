import { Request } from "express";

// A restored tab would otherwise load new plugin files with an old import map
export const preventPageCaching = (req: Request) => {
  req.res?.setHeader("Cache-Control", "no-store");
};
