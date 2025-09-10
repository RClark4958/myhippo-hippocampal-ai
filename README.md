# MyHippo Audio Transcription System

An automated audio transcription pipeline using Cloudflare services and Deepgram API. This system watches for audio files on your local computer, uploads them to Cloudflare R2, and automatically transcribes them using Deepgram's Nova model.

## Features

- 🎙️ Automatic audio file detection and upload
- ☁️ Cloudflare R2 storage with intelligent lifecycle policies
- 🤖 Deepgram Nova model transcription with speaker diarization
- 📊 Real-time monitoring dashboard
- 💰 Cost tracking and daily usage reports
- 🔄 Automatic retry on failures
- 📁 Organized storage by date
- 🔒 API key authentication for security
- ⚡ Rate limiting (100 requests/minute)
- 📝 Special character handling in filenames
- 🔍 Duplicate file detection by content hash
- 📊 Access logging and monitoring

## System Architecture

```
Local Computer → File Watcher → R2 Upload → Cloudflare Worker → Deepgram API → R2 Storage
                                                ↓
                                          D1 Database
                                                ↓
                                          API Endpoints
```

## Setup Instructions

### Prerequisites

- Node.js 18+ installed
- Cloudflare account
- Deepgram API key
- Wrangler CLI (`npm install -g wrangler`)

### 1. Set up Cloudflare R2 Buckets

```bash
cd myhippo-transcription/scripts
./setup-r2-bucket.sh
```

This will:
- Create R2 buckets for audio files and transcriptions
- Set up CORS policies
- Configure lifecycle rules for cost optimization

### 2. Configure Local Uploader

```bash
cd ../local-uploader
cp .env.example .env
```

Edit `.env` with your configuration:
```env
R2_ACCOUNT_ID=your_cloudflare_account_id
R2_ACCESS_KEY_ID=your_r2_access_key
R2_SECRET_ACCESS_KEY=your_r2_secret_key
R2_BUCKET_NAME=myhippo-audio-files
WATCH_DIRECTORY=/path/to/your/audio/files
PROCESSED_DIRECTORY=/path/to/processed/files
```

Install dependencies and start:
```bash
npm install
npm start
```

### 3. Deploy Cloudflare Worker

```bash
cd ../cloudflare-worker
npm install

# Create D1 database
wrangler d1 create myhippo-transcriptions

# Update wrangler.toml with your database ID

# Initialize database schema
wrangler d1 execute myhippo-transcriptions --file=./schema.sql

# Add Deepgram API key
wrangler secret put DEEPGRAM_API_KEY
# Enter your Deepgram API key when prompted

# Deploy worker
npm run deploy
```

### 4. Set up R2 Event Notifications

In Cloudflare dashboard:
1. Go to R2 → your audio bucket → Settings
2. Add Event Notification:
   - Event types: Object create
   - Prefix filter: `audio/`
   - Queue name: `transcription-jobs`

## Usage

### Automatic Processing

1. Place audio files in your configured watch directory
2. Files are automatically uploaded to R2
3. Worker processes files through Deepgram
4. Transcriptions are stored in R2 with metadata in D1

### API Endpoints

- `GET /api/status/{jobId}` - Check transcription job status
- `GET /api/result/{jobId}` - Get transcription result
- `GET /api/health` - Health check
- `POST /api/transcribe` - Manual transcription trigger

### Monitoring

Access the dashboard at your worker URL to view:
- Daily statistics
- Recent transcription jobs
- Cost tracking
- Success rates

## Cost Breakdown

With 10 hours daily recording:
- Deepgram Nova: ~$62/month (240 hours @ $0.0043/minute)
- R2 Storage: ~$2/month (with lifecycle policies)
- Worker requests: ~$5/month
- **Total: ~$69/month**

## File Organization

```
audio/
├── 2024/
│   ├── 01/
│   │   ├── 15/
│   │   │   ├── recording1.mp3
│   │   │   └── recording2.mp3

transcriptions/
├── 2024/
│   ├── 01/
│   │   ├── 15/
│   │   │   ├── job-id-1.json
│   │   │   └── job-id-2.json
```

## Troubleshooting

### Common Issues

1. **Files not uploading**
   - Check `.env` configuration
   - Verify watch directory permissions
   - Check `uploader.log` for errors
   - Special characters in filenames are automatically sanitized

