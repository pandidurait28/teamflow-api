import bcrypt from "bcryptjs";
import { randomUUID, randomBytes, createHash } from "crypto";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { sendMail } from "@/lib/mail";
import { verificationEmailTemplate, passwordResetEmailTemplate } from "@/lib/email-templates";
import {
  signAccessToken,
  generateRefreshToken,
  refreshTokenExpiryDate,
} from "@/lib/jwt";
import { env } from "@/config/env";
import { RegisterInput, LoginInput } from "@/modules/auth/auth.schema";
import { match } from "assert";
import { listCatalogKeys } from "@/modules/rbac/rbac.sync";
import { membershipRoleSelect, toWorkspaceMembership } from "@/modules/workspace/workspace.service";

const PASSWORD_SALT_ROUNDS = 10;

type RequestContext = {
  deviceInfo?: string;
  ipAddress?: string;
};

function toPublicUser(user: any) {
  const { passwordHash: _passwordHash, ...publicUser } = user;
  return publicUser;
}

function generateRawTokenWithHash() {
  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  return { rawToken, tokenHash };
}

async function issueTokenPair(userId: string, ctx: RequestContext) {
  const jti = randomUUID();
  const accessToken = signAccessToken({ sub: userId, jti });
  const { token: refreshToken, tokenHash } = generateRefreshToken();

  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash,
      jti,
      expiresAt: refreshTokenExpiryDate(),
      deviceInfo: ctx.deviceInfo,
      ipAddress: ctx.ipAddress,
    },
  });

  return { accessToken, refreshToken };
}

async function createAndSendVerificationEmail(userId: string, email: string) {
  const { rawToken, tokenHash } = generateRawTokenWithHash();

  await prisma.emailVerificationToken.create({
    data: {
      userId,
      tokenHash,
      expiresAt: new Date(
        Date.now() + env.EMAIL_VERIFICATION_EXPIRES_IN_HOURS * 60 * 60 * 1000
      ),
    },
  });

  const verifyUrl = `${env.FRONTEND_URL}/verify-email?token=${rawToken}`;

  try {
    await sendMail({
      to: email,
      subject: "Verify your TeamFlow email",
      html: verificationEmailTemplate(verifyUrl),
    });
  } catch (err) {
    console.error("Failed to send verification email:", err);
  }
}

export async function register(input: RegisterInput) {
  const email = input.email.toLowerCase().trim();

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw ApiError.conflict("EMAIL_ALREADY_EXISTS", "An account with this email already exists");
  }

  const passwordHash = await bcrypt.hash(input.password, PASSWORD_SALT_ROUNDS);

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      firstName: input.firstName,
      lastName: input.lastName,
      emailVerified: false,
    },
  });

  await createAndSendVerificationEmail(user.userId, user.email);

  return { message: "User registered successfully. Please check your email to verify your account." };
}

export async function login(input: LoginInput, ctx: RequestContext) {
  const email = input.email.toLowerCase().trim();
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user || !user.passwordHash || !(await bcrypt.compare(input.password, user.passwordHash))) {
    throw ApiError.unauthorized("INVALID_CREDENTIALS", "Invalid email or password");
  }

  if (!user.emailVerified) {
    throw ApiError.unauthorized("EMAIL_NOT_VERIFIED", "Your email address has not been verified yet.");
  }

  await prisma.user.update({
    where: { userId: user.userId },
    data: { lastLoginAt: new Date() },
  });

  const tokens = await issueTokenPair(user.userId, ctx);
  return { user: toPublicUser(user), ...tokens };
}

export async function verifyEmail(rawToken: string) {
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");

  const record = await prisma.emailVerificationToken.findUnique({
    where: { tokenHash },
  });

  if (!record || record.usedAt || record.expiresAt < new Date()) {
    throw ApiError.badRequest("INVALID_OR_EXPIRED_TOKEN", "This verification link is invalid or has expired.");
  }

  await prisma.$transaction([
    prisma.user.update({
      where: { userId: record.userId },
      data: { emailVerified: true },
    }),
    prisma.emailVerificationToken.update({
      where: { emailVerificationTokenId: record.emailVerificationTokenId },
      data: { usedAt: new Date() },
    }),
  ]);

  return { message: "Email verified successfully." };
}

export async function resendVerificationEmail(email: string) {
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });

  if (!user || user.emailVerified) {
    return { message: "If that account exists and is unverified, a new email has been sent." };
  }

  await createAndSendVerificationEmail(user.userId, user.email);
  return { message: "If that account exists and is unverified, a new email has been sent." };
}

