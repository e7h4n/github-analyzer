import { GitHubAdaptiveClient } from './src/crawler/github-adaptive.js';
import { config } from './src/utils/config.js';
import logger from './src/utils/logger.js';

async function testCrawler() {
  console.log('Starting GitHub crawler test...');
  console.log(`GitHub Token: ${config.GITHUB_TOKEN ? 'Set' : 'Not Set'}`);

  const crawler = new GitHubAdaptiveClient();
  await crawler.initialize();

  try {
    // Test with a small search to monitor rate limiting
    console.log('\n🔍 Testing repository search with adaptive rate limiting...\n');

    const startTime = Date.now();
    let totalRequests = 0;
    let rateLimitHits = 0;

    // Monitor for 2 minutes or 100 requests
    const testDuration = 120000; // 2 minutes
    const maxRequests = 100;

    while (Date.now() - startTime < testDuration && totalRequests < maxRequests) {
      try {
        const result = await crawler.searchActiveRepositories(1, 'language:typescript stars:>100');
        totalRequests++;

        console.log(`✓ Request #${totalRequests} successful`);
        console.log(`  Found ${result.repositories.length} repositories`);
        console.log(`  Rate limit: ${result.rateLimit.remaining}/${result.rateLimit.limit}`);
        console.log(`  Reset time: ${new Date(result.rateLimit.reset * 1000).toLocaleTimeString()}`);

        // Check if we're getting close to rate limit
        if (result.rateLimit.remaining < 10) {
          console.log('\n⚠️  WARNING: Approaching rate limit!');
          rateLimitHits++;
        }

        // Small delay to observe behavior
        await new Promise(resolve => setTimeout(resolve, 500));

      } catch (error: any) {
        if (error.message?.includes('rate limit')) {
          rateLimitHits++;
          console.log(`\n❌ Rate limit hit! (Count: ${rateLimitHits})`);
          console.log(`   Waiting for automatic recovery...`);

          // Wait for the limiter to recover
          await new Promise(resolve => setTimeout(resolve, 5000));
        } else {
          throw error;
        }
      }
    }

    // Print summary
    const duration = (Date.now() - startTime) / 1000;
    console.log('\n📊 Test Summary:');
    console.log(`  Duration: ${duration.toFixed(2)} seconds`);
    console.log(`  Total requests: ${totalRequests}`);
    console.log(`  Rate limit hits: ${rateLimitHits}`);
    console.log(`  Average request rate: ${(totalRequests / duration).toFixed(2)} req/sec`);

  } catch (error) {
    console.error('\n❌ Test failed:', error);
  }
}

// Run the test
testCrawler().catch(console.error);