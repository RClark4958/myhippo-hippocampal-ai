const { S3Client, ListMultipartUploadsCommand, AbortMultipartUploadCommand } = require('@aws-sdk/client-s3');
require('dotenv').config({ path: '../local-uploader/.env' });

const r2Client = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
});

const BUCKET_NAME = process.env.R2_BUCKET_NAME || 'myhippo-audio-files';

async function cleanupMultipartUploads() {
  try {
    console.log(`Checking for incomplete multipart uploads in bucket: ${BUCKET_NAME}`);
    
    const listCommand = new ListMultipartUploadsCommand({
      Bucket: BUCKET_NAME,
    });
    
    const response = await r2Client.send(listCommand);
    
    if (!response.Uploads || response.Uploads.length === 0) {
      console.log('No incomplete multipart uploads found.');
      return;
    }
    
    console.log(`Found ${response.Uploads.length} incomplete multipart uploads:`);
    
    for (const upload of response.Uploads) {
      console.log(`\n- Key: ${upload.Key}`);
      console.log(`  Upload ID: ${upload.UploadId}`);
      console.log(`  Initiated: ${upload.Initiated}`);
      
      const abortCommand = new AbortMultipartUploadCommand({
        Bucket: BUCKET_NAME,
        Key: upload.Key,
        UploadId: upload.UploadId,
      });
      
      try {
        await r2Client.send(abortCommand);
        console.log(`  ✓ Successfully aborted upload`);
      } catch (error) {
        console.error(`  ✗ Failed to abort upload: ${error.message}`);
      }
    }
    
    console.log('\nCleanup complete!');
    
  } catch (error) {
    console.error('Error during cleanup:', error);
    process.exit(1);
  }
}

cleanupMultipartUploads();