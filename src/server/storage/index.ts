import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { createReadStream } from "node:fs";
import type { Readable } from "node:stream";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getEnv } from "@/server/env";

/**
 * Object storage through the S3 API only (docs/ARCHITECTURE.md › Files). Private bucket; the browser
 * talks to storage with short-lived signed URLs issued after a permission check.
 */

export const UPLOAD_URL_TTL_S = 300;
export const DOWNLOAD_URL_TTL_S = 300;

/**
 * `clinics/{clinicId}/patients/{patientId}/{kind}/{fileId}.{ext}`: each clinic in its own folder, each patient in
 * theirs, one folder per kind (xray, photo, consent, pdf, other). Ids and a safe extension only, never a name.
 * Files uploaded before 2026-12-04 sit directly in the patient's folder; the key is stored per file, so both work.
 */
export function patientFileKey(
  clinicId: string,
  patientId: string,
  kind: string,
  fileId: string,
  mime: string,
): string {
  const folder = /^[a-z]+$/.test(kind) ? kind : "other";
  return `clinics/${clinicId}/patients/${patientId}/${folder}/${fileId}.${extensionFor(mime)}`;
}

/** `clinics/{clinicId}/receipts/{fileId}.{ext}`: an expense's receipt. */
export function receiptKey(clinicId: string, fileId: string, mime: string): string {
  return `clinics/${clinicId}/receipts/${fileId}.${extensionFor(mime)}`;
}

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export const ALLOWED_MIME = Object.keys(EXTENSIONS);

export function extensionFor(mime: string): string {
  const ext = EXTENSIONS[mime];
  if (!ext) throw new Error("unsupported file type");
  return ext;
}

export function isStorageConfigured(): boolean {
  let e: ReturnType<typeof getEnv>;
  try {
    e = getEnv();
  } catch {
    // The app's own env isn't set (a bare test run): storage is simply not available.
    return false;
  }
  return Boolean(e.S3_ENDPOINT && e.S3_BUCKET && e.S3_ACCESS_KEY_ID && e.S3_SECRET_ACCESS_KEY);
}

let client: S3Client | undefined;
function s3() {
  const e = getEnv();
  if (!isStorageConfigured()) throw new Error("file storage is not configured");
  client ??= new S3Client({
    region: "auto",
    endpoint: e.S3_ENDPOINT,
    forcePathStyle: true, // works with S3Mock locally and R2
    credentials: { accessKeyId: e.S3_ACCESS_KEY_ID!, secretAccessKey: e.S3_SECRET_ACCESS_KEY! },
  });
  return client;
}

/** A signed PUT URL for one object. The content type and length are bound into the signature. */
export function signedUploadUrl(key: string, mime: string, sizeBytes: number): Promise<string> {
  return getSignedUrl(
    s3(),
    new PutObjectCommand({
      Bucket: getEnv().S3_BUCKET,
      Key: key,
      ContentType: mime,
      ContentLength: sizeBytes,
    }),
    { expiresIn: UPLOAD_URL_TTL_S },
  );
}

/** A signed GET URL (≤ 5 minutes). Issue it only after `can()` and an audit event. */
export function signedDownloadUrl(key: string, mime: string): Promise<string> {
  return getSignedUrl(
    s3(),
    new GetObjectCommand({
      Bucket: getEnv().S3_BUCKET,
      Key: key,
      ResponseContentType: mime,
      ResponseContentDisposition: "inline",
    }),
    { expiresIn: DOWNLOAD_URL_TTL_S },
  );
}

/** Whether the object really exists and has the declared size (used to confirm an upload). */
export async function objectSize(key: string): Promise<number | null> {
  try {
    const head = await s3().send(new HeadObjectCommand({ Bucket: getEnv().S3_BUCKET, Key: key }));
    return head.ContentLength ?? null;
  } catch {
    return null;
  }
}

/** Stores a small object from the server (clinic logos). Patient files never go through here. */
export async function putObject(key: string, body: Uint8Array, mime: string): Promise<void> {
  await s3().send(
    new PutObjectCommand({ Bucket: getEnv().S3_BUCKET, Key: key, Body: body, ContentType: mime }),
  );
}

export async function getObjectBytes(key: string): Promise<Uint8Array | null> {
  try {
    const res = await s3().send(new GetObjectCommand({ Bucket: getEnv().S3_BUCKET, Key: key }));
    return (await res.Body?.transformToByteArray()) ?? null;
  } catch {
    return null;
  }
}

export async function deleteObject(key: string): Promise<void> {
  try {
    await s3().send(new DeleteObjectCommand({ Bucket: getEnv().S3_BUCKET, Key: key }));
  } catch {
    // An orphaned logo is harmless; never fail the request over it.
  }
}

/** `clinics/{clinicId}/logo/{versionId}.{ext}` */
export function clinicLogoKey(clinicId: string, versionId: string, mime: string): string {
  return `clinics/${clinicId}/logo/${versionId}.${extensionFor(mime)}`;
}

/** A file from disk to storage, streamed (exports; a part can be over a gigabyte). */
export async function putObjectFile(
  key: string,
  path: string,
  sizeBytes: number,
  mime: string,
): Promise<void> {
  await s3().send(
    new PutObjectCommand({
      Bucket: getEnv().S3_BUCKET,
      Key: key,
      Body: createReadStream(path),
      ContentLength: sizeBytes,
      ContentType: mime,
    }),
  );
}

/** An object as a stream, or null when it is missing. */
export async function getObjectStream(key: string): Promise<Readable | null> {
  try {
    const res = await s3().send(new GetObjectCommand({ Bucket: getEnv().S3_BUCKET, Key: key }));
    return (res.Body as Readable | undefined) ?? null;
  } catch {
    return null;
  }
}

/** `clinics/{clinicId}/exports/{exportId}-{n}.zip` */
export function exportKey(clinicId: string, exportId: string, part: number): string {
  return `clinics/${clinicId}/exports/${exportId}-${part}.zip`;
}

/** A signed GET URL (5 minutes) that downloads the object under a friendly name. Issue it only after `can()` and an audit event. */
export function signedAttachmentUrl(key: string, filename: string): Promise<string> {
  return getSignedUrl(
    s3(),
    new GetObjectCommand({
      Bucket: getEnv().S3_BUCKET,
      Key: key,
      ResponseContentType: "application/zip",
      ResponseContentDisposition: `attachment; filename="${filename.replace(/[^A-Za-z0-9._-]/g, "_")}"`,
    }),
    { expiresIn: DOWNLOAD_URL_TTL_S },
  );
}