2. **Transcriptions failing**
   - Verify Deepgram API key: `wrangler secret list`
   - Check worker logs: `wrangler tail`
   - Ensure audio format is supported (MP3, WAV, M4A)

3. **High costs**
   - Review daily usage in dashboard
   - Check for duplicate transcriptions
   - Monitor via dashboard: `https://your-worker.workers.dev/dashboard`

4. **Duplicate transcriptions**
   - R2 event notifications handle transcription automatically
   - Don't manually trigger if files are uploaded via local uploader
   - System detects duplicate files by content hash

5. **Special characters in filenames**
   - Em-dashes (–), ampersands (&), and non-ASCII characters are automatically handled
   - Files are sanitized for upload but original names preserved in metadata

### Debug Commands

```bash
# View worker logs
wrangler tail

# Check D1 database
wrangler d1 execute myhippo-transcriptions --command="SELECT * FROM transcription_jobs ORDER BY created_at DESC LIMIT 10"

# Test manual transcription
curl -X POST https://your-worker.workers.dev/api/transcribe \
  -H "Content-Type: application/json" \
  -d '{"audioKey": "audio/2024/01/15/test.mp3"}'
```

## Security Considerations

### Implemented Security Features

- ✅ **API Key Authentication**: All API endpoints (except dashboard) require API key
- ✅ **Rate Limiting**: 100 requests/minute per IP address
- ✅ **Access Logging**: All requests logged with IP, country, and user agent
- ✅ **HTTPS Only**: Automatic with Cloudflare Workers
- ✅ **Private R2 Buckets**: Audio files not publicly accessible
- ✅ **Secure Secrets**: Deepgram API key stored as encrypted secret

### Setting Up Security

1. **Generate API Key**:
   ```bash
   openssl rand -hex 32
   ```

2. **Set API Key**:
   ```bash
   wrangler secret put API_KEY
   # Enter your generated key
   ```

3. **Using the API**:
   ```bash
   # With API key in header
   curl -H "X-API-Key: YOUR_KEY" https://your-worker.workers.dev/api/stats/today
   
   # With API key in query parameter
   curl "https://your-worker.workers.dev/api/stats/today?api_key=YOUR_KEY"
   ```

### Public vs Protected Endpoints

**Public (no auth required)**:
- `/dashboard` - Monitoring interface
- `/api/health` - Health check

**Protected (API key required)**:
- `/api/transcribe` - Manual transcription trigger
- `/api/status/{id}` - Job status
- `/api/result/{id}` - Get transcription
- `/api/stats/today` - Daily statistics
- `/api/jobs/recent` - Recent jobs

## Extending the System

### Adding LLM Analysis

The transcriptions can be processed further:
1. Add a new queue for AI processing
2. Use Claude or GPT-4 for analysis
3. Extract entities, summaries, action items
4. Build knowledge graph

### Integration Options

- Webhook notifications on completion
- Export to various formats (SRT, VTT, PDF)
- Integration with note-taking apps
- Real-time streaming transcription

## Recent Updates (August 2025)

### New Features
- **Special Character Handling**: Files with em-dashes (–), ampersands (&), and non-ASCII characters now upload successfully
- **Duplicate Detection**: System checks file content hash to avoid re-uploading/re-transcribing identical files
- **API Security**: Added API key authentication for all endpoints except dashboard
- **Rate Limiting**: Prevents abuse with 100 requests/minute limit per IP
- **Access Logging**: All API requests logged for monitoring and audit
- **R2 Event Handling**: Improved queue processor to handle both R2 events and manual triggers

### Bug Fixes
- Fixed duplicate transcriptions issue (R2 events + manual triggers)
- Fixed "env is not defined" error in queue processor
- Fixed missing uuidv4 import in queue processor
- Fixed special characters in metadata causing upload failures
- Fixed file path issues with WSL/Windows paths

### Performance Improvements
- Automatic duplicate detection saves on transcription costs
- Queue batching processes up to 10 jobs at once
- Lifecycle policies auto-delete old audio files after 30 days

## Support

For issues or questions:
- Check logs in both local uploader and worker
- Review Cloudflare and Deepgram documentation
- Monitor costs daily to avoid surprises
- See SECURITY.md for API key management
- See CLAUDE.md for development guidance