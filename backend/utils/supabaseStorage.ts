import { createClient } from '@supabase/supabase-js';
import NodeCache from 'node-cache';

const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const defaultBucketName = process.env.SUPABASE_STORAGE_BUCKET || 'bizleap-proofs';
const signedUrlCache = new NodeCache({ stdTTL: 2700, checkperiod: 300, useClones: false });
const bucketStatusCache = new NodeCache({ stdTTL: 300, checkperiod: 60, useClones: false });

if (!supabaseUrl || !supabaseKey) {
  console.error('Missing Supabase credentials. File uploads will fail.');
}

const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;
const verifiedBuckets = new Set<string>();

async function ensureBucketExists(targetBucket = defaultBucketName): Promise<void> {
  if (!supabase || verifiedBuckets.has(targetBucket)) return;

  const { error: getErr } = await supabase.storage.getBucket(targetBucket);
  if (!getErr) {
    verifiedBuckets.add(targetBucket);
    return;
  }

  const msg = String(getErr.message || '').toLowerCase();
  if (msg.includes('not found') || msg.includes('does not exist') || (getErr as any).statusCode === '404') {
    const { error: createErr } = await supabase.storage.createBucket(targetBucket, {
      public: false,
      fileSizeLimit: 10 * 1024 * 1024,
    });
    if (createErr && !String(createErr.message || '').toLowerCase().includes('already exists')) {
      throw new Error(`Supabase bucket setup failed: ${createErr.message}`);
    }
    verifiedBuckets.add(targetBucket);
    return;
  }

  const detail = (getErr as any)?.originalError?.cause?.message || (getErr as any)?.cause?.message || getErr.message;
  throw new Error(`Supabase bucket check failed: ${detail}`);
}

export const getDefaultBucketName = () => defaultBucketName;

export const getSupabaseStorageStatus = async (): Promise<{
  configured: boolean;
  reachable: boolean;
  bucket: string;
  error?: string;
}> => {
  if (!supabase || !supabaseUrl || !supabaseKey) {
    return {
      configured: false,
      reachable: false,
      bucket: defaultBucketName,
      error: 'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing in environment variables.',
    };
  }
  const cached = bucketStatusCache.get<{ configured: boolean; reachable: boolean; bucket: string; error?: string }>('status');
  if (cached) return cached;
  try {
    await ensureBucketExists(defaultBucketName);
    const ok = { configured: true, reachable: true, bucket: defaultBucketName };
    bucketStatusCache.set('status', ok);
    return ok;
  } catch (err: any) {
    const causeMsg = err?.originalError?.cause?.message || err?.cause?.message || err?.message || 'Unable to reach Supabase Storage';
    return {
      configured: true,
      reachable: false,
      bucket: defaultBucketName,
      error: causeMsg,
    };
  }
};

export const uploadFileToSupabase = async (
  fileBuffer: Buffer,
  originalName: string,
  mimeType: string,
  folderPrefix = '',
  targetBucket = defaultBucketName
): Promise<{ url: string; path: string; bucket: string; storageRef: string }> => {
  if (!supabase) {
    throw new Error('Supabase client is not initialized. Please configure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in your .env file.');
  }

  await ensureBucketExists(targetBucket);

  const timestamp = Date.now();
  const safeName = originalName.replace(/[^a-zA-Z0-9.-]/g, '_');
  const cleanPrefix = folderPrefix.replace(/^\/+|\/+$/g, '');
  const filePath = cleanPrefix ? `${cleanPrefix}/${timestamp}-${safeName}` : `${timestamp}-${safeName}`;

  const { error } = await supabase.storage
    .from(targetBucket)
    .upload(filePath, fileBuffer, {
      contentType: mimeType,
      upsert: false,
    });

  if (error) {
    throw new Error(`Supabase upload failed: ${error.message}`);
  }

  // Private delivery only. Public bucket URLs must never be returned.
  const { data: signedData, error: signedError } = await supabase.storage
    .from(targetBucket)
    .createSignedUrl(filePath, 3600);

  if (!signedData?.signedUrl) {
    throw new Error(`Failed to create a protected signed URL: ${signedError?.message || 'Configure the storage bucket as private.'}`);
  }
  return {
    url: signedData.signedUrl,
    path: filePath,
    bucket: targetBucket,
    storageRef: `supabase://${targetBucket}/${filePath}`,
  };
};

export const parseSupabaseStorageRef = (value?: string | null): { bucket: string; path: string } | null => {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.startsWith('data:')) return null;

  if (trimmed.startsWith('supabase://')) {
    const rest = trimmed.slice('supabase://'.length);
    const slashIdx = rest.indexOf('/');
    if (slashIdx <= 0) return null;
    return { bucket: rest.slice(0, slashIdx), path: rest.slice(slashIdx + 1) };
  }

  const signMatch = trimmed.match(/\/storage\/v1\/object\/sign\/([^/]+)\/([^?]+)/);
  if (signMatch) {
    return { bucket: decodeURIComponent(signMatch[1]), path: decodeURIComponent(signMatch[2]) };
  }

  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
    return { bucket: defaultBucketName, path: trimmed };
  }

  return null;
};

export const getSignedFileUrl = async (
  filePath: string,
  expiresInSeconds = 3600,
  targetBucket = defaultBucketName
): Promise<string> => {
  if (!supabase) {
    throw new Error('Supabase client is not initialized.');
  }
  const { data, error } = await supabase.storage
    .from(targetBucket)
    .createSignedUrl(filePath, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new Error(`Failed to generate signed URL: ${error?.message || 'Unknown error'}`);
  }
  return data.signedUrl;
};

export const resolveStoredFileUrl = async (value?: string | null, expiresInSeconds = 3600): Promise<string | null> => {
  if (!value) return null;
  const parsed = parseSupabaseStorageRef(value);
  if (!parsed) return value;
  if (!supabase) return value;

  const cacheKey = `${parsed.bucket}:${parsed.path}`;
  const cached = signedUrlCache.get<string>(cacheKey);
  if (cached) return cached;

  try {
    const signed = await getSignedFileUrl(parsed.path, expiresInSeconds, parsed.bucket);
    signedUrlCache.set(cacheKey, signed);
    return signed;
  } catch {
    return value;
  }
};
