#!/usr/bin/env node

/**
 * Retry a failed transcription job
 */

const jobId = process.argv[2];
const workerUrl = 'https://myhippo-transcription.sodabubbles.workers.dev';

if (!jobId) {
  console.log('Usage: node retry-job.js <job-id>');
  process.exit(1);
}

async function retryJob() {
  try {
    // Reset job status
    console.log(`Retrying job ${jobId}...`);
    
    const response = await fetch(`${workerUrl}/api/retry/${jobId}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      }
    });
    
    if (response.ok) {
      const result = await response.json();
      console.log('Job retry initiated:', result);
    } else {
      console.log('Failed to retry job:', response.status, await response.text());
    }
  } catch (error) {
    console.error('Error retrying job:', error);
  }
}

retryJob();