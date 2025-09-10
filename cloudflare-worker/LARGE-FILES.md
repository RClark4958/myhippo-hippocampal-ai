# Large Audio File Handling

## Current Issue
Your audio file `20250819091507.WAV` (105MB) is too large for standard processing and is causing timeouts.

## File Size Limits

| File Size | Processing Method | Status |
|-----------|------------------|---------|
| < 50MB | Direct processing | ✅ Works |
| 50-100MB | Async with callback | ⚠️ Implemented but needs R2 signed URLs |
| > 100MB | Not supported | ❌ Exceeds Cloudflare limits |

## Why It's Failing

1. **Cloudflare Worker Limits**:
   - Request body size limit: 100MB
   - CPU time limit: 30 seconds (up to 15 minutes with paid plan)
   - The 105MB file exceeds the body size limit

2. **Network Timeouts**:
   - Uploading 105MB to Deepgram takes too long
   - Connection drops before completion

## Solutions

### Option 1: Compress Audio Before Upload (Recommended)
Convert large WAV files to MP3 before uploading:
```bash
# Using ffmpeg
ffmpeg -i input.wav -codec:a mp3 -b:a 128k output.mp3

# This typically reduces file size by 80-90%
# 105MB WAV → ~10-15MB MP3
```

### Option 2: Split Long Recordings
For recordings over 30 minutes, consider splitting:
```bash
# Split into 30-minute chunks
ffmpeg -i input.wav -f segment -segment_time 1800 -c copy output_%03d.wav
```

### Option 3: Use Deepgram's URL Feature
Instead of uploading through the worker:
1. Upload audio directly to a public URL (S3, Google Drive, etc.)
2. Send the URL to Deepgram instead of the file

### Option 4: Increase Worker Limits (Paid Plan)
Upgrade to Cloudflare Workers Paid plan for:
- Extended CPU time (up to 15 minutes)
- Larger memory allocation
- Still limited to 100MB request body

## Immediate Workaround

For your current 105MB file:

1. **Mark as failed permanently**:
```bash
wrangler d1 execute myhippo-transcriptions --command="UPDATE transcription_jobs SET status = 'failed_too_large', error_message = 'File size 105MB exceeds 100MB limit' WHERE audio_key = 'audio/2025/08/19/20250819091507.WAV'" --remote
```

2. **Convert and re-upload**:
```bash
# Download the WAV from R2
# Convert to MP3
ffmpeg -i 20250819091507.WAV -codec:a mp3 -b:a 128k 20250819091507.mp3
# Re-upload the MP3 version
```

## Future Improvements

1. **Add file size check in local uploader** to prevent uploading files > 50MB
2. **Implement automatic compression** for large files
3. **Use R2 signed URLs** for async processing
4. **Add chunked processing** for very long recordings

## Configuration

Current limits are set in `wrangler.toml`:
- `MAX_FILE_SIZE_MB = "50"` - Files larger than this use async processing
- Files over 100MB cannot be processed at all due to platform limits