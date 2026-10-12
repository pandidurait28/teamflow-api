import { Request, Response, NextFunction } from "express";
import { ApiError } from "../utils/ApiError";

export function notFound(req: Request, _res: Response, next: NextFunction) {
  next(ApiError.notFound("ROUTE_NOT_FOUND", `No route matches ${req.method} ${req.originalUrl}`));
}
