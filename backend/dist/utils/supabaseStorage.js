"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveStoredFileUrl = exports.getSignedFileUrl = exports.parseSupabaseStorageRef = exports.uploadFileToSupabase = exports.getSupabaseStorageStatus = exports.getDefaultBucketName = void 0;
const supabase_js_1 = require("@supabase/supabase-js");
const node_cache_1 = __importDefault(require("node-cache"));
const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const defaultBucketName = process.env.SUPABASE_STORAGE_BUCKET || 'bizleap-proofs';
const signedUrlCache = new node_cache_1.default({ stdTTL: 2700, checkperiod: 300, useClones: false });
const bucketStatusCache = new node_cache_1.default({ stdTTL: 300, checkperiod: 60, useClones: false });
if (!supabaseUrl || !supabaseKey) {
    console.error('Missing Supabase credentials. File uploads will fail.');
}
const supabase = supabaseUrl && supabaseKey ? (0, supabase_js_1.createClient)(supabaseUrl, supabaseKey) : null;
const verifiedBuckets = new Set();
async function ensureBucketExists(targetBucket = defaultBucketName) {
    if (!supabase || verifiedBuckets.has(targetBucket))
        return;
    const { error: getErr } = await supabase.storage.getBucket(targetBucket);
    if (!getErr) {
        verifiedBuckets.add(targetBucket);
        return;
    }
    const msg = String(getErr.message || '').toLowerCase();
    if (msg.includes('not found') || msg.includes('does not exist') || getErr.statusCode === '404') {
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
    const detail = getErr?.originalError?.cause?.message || getErr?.cause?.message || getErr.message;
    throw new Error(`Supabase bucket check failed: ${detail}`);
}
const getDefaultBucketName = () => defaultBucketName;
exports.getDefaultBucketName = getDefaultBucketName;
const getSupabaseStorageStatus = async () => {
    if (!supabase || !supabaseUrl || !supabaseKey) {
        return {
            configured: false,
            reachable: false,
            bucket: defaultBucketName,
            error: 'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing in environment variables.',
        };
    }
    const cached = bucketStatusCache.get('status');
    if (cached)
        return cached;
    try {
        await ensureBucketExists(defaultBucketName);
        const ok = { configured: true, reachable: true, bucket: defaultBucketName };
        bucketStatusCache.set('status', ok);
        return ok;
    }
    catch (err) {
        const causeMsg = err?.originalError?.cause?.message || err?.cause?.message || err?.message || 'Unable to reach Supabase Storage';
        return {
            configured: true,
            reachable: false,
            bucket: defaultBucketName,
            error: causeMsg,
        };
    }
};
exports.getSupabaseStorageStatus = getSupabaseStorageStatus;
const uploadFileToSupabase = async (fileBuffer, originalName, mimeType, folderPrefix = '', targetBucket = defaultBucketName) => {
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
exports.uploadFileToSupabase = uploadFileToSupabase;
const parseSupabaseStorageRef = (value) => {
    if (!value || typeof value !== 'string')
        return null;
    const trimmed = value.trim();
    if (!trimmed || trimmed.startsWith('data:'))
        return null;
    if (trimmed.startsWith('supabase://')) {
        const rest = trimmed.slice('supabase://'.length);
        const slashIdx = rest.indexOf('/');
        if (slashIdx <= 0)
            return null;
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
exports.parseSupabaseStorageRef = parseSupabaseStorageRef;
const getSignedFileUrl = async (filePath, expiresInSeconds = 3600, targetBucket = defaultBucketName) => {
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
exports.getSignedFileUrl = getSignedFileUrl;
const resolveStoredFileUrl = async (value, expiresInSeconds = 3600) => {
    if (!value)
        return null;
    const parsed = (0, exports.parseSupabaseStorageRef)(value);
    if (!parsed)
        return value;
    if (!supabase)
        return value;
    const cacheKey = `${parsed.bucket}:${parsed.path}`;
    const cached = signedUrlCache.get(cacheKey);
    if (cached)
        return cached;
    try {
        const signed = await (0, exports.getSignedFileUrl)(parsed.path, expiresInSeconds, parsed.bucket);
        signedUrlCache.set(cacheKey, signed);
        return signed;
    }
    catch {
        return value;
    }
};
exports.resolveStoredFileUrl = resolveStoredFileUrl;
