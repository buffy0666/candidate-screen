// PATCH /api/candidates/[candidateId]
//
// Apply a partial recruiter-edit to the canonical candidate. Every field
// that lands in the body is recorded in `candidates.manualEdits` so that
// the canonical-refresh logic in lib/import/refresh-candidate.ts knows
// not to overwrite the value from a later document upload.

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { eq, and, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  candidates,
  accountCandidates,
  accountAssignments,
} from "@/lib/db/schema";
import type {
  ResumeProfile,
  ResumeExperienceItem,
} from "@/lib/db/schema";
import { requireSession } from "@/lib/auth/context";

export const runtime = "nodejs";

const ExperienceItemSchema: z.ZodType<ResumeExperienceItem> = z.object({
  dates: z.string().optional(),
  title: z.string().optional(),
  company: z.string().optional(),
  location: z.string().optional(),
  description: z.string().optional(),
});

const ProfileSchema: z.ZodType<ResumeProfile> = z.object({
  name: z.string().optional(),
  nameConfidence: z.enum(["high", "medium", "low"]).optional(),
  headline: z.string().optional(),
  location: z.string().optional(),
  about: z.string().optional(),
  experience: z.string().optional(),
  experienceItems: z.array(ExperienceItemSchema).optional(),
  education: z.string().optional(),
  skills: z.string().optional(),
  certifications: z.string().optional(),
  languages: z.string().optional(),
  volunteering: z.string().optional(),
  honors: z.string().optional(),
  publications: z.string().optional(),
  projects: z.string().optional(),
  recommendations: z.string().optional(),
  interests: z.string().optional(),
  courses: z.string().optional(),
  featured: z.string().optional(),
  posts: z.string().optional(),
  comments: z.string().optional(),
});

const BodySchema = z.object({
  fullName: z.string().nullable().optional(),
  firstName: z.string().nullable().optional(),
  lastName: z.string().nullable().optional(),
  email: z.string().email().nullable().optional(),
  phone: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  linkedinUrl: z.string().url().nullable().optional(),
  currentTitle: z.string().nullable().optional(),
  yearsExperience: z.number().nullable().optional(),
  summary: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  profile: ProfileSchema.nullable().optional(),
  // When client sets a sub-section explicitly we record it as a manual
  // edit at the granular level (e.g. "profile.skills"). Send only the
  // sub-keys you actually edited.
  profileEditedKeys: z.array(z.string()).optional(),
});

const SCALAR_KEYS = new Set([
  "fullName",
  "firstName",
  "lastName",
  "email",
  "phone",
  "location",
  "linkedinUrl",
  "currentTitle",
  "yearsExperience",
  "summary",
  "notes",
]);

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ candidateId: string }> },
) {
  const session = await requireSession();
  const { candidateId } = await params;

  const [candidate] = await db
    .select({
      id: candidates.id,
      orgId: candidates.orgId,
      manualEdits: candidates.manualEdits,
    })
    .from(candidates)
    .where(eq(candidates.id, candidateId))
    .limit(1);
  if (!candidate || candidate.orgId !== session.orgId) {
    return new NextResponse("not found", { status: 404 });
  }

  if (session.role !== "admin") {
    const links = await db
      .select({ accountId: accountCandidates.accountId })
      .from(accountCandidates)
      .where(eq(accountCandidates.candidateId, candidateId));
    if (!links.length) return new NextResponse("not found", { status: 404 });
    const accountIds = links.map((l) => l.accountId);
    const [allowed] = await db
      .select({ accountId: accountAssignments.accountId })
      .from(accountAssignments)
      .where(
        and(
          eq(accountAssignments.userId, session.userId),
          inArray(accountAssignments.accountId, accountIds),
        ),
      )
      .limit(1);
    if (!allowed) return new NextResponse("not found", { status: 404 });
  }

  const body = BodySchema.parse(await req.json());

  const updates: Partial<typeof candidates.$inferInsert> = {};
  const manualEdits: Record<string, boolean> = {
    ...((candidate.manualEdits as Record<string, boolean> | null) ?? {}),
  };

  for (const key of Object.keys(body) as Array<keyof typeof body>) {
    if (key === "profile" || key === "profileEditedKeys") continue;
    if (!SCALAR_KEYS.has(key)) continue;
    const value = body[key];
    if (value === undefined) continue;
    if (key === "yearsExperience") {
      (updates as Record<string, unknown>)["yearsExperience"] =
        value == null ? null : (value as number).toFixed(2);
    } else {
      (updates as Record<string, unknown>)[key] =
        typeof value === "string" ? value : value;
    }
    manualEdits[key as string] = true;
  }

  if (body.profile !== undefined) {
    updates.profile = body.profile;
    if (body.profileEditedKeys?.length) {
      for (const k of body.profileEditedKeys) {
        manualEdits[`profile.${k}`] = true;
      }
    } else {
      manualEdits["profile"] = true;
    }
  }

  if (!Object.keys(updates).length) {
    return NextResponse.json({ ok: true, changed: [] });
  }

  await db
    .update(candidates)
    .set({ ...updates, manualEdits, updatedAt: new Date() })
    .where(eq(candidates.id, candidateId));

  return NextResponse.json({
    ok: true,
    changed: Object.keys(updates),
  });
}
