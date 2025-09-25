import { GitHubClient } from './github.js';
import { RepositoryAnalyzer } from './analyzer.js';
import logger from '../utils/logger.js';
import { config } from '../utils/config.js';
import prisma from '../db/client.js';

async function main() {
  logger.info('Starting GitHub repository crawler');

  if (!config.GITHUB_TOKEN) {
    logger.warn('No GitHub token provided. API rate limits will be very restrictive.');
  }

  const githubClient = new GitHubClient();
  const analyzer = new RepositoryAnalyzer(githubClient);

  try {
    // Check rate limit before starting
    const rateLimit = await githubClient.getRateLimit();
    logger.info(`GitHub API rate limit: ${rateLimit.remaining}/${rateLimit.limit}`);

    if (rateLimit.remaining < 100) {
      const resetDate = new Date(rateLimit.reset * 1000);
      logger.warn(`Rate limit too low. Resets at: ${resetDate.toISOString()}`);
      return;
    }

    let page = 1;
    let hasMore = true;
    let totalAnalyzed = 0;
    let totalSaved = 0;
    const maxProjects = 10; // Test with 10 projects

    while (hasMore && page <= 10 && totalAnalyzed < maxProjects) { // Limit to 10 pages for safety
      logger.info(`Processing page ${page}`);

      const { repositories, hasMore: more } = await githubClient.searchActiveRepositories(page);
      hasMore = more;

      for (const repo of repositories) {
        // Stop if we've analyzed enough projects
        if (totalAnalyzed >= maxProjects) {
          logger.info(`Reached limit of ${maxProjects} projects`);
          hasMore = false;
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
              logger.info(`Skipping ${repo.full_name} - analyzed ${hoursSinceLastAnalysis.toFixed(1)} hours ago`);
              continue;
            }
          }

          const saved = await analyzer.analyzeRepository(repo);
          totalAnalyzed++;
          if (saved) totalSaved++;

          // Check rate limit periodically
          if (totalAnalyzed % 10 === 0) {
            const currentLimit = await githubClient.getRateLimit();
            logger.info(
              `Progress: Analyzed ${totalAnalyzed}, Saved ${totalSaved}. ` +
              `API calls remaining: ${currentLimit.remaining}`
            );

            if (currentLimit.remaining < 50) {
              logger.warn('Rate limit getting low, stopping crawler');
              hasMore = false;
              break;
            }
          }
        } catch (error) {
          logger.error(`Error processing repository ${repo.full_name}:`, error);
        }
      }

      page++;
    }

    logger.info(`Crawler completed. Analyzed: ${totalAnalyzed}, Saved: ${totalSaved}`);

    // Show summary statistics
    const stats = await prisma.repository.count();
    const recentAnalyses = await prisma.analysis.count({
      where: {
        createdAt: {
          gte: new Date(Date.now() - 24 * 60 * 60 * 1000),
        },
      },
    });

    logger.info(`Database statistics:`);
    logger.info(`  Total repositories: ${stats}`);
    logger.info(`  Recent analyses (24h): ${recentAnalyses}`);

  } catch (error) {
    logger.error('Crawler failed:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

// Run the crawler
main().catch((error) => {
  logger.error('Unhandled error:', error);
  process.exit(1);
});