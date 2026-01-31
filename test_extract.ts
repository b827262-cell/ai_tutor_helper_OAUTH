import { storagePut } from './storage/index';
import * as fs from 'fs';
import * as path from 'path';

// 上傳測試 PDF 到 S3
const pdfPath = '/home/ubuntu/upload/128161_含解析.pdf';
const pdfBuffer = fs.readFileSync(pdfPath);
const fileName = path.basename(pdfPath);

console.log('Uploading PDF to S3...');
storagePut(`test-pdfs/${fileName}`, pdfBuffer, 'application/pdf')
  .then(result => {
    console.log('PDF uploaded successfully!');
    console.log('URL:', result.url);
    console.log('\nNow you can test the extraction by calling the API with this PDF URL');
  })
  .catch(error => {
    console.error('Upload failed:', error);
  });
