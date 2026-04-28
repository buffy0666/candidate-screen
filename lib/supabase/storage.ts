import { getSupabaseAdminClient } from "./admin";

const BUCKET = process.env.SUPABASE_RESUME_BUCKET ?? "resumes";

export async function uploadResumeFile(args: {
  candidateId: string;
  filename: string;
  mimeType: string;
  bytes: ArrayBuffer | Uint8Array | Buffer;
}): Promise<{ storagePath: string }> {
  const supabase = getSupabaseAdminClient();
  const safe = args.filename.replace(/[^a-zA-Z0-9._-]/g, "_");
  const path = `${args.candidateId}/${Date.now()}-${safe}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, args.bytes, {
    contentType: args.mimeType,
    upsert: false,
  });
  if (error) throw error;
  return { storagePath: path };
}

export async function downloadResumeFile(
  storagePath: string,
): Promise<{ bytes: Uint8Array; mimeType: string }> {
  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase.storage.from(BUCKET).download(storagePath);
  if (error || !data) throw error ?? new Error("download failed");
  const buf = new Uint8Array(await data.arrayBuffer());
  return { bytes: buf, mimeType: data.type };
}

export async function createResumeSignedUrl(
  storagePath: string,
  expiresInSeconds = 60 * 5,
): Promise<string> {
  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds);
  if (error || !data?.signedUrl) {
    throw error ?? new Error("signed url failed");
  }
  return data.signedUrl;
}
