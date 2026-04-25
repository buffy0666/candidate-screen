// Legacy shim — new code should import from `@/lib/auth/context`.
export {
  getSession as getCurrentOrgAndUser,
  requireSession as requireOrgAndUser,
} from "@/lib/auth/context";
