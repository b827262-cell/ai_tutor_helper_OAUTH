import { getKnowledgeBasePdfs } from './server/db.ts';

async function testGetPdfs() {
  console.log('Testing getKnowledgeBasePdfs...');
  
  try {
    const pdfs = await getKnowledgeBasePdfs({ type: 'exam' });
    console.log(`Found ${pdfs.length} PDFs`);
    
    if (pdfs.length > 0) {
      console.log('\nFirst PDF:');
      console.log(JSON.stringify(pdfs[0], null, 2));
    }
  } catch (error) {
    console.error('Error:', error);
  }
}

testGetPdfs();
