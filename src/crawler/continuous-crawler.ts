import { GitHubAdaptiveClient } from './github-adaptive.js';
import { RepositoryAnalyzer } from './analyzer.js';
import { ProgressTracker } from './progress-tracker.js';
import logger from '../utils/logger.js';
import { config } from '../utils/config.js';
import prisma from '../db/client.js';

export class ContinuousCrawler {
  private githubClient: GitHubAdaptiveClient;
  private analyzer: RepositoryAnalyzer;
  private progressTracker: ProgressTracker;
  private isRunning = false;
  private shouldStop = false;

  constructor() {
    this.githubClient = new GitHubAdaptiveClient();
    this.analyzer = new RepositoryAnalyzer(this.githubClient as any);
    this.progressTracker = new ProgressTracker();

    // Handle graceful shutdown
    process.on('SIGINT', () => this.shutdown());
    process.on('SIGTERM', () => this.shutdown());
  }

  async start(resumeFromLastRun = true) {
    logger.info('Starting continuous crawler with adaptive rate control');

    if (!config.GITHUB_TOKEN) {
      logger.error('GitHub token is required for continuous crawling');
      return;
    }

    this.isRunning = true;
    await this.githubClient.initialize();

    // Try to resume from last run
    let startPage = 1;
    let totalAnalyzed = 0;
    let totalSaved = 0;

    if (resumeFromLastRun) {
      const lastProgress = await this.progressTracker.loadProgress();
      if (lastProgress) {
        startPage = lastProgress.currentPage;
        totalAnalyzed = lastProgress.analyzedRepositories;
        totalSaved = lastProgress.savedRepositories;
        logger.info(`Resuming from page ${startPage}, previously analyzed: ${totalAnalyzed}`);
      }
    }

    let page = startPage;
    let hasMore = true;
    let consecutiveErrors = 0;
    const maxConsecutiveErrors = 5;

    // Get initial search to determine total count
    const initialSearch = await this.githubClient.searchActiveRepositories(1);
    const totalRepositories = Math.min(initialSearch.totalCount, 1000); // GitHub limits to 1000 results
    const totalPages = Math.ceil(totalRepositories / config.CRAWLER_BATCH_SIZE);

    await this.progressTracker.saveProgress({
      totalPages,
      totalRepositories,
      currentPage: page,
      analyzedRepositories: totalAnalyzed,
      savedRepositories: totalSaved,
    });

    while (hasMore && !this.shouldStop && page <= totalPages) {
      try {
        logger.info(`Processing page ${page}/${totalPages}`);

        const { repositories, hasMore: more } = await this.githubClient.searchActiveRepositories(page);
        hasMore = more && page < totalPages;

        for (const repo of repositories) {
          if (this.shouldStop) {
            logger.info('Crawler stop requested, saving progress...');
            break;
          }

          try {
            // Check if we've already analyzed this repo recently
            const existingRepo = await prisma.repository.findUnique({
              where: { githubId: repo.id },
            });

            if (existingRepo?.lastAnalyzed) {
              const hoursSinceLastAnalysis =
                (Date.now() - existingRepo.lastAnalyzed.getTime()) / (1000 * 60 * 60);

              if (hoursSinceLastAnalysis < 24) {
                logger.debug(`Skipping ${repo.full_name} - analyzed ${hoursSinceLastAnalysis.toFixed(1)} hours ago`);
                totalAnalyzed++;
                continue;
              }
            }

            // Analyze repository
            const saved = await this.analyzer.analyzeRepository(repo);
            totalAnalyzed++;
            if (saved) totalSaved++;

            // Save progress every 10 repositories
            if (totalAnalyzed % 10 === 0) {
              await this.progressTracker.saveProgress({
                currentPage: page,
                analyzedRepositories: totalAnalyzed,
                savedRepositories: totalSaved,
              });

              this.progressTracker.logProgress();

              // Show estimated time
              const status = this.githubClient.getStatus();
              const remaining = totalRepositories - totalAnalyzed;
              const estimatedTime = this.githubClient.estimateTimeToComplete(remaining * 3); // Estimate 3 API calls per repo
              logger.info(`Estimated time to complete: ${estimatedTime}`);
              logger.info(`Current speed: ${status.rateLimiterStatus.requestsPerSecond.toFixed(2)} RPS`);
            }

            consecutiveErrors = 0; // Reset error counter on success
          } catch (error) {
            logger.error(`Error processing repository ${repo.full_name}:`, error);
            consecutiveErrors++;

            if (consecutiveErrors >= maxConsecutiveErrors) {
              logger.error('Too many consecutive errors, pausing for 1 minute...');
              await new Promise(resolve => setTimeout(resolve, 60000));
              consecutiveErrors = 0;
            }
          }
        }

        page++;

        // Save progress at end of each page
        await this.progressTracker.saveProgress({
          currentPage: page,
          analyzedRepositories: totalAnalyzed,
          savedRepositories: totalSaved,
        });

      } catch (error) {
        logger.error(`Error processing page ${page}:`, error);
        consecutiveErrors++;

        if (consecutiveErrors >= maxConsecutiveErrors) {
          logger.error('Too many consecutive errors, stopping crawler');
          break;
        }

        // Wait before retrying
        logger.info('Waiting 30 seconds before retrying...');
        await new Promise(resolve => setTimeout(resolve, 30000));
      }
    }

    // Mark crawl as complete
    if (!this.shouldStop) {
      await this.progressTracker.markComplete();
      logger.info(`Crawler completed. Analyzed: ${totalAnalyzed}, Saved: ${totalSaved}`);
    } else {
      logger.info(`Crawler stopped. Progress saved. Analyzed: ${totalAnalyzed}, Saved: ${totalSaved}`);
    }

    await this.displayFinalStats();
    this.isRunning = false;
  }

  private async displayFinalStats() {
    const stats = await prisma.repository.count();
    const recentAnalyses = await prisma.analysis.count({
      where: {
        createdAt: {
          gte: new Date(Date.now() - 24 * 60 * 60 * 1000),
        },
      },
    });

    const topRepos = await prisma.repository.findMany({
      orderBy: { stars: 'desc' },
      take: 10,
      select: {
        fullName: true,
        stars: true,
        language: true,
        _count: {
          select: { contributors: true },
        },
      },
    });

    logger.info('');
    logger.info('=== FINAL STATISTICS ===');
    logger.info(`Total repositories in database: ${stats}`);
    logger.info(`Recent analyses (24h): ${recentAnalyses}`);
    logger.info('');
    logger.info('Top 10 repositories by stars:');
    topRepos.forEach((repo, index) => {
      logger.info(
        `  ${index + 1}. ${repo.fullName} - ⭐ ${repo.stars} - ` +
        `${repo.language || 'Unknown'} - ${repo._count.contributors} contributors`
      );
    });
  }

  private async shutdown() {
    logger.info('Shutdown signal received, saving progress...');
    this.shouldStop = true;

    // Wait for current operation to complete
    let attempts = 0;
    while (this.isRunning && attempts < 30) {
      await new Promise(resolve => setTimeout(resolve, 1000));
      attempts++;
    }

    await prisma.$disconnect();
    logger.info('Shutdown complete');
    process.exit(0);
  }
}

// Main execution
async function main() {
  const crawler = new ContinuousCrawler();

  // Check for command line arguments
  const resumeFromLast = !process.argv.includes('--fresh');

  await crawler.start(resumeFromLast);
  await prisma.$disconnect();
}

// Run if this is the main module
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    logger.error('Unhandled error:', error);
    process.exit(1);
  });
}