/** Shared by the media store and the capture piece store */
export const s3Config = () => ({
  bucket: process.env.STORAGE_S3_BUCKET!,
  region: process.env.STORAGE_S3_REGION!,
  endpoint: process.env.STORAGE_S3_ENDPOINT!,
  credentials: {
    accessKeyId: process.env.STORAGE_S3_ACCESS_KEY_ID!,
    secretAccessKey: process.env.STORAGE_S3_SECRET_ACCESS_KEY!,
  },
  // Required for services outside AWS: https://github.com/aws/aws-sdk-js-v3/issues/6810
  // DEBT: Make this configurable
  requestChecksumCalculation: "WHEN_REQUIRED" as const,
  responseChecksumValidation: "WHEN_REQUIRED" as const,
});
