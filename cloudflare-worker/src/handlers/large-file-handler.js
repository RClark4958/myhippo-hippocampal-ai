/**
 * Handler for large audio files that may timeout in normal processing
 * Uses Deepgram's callback URL feature for async processing
 */

export async function handleLargeFile(job, env) {
  const { jobId, audioKey, fileSize } = job;
  const fileSizeMB = fileSize / (1024 * 1024);
  
  console.log(`Processing large file (${fileSizeMB.toFixed(2)}MB) with callback approach: ${audioKey}`);
  
  // Create a signed URL for Deepgram to fetch the audio directly from R2
  const audioUrl = await createSignedUrl(audioKey, env);
  
  // Prepare Deepgram request with callback
  const deepgramUrl = new URL('https://api.deepgram.com/v1/listen');
  deepgramUrl.searchParams.set('model', env.TRANSCRIPTION_MODEL || 'nova-3');
  deepgramUrl.searchParams.set('language', env.LANGUAGE || 'en');
  deepgramUrl.searchParams.set('diarize', 'true');
  deepgramUrl.searchParams.set('punctuate', 'true');
  deepgramUrl.searchParams.set('paragraphs', 'true');
  deepgramUrl.searchParams.set('utterances', 'true');
  deepgramUrl.searchParams.set('smart_format', 'true');
  deepgramUrl.searchParams.set('intents', 'true');
  deepgramUrl.searchParams.set('detect_entities', 'true');
  
  // Set callback URL - Deepgram will POST results here when done
  const callbackUrl = `${env.WORKER_URL}/api/deepgram-callback/${jobId}`;
  deepgramUrl.searchParams.set('callback', callbackUrl);
  
  try {
    // Send URL to Deepgram instead of file content
    const response = await fetch(deepgramUrl.toString(), {
      method: 'POST',
      headers: {
        'Authorization': `Token ${env.DEEPGRAM_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        url: audioUrl
      })
    });
    
    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Deepgram API error: ${response.status} - ${error}`);
    }
    
    const result = await response.json();
    
    // Update job status to indicate async processing
    await env.DB.prepare(`
      UPDATE transcription_jobs 
      SET 
        status = 'processing_async',
        deepgram_request_id = ?,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).bind(result.request_id, jobId).run();
    
    console.log(`Large file sent for async processing. Request ID: ${result.request_id}`);
    return result;
    
  } catch (error) {
    console.error(`Error processing large file ${audioKey}:`, error);
    throw error;
  }
}

/**
 * Create a temporary signed URL for R2 object access
 */
async function createSignedUrl(audioKey, env) {
  // For now, construct a direct R2 URL if public access is enabled
  // In production, you'd want to use R2's presigned URLs
  const accountId = env.R2_ACCOUNT_ID;
  const bucketName = 'myhippo-audio-files';
  
  // This is a simplified approach - in production use proper R2 signed URLs
  return `https://${accountId}.r2.cloudflarestorage.com/${bucketName}/${audioKey}`;
}

/**
 * Handle callback from Deepgram with transcription results
 */
export async function handleDeepgramCallback(request, env, jobId) {
  try {
    const transcriptionResult = await request.json();
    
    console.log(`Received Deepgram callback for job ${jobId}`);
    
    // Process the transcription result (same as regular processing)
    // but called from the callback endpoint
    
    // Store transcription and update job status
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const transcriptionKey = `transcriptions/${year}/${month}/${day}/${jobId}.json`;
    
    // Get job details
    const job = await env.DB.prepare(`
      SELECT audio_key, file_size 
      FROM transcription_jobs 
      WHERE id = ?
    `).bind(jobId).first();
    
    if (!job) {
      throw new Error(`Job ${jobId} not found`);
    }
    
    // Calculate metadata
    const metadata = extractTranscriptionMetadata(transcriptionResult);
    const durationMinutes = metadata.duration / 60;
    const costCents = Math.ceil(durationMinutes * 0.43);
    
    // Save transcription to R2
    await env.TRANSCRIPTION_BUCKET.put(transcriptionKey, JSON.stringify({
      jobId,
      audioKey: job.audio_key,
      transcriptionResult,
      metadata,
      timestamp: new Date().toISOString()
    }), {
      httpMetadata: {
        contentType: 'application/json'
      }
    });
    
    // Update job record
    await env.DB.prepare(`
      UPDATE transcription_jobs 
      SET 
        status = 'completed',
        completed_at = CURRENT_TIMESTAMP,
        duration_seconds = ?,
        word_count = ?,
        cost_cents = ?
      WHERE id = ?
    `).bind(
      metadata.duration,
      metadata.wordCount,
      costCents,
      jobId
    ).run();
    
    console.log(`Async transcription completed for job ${jobId}`);
    
    // Trigger post-processing (analysis, cataloging, etc.)
    // This could be done via another queue message
    await env.TRANSCRIPTION_QUEUE.send({
      type: 'analyze',
      jobId,
      transcriptionResult,
      audioKey: job.audio_key,
      metadata
    });
    
    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
    
  } catch (error) {
    console.error(`Error handling Deepgram callback for job ${jobId}:`, error);
    
    // Update job with error
    await env.DB.prepare(`
      UPDATE transcription_jobs 
      SET 
        status = 'failed',
        error_message = ?,
        completed_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).bind(error.message, jobId).run();
    
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

function extractTranscriptionMetadata(result) {
  const channel = result.results?.channels?.[0];
  const alternatives = channel?.alternatives?.[0];
  
  return {
    duration: result.metadata?.duration || 0,
    wordCount: alternatives?.words?.length || 0,
    confidence: result.metadata?.confidence || alternatives?.confidence || 0,
    speakersDetected: result.results?.speaker_labels?.speakers || 0,
    language: result.results?.channels?.[0]?.detected_language || 'en'
  };
}