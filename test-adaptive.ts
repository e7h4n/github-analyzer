import { GitHubAdaptiveClient } from './src/crawler/github-adaptive.js';
import { config } from './src/utils/config.js';

async function testAdaptiveRateLimiting() {
  console.log('🚀 Testing Adaptive Rate Limiting System');
  console.log('========================================\n');
  console.log(`GitHub Token: ${config.GITHUB_TOKEN ? '✓ Set' : '✗ Not Set'}`);

  const client = new GitHubAdaptiveClient();
  await client.initialize();

  console.log('\n📊 Initial Rate Limit Status:');
  const initialLimit = await client.getRateLimit();
  console.log(`  Limit: ${initialLimit.limit}`);
  console.log(`  Remaining: ${initialLimit.remaining}`);
  console.log(`  Used: ${initialLimit.used}`);
  console.log(`  Reset: ${new Date(initialLimit.reset * 1000).toLocaleTimeString()}`);

  console.log('\n🔄 Starting continuous requests with adaptive rate limiting...\n');

  let successCount = 0;
  let throttleCount = 0;
  let errorCount = 0;
  const startTime = Date.now();
  const testDurationMs = 30000; // Run for 30 seconds

  // Track request timing
  const requestTimes: number[] = [];
  let lastRequestTime = Date.now();

  while (Date.now() - startTime < testDurationMs) {
    try {
      const requestStart = Date.now();

      // Make a search request
      const result = await client.searchActiveRepositories(
        Math.floor(Math.random() * 10) + 1, // Random page to avoid caching
        'language:typescript stars:>50'
      );

      const requestEnd = Date.now();
      const requestDuration = requestEnd - requestStart;
      const timeSinceLastRequest = requestStart - lastRequestTime;
      lastRequestTime = requestStart;

      successCount++;
      requestTimes.push(timeSinceLastRequest);

      // Log every 5th request
      if (successCount % 5 === 0) {
        console.log(`✓ Request #${successCount}`);
        console.log(`  Found: ${result.repositories.length} repos`);
        console.log(`  Rate limit: ${result.rateLimit.remaining}/${result.rateLimit.limit}`);
        console.log(`  Request took: ${requestDuration}ms`);
        console.log(`  Time since last request: ${timeSinceLastRequest}ms`);

        // Detect throttling
        if (timeSinceLastRequest > 1000) {
          throttleCount++;
          console.log(`  ⚠️  Throttling detected (delay: ${timeSinceLastRequest}ms)`);
        }
      }

      // Check if we're getting close to the limit
      if (result.rateLimit.remaining < 100) {
        console.log(`\n⚡ Approaching rate limit! Only ${result.rateLimit.remaining} requests remaining`);
        console.log('   The adaptive rate limiter should slow down automatically...\n');
      }

    } catch (error: any) {
      errorCount++;
      console.log(`\n❌ Error: ${error.message}`);

      if (error.status === 403) {
        console.log('   Rate limit exceeded! Waiting for reset...');
        // Wait a bit before continuing
        await new Promise(resolve => setTimeout(resolve, 5000));
      }
    }
  }

  // Final statistics
  const duration = (Date.now() - startTime) / 1000;
  const avgTimeBetweenRequests = requestTimes.slice(1).reduce((a, b) => a + b, 0) / (requestTimes.length - 1);

  console.log('\n========================================');
  console.log('📈 Test Results:');
  console.log('========================================');
  console.log(`  Test duration: ${duration.toFixed(2)} seconds`);
  console.log(`  Successful requests: ${successCount}`);
  console.log(`  Throttle events: ${throttleCount}`);
  console.log(`  Errors: ${errorCount}`);
  console.log(`  Average request rate: ${(successCount / duration).toFixed(2)} req/sec`);
  console.log(`  Average time between requests: ${avgTimeBetweenRequests.toFixed(0)}ms`);

  // Final rate limit check
  const finalLimit = await client.getRateLimit();
  console.log('\n📊 Final Rate Limit Status:');
  console.log(`  Remaining: ${finalLimit.remaining}/${finalLimit.limit}`);
  console.log(`  Used in test: ${initialLimit.remaining - finalLimit.remaining}`);
  console.log(`  Reset: ${new Date(finalLimit.reset * 1000).toLocaleTimeString()}`);

  console.log('\n✅ Adaptive rate limiting test complete!');

  // Analysis
  console.log('\n💡 Analysis:');
  if (throttleCount > 0) {
    console.log('  The system successfully throttled requests to avoid hitting the rate limit.');
  }
  if (errorCount === 0) {
    console.log('  No rate limit errors occurred - the adaptive system worked correctly!');
  } else {
    console.log(`  ${errorCount} rate limit errors occurred - the system may need tuning.`);
  }

  const efficiency = (finalLimit.remaining / initialLimit.remaining) * 100;
  console.log(`  API quota efficiency: ${efficiency.toFixed(1)}% of available quota preserved`);
}

testAdaptiveRateLimiting().catch(console.error);