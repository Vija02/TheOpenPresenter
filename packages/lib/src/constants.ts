export const ALLOWED_IMAGE_WIDTH = [320, 640, 1200, 2048, 3840];

/** Formats `/media/processed` can convert images to, via `?format=` */
export const PROCESSED_IMAGE_FORMATS = ["webp"] as const;
export type ProcessedImageFormat = (typeof PROCESSED_IMAGE_FORMATS)[number];

export const SUPPORTED_IMAGE_EXTENSIONS = [
  // JPEG
  ".jpg",
  ".jpeg",
  ".jpe",
  ".jif",
  ".jfif",
  // PNG
  ".png",
  // WebP
  ".webp",
  // AVIF
  ".avif",
  // GIF
  ".gif",
  // SVG
  ".svg",
  ".svgz",
  // TIFF
  ".tif",
  ".tiff",
];

export const BROWSER_SUPPORTED_IMAGE_EXTENSIONS = [
  // JPEG
  ".jpg",
  ".jpeg",
  ".jpe",
  ".jif",
  ".jfif",
  // PNG
  ".png",
  // WebP
  ".webp",
  // AVIF
  ".avif",
  // GIF
  ".gif",
  // SVG
  ".svg",
  ".svgz",
];

export const SUPPORTED_VIDEO_EXTENSIONS = [
  // MP4
  ".mp4",
  ".m4v",
  // WebM
  ".webm",
  // MOV
  ".mov",
  // AVI
  ".avi",
  // MKV
  ".mkv",
  // WMV
  ".wmv",
  // FLV
  ".flv",
  // MPEG
  ".mpeg",
  ".mpg",
  // 3GP
  ".3gp",
  ".3g2",
];

export const BROWSER_SUPPORTED_VIDEO_EXTENSIONS = [
  // MP4 (H.264/AAC)
  ".mp4",
  ".m4v",
  // WebM (VP8/VP9/Opus)
  ".webm",
  // MOV (some browsers, mainly Safari)
  ".mov",
];

export const SUPPORTED_AUDIO_EXTENSIONS = [
  // MP3
  ".mp3",
  // WAV
  ".wav",
  // OGG
  ".ogg",
  // AAC/M4A
  ".m4a",
  ".aac",
  // FLAC
  ".flac",
  // WMA
  ".wma",
  // AIFF
  ".aiff",
  ".aif",
];

export const BROWSER_SUPPORTED_AUDIO_EXTENSIONS = [
  // MP3
  ".mp3",
  // WAV
  ".wav",
  // OGG (Vorbis/Opus)
  ".ogg",
  // AAC/M4A
  ".m4a",
  ".aac",
];

export const HLS_EXTENSIONS = [".m3u8"];

export const SUPPORTED_PDF_EXTENSIONS = [".pdf"];

export const SUPPORTED_PPT_EXTENSIONS = [".ppt", ".pptx"];

export const PROJECT_DELETED_MESSAGE = "project:deleted";
export const PROJECT_DELETED_CHANNEL = "project_deleted";
