const mysql = require('mysql2/promise');
require('dotenv').config();

async function main() {
  const conn = await mysql.createConnection(process.env.DATABASE_URL);
  
  // 建立 ollama_regions 表
  await conn.execute(`
    CREATE TABLE IF NOT EXISTS ollama_regions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      description VARCHAR(255),
      ollama_endpoint VARCHAR(500) NOT NULL,
      ollama_model VARCHAR(100) DEFAULT 'gemma4:e4b',
      is_enabled TINYINT NOT NULL DEFAULT 1,
      priority INT NOT NULL DEFAULT 100,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);
  console.log('✅ ollama_regions 表建立成功');

  // 建立 ollama_region_ip_rules 表
  await conn.execute(`
    CREATE TABLE IF NOT EXISTS ollama_region_ip_rules (
      id INT AUTO_INCREMENT PRIMARY KEY,
      region_id INT NOT NULL,
      ip_cidr VARCHAR(50) NOT NULL,
      description VARCHAR(255),
      is_enabled TINYINT NOT NULL DEFAULT 1,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  console.log('✅ ollama_region_ip_rules 表建立成功');

  // 建立索引
  try {
    await conn.execute(`CREATE INDEX ollama_regions_enabled_idx ON ollama_regions (is_enabled)`);
    console.log('✅ ollama_regions 索引建立成功');
  } catch(e) { console.log('索引已存在，跳過'); }

  try {
    await conn.execute(`CREATE INDEX ollama_ip_rules_regionId_idx ON ollama_region_ip_rules (region_id)`);
    await conn.execute(`CREATE INDEX ollama_ip_rules_enabled_idx ON ollama_region_ip_rules (is_enabled)`);
    console.log('✅ ollama_region_ip_rules 索引建立成功');
  } catch(e) { console.log('索引已存在，跳過'); }

  await conn.end();
  console.log('🎉 完成！');
}

main().catch(console.error);
