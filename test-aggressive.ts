import { Octokit } from '@octokit/rest';
import { config } from './src/utils/config.js';

async function aggressiveTest() {
  console.log('Starting aggressive GitHub API test...');
  console.log(`GitHub Token: ${config.GITHUB_TOKEN ? 'Set' : 'Not Set'}`);

  const octokit = new Octokit({
    auth: config.GITHUB_TOKEN,
  });

  let requestCount = 0;
  let errorCount = 0;
  const startTime = Date.now();

  console.log('\n🚀 Making rapid API calls without rate limiting...\n');

  // Make 20 concurrent requests
  const promises = [];

  for (let i = 0; i < 20; i++) {
    promises.push(
      octokit.rest.search.repos({
        q: `language:javascript stars:>${100 + i}`,
        sort: 'stars',
        order: 'desc',
        per_page: 10,
      }).then(() => {
        requestCount++;
        console.log(`✓ Request #${requestCount} successful`);
      }).catch((error: any) => {
        errorCount++;
        if (error.status === 403 && error.response?.headers?.['x-ratelimit-remaining'] === '0') {
          console.log(`❌ Rate limit hit on request #${requestCount + errorCount}!`);
          console.log(`   Remaining: ${error.response.headers['x-ratelimit-remaining']}`);
          console.log(`   Reset time: ${new Date(parseInt(error.response.headers['x-ratelimit-reset']) * 1000).toLocaleTimeString()}`);
        } else {
          console.log(`❌ Error on request #${requestCount + errorCount}: ${error.message}`);
        }
      })
    );
  }

  await Promise.all(promises);

  // Now check rate limit
  try {
    const rateLimit = await octokit.rest.rateLimit.get();
    console.log('\n📊 Final Rate Limit Status:');
    console.log(`  Remaining: ${rateLimit.data.rate.remaining}/${rateLimit.data.rate.limit}`);
    console.log(`  Used: ${rateLimit.data.rate.used}`);
    console.log(`  Reset time: ${new Date(rateLimit.data.rate.reset * 1000).toLocaleTimeString()}`);
  } catch (error) {
    console.log('Could not fetch rate limit status');
  }

  const duration = (Date.now() - startTime) / 1000;
  console.log('\n📈 Test Summary:');
  console.log(`  Duration: ${duration.toFixed(2)} seconds`);
  console.log(`  Successful requests: ${requestCount}`);
  console.log(`  Failed requests: ${errorCount}`);
  console.log(`  Request rate: ${((requestCount + errorCount) / duration).toFixed(2)} req/sec`);
}

aggressiveTest().catch(console.error);