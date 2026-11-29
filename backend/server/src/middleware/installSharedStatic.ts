import { Express, static as staticMiddleware } from "express";
import path from "path";

export default (app: Express) => {
  // Public images, so that other origins (e.g. session replay) can show them
  app.use("/images", (_req, res, next) => {
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    next();
  });

  app.use(
    staticMiddleware(path.resolve(__dirname, "../public"), {
      maxAge: "1y",
      immutable: true,
    }),
  );
};
