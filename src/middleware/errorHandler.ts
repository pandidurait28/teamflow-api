import { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/utils/ApiError";
import { env } from "@/config/env";

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  // errors thrown on purpose by the services
  if (err instanceof ApiError) {
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.fields ? { fields: err.fields } : {}),
      },
    });
  }

  // validation errors from the validate middleware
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

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    switch (err.code) {
      case "P2002": {
        // unique constraint, e.g. the email is taken
        const target = Array.isArray(err.meta?.target) ? err.meta?.target.join(", ") : String(err.meta?.target ?? "field");
        return res.status(409).json({
          error: { code: "CONFLICT", message: `A record with this ${target} already exists` },
        });
      }
      case "P2025":
        // record not found
        return res.status(404).json({
          error: { code: "NOT_FOUND", message: "The requested resource was not found" },
        });
      case "P2003":
        // foreign key constraint
        return res.status(422).json({
          error: { code: "INVALID_REFERENCE", message: "One or more referenced records do not exist" },
        });
      default:
        break;
    }
  }

  console.error(`[unhandled error] ${req.method} ${req.originalUrl}`, err);
  return res.status(500).json({
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: env.NODE_ENV === "production" ? "Something went wrong" : (err as Error).message,
    },
  });
};
