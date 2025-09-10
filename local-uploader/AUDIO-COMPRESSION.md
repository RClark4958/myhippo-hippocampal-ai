# Audio Compression for MyHippo Uploader

## Overview
The local uploader now automatically compresses large audio files and converts WAV files to MP3 before uploading to R2. This prevents timeout issues and reduces storage costs.

## Automatic Compression

### When Compression Happens
Files are automatically compressed if:
- Format is WAV (lossless, large)
- Size exceeds 50MB (configurable)

### Compression Settings
- **WAV → MP3**: Always converted to save space
- **Bitrate**: 
  - 128kbps for files < 100MB (excellent quality for speech)
  - 64kbps for files 100-200MB (good quality, smaller size)
  - 32kbps for files > 200MB (acceptable for speech, very small)
- **Sample Rate**: 16kHz (optimal for speech recognition)

## File Size Examples

| Original Format | Duration | Original Size | Compressed Size | Reduction |
|----------------|----------|---------------|-----------------|-----------|
| WAV 44.1kHz | 10 min | ~105 MB | ~10 MB (MP3 128k) | 90% |
| WAV 44.1kHz | 30 min | ~315 MB | ~15 MB (MP3 64k) | 95% |
| WAV 44.1kHz | 60 min | ~630 MB | ~15 MB (MP3 32k) | 97% |

## Manual Testing

Test compression without uploading:
```bash
cd local-uploader
npm run test-compress /path/to/audio.wav
```

## Requirements

### FFmpeg Installation

The compression feature requires FFmpeg to be installed:

**macOS:**
```bash
brew install ffmpeg
```

**Ubuntu/Debian:**
```bash
sudo apt update
sudo apt install ffmpeg
```

**Windows:**
Download from https://ffmpeg.org/download.html

**Check installation:**
```bash
npm run check-ffmpeg
```

## Configuration

### Environment Variables
Add to your `.env` file:
```env
# Maximum file size before compression (MB)
MAX_FILE_SIZE_MB=50

# Auto-compress WAV files
COMPRESS_WAV=true

# Keep original files after compression
KEEP_ORIGINALS=false
```

## How It Works

1. **Detection**: When a new audio file is detected
2. **Check**: System checks file size and format
3. **Compress**: If WAV or >50MB, compresses to MP3
4. **Upload**: Uploads the compressed version
5. **Cleanup**: Deletes original WAV (keeps MP3)
6. **Move**: Moves processed file to completed directory

## Benefits

1. **Prevents Timeouts**: 105MB WAV → 10MB MP3 uploads much faster
2. **Saves Storage**: 90%+ reduction in storage costs
3. **Faster Processing**: Smaller files process quicker in Deepgram
4. **Automatic**: No manual intervention needed

## Quality Considerations

### Speech Transcription
- MP3 at 64-128kbps is excellent for speech
- Deepgram doesn't benefit from lossless audio
- 16kHz sample rate is optimal for speech

### Music/High-Fidelity
If you need to preserve music quality:
- Use higher bitrates (256-320kbps)
- Consider keeping WAV for archival
- Split into chunks instead of compressing

## Troubleshooting

### Compression Fails
- Check FFmpeg is installed: `ffmpeg -version`
- Check file permissions
- Check disk space for temporary files

### Original File Deleted
If `KEEP_ORIGINALS=false` (default), WAV files are deleted after successful compression. To keep originals:
```env
KEEP_ORIGINALS=true
```

### File Still Too Large
For very long recordings (>2 hours), consider:
1. Lower bitrate (32kbps)
2. Split into chunks
3. Use mono instead of stereo

## Alternative: Splitting Files

Instead of compression, you can split large files:
```bash
# Split into 10-minute chunks
ffmpeg -i input.wav -f segment -segment_time 600 -c copy output_%03d.wav
```

Each chunk will be processed separately.