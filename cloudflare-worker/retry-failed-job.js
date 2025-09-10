#!/usr/bin/env node

/**
 * Script to manually retry a failed transcription job
 */

const jobId = '37dbf1b6-b068-4c8b-9341-aa11c15cb49f';
const audioKey = 'audio/2025/08/19/20250819091507.WAV';

async function retryJob() {
  const url = 'https://myhippo-transcription.sodabubbles.workers.dev/api/transcribe';
  
  try {
    console.log(`Retrying transcription for job ${jobId}...`);
    console.log(`Audio key: ${audioKey}`);
    console.log(`File size: ~105MB`);
    
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        audioKey: audioKey,
        jobId: jobId // Reuse existing job ID
      })
    });
    
    if (!response.ok) {
      const error = await response.text();
      console.error('API Error:', response.status, error);
      return;
    }
    
    const result = await response.json();
    console.log('Retry initiated:', result);
    
    // Wait a bit then check status
    setTimeout(async () => {
      const statusUrl = `https://myhippo-transcription.sodabubbles.workers.dev/api/status/${result.jobId || jobId}`;
      const statusResponse = await fetch(statusUrl);
      const status = await statusResponse.json();
      console.log('Job status:', status);
    }, 5000);
    
  } catch (error) {
    console.error('Error retrying job:', error);
  }
}

retryJob();