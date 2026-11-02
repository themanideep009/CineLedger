const mongoose = require('mongoose');
const http = require('http');
const { processAiChatMessage } = require('./services/aiChatService');
require('dotenv').config();

function testChatHttp(message) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify({ message });
    const req = http.request(
      'http://localhost:5000/api/ai-chat',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(data),
        },
      },
      (res) => {
        let body = '';
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch (e) {
            resolve(body);
          }
        });
      }
    );
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

async function runTests() {
  const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/cineledger';

  // Try HTTP first, fallback to direct service test if server not running
  let useHttp = false;
  try {
    const ping = await testChatHttp('hi');
    if (ping && ping.reply) useHttp = true;
  } catch {
    useHttp = false;
  }

  if (!useHttp) {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(MONGODB_URI);
    }
  }

  const queryFn = async (msg) => {
    if (useHttp) return testChatHttp(msg);
    return processAiChatMessage({ message: msg });
  };

  console.log(`Running AI Chat tests via: ${useHttp ? 'Live HTTP Server' : 'Direct Database Service'}`);

  console.log('\n--- TEST 1: Greeting "hi" ---');
  const t1 = await queryFn('hi');
  console.log('Reply:', t1.reply);

  console.log('\n--- TEST 2: Courtesy "how are you" ---');
  const t2 = await queryFn('how are you');
  console.log('Reply:', t2.reply);

  console.log('\n--- TEST 3: Movies query "what movies are showing" ---');
  const t3 = await queryFn('what movies are showing');
  console.log('Reply:', t3.reply);

  console.log('\n--- TEST 4: Refund query "refund policy" ---');
  const t4 = await queryFn('can I get a refund for my ticket?');
  console.log('Reply:', t4.reply);

  console.log('\n--- TEST 5: Offers query "promo code" ---');
  const t5 = await queryFn('do you have any discount promo codes?');
  console.log('Reply:', t5.reply);

  if (!useHttp && mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

runTests().catch(console.error);
