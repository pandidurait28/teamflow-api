import { Router } from "express";
import { authenticate } from "@/middleware/authenticate";
import { validate } from "@/middleware/validate";
import { asyncHandler } from "@/utils/asyncHandler";
import * as authController from "@/modules/auth/auth.controller";
import { registerSchema, loginSchema, resendVerificationSchema, forgotPasswordSchema, resetPasswordSchema } from "@/modules/auth/auth.schema";

const router = Router();

router.post("/register", validate(registerSchema), asyncHandler(authController.register));
router.get("/verify-email", asyncHandler(authController.verifyEmail));
router.post(
  "/resend-verification",
  validate(resendVerificationSchema),
  asyncHandler(authController.resendVerification)
);
router.post("/login", validate(loginSchema), asyncHandler(authController.login));
router.post("/refresh", asyncHandler(authController.refreshAccessToken));

router.post("/logout", asyncHandler(authController.logout));
router.post(
  "/forgot-password",
  validate(forgotPasswordSchema),
  asyncHandler(authController.forgotPassword)
);

router.post(
  "/reset-password",
  validate(resetPasswordSchema),
  asyncHandler(authController.resetPassword)
);

router.post("/logout-all", authenticate, asyncHandler(authController.logoutAllDevices));
router.get("/profile", authenticate, asyncHandler(authController.me));
  
export default router;