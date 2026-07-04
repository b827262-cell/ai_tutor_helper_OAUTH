import { getDb } from './server/db.ts';
import { materialContents, qaCache } from './drizzle/schema.ts';
import { inArray, and, eq } from 'drizzle-orm';

async function test() {
  const db = await getDb();
  if (!db) { console.log('No DB'); process.exit(1); }
  
  // Test 1: inArray with empty array
  console.log('Test 1: inArray with empty array...');
  try {
    const result = await db.select().from(materialContents).where(inArray(materialContents.materialId, []));
    console.log('Success, count:', result.length);
  } catch (e: any) {
    console.error('Error:', e.message);
    console.error('Stack:', e.stack?.split('\n').slice(0, 5).join('\n'));
  }

  // Test 2: inArray with valid array
  console.log('\nTest 2: inArray with [1, 2]...');
  try {
    const result = await db.select().from(materialContents).where(inArray(materialContents.materialId, [1, 2]));
    console.log('Success, count:', result.length);
  } catch (e: any) {
    console.error('Error:', e.message);
    console.error('Stack:', e.stack?.split('\n').slice(0, 5).join('\n'));
  }

  // Test 3: qaCache inArray
  console.log('\nTest 3: qaCache inArray with [1]...');
  try {
    const result = await db.select().from(qaCache).where(
      and(
        eq(qaCache.question, 'test'),
        inArray(qaCache.contextId, ['1'])
      )
    );
    console.log('Success, count:', result.length);
  } catch (e: any) {
    console.error('Error:', e.message);
    console.error('Stack:', e.stack?.split('\n').slice(0, 5).join('\n'));
  }
  
  process.exit(0);
}

test();
