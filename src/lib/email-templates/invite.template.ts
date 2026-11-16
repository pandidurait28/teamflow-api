import { INVITE_EXPIRY_HOURS } from "@/modules/workspace/workspace.service";

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

export function inviteEmailTemplate(
  workspaceName: string,
  roleName: string,
  inviteUrl: string
): string {
  const safeName = escapeHtml(workspaceName);
  const safeRole = escapeHtml(roleName);
  return `
    <p>You've been invited to join <strong>${safeName}</strong> on TeamFlow.</p>
    <p>Your role will be: <strong>${safeRole}</strong></p>
    <p>
      <a href="${inviteUrl}" style="
        display: inline-block;
        padding: 12px 24px;
        background: #6366f1;
        color: #fff;
        border-radius: 6px;
        text-decoration: none;
        font-weight: 600;
      ">
        Accept Invitation
      </a>
    </p>
    <p>This link expires in ${INVITE_EXPIRY_HOURS} hours.</p>
  `;
}
