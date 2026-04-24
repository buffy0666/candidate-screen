import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { organizations, users } from "@/lib/db/schema";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export async function getCurrentOrgAndUser(): Promise<{
  orgId: string;
  userId: string;
  email: string;
} | null> {
  const bypassAuth = ["1", "true", "yes"].includes(
    (process.env.DEV_BYPASS_AUTH ?? "").toLowerCase(),
  );

  let email: string | null = null;

  if (bypassAuth) {
    email = process.env.DEV_BYPASS_EMAIL ?? process.env.SEED_USER_EMAIL ?? "demo@example.com";
  } else {
    const supabase = await getSupabaseServerClient();
    const { data } = await supabase.auth.getUser();
    email = data.user?.email ?? null;
  }

  if (!email) return null;

  const existing = await db
    .select({ id: users.id, orgId: users.orgId })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (existing[0]) {
    return { orgId: existing[0].orgId, userId: existing[0].id, email };
  }

  const [org] = await db
    .insert(organizations)
    .values({ name: `${email}'s workspace` })
    .returning({ id: organizations.id });
  const [u] = await db
    .insert(users)
    .values({ email, orgId: org.id, role: "admin" })
    .returning({ id: users.id });
  return { orgId: org.id, userId: u.id, email };
}

export async function requireOrgAndUser() {
  const result = await getCurrentOrgAndUser();
  if (!result) throw new Error("not authenticated");
  return result;
}
