import { getDb } from './server/db.js';

async function testExecuteReturn() {
  try {
    const dbInstance = await getDb();
    const result = await dbInstance.execute(`
      SELECT MAX(version) as max_version
      FROM question_bank_history
      WHERE question_id = ?
    `, [480010]);

    console.log('=== Execute Return Value ===');
    console.log('Type:', typeof result);
    console.log('Constructor:', result.constructor.name);
    console.log('Keys:', Object.keys(result));
    console.log('Full result:', JSON.stringify(result, null, 2));
    
    // 測試不同的訪問方式
    console.log('\n=== Testing Access Methods ===');
    console.log('result[0]:', result[0]);
    console.log('result.rows:', result.rows);
    console.log('result.rows?.[0]:', result.rows?.[0]);
    
  } catch (error) {
    console.error('Error:', error);
  } finally {
    process.exit(0);
  }
}

testExecuteReturn();
