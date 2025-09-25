import prisma from '../db/client.js';
import logger from '../utils/logger.js';
import { config } from '../utils/config.js';
import { subDays } from 'date-fns';

async function analyzeRepositories() {
  logger.info('Starting repository analysis');

  try {
    // Get repositories with recent activity
    const repositories = await prisma.repository.findMany({
      where: {
        pushedAt: {
          gte: subDays(new Date(), config.ANALYSIS_DAYS_ACTIVE),
        },
      },
      include: {
        contributors: true,
        commits: {
          where: {
            authorDate: {
              gte: subDays(new Date(), config.ANALYSIS_DAYS_ACTIVE),
            },
          },
        },
        analyses: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    logger.info(`Found ${repositories.length} active repositories to analyze`);

    // Filter by contributor count
    const eligibleRepos = repositories.filter(repo => {
      const activeContributors = new Set(
        repo.commits.map(c => c.contributorId).filter(Boolean)
      ).size;

      return (
        activeContributors >= config.ANALYSIS_MIN_CONTRIBUTORS &&
        activeContributors <= config.ANALYSIS_MAX_CONTRIBUTORS
      );
    });

    logger.info(`${eligibleRepos.length} repositories meet the contributor criteria`);

    // Generate summary statistics
    const stats = {
      totalRepositories: eligibleRepos.length,
      byLanguage: {} as Record<string, number>,
      avgStars: 0,
      avgCommitsPerDay: 0,
      mostActiveRepos: [] as any[],
    };

    // Group by language
    eligibleRepos.forEach(repo => {
      if (repo.language) {
        stats.byLanguage[repo.language] = (stats.byLanguage[repo.language] || 0) + 1;
      }
    });

    // Calculate averages
    if (eligibleRepos.length > 0) {
      stats.avgStars = eligibleRepos.reduce((sum, r) => sum + r.stars, 0) / eligibleRepos.length;
      stats.avgCommitsPerDay = eligibleRepos.reduce(
        (sum, r) => sum + (r.commits.length / config.ANALYSIS_DAYS_ACTIVE),
        0
      ) / eligibleRepos.length;
    }

    // Find most active repositories
    stats.mostActiveRepos = eligibleRepos
      .sort((a, b) => b.commits.length - a.commits.length)
      .slice(0, 10)
      .map(repo => ({
        name: repo.fullName,
        language: repo.language,
        stars: repo.stars,
        commits: repo.commits.length,
        contributors: new Set(repo.commits.map(c => c.contributorId).filter(Boolean)).size,
      }));

    // Display results
    logger.info('');
    logger.info('=== ANALYSIS RESULTS ===');
    logger.info(`Total eligible repositories: ${stats.totalRepositories}`);
    logger.info(`Average stars: ${stats.avgStars.toFixed(1)}`);
    logger.info(`Average commits/day: ${stats.avgCommitsPerDay.toFixed(2)}`);
    logger.info('');
    logger.info('By language:');
    Object.entries(stats.byLanguage)
      .sort(([, a], [, b]) => b - a)
      .forEach(([lang, count]) => {
        logger.info(`  ${lang}: ${count}`);
      });

    logger.info('');
    logger.info('Most active repositories:');
    stats.mostActiveRepos.forEach((repo, index) => {
      logger.info(
        `  ${index + 1}. ${repo.name} (${repo.language || 'Unknown'})` +
        ` - ${repo.commits} commits, ${repo.contributors} contributors, ⭐ ${repo.stars}`
      );
    });

    // Save analysis summary
    await prisma.$executeRaw`
      INSERT INTO CrawlJob (id, type, status, data, completedAt)
      VALUES (
        ${crypto.randomUUID()},
        'analysis_summary',
        'completed',
        ${JSON.stringify(stats)},
        ${new Date()}
      )
    `;

    logger.info('');
    logger.info('Analysis complete!');

  } catch (error) {
    logger.error('Analysis failed:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

// Run the analyzer
analyzeRepositories().catch((error) => {
  logger.error('Unhandled error:', error);
  process.exit(1);
});