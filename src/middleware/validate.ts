import { NextFunction, Request, Response } from "express";
import { ZodTypeAny } from "zod";

type ValidationTarget = "body" | "query" | "params";

// express 5 made req.query a getter, direct assign won't work
// so we use defineProperty to override it
function setParsed(req: Request, target: ValidationTarget, value: unknown) {
  if (target === "query") {
    Object.defineProperty(req, "query", {
      value,
      writable: true,
      configurable: true,
      enumerable: true,
    });
    return;
  }
  req[target] = value as never;
}

// Overload 1: single schema, pass target if needed (defaults to body)
export function validate(schema: ZodTypeAny, target?: ValidationTarget): (req: Request, res: Response, next: NextFunction) => void;

// Overload 2: pass object with body/params/query keys to validate multiple at once
export function validate(schemas: Partial<Record<ValidationTarget, ZodTypeAny>>): (req: Request, res: Response, next: NextFunction) => void;

export function validate(
  schemaOrMap: ZodTypeAny | Partial<Record<ValidationTarget, ZodTypeAny>>,
  target: ValidationTarget = "body"
) {
  return (req: Request, _res: Response, next: NextFunction) => {
    // if it's a plain object (not a zod schema), treat as multi-target map
    if (
      schemaOrMap !== null &&
      typeof schemaOrMap === "object" &&
      !("parse" in schemaOrMap)
    ) {
      const map = schemaOrMap as Partial<Record<ValidationTarget, ZodTypeAny>>;
      if (map.params) setParsed(req, "params", map.params.parse(req.params));
      if (map.query) setParsed(req, "query", map.query.parse(req.query));
      if (map.body) setParsed(req, "body", map.body.parse(req.body));
      return next();
    }

    // normal single schema path
    setParsed(req, target, (schemaOrMap as ZodTypeAny).parse(req[target]));
    next();
  };
}