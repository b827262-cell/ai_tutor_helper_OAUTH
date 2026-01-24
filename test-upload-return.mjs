// 測試 uploadPdfV2 返回值
async function testUploadReturn() {
  console.log('\n========== 測試 uploadPdfV2 返回值 ==========\n');
  
  // 模擬 uploadPdfV2 的返回邏輯
  const pageCount = 10;
  const status = "completed";
  const result = { insertId: 999999 };
  
  const returnValue = { 
    success: true, 
    id: result.insertId, 
    status, 
    pageCount 
  };
  
  console.log('返回值:', JSON.stringify(returnValue, null, 2));
  console.log('\n檢查欄位:');
  console.log('- success:', returnValue.success);
  console.log('- id:', returnValue.id);
  console.log('- status:', returnValue.status);
  console.log('- pageCount:', returnValue.pageCount);
  
  // 模擬 JSON 序列化（tRPC 會做這個）
  const serialized = JSON.stringify(returnValue);
  const deserialized = JSON.parse(serialized);
  
  console.log('\n序列化後:');
  console.log('- success:', deserialized.success);
  console.log('- id:', deserialized.id);
  console.log('- status:', deserialized.status);
  console.log('- pageCount:', deserialized.pageCount);
  
  console.log('\n========== 測試完成 ==========\n');
}

testUploadReturn();
