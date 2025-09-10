import { uuidv4 } from './utils';
import TranscriptionProcessor from '../services/transcription-processor';
import AdvancedConversationAnalyzer from '../services/advanced-conversation-analyzer';
import { handleLargeFile } from './large-file-handler';

export async function processTranscriptionQueue(batch, env, ctx) {
  console.log(`Processing batch of ${batch.messages.length} transcription jobs`);
  
  for (const message of batch.messages) {
    try {
      // Check if this is an R2 event notification
      const messageBody = message.body;
      
      // Check if message has been retried too many times
      const retryCount = message.attempts || 0;
      const MAX_RETRIES = 3;
      
      if (retryCount >= MAX_RETRIES) {
        console.error(`Message exceeded max retries (${MAX_RETRIES}), marking as failed`);
        
        // If we have a job ID, mark it as failed
        if (messageBody.jobId) {
          await env.DB.prepare(`
            UPDATE transcription_jobs 
            SET status = 'failed', 
                error = 'Exceeded maximum retry attempts',
                updated_at = datetime('now')
            WHERE id = ?
          `).bind(messageBody.jobId).run();
        }
        
        message.ack(); // Acknowledge to remove from queue
        continue;
      }
      
      // R2 events come with a different structure
      if (messageBody.account && messageBody.bucket && messageBody.object) {
        // This is an R2 event notification
        const audioKey = messageBody.object.key;
        const fileSize = messageBody.object.size;
        
        // Generate job ID and create job record
        const jobId = uuidv4();
        
        await env.DB.prepare(`
          INSERT INTO transcription_jobs (id, audio_key, status, file_size)
          VALUES (?, ?, 'pending', ?)
        `).bind(jobId, audioKey, fileSize).run();
        
        // Process as a transcription job with timeout
        const jobPromise = processTranscriptionJob({
          jobId,
          audioKey,
          fileSize,
          metadata: messageBody.object.customMetadata || {}
        }, env, ctx);
        
        // Set a timeout for the job processing
        const timeoutPromise = new Promise((_, reject) => {
          setTimeout(() => reject(new Error('Job processing timeout')), 300000); // 5 minute timeout
        });
        
        await Promise.race([jobPromise, timeoutPromise]);
      } else {
        // This is a manually triggered job
        const jobPromise = processTranscriptionJob(messageBody, env, ctx);
        
        // Set a timeout for the job processing
        const timeoutPromise = new Promise((_, reject) => {
          setTimeout(() => reject(new Error('Job processing timeout')), 300000); // 5 minute timeout
        });
        
        await Promise.race([jobPromise, timeoutPromise]);
      }
      
      message.ack();
    } catch (error) {
      console.error(`Error processing job:`, error);
      
      // If it's a timeout error, mark the job as failed
      if (error.message === 'Job processing timeout' && messageBody.jobId) {
        await env.DB.prepare(`
          UPDATE transcription_jobs 
          SET status = 'failed', 
              error = 'Job processing timeout (5 minutes)',
              updated_at = datetime('now')
          WHERE id = ?
        `).bind(messageBody.jobId).run();
        
        message.ack(); // Don't retry timeout errors
      } else {
        message.retry();
      }
    }
  }
}

