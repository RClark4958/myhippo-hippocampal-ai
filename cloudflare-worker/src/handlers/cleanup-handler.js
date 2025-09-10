const { S3Client, ListMultipartUploadsCommand, AbortMultipartUploadCommand } = require('@aws-sdk/client-s3');

class CleanupHandler {
  constructor(env) {
    this.env = env;
    this.STUCK_JOB_TIMEOUT_MINUTES = 30;
    this.MULTIPART_TIMEOUT_HOURS = 24;
  }

  async handleScheduled(event) {
    const results = {
      stuckJobs: { checked: 0, aborted: 0 },
      multipartUploads: { checked: 0, aborted: 0 },
      timestamp: new Date().toISOString()
    };

    try {
      // Clean up stuck transcription jobs
      const jobCleanupResult = await this.cleanupStuckJobs();
      results.stuckJobs = jobCleanupResult;

      // Clean up stuck multipart uploads
      const multipartCleanupResult = await this.cleanupMultipartUploads();
      results.multipartUploads = multipartCleanupResult;

      // Log results
      console.log('Scheduled cleanup completed:', results);
      
      // Store cleanup results in KV for monitoring
      await this.env.CACHE.put(
        'last_cleanup_run',
        JSON.stringify(results),
        { expirationTtl: 86400 } // Keep for 24 hours
      );

      return results;
    } catch (error) {
      console.error('Cleanup handler error:', error);
      throw error;
    }
  }

  async cleanupStuckJobs() {
    const result = { checked: 0, aborted: 0, errors: [] };
    
    try {
      // Find jobs that have been processing for too long
      const cutoffTime = new Date(Date.now() - this.STUCK_JOB_TIMEOUT_MINUTES * 60 * 1000);
      
      const stuckJobs = await this.env.DB.prepare(
        `SELECT job_id, audio_key, created_at, status 
         FROM transcription_jobs 
         WHERE status IN ('processing', 'pending') 
         AND created_at < ?
         LIMIT 100`
      ).bind(cutoffTime.toISOString()).all();

      result.checked = stuckJobs.results?.length || 0;

      for (const job of (stuckJobs.results || [])) {
        try {
          // Mark job as failed
          await this.env.DB.prepare(
            `UPDATE transcription_jobs 
             SET status = 'failed', 
                 error = 'Job timed out after ${this.STUCK_JOB_TIMEOUT_MINUTES} minutes',
                 updated_at = datetime('now')
             WHERE job_id = ?`
          ).bind(job.job_id).run();

          // Clear any cached status
          await this.env.CACHE.delete(`job_status_${job.job_id}`);

          result.aborted++;
          console.log(`Aborted stuck job: ${job.job_id} (created: ${job.created_at})`);
        } catch (error) {
          console.error(`Failed to abort job ${job.job_id}:`, error);
          result.errors.push({ jobId: job.job_id, error: error.message });
        }
      }
    } catch (error) {
      console.error('Error cleaning up stuck jobs:', error);
      result.errors.push({ general: error.message });
    }

    return result;
  }

  async cleanupMultipartUploads() {
    const result = { checked: 0, aborted: 0, errors: [] };

    try {
      // Initialize S3 client for R2
      const r2Client = new S3Client({
        region: 'auto',
        endpoint: `https://${this.env.R2_ACCOUNT_ID || 'account'}.r2.cloudflarestorage.com`,
        credentials: {
          accessKeyId: this.env.R2_ACCESS_KEY_ID || 'dummy',
          secretAccessKey: this.env.R2_SECRET_ACCESS_KEY || 'dummy',
        },
      });

      // List multipart uploads
      const listCommand = new ListMultipartUploadsCommand({
        Bucket: 'myhippo-audio-files',
      });

      const response = await r2Client.send(listCommand);
      const uploads = response.Uploads || [];
      result.checked = uploads.length;

      const cutoffTime = new Date(Date.now() - this.MULTIPART_TIMEOUT_HOURS * 60 * 60 * 1000);

      for (const upload of uploads) {
        if (new Date(upload.Initiated) < cutoffTime) {
          try {
            const abortCommand = new AbortMultipartUploadCommand({
              Bucket: 'myhippo-audio-files',
              Key: upload.Key,
              UploadId: upload.UploadId,
            });

            await r2Client.send(abortCommand);
            result.aborted++;
            console.log(`Aborted multipart upload: ${upload.Key} (initiated: ${upload.Initiated})`);
          } catch (error) {
            console.error(`Failed to abort multipart upload ${upload.Key}:`, error);
            result.errors.push({ key: upload.Key, error: error.message });
          }
        }
      }
    } catch (error) {
      console.error('Error cleaning up multipart uploads:', error);
      result.errors.push({ general: error.message });
    }

    return result;
  }

  async getCleanupStatus() {
    try {
      const lastRun = await this.env.CACHE.get('last_cleanup_run');
      if (lastRun) {
        return JSON.parse(lastRun);
      }
      return { message: 'No cleanup runs recorded yet' };
    } catch (error) {
      return { error: 'Failed to get cleanup status', details: error.message };
    }
  }

  async manualAbortJob(jobId) {
    try {
      // Check if job exists and is stuck
      const job = await this.env.DB.prepare(
        'SELECT * FROM transcription_jobs WHERE job_id = ?'
      ).bind(jobId).first();

      if (!job) {
        return { success: false, error: 'Job not found' };
      }

      if (job.status === 'completed' || job.status === 'failed') {
        return { success: false, error: `Job already ${job.status}` };
      }

      // Mark job as failed
      await this.env.DB.prepare(
        `UPDATE transcription_jobs 
         SET status = 'failed', 
             error = 'Manually aborted',
             updated_at = datetime('now')
         WHERE job_id = ?`
      ).bind(jobId).run();

      // Clear cached status
      await this.env.CACHE.delete(`job_status_${jobId}`);

      return { 
        success: true, 
        message: `Job ${jobId} has been aborted`,
        previousStatus: job.status 
      };
    } catch (error) {
      console.error(`Error aborting job ${jobId}:`, error);
      return { success: false, error: error.message };
    }
  }
}

module.exports = CleanupHandler;