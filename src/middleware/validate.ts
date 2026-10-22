import { NextFunction, Request, Response } from "express";
import { ZodTypeAny } from "zod";

type ValidationTarget = "body" | "query" | "params";

// Overload 1: existing single-schema usage (validate(schema, target?))
export function validate(schema: ZodTypeAny, target?: ValidationTarget): (req: Request, res: Response, next: NextFunction) => void;

// Overload 2: multi-target object usage (validate({ body, params, query }))
export function validate(schemas: Partial<Record<ValidationTarget, ZodTypeAny>>): (req: Request, res: Response, next: NextFunction) => void;

export function validate(
  schemaOrMap: ZodTypeAny | Partial<Record<ValidationTarget, ZodTypeAny>>,
  target: ValidationTarget = "body"
) {
  return (req: Request, _res: Response, next: NextFunction) => {
    // Multi-target object form
    if (
      schemaOrMap !== null &&
      typeof schemaOrMap === "object" &&
      !("parse" in schemaOrMap)
    ) {
      const map = schemaOrMap as Partial<Record<ValidationTarget, ZodTypeAny>>;
      if (map.params) req.params = map.params.parse(req.params) as Record<string, string>;
      if (map.query) req.query = map.query.parse(req.query) as Record<string, string>;
      if (map.body) req.body = map.body.parse(req.body);
      return next();
    }

    // Single-schema form (original behaviour)
    req[target] = (schemaOrMap as ZodTypeAny).parse(req[target]);
    next();
  };
}
