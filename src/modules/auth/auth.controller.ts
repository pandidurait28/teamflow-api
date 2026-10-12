import { Request, Response, NextFunction } from "express";
import * as authService from "@/modules/auth/auth.service";
import { setRefreshTokenCookie, getRefreshTokenFromRequest, clearRefreshTokenCookie } from "@/lib/cookies";
import { RegisterInput, LoginInput, ResendVerificationInput, ResetPasswordInput, ForgotPasswordInput } from "@/modules/auth/auth.schema"
import { ApiError } from "@/utils/ApiError";

export async function register(
  req: Request<unknown, unknown, RegisterInput>,
  res: Response,
  next: NextFunction
) {
  const result = await authService.register(req.body);
  res.status(201).json(result);
}

export async function login(
  req: Request<unknown, unknown, LoginInput>,
  res: Response,
  next: NextFunction
) {
  const forwardedFor = req.headers["x-forwarded-for"];
  const ipAddress = req.ip ?? (Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor);

  const { refreshToken, ...result } = await authService.login(req.body, {
    deviceInfo: req.headers["user-agent"],
    ipAddress,
  });

  setRefreshTokenCookie(res, refreshToken);
  res.status(200).json(result);
}

export async function verifyEmail(
  req: Request<unknown, unknown, unknown, { token: string }>,
  res: Response,
  next: NextFunction
) {
  const result = await authService.verifyEmail(req.query.token);
  res.status(200).json(result);
}

export async function resendVerification(
  req: Request<unknown, unknown, ResendVerificationInput>,
  res: Response,
  next: NextFunction
) {
  const result = await authService.resendVerificationEmail(req.body.email);
  res.status(200).json(result);
}

export async function refreshAccessToken(req: Request, res: Response) {
  const token = getRefreshTokenFromRequest(req);

  if (!token) {
    throw ApiError.unauthorized(
      "MISSING_REFRESH_TOKEN",
      "No refresh token provided. Please log in."
    );
  }

  const forwardedFor = req.headers["x-forwarded-for"];
  const ipAddress = req.ip ?? (Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor);

  const { accessToken, refreshToken } = await authService.regenerateRefreshToken(token, {
    deviceInfo: req.headers["user-agent"],
    ipAddress,
  });

  setRefreshTokenCookie(res, refreshToken);
  res.status(200).json({ accessToken });
}

export async function logout(req: Request, res: Response) {
  const token = getRefreshTokenFromRequest(req);

  if (token) {
    await authService.logout(token);
  }

  clearRefreshTokenCookie(res);
  res.status(200).json({ message: "Logged out successfully." });
}

export async function logoutAllDevices(req: Request, res: Response) {
  const userId = req.user!.userId;

  const result = await authService.logoutAllDevices(userId);

  clearRefreshTokenCookie(res);
  res.status(200).json(result);
}

export async function forgotPassword(
  req: Request<unknown, unknown, ForgotPasswordInput>,
  res: Response
) {
  const result = await authService.forgotPassword(req.body.email);
  res.status(200).json(result);
}

export async function resetPassword(
  req: Request<unknown, unknown, ResetPasswordInput>,
  res: Response
) {
  const result = await authService.resetPassword(req.body.token, req.body.password);

  clearRefreshTokenCookie(res);
  res.status(200).json(result);
}

export async function me(req: Request, res: Response) {
  res.status(200).json(await authService.getMe(req.user!.userId));
}