async function processTranscriptionJob(job, env, ctx) {
  const { jobId, audioKey, fileSize, metadata } = job;
  
  try {
    // Check file size - use different approach for large files
    const fileSizeMB = fileSize / (1024 * 1024);
    const MAX_DIRECT_SIZE_MB = 50; // Maximum size for direct processing
    
    if (fileSizeMB > MAX_DIRECT_SIZE_MB) {
      console.log(`File ${audioKey} is ${fileSizeMB.toFixed(2)}MB - using async processing`);
      return await handleLargeFile(job, env);
    }
    
    // Update job status
    await env.DB.prepare(`
      UPDATE transcription_jobs 
      SET status = 'processing', started_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).bind(jobId).run();
    
    // Get audio file from R2
    const audioObject = await env.AUDIO_BUCKET.get(audioKey);
    if (!audioObject) {
      throw new Error(`Audio file not found: ${audioKey}`);
    }
    
    // Prepare Deepgram request with enhanced features
    const deepgramUrl = new URL(env.DEEPGRAM_API_URL);
    deepgramUrl.searchParams.set('model', env.TRANSCRIPTION_MODEL);
    deepgramUrl.searchParams.set('language', env.LANGUAGE);
    
    // Core transcription features
    deepgramUrl.searchParams.set('diarize', 'true');
    deepgramUrl.searchParams.set('punctuate', 'true');
    deepgramUrl.searchParams.set('paragraphs', 'true');
    deepgramUrl.searchParams.set('utterances', 'true');
    deepgramUrl.searchParams.set('smart_format', 'true');
    
    // Audio Intelligence features
    deepgramUrl.searchParams.set('summarize', 'true'); // NEW: Enable summarization
    deepgramUrl.searchParams.set('topics', 'true');
    deepgramUrl.searchParams.set('intents', 'true');
    deepgramUrl.searchParams.set('detect_entities', 'true'); // Fixed parameter name
    deepgramUrl.searchParams.set('sentiment', 'true');
    
    // Custom configuration based on metadata
    const customConfig = await getDeepgramCustomConfig(audioKey, metadata, env);
    
    // Add custom topics if configured
    if (customConfig.customTopics?.length > 0) {
      deepgramUrl.searchParams.set('custom_topics', customConfig.customTopics.join(','));
    }
    
    // Add custom intents if configured
    if (customConfig.customIntents?.length > 0) {
      deepgramUrl.searchParams.set('custom_intents', customConfig.customIntents.join(','));
    }
    
    // Add keyterms for important names/terms
    if (customConfig.keyterms?.length > 0) {
      customConfig.keyterms.forEach(term => {
        deepgramUrl.searchParams.append('keyterm', term);
      });
    }
    
    // Add search terms for acoustic pattern matching
    if (customConfig.searchTerms?.length > 0) {
      customConfig.searchTerms.forEach(term => {
        deepgramUrl.searchParams.append('search', term);
      });
    }
    
    // Enable redaction if sensitive content expected
    if (customConfig.enableRedaction) {
      deepgramUrl.searchParams.set('redact', customConfig.redactionTypes || 'pci,ssn,numbers');
    }
    
    // Log processing details
    console.log(`Direct processing audio file: ${audioKey}, Size: ${fileSizeMB.toFixed(2)}MB`);
    
    // Send to Deepgram with timeout
    const startTime = Date.now();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 120000); // 2 minute timeout
    
    let response;
    try {
      response = await fetch(deepgramUrl.toString(), {
        method: 'POST',
        headers: {
          'Authorization': `Token ${env.DEEPGRAM_API_KEY}`,
          'Content-Type': audioObject.httpMetadata.contentType || 'audio/mpeg'
        },
        body: audioObject.body,
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);
    
      if (!response.ok) {
        const error = await response.text();
        throw new Error(`Deepgram API error: ${response.status} - ${error}`);
      }
    } catch (error) {
      clearTimeout(timeoutId);
      if (error.name === 'AbortError') {
        throw new Error(`Deepgram API timeout after 120 seconds for file ${audioKey} (${fileSizeMB.toFixed(2)}MB)`);
      }
      throw error;
    }
    
    const transcriptionResult = await response.json();
    const processingTime = Date.now() - startTime;
    
    // Extract metadata from result
    const transcriptionMetadata = extractTranscriptionMetadata(transcriptionResult, env);
    
    // Calculate cost (Deepgram pricing: $0.0043 per minute for Nova)
    const durationMinutes = transcriptionMetadata.duration / 60;
    const costCents = Math.ceil(durationMinutes * 0.43); // $0.0043 = 0.43 cents
    
    // Generate transcription key
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const transcriptionKey = `transcriptions/${year}/${month}/${day}/${jobId}.json`;
    
    // Extract Deepgram's automatic summary if available
    const summary = transcriptionResult.results?.summary || null;
    const searchResults = transcriptionResult.results?.search || [];
    
    // Save enriched transcription to R2
    await env.TRANSCRIPTION_BUCKET.put(transcriptionKey, JSON.stringify({
      jobId,
      audioKey,
      transcriptionResult,
      metadata,
      summary, // Deepgram's automatic summary
      searchResults, // Acoustic pattern search results
      processingTime,
      timestamp: new Date().toISOString()
    }), {
      httpMetadata: {
        contentType: 'application/json'
      },
      customMetadata: {
        'job-id': jobId,
        'audio-key': audioKey,
        'duration-seconds': transcriptionMetadata.duration.toString(),
        'word-count': transcriptionMetadata.wordCount.toString()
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
        deepgram_request_id = ?,
        cost_cents = ?
      WHERE id = ?
    `).bind(
      transcriptionMetadata.duration,
      transcriptionMetadata.wordCount,
      transcriptionResult.metadata?.request_id || null,
      costCents,
      jobId
    ).run();
    
    // Save transcription metadata
    await env.DB.prepare(`
      INSERT INTO transcription_metadata (
        id, job_id, transcription_key, speakers_detected, 
        confidence_score, language_detected
      ) VALUES (?, ?, ?, ?, ?, ?)
    `).bind(
      uuidv4(),
      jobId,
      transcriptionKey,
      transcriptionMetadata.speakersDetected,
      transcriptionMetadata.confidence,
      transcriptionMetadata.language
    ).run();
    
    console.log(`Transcription completed for job ${jobId}: ${transcriptionMetadata.wordCount} words, ${transcriptionMetadata.duration}s, cost: $${(costCents/100).toFixed(2)}`);
    
    // Process and catalog the transcription with advanced analyzer
    try {
      // Use advanced analyzer for comprehensive indexing with Deepgram summary
      const analyzer = new AdvancedConversationAnalyzer(env);
      const analysisResult = await analyzer.analyzeTranscription(jobId, {
        transcriptionResult,
        audioKey,
        metadata: transcriptionMetadata,
        deepgramSummary: summary, // Pass Deepgram's automatic summary
        searchResults // Pass acoustic search results
      });
      
      console.log(`Advanced analysis completed for job ${jobId}:`, {
        type: analysisResult.conversationType,
        topics: analysisResult.metadata?.mainTopics?.length || 0,
        actionItems: analysisResult.metadata?.actionItems?.length || 0,
        chunks: analysisResult.chunkCount
      });
      
      // Also run basic processor for backward compatibility
      try {
        const processor = new TranscriptionProcessor(env);
        await processor.processNewTranscription(jobId, {
          transcriptionResult,
          audioKey,
          metadata: transcriptionMetadata
        });
      } catch (e) {
        console.log('Basic processor skipped:', e.message);
      }
      
    } catch (catalogError) {
      console.error(`Error in advanced analysis for ${jobId}:`, catalogError);
      // Don't fail the job if cataloging fails
    }
    
  } catch (error) {
    console.error(`Error processing transcription job ${jobId}:`, error);
    
    // Update job with error
    await env.DB.prepare(`
      UPDATE transcription_jobs 
      SET 
        status = 'failed',
        completed_at = CURRENT_TIMESTAMP,
        error_message = ?
      WHERE id = ?
    `).bind(error.message, jobId).run();
    
    throw error;
  }
}

