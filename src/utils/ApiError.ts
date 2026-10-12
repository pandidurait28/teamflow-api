export class ApiError extends Error {
    public readonly statusCode: number;
    public readonly code: string;
    public readonly fields?: Record<string, string>;

    constructor(statusCode: number, code: string, message: string, fields?: Record<string, string>) {
        super(message);
        this.name = "ApiError";
        this.statusCode = statusCode;
        this.code = code;
        this.fields = fields;
        Error.captureStackTrace(this, this.constructor);
    }

    static badRequest(code: string, message: string, fields?: Record<string, string>) {
        return new ApiError(400, code, message, fields);
    }

    static unauthorized(code: string, message = "Authentication required") {
        return new ApiError(401, code, message);
    }

    static forbidden(code = "FORBIDDEN", message = "You do not have permission to perform this action") {
        return new ApiError(403, code, message);
    }

    static notFound(code: string, message: string) {
        return new ApiError(404, code, message);
    }

    static conflict(code: string, message: string) {
        return new ApiError(409, code, message);
    }

    static unprocessable(code: string, message: string, fields?: Record<string, string>) {
        return new ApiError(422, code, message, fields);
    }
}