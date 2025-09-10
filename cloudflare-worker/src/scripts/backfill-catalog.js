import TranscriptionProcessor from '../services/transcription-processor.js';

/**
 * Backfill script to catalog existing transcriptions
 * Run this to process all completed transcriptions that haven't been cataloged yet
 */
export async function backfillCatalog(env) {
  console.log('Starting catalog backfill...');
  
  try {
    // Get all completed transcription jobs that aren't cataloged
    const uncataloged = await env.DB.prepare(`
      SELECT tj.*, tm.transcription_key
      FROM transcription_jobs tj
      LEFT JOIN transcription_metadata tm ON tj.id = tm.job_id
      LEFT JOIN transcription_catalog tc ON tj.id = tc.job_id
      WHERE tj.status = 'completed' 
      AND tc.id IS NULL
      ORDER BY tj.created_at DESC
    `).all();
    
    if (!uncataloged.results || uncataloged.results.length === 0) {
      console.log('No uncataloged transcriptions found.');
      return { success: true, processed: 0 };
    }
    
    console.log(`Found ${uncataloged.results.length} uncataloged transcriptions`);
    
    const processor = new TranscriptionProcessor(env);
    let processedCount = 0;
    let errorCount = 0;
    
    for (const job of uncataloged.results) {
      try {
        console.log(`Processing job ${job.id}...`);
        
        // Get the transcription from R2
        let transcriptionKey = job.transcription_key;
        
        // If no transcription_key in metadata, construct it
        if (!transcriptionKey) {
          const date = new Date(job.created_at);
          const year = date.getFullYear();
          const month = String(date.getMonth() + 1).padStart(2, '0');
          const day = String(date.getDate()).padStart(2, '0');
          transcriptionKey = `transcriptions/${year}/${month}/${day}/${job.id}.json`;
        }
        
        // Fetch transcription from R2
        const transcriptionObject = await env.TRANSCRIPTION_BUCKET.get(transcriptionKey);
        
        if (!transcriptionObject) {
          console.error(`Transcription not found in R2: ${transcriptionKey}`);
          errorCount++;
          continue;
        }
        
        const transcriptionData = await transcriptionObject.json();
        
        // Process and catalog the transcription
        await processor.processNewTranscription(job.id, {
          transcriptionResult: transcriptionData.transcriptionResult,
          audioKey: job.audio_key,
          metadata: {
            duration: job.duration_seconds || transcriptionData.metadata?.duration || 0,
            wordCount: job.word_count || transcriptionData.metadata?.wordCount || 0,
            confidence: transcriptionData.metadata?.confidence || 0,
            speakersDetected: transcriptionData.metadata?.speakersDetected || 0,
            language: transcriptionData.metadata?.language || 'en'
          }
        });
        
        console.log(`Successfully cataloged job ${job.id}`);
        processedCount++;
        
      } catch (error) {
        console.error(`Error processing job ${job.id}:`, error);
        errorCount++;
      }
    }
    
    console.log(`Backfill completed: ${processedCount} processed, ${errorCount} errors`);
    
    return {
      success: true,
      processed: processedCount,
      errors: errorCount,
      total: uncataloged.results.length
    };
    
  } catch (error) {
    console.error('Backfill error:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

// API endpoint handler
export async function handleBackfill(request, env) {
  try {
    const result = await backfillCatalog(env);
    
    return new Response(JSON.stringify(result), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (error) {
    return new Response(JSON.stringify({
      success: false,
      error: error.message
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}