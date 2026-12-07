export const INVITE_COOKIE = "radical_invite";

export function isInviteToken(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{20,64}$/.test(value);
}

export type InviteState = "open" | "full" | "expired" | "revoked" | "wrong_account";
export type InviteInfo = { plan: "preventa" | "regular"; amount: number; slotsLeft: number; state: InviteState; kind: "paid" | "registration_only"; firstName: string | null; lastName: string | null };
