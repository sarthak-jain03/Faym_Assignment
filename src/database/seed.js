const { createInstance } = require('./Database');

// Seeds the db with the example data from the assignment (3 sales for john_doe)
// plus a couple extra users for testing

async function seed() {
  console.log('Seeding database...\n');

  const dbManager = createInstance();
  await dbManager.initialize();

  // clear everything first
  dbManager.run('DELETE FROM payout_ledger');
  dbManager.run('DELETE FROM withdrawals');
  dbManager.run('DELETE FROM user_balances');
  dbManager.run('DELETE FROM sales');

  const salesData = [
    // assignment example data
    { userId: 'john_doe', brand: 'brand_1', earning: 40 },
    { userId: 'john_doe', brand: 'brand_1', earning: 40 },
    { userId: 'john_doe', brand: 'brand_1', earning: 40 },
    // extra test users
    { userId: 'jane_smith', brand: 'brand_2', earning: 100 },
    { userId: 'jane_smith', brand: 'brand_3', earning: 50 },
    { userId: 'bob_wilson', brand: 'brand_1', earning: 200 },
  ];

  for (const sale of salesData) {
    dbManager.run(
      `INSERT INTO sales (userId, brand, status, earning) VALUES (?, ?, 'pending', ?)`,
      [sale.userId, sale.brand, sale.earning]
    );
    console.log(`  Created: ${sale.userId} | ${sale.brand} | Rs.${sale.earning}`);
  }

  console.log(`\nSeeded ${salesData.length} sales total.`);
  console.log('  john_doe:   3 sales, Rs.120 total');
  console.log('  jane_smith: 2 sales, Rs.150 total');
  console.log('  bob_wilson: 1 sale,  Rs.200 total');
  console.log('\nDone.\n');

  dbManager.close();
}

seed().catch(console.error);
