import { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/utils/ApiError";
import { env } from "@/config/env";


export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  // Errors we threw deliberately (route/controller/service layer)
  if (err instanceof ApiError) {
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.fields ? { fields: err.fields } : {}),
      },
    });
  }

  //  Zod validation errors (thrown by route-level schema.parse() calls)
  if (err instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of err.issues) {
      const key = issue.path.join(".") || "_";
      fields[key] = issue.message;
    }
    return res.status(400).json({
      error: { code: "VALIDATION_ERROR", message: "Request validation failed", fields },
    });
  }

  //  Known Prisma errors 
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    switch (err.code) {
      case "P2002": {
        // Unique constraint violation (e.g. email already exists)
        const target = Array.isArray(err.meta?.target) ? err.meta?.target.join(", ") : String(err.meta?.target ?? "field");
        return res.status(409).json({
          error: { code: "CONFLICT", message: `A record with this ${target} already exists` },
        });
      }
      case "P2025":
        // Record required for the operation was not found
        return res.status(404).json({
          error: { code: "NOT_FOUND", message: "The requested resource was not found" },
        });
      case "P2003":
        // Foreign key constraint failed
        return res.status(422).json({
          error: { code: "INVALID_REFERENCE", message: "One or more referenced records do not exist" },
        });
      default:
        break;
    }
  }

  // log server-side
  console.error(`[unhandled error] ${req.method} ${req.originalUrl}`, err);
  return res.status(500).json({
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: env.NODE_ENV === "production" ? "Something went wrong" : (err as Error).message,
    },
  });
};
