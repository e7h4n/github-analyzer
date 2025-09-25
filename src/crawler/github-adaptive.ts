import { Octokit } from '@octokit/rest';
import { config } from '../utils/config.js';
import logger from '../utils/logger.js';
import { subDays, formatISO } from 'date-fns';
import { AdaptiveRateLimiter } from './rate-limiter.js';

export class GitHubAdaptiveClient {
  private octokit: Octokit;
  private rateLimiter: AdaptiveRateLimiter;
  private requestCount = 0;

  constructor() {
    this.octokit = new Octokit({
      auth: config.GITHUB_TOKEN,
    });

    this.rateLimiter = new AdaptiveRateLimiter(0.8, 100);
  }

  async initialize() {
    // Get initial rate limit
    const rateLimit = await this.getRateLimit();
    this.rateLimiter.updateRateLimit(rateLimit);
  }

  async searchActiveRepositories(page = 1, query?: string) {
    const dateThreshold = formatISO(
      subDays(new Date(), config.ANALYSIS_DAYS_ACTIVE),
      { representation: 'date' },
    );

    // 默认搜索：最近30天有更新的公开仓库，至少10KB大小，至少3颗星
    const searchQuery = query || `pushed:>${dateThreshold} archived:false is:public size:>=10 stars:>=3`;

    return this.rateLimiter.executeWithRetry(async () => {
      logger.info(`Searching repositories with query: ${searchQuery}, page: ${page}`);

      const response = await this.octokit.rest.search.repos({
        q: searchQuery,
        sort: 'updated',
        order: 'desc',
        per_page: config.CRAWLER_BATCH_SIZE,
        page,
      });

      this.requestCount++;

      // Update rate limit every 10 requests
      if (this.requestCount % 10 === 0) {
        const rateLimit = await this.getRateLimit();
        this.rateLimiter.updateRateLimit(rateLimit);
      }

      logger.info(
        `Found ${response.data.items.length} repositories (total: ${response.data.total_count})`,
      );

      const rateLimit = await this.getRateLimit();

      return {
        repositories: response.data.items,
        totalCount: response.data.total_count,
        hasMore: response.data.total_count > page * config.CRAWLER_BATCH_SIZE,
        rateLimit,
      };
    });
  }

  async getRepositoryContributors(owner: string, repo: string) {
    return this.rateLimiter.executeWithRetry(async () => {
      logger.debug(`Fetching contributors for ${owner}/${repo}`);

      const response = await this.octokit.rest.repos.listContributors({
        owner,
        repo,
        per_page: 100,
      });

      this.requestCount++;
      logger.debug(`Found ${response.data.length} contributors`);

      return response.data;
    });
  }

  async getRecentCommits(owner: string, repo: string) {
    return this.rateLimiter.executeWithRetry(async () => {
      const since = formatISO(
        subDays(new Date(), config.ANALYSIS_DAYS_ACTIVE),
      );

      logger.debug(`Fetching commits for ${owner}/${repo} since ${since}`);

      const response = await this.octokit.rest.repos.listCommits({
        owner,
        repo,
        since,
        per_page: 100,
      });

      this.requestCount++;
      logger.debug(`Found ${response.data.length} recent commits`);

      return response.data;
    });
  }

  async getRateLimit() {
    const response = await this.octokit.rest.rateLimit.get();
    return response.data.rate;
  }

  getStatus() {
    return {
      requestCount: this.requestCount,
      rateLimiterStatus: this.rateLimiter.getStatus(),
    };
  }

  estimateTimeToComplete(remainingRequests: number): string {
    return this.rateLimiter.estimateTimeToComplete(remainingRequests);
  }
}