async function getDeepgramCustomConfig(audioKey, metadata, env) {
  const config = {
    customTopics: [],
    customIntents: [],
    keyterms: [],
    searchTerms: [],
    enableRedaction: false,
    redactionTypes: 'pci,ssn'
  };
  
  // Check if user has custom configuration stored
  const userConfig = await env.CACHE.get('deepgram_config', { type: 'json' });
  
  if (userConfig) {
    // Apply user-specific topics for their domain
    if (userConfig.topics) {
      config.customTopics = userConfig.topics;
    }
    
    // Apply user-specific intents
    if (userConfig.intents) {
      config.customIntents = userConfig.intents;
    }
    
    // Add important names, products, or terms
    if (userConfig.keyterms) {
      config.keyterms = userConfig.keyterms;
    }
    
    // Add search patterns
    if (userConfig.searchTerms) {
      config.searchTerms = userConfig.searchTerms;
    }
    
    // Enable redaction if configured
    if (userConfig.enableRedaction) {
      config.enableRedaction = true;
      config.redactionTypes = userConfig.redactionTypes || 'pci,ssn,numbers';
    }
  }
  
  // Add default domain-specific configurations
  // Medical domain
  if (metadata?.domain === 'medical' || audioKey.includes('medical')) {
    config.customTopics.push('symptoms', 'diagnosis', 'treatment', 'medication', 'vital signs');
    config.customIntents.push('schedule_appointment', 'request_prescription', 'describe_symptoms');
    config.keyterms.push('patient', 'doctor', 'medication', 'prescription', 'diagnosis');
    config.enableRedaction = true;
    config.redactionTypes = 'pci,ssn,numbers,email,phone_number';
  }
  
  // Business/Meeting domain
  if (metadata?.domain === 'business' || audioKey.includes('meeting')) {
    config.customTopics.push('action items', 'decisions', 'budget', 'timeline', 'deliverables');
    config.customIntents.push('assign_task', 'make_decision', 'schedule_followup', 'request_approval');
    config.keyterms.push('deadline', 'budget', 'milestone', 'deliverable', 'stakeholder');
  }
  
  // Personal notes domain
  if (metadata?.domain === 'personal' || audioKey.includes('note')) {
    config.customTopics.push('reminder', 'todo', 'idea', 'thought', 'plan');
    config.customIntents.push('set_reminder', 'create_todo', 'note_idea');
    config.keyterms.push('remember', 'important', 'todo', 'reminder', 'idea');
  }
  
  return config;
}

function extractTranscriptionMetadata(result, env) {
  const channel = result.results?.channels?.[0];
  const alternatives = channel?.alternatives?.[0];
  
  return {
    duration: result.metadata?.duration || 0,
    wordCount: alternatives?.words?.length || 0,
    confidence: result.metadata?.confidence || alternatives?.confidence || 0,
    speakersDetected: result.results?.speaker_labels?.speakers || 0,
    language: result.results?.channels?.[0]?.detected_language || env.LANGUAGE,
    // New metadata from enhanced features
    hasSummary: !!result.results?.summary,
    topicsDetected: result.results?.topics?.segments?.length || 0,
    intentsDetected: result.results?.intents?.segments?.length || 0,
    entitiesDetected: result.results?.entities?.length || 0,
    sentimentSegments: result.results?.sentiments?.segments?.length || 0,
    searchMatches: result.results?.search?.length || 0
  };
}