const REFRESH_REUSE_GRACE_MS = 10_000; // 10s
export async function regenerateRefreshToken(token: string, ctx: RequestContext) {
  const tokenHash = createHash("sha256").update(token).digest("hex");

  const matchedToken = await prisma.refreshToken.findUnique({ where: { tokenHash } });

  if (!matchedToken) {
    throw ApiError.unauthorized("INVALID_TOKEN", "Refresh token not found");
  }

  if (matchedToken.expiresAt <= new Date()) {
    throw ApiError.unauthorized("REFRESH_TOKEN_EXPIRED", "Refresh token is expired.");
  }

  const revoked = await prisma.refreshToken.updateMany({
    where: { refreshTokenId: matchedToken.refreshTokenId, revokedAt: null },
    data: { revokedAt: new Date() },
  });

  if (revoked.count === 0) {
    const current = await prisma.refreshToken.findUnique({
      where: { refreshTokenId: matchedToken.refreshTokenId },
    });
    const revokedAt = current?.revokedAt;
    const withinGrace =
      !!revokedAt && Date.now() - revokedAt.getTime() <= REFRESH_REUSE_GRACE_MS;

    if (!withinGrace) {
      await prisma.refreshToken.updateMany({
        where: { userId: matchedToken.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw ApiError.unauthorized(
        "REFRESH_TOKEN_REUSE_DETECTED",
        "This session is no longer valid. Please log in again."
      );
    }
  }

  const jti = randomUUID();
  const accessToken = signAccessToken({ sub: matchedToken.userId, jti });
  const { token: newRefreshToken, tokenHash: newTokenHash } = generateRefreshToken();

  await prisma.refreshToken.create({
    data: {
      userId: matchedToken.userId,
      tokenHash: newTokenHash,
      jti,
      expiresAt: refreshTokenExpiryDate(),
      deviceInfo: ctx.deviceInfo,
      ipAddress: ctx.ipAddress,
    },
  });

  return { accessToken, refreshToken: newRefreshToken };
}

export async function logout(token: string) {
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await prisma.refreshToken.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });

  return { message: "Logged out successfully." };
}

export async function logoutAllDevices(userId: string) {
  const result = await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });

  return {
    message: "Logged out of all devices.",
    sessionsEnded: result.count,
  };
}

export async function forgotPassword(email: string) {
  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase().trim() },
  });

  const genericResponse = {
    message: "If an account with that email exists, a password reset link has been sent.",
  };

  if (!user || !user.isActive) {
    if (env.NODE_ENV !== "production") {
      console.warn(`[forgot-password] no active account for ${email}, nothing sent`);
    }
    return genericResponse;
  }

  await prisma.passwordResetToken.updateMany({
    where: { userId: user.userId, usedAt: null },
    data: { usedAt: new Date() },
  });

  const { rawToken, tokenHash } = generateRawTokenWithHash();

  await prisma.passwordResetToken.create({
    data: {
      userId: user.userId,
      tokenHash,
      expiresAt: new Date(
        Date.now() + env.PASSWORD_RESET_EXPIRES_IN_MINUTES * 60 * 1000
      ),
    },
  });

  const resetUrl = `${env.FRONTEND_URL}/reset-password?token=${rawToken}`;

  try {
    await sendMail({
      to: user.email,
      subject: "Reset your TeamFlow password",
      html: passwordResetEmailTemplate(resetUrl),
    });
    if (env.NODE_ENV !== "production") {
      console.log(`[forgot-password] reset email sent to ${user.email}`);
    }
  } catch (err) {
    console.error("Failed to send password reset email:", err);
  }

  return genericResponse;
}

export async function resetPassword(rawToken: string, newPassword: string) {
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");

  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
  });

  if (!record || record.usedAt || record.expiresAt < new Date()) {
    throw ApiError.badRequest(
      "INVALID_OR_EXPIRED_TOKEN",
      "This password reset link is invalid or has expired."
    );
  }

  const passwordHash = await bcrypt.hash(newPassword, PASSWORD_SALT_ROUNDS);

  await prisma.$transaction([
    prisma.user.update({
      where: { userId: record.userId },
      data: { passwordHash },
    }),
    prisma.passwordResetToken.update({
      where: { passwordResetTokenId: record.passwordResetTokenId },
      data: { usedAt: new Date() },
    }),
    prisma.refreshToken.updateMany({
      where: { userId: record.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);

  return { message: "Password reset successfully. Please log in with your new password." };
}

export async function getMe(userId: string) {
  const user = await prisma.user.findUnique({
    where: { userId },
    include: {
      workspaceMemberships: {
        select: {
          role: { select: membershipRoleSelect },
          joinedAt: true,
          workspace: {
            select: {
              workspaceId: true,
              name: true,
              slug: true,
              logoUrl: true,
              timezone: true,
              ownerId: true,
              createdAt: true,
            },
          },
        },
        orderBy: { joinedAt: "asc" },
      },
    },
  });

  if (!user || !user.isActive) {
    throw ApiError.unauthorized("UNAUTHORIZED", "Account not found");
  }

  const { passwordHash: _passwordHash, workspaceMemberships, ...publicUser } = user;

  const catalogKeys = await listCatalogKeys();
  const memberships = workspaceMemberships.map(({ workspace, role, joinedAt }) =>
    toWorkspaceMembership(workspace, userId, role, joinedAt, catalogKeys)
  );

  return { ...publicUser, memberships };
}