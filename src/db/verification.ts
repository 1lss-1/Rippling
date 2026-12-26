import { ROLE_SUPER_ADMIN, MASK_ACCESS_ADMIN_PANEL } from "../shared/permissions";

export type VerifiedRole = "super" | "admin" | "leader" | null;

// 仅供署名展示。p 为 user_profile，任期及换届条件统一由 ly_leader 视图判定。
export const verificationColumn = `CASE
  WHEN p.isDeactivated <> 0 THEN NULL
  WHEN p.permissions = ${ROLE_SUPER_ADMIN} THEN 'super'
  WHEN (p.permissions & ${MASK_ACCESS_ADMIN_PANEL}) <> 0 THEN 'admin'
  WHEN p.userId IN (SELECT ownerId FROM ly_leader) THEN 'leader'
  ELSE NULL END AS verifiedRole`;
