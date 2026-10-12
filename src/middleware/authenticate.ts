import { RequestHandler } from "express";
import { ApiError } from "@/utils/ApiError";
import { verifyAccessToken } from "@/lib/jwt";

export const authenticate: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;

  if (!header?.startsWith("Bearer ")) {
    return next(ApiError.unauthorized("UNAUTHORIZED", "Missing or malformed Authorization header"));
  }

  const token = header.slice("Bearer ".length);

  try {
    const payload = verifyAccessToken(token);
    req.user = { userId: payload.sub, jti: payload.jti };
    next();
  } catch {
    next(ApiError.unauthorized("INVALID_OR_EXPIRED_TOKEN", "Access token is invalid or expired"));
  }
};
