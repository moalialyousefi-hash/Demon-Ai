require('dotenv').config();

const key = process.env.SOLVERIFY_API_KEY;

console.log('\n=== SOLVERIFY CHECK ===');

if (!key) {
    console.error('FAILED: SOLVERIFY_API_KEY is missing.');
    console.log('Check your .env file.');
    process.exit(1);
}

console.log('SUCCESS: SOLVERIFY_API_KEY detected.');
console.log('Key is hidden for security.');
console.log('Configuration check complete.');
