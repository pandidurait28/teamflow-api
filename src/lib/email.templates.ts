export function verificationEmailTemplate(verifyUrl: string): string {
  return `
    <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
      <h2 style="color:#1a1a1f;">Verify your email</h2>
      <p style="color:#4b4b52;">
        Click the button below to verify your TeamFlow account. This link
        expires in 5 hours.
      </p>
      <a href="${verifyUrl}"
         style="display:inline-block; background:#7170ff; color:#fff;
                padding:10px 20px; border-radius:8px; text-decoration:none;
                margin-top:12px;">
        Verify Email
      </a>
      <p style="color:#a1a1aa; font-size:13px; margin-top:24px;">
        If you didn't create a TeamFlow account, you can ignore this email.
      </p>
    </div>
  `;
}

export function passwordResetEmailTemplate(resetUrl: string): string {
  return `
    <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
      <h2 style="color:#1a1a1f;">Reset your password</h2>
      <p style="color:#4b4b52;">
        Click the button below to choose a new password. This link expires
        in 30 minutes and can only be used once.
      </p>
      <a href="${resetUrl}"
         style="display:inline-block; background:#7170ff; color:#fff;
                padding:10px 20px; border-radius:8px; text-decoration:none;
                margin-top:12px;">
        Reset Password
      </a>
      <p style="color:#a1a1aa; font-size:13px; margin-top:24px;">
        If you didn't request a password reset, you can safely ignore this
        email — your password won't change.
      </p>
    </div>
  `;
}