import * as db from './server/db';

(async () => {
  const pdfs = await db.getKnowledgeBasePdfs({});
  const testPdf = pdfs.find(p => p.title.includes('128161'));
  if (testPdf) {
    console.log('PDF ID:', testPdf.id);
    console.log('Title:', testPdf.title);
    console.log('Content length:', testPdf.extractedContent?.length || 0);
    console.log('\n=== Searching for keywords ===');
    const content = testPdf.extractedContent || '';
    console.log('Contains "試題評析":', content.includes('試題評析'));
    console.log('Contains "考點命中":', content.includes('考點命中'));
    console.log('Contains "答：":', content.includes('答：'));
    
    // 搜尋試題評析的位置
    const analysisIndex = content.indexOf('試題評析');
    if (analysisIndex !== -1) {
      console.log('\n=== Found "試題評析" at position', analysisIndex, '===');
      console.log(content.substring(analysisIndex, analysisIndex + 500));
    }
    
    // 搜尋考點命中的位置
    const pointIndex = content.indexOf('考點命中');
    if (pointIndex !== -1) {
      console.log('\n=== Found "考點命中" at position', pointIndex, '===');
      console.log(content.substring(pointIndex, pointIndex + 300));
    }
  } else {
    console.log('PDF not found. Available PDFs:');
    pdfs.forEach(p => console.log('-', p.title));
  }
})();
