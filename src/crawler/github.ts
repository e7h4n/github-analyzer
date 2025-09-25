import { Octokit } from '@octokit/rest';
import { config } from '../utils/config.js';
import logger from '../utils/logger.js';
import { subDays, formatISO } from 'date-fns';

export class GitHubClient {
  private octokit: Octokit;
  private requestCount = 0;
  private resetTime = Date.now() + 3600000; // 1 hour from now

  constructor() {
    this.octokit = new Octokit({
      auth: config.GITHUB_TOKEN,
      throttle: {
        onRateLimit: (retryAfter, options: any) => {
          logger.warn(
            `Request quota exhausted for request ${options.method} ${options.url}`,
          );
          logger.info(`Retrying after ${retryAfter} seconds`);
          return true;
        },
        onSecondaryRateLimit: (retryAfter, options: any) => {
          logger.warn(
            `Secondary rate limit hit for ${options.method} ${options.url}`,
          );
          return true;
        },
      },
    });
  }

  async searchActiveRepositories(page = 1) {
    try {
      const dateThreshold = formatISO(
        subDays(new Date(), config.ANALYSIS_DAYS_ACTIVE),
        { representation: 'date' },
      );

      const query = `pushed:>${dateThreshold} stars:>10 archived:false is:public`;

      logger.info(`Searching repositories with query: ${query}, page: ${page}`);

      const response = await this.octokit.rest.search.repos({
        q: query,
        sort: 'updated',
        order: 'desc',
        per_page: config.CRAWLER_BATCH_SIZE,
        page,
      });

      this.requestCount++;
      logger.info(
        `Found ${response.data.items.length} repositories (total: ${response.data.total_count})`,
      );

      return {
        repositories: response.data.items,
        totalCount: response.data.total_count,
        hasMore: response.data.total_count > page * config.CRAWLER_BATCH_SIZE,
      };
    } catch (error) {
      logger.error('Error searching repositories:', error);
      throw error;
    }
  }

  async getRepositoryContributors(owner: string, repo: string) {
    try {
      logger.info(`Fetching contributors for ${owner}/${repo}`);

      const response = await this.octokit.rest.repos.listContributors({
        owner,
        repo,
        per_page: 100,
      });

      this.requestCount++;
      logger.info(`Found ${response.data.length} contributors`);

      return response.data;
    } catch (error) {
      logger.error(`Error fetching contributors for ${owner}/${repo}:`, error);
      throw error;
    }
  }

  async getRecentCommits(owner: string, repo: string) {
    try {
      const since = formatISO(
        subDays(new Date(), config.ANALYSIS_DAYS_ACTIVE),
      );

      logger.info(`Fetching commits for ${owner}/${repo} since ${since}`);

      const response = await this.octokit.rest.repos.listCommits({
        owner,
        repo,
        since,
        per_page: 100,
      });

      this.requestCount++;
      logger.info(`Found ${response.data.length} recent commits`);

      return response.data;
    } catch (error) {
      logger.error(`Error fetching commits for ${owner}/${repo}:`, error);
      throw error;
    }
  }

  async getCommitActivity(owner: string, repo: string) {
    try {
      logger.info(`Fetching commit activity for ${owner}/${repo}`);

      const response = await this.octokit.rest.repos.getCommitActivityStats({
        owner,
        repo,
      });

      this.requestCount++;

      if (response.status === 202) {
        logger.info('Statistics are being calculated, retrying...');
        await new Promise((resolve) => setTimeout(resolve, 3000));
        return this.getCommitActivity(owner, repo);
      }

      return response.data;
    } catch (error) {
      logger.error(`Error fetching commit activity for ${owner}/${repo}:`, error);
      throw error;
    }
  }

  async getRateLimit() {
    try {
      const response = await this.octokit.rest.rateLimit.get();
      return response.data.rate;
    } catch (error) {
      logger.error('Error fetching rate limit:', error);
      throw error;
    }
  }

  getRequestCount() {
    return this.requestCount;
  }

  resetRequestCount() {
    this.requestCount = 0;
  }
}