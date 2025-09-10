# MyHippo Security Configuration

## Security Features Implemented

### 1. API Key Authentication
- **Protected endpoints** require API key
- **Public endpoints**: Dashboard (`/dashboard`), Health check (`/api/health`)
- **Protected endpoints**: All `/api/*` endpoints (except health)

### 2. Rate Limiting
- **Limit**: 100 requests per minute per IP
- **Window**: 60 seconds rolling window
- **Response**: HTTP 429 with Retry-After header

### 3. Access Logging
- All requests logged with IP, country, path, status
- Available in Cloudflare Worker logs

## Using the API Key

### In Headers (Recommended)
```bash
curl -H "X-API-Key: YOUR_API_KEY" https://myhippo-transcription.sodabubbles.workers.dev/api/stats/today
```

### In Query Parameters (Alternative)
```bash
curl "https://myhippo-transcription.sodabubbles.workers.dev/api/stats/today?api_key=YOUR_API_KEY"
```

## Your API Key
```
84aadf7f6e03a867ccaa592cfbd5da01e2040a72738783e92899ed698a0c1da4
```

**IMPORTANT**: Keep this key secure! Don't commit it to git.

## Managing Security

### Change API Key
```bash
wrangler secret put API_KEY
# Enter new key when prompted
```

### Disable Authentication (Not Recommended)
```bash
wrangler secret delete API_KEY
```

### View Access Logs
```bash
wrangler tail myhippo-transcription --format pretty
```

## Security Best Practices

1. **Rotate API key** periodically (monthly recommended)
2. **Monitor logs** for suspicious activity
3. **Keep dashboard public** but API protected
4. **Use HTTPS only** (automatic with Cloudflare)
5. **Store API key securely** (environment variables, secret manager)

## What's Protected

✅ **Protected (requires API key)**:
- `/api/transcribe` - Manual transcription trigger
- `/api/status/{id}` - Job status checking
- `/api/result/{id}` - Get transcription results
- `/api/stats/today` - Daily statistics
- `/api/jobs/recent` - Recent jobs list

❌ **Not Protected (public)**:
- `/dashboard` - Monitoring dashboard
- `/api/health` - Health check endpoint
- `/` - Root redirect to dashboard

## Notes

- R2 uploads through local uploader don't need API key (use R2 credentials)
- Queue processing is internal (no external access)
- Deepgram API key is separate and stored securely