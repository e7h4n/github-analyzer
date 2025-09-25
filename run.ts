#!/usr/bin/env tsx
import { GitHubAdaptiveClient } from './src/crawler/github-adaptive.js';
import { RepositoryAnalyzer } from './src/crawler/analyzer.js';
import { config } from './src/utils/config.js';
import logger from './src/utils/logger.js';
import { ContinuousCrawler } from './src/crawler/continuous-crawler.js';

async function main() {
  console.log('🚀 GitHub Repository Analyzer');
  console.log('============================\n');

  // 检查配置
  if (!config.GITHUB_TOKEN) {
    console.error('❌ Error: GITHUB_TOKEN is not set in .env file');
    console.log('\nPlease create a .env file with:');
    console.log('GITHUB_TOKEN=your_github_personal_access_token');
    process.exit(1);
  }

  console.log('📋 Configuration:');
  console.log(`  Database: ${config.DATABASE_URL}`);
  console.log(`  Batch size: ${config.CRAWLER_BATCH_SIZE} repositories`);
  console.log(`  Analysis period: ${config.ANALYSIS_DAYS_ACTIVE} days`);
  console.log(`  Contributor range: ${config.ANALYSIS_MIN_CONTRIBUTORS}-${config.ANALYSIS_MAX_CONTRIBUTORS}`);
  console.log(`  Max repositories: ${config.CRAWLER_MAX_REPOS || 'unlimited'}`);
  console.log(`  GitHub Token: ✓ Set\n`);

  // 选择运行模式
  const args = process.argv.slice(2);
  const mode = args[0] || 'search';

  if (mode === 'search') {
    // 搜索模式 - 搜索特定查询
    const query = args[1] || '';  // 空字符串会使用默认查询
    const maxPages = parseInt(args[2]) || 10;

    console.log('🔍 Search Mode');
    console.log(`  Query: ${query || 'Default (recent 30 days, all languages)'}`);
    console.log(`  Max pages: ${maxPages}`);
    console.log(`  Looking for: Repos with 2-5 active contributors\n`);

    const githubClient = new GitHubAdaptiveClient();
    await githubClient.initialize();
    const analyzer = new RepositoryAnalyzer(githubClient as any);

    let totalAnalyzed = 0;
    let totalSaved = 0;

    for (let page = 1; page <= maxPages; page++) {
      console.log(`\n📄 Page ${page}/${maxPages}`);
      console.log('─'.repeat(40));

      try {
        const result = await githubClient.searchActiveRepositories(page, query);

        let analyzed = 0;
        let saved = 0;

        for (const repo of result.repositories) {
          try {
            const wasSaved = await analyzer.analyzeRepository(repo);
            analyzed++;
            if (wasSaved) saved++;
          } catch (error) {
            logger.error(`Error analyzing ${repo.full_name}:`, error);
          }
        }

        totalAnalyzed += analyzed;
        totalSaved += saved;

        console.log(`  ✓ Analyzed: ${analyzed}`);
        console.log(`  💾 Saved: ${saved}`);
        console.log(`  ⊘ Skipped: ${result.repositories.length - analyzed}`);

        if (!result.hasMore) {
          console.log('\n✅ No more repositories to process');
          break;
        }

        // 显示速率限制状态
        console.log(`\n📊 Rate Limit:`);
        console.log(`  Remaining: ${result.rateLimit.remaining}/${result.rateLimit.limit}`);
        console.log(`  Reset: ${new Date(result.rateLimit.reset * 1000).toLocaleTimeString()}`);

      } catch (error) {
        logger.error(`Error on page ${page}:`, error);
        console.error(`\n❌ Error processing page ${page}: ${error}`);
        break;
      }
    }

    // 最终统计
    console.log('\n' + '═'.repeat(40));
    console.log('📈 Final Statistics:');
    console.log('═'.repeat(40));
    console.log(`  Total repositories analyzed: ${totalAnalyzed}`);
    console.log(`  Total repositories saved: ${totalSaved}`);
    console.log(`  Success rate: ${totalSaved > 0 ? ((totalSaved / totalAnalyzed) * 100).toFixed(1) : 0}%`);

  } else if (mode === 'continuous') {
    // 连续模式 - 持续爬取活跃仓库
    console.log('♾️  Continuous Mode');
    console.log('  Crawling recently active repositories...\n');

    const crawler = new ContinuousCrawler();
    await crawler.startContinuousCrawl();

  } else if (mode === 'test') {
    // 测试模式 - 快速测试
    console.log('🧪 Test Mode');
    console.log('  Running quick test with 10 repositories...\n');

    const githubClient = new GitHubAdaptiveClient();
    await githubClient.initialize();
    const analyzer = new RepositoryAnalyzer(githubClient as any);

    try {
      const result = await githubClient.searchActiveRepositories(1, '');

      console.log(`Found ${result.repositories.length} repositories\n`);

      let analyzed = 0;
      let saved = 0;

      // 只分析前 3 个仓库作为测试
      for (let i = 0; i < Math.min(3, result.repositories.length); i++) {
        const repo = result.repositories[i];
        console.log(`Testing repository ${i + 1}: ${repo.full_name}`);

        try {
          const wasSaved = await analyzer.analyzeRepository(repo);
          analyzed++;
          if (wasSaved) {
            saved++;
            console.log(`  ✓ Saved to database`);
          } else {
            console.log(`  ⊘ Skipped (doesn't meet criteria)`);
          }
        } catch (error) {
          console.log(`  ❌ Error: ${error}`);
        }
      }

      console.log('\nTest Results:');
      console.log(`  Analyzed: ${analyzed}`);
      console.log(`  Saved: ${saved}`);
      console.log(`  Rate limit remaining: ${result.rateLimit.remaining}/${result.rateLimit.limit}`);

    } catch (error) {
      console.error('Test failed:', error);
    }

  } else {
    console.log('❌ Unknown mode:', mode);
    console.log('\nUsage:');
    console.log('  npm start                    # Search recent 30 days, all languages');
    console.log('  npm start search "" 20      # Search 20 pages of recent repos');
    console.log('  npm start search "language:rust" 5  # Search Rust repos');
    console.log('  npm start continuous         # Continuous crawling mode');
    console.log('  npm start test              # Quick test mode');
  }

  console.log('\n✨ Done!');
  process.exit(0);
}

// 错误处理
process.on('unhandledRejection', (error) => {
  console.error('\n💥 Unhandled error:', error);
  process.exit(1);
});

process.on('SIGINT', () => {
  console.log('\n\n👋 Shutting down gracefully...');
  process.exit(0);
});

// 运行主程序
main().catch((error) => {
  console.error('\n💥 Fatal error:', error);
  process.exit(1);
});