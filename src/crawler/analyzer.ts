// import { Repository, Contributor } from '@prisma/client';
import { GitHubClient } from './github.js';
import prisma from '../db/client.js';
import logger from '../utils/logger.js';
import { config } from '../utils/config.js';
import { subDays } from 'date-fns';

export class RepositoryAnalyzer {
  constructor(private githubClient: GitHubClient) {}

  async analyzeRepository(repo: any) {
    try {
      logger.info(`Analyzing repository: ${repo.full_name}`);

      let contributors;
      try {
        // Get contributors
        contributors = await this.githubClient.getRepositoryContributors(
          repo.owner.login,
          repo.name,
        );
      } catch (error: any) {
        // If contributors list is too large or unavailable, skip this repo
        if (error.status === 403 && (error.message?.includes('too large') || error.message?.includes('history'))) {
          logger.info(`Skipping ${repo.full_name}: contributor list unavailable (${error.message})`);
          return false;
        }
        throw error;
      }

      // Get recent commits to find active contributors
      const recentCommits = await this.githubClient.getRecentCommits(
        repo.owner.login,
        repo.name,
      );

      // Count unique active contributors in the last N days
      const activeContributors = new Set(
        recentCommits
          .filter(commit => commit.author)
          .map(commit => commit.author?.login)
      ).size;

      // Count total commits in the period
      const totalCommits = recentCommits.length;
      const minCommits = 5; // Minimum 5 commits in the last 30 days

      logger.info(
        `Repository ${repo.full_name}: ${activeContributors} active contributors, ${totalCommits} commits in last ${config.ANALYSIS_DAYS_ACTIVE} days`,
      );

      // Check if it meets our criteria
      if (
        activeContributors >= config.ANALYSIS_MIN_CONTRIBUTORS &&
        activeContributors <= config.ANALYSIS_MAX_CONTRIBUTORS &&
        totalCommits >= minCommits
      ) {
        logger.info(`Repository ${repo.full_name} meets criteria, saving to database`);
        await this.saveRepository(repo, contributors, recentCommits);
        return true;
      }

      logger.info(`Repository ${repo.full_name} does not meet criteria (need 2-5 contributors and ≥5 commits)`);
      return false;
    } catch (error) {
      logger.error(`Error analyzing repository ${repo.full_name}:`, error);
      throw error;
    }
  }

  private async saveRepository(repo: any, contributors: any[], commits: any[]) {
    try {
      // Save repository
      const savedRepo = await prisma.repository.upsert({
        where: { githubId: repo.id },
        update: {
          name: repo.name,
          owner: repo.owner.login,
          description: repo.description,
          language: repo.language,
          stars: repo.stargazers_count,
          forks: repo.forks_count,
          openIssues: repo.open_issues_count,
          watchers: repo.watchers_count,
          size: repo.size,
          defaultBranch: repo.default_branch,
          isPrivate: repo.private,
          isArchived: repo.archived,
          isFork: repo.fork,
          updatedAt: new Date(repo.updated_at),
          pushedAt: new Date(repo.pushed_at),
          lastAnalyzed: new Date(),
        },
        create: {
          githubId: repo.id,
          owner: repo.owner.login,
          name: repo.name,
          fullName: repo.full_name,
          description: repo.description,
          language: repo.language,
          stars: repo.stargazers_count,
          forks: repo.forks_count,
          openIssues: repo.open_issues_count,
          watchers: repo.watchers_count,
          size: repo.size,
          defaultBranch: repo.default_branch,
          isPrivate: repo.private,
          isArchived: repo.archived,
          isFork: repo.fork,
          createdAt: new Date(repo.created_at),
          updatedAt: new Date(repo.updated_at),
          pushedAt: new Date(repo.pushed_at),
          lastAnalyzed: new Date(),
        },
      });

      // Save contributors
      for (const contributor of contributors) {
        if (!contributor.id) continue;

        await prisma.contributor.upsert({
          where: {
            repositoryId_githubId: {
              repositoryId: savedRepo.id,
              githubId: contributor.id,
            },
          },
          update: {
            contributions: contributor.contributions,
          },
          create: {
            githubId: contributor.id,
            login: contributor.login,
            avatarUrl: contributor.avatar_url,
            htmlUrl: contributor.html_url,
            type: contributor.type,
            contributions: contributor.contributions,
            repositoryId: savedRepo.id,
          },
        });
      }

      // Save recent commits
      for (const commit of commits) {
        if (!commit.sha) continue;

        const contributorLogin = commit.author?.login;
        let contributorId: string | null = null;

        if (contributorLogin) {
          const contributor = await prisma.contributor.findFirst({
            where: {
              repositoryId: savedRepo.id,
              login: contributorLogin,
            },
          });
          contributorId = contributor?.id || null;
        }

        await prisma.commit.upsert({
          where: { sha: commit.sha },
          update: {},
          create: {
            sha: commit.sha,
            message: commit.commit.message,
            authorDate: new Date(commit.commit.author.date),
            authorName: commit.commit.author.name,
            authorEmail: commit.commit.author.email,
            additions: commit.stats?.additions || 0,
            deletions: commit.stats?.deletions || 0,
            changes: commit.stats?.total || 0,
            repositoryId: savedRepo.id,
            contributorId,
          },
        });
      }

      // Create analysis record
      await this.createAnalysis(savedRepo.id);

      logger.info(`Successfully saved repository ${repo.full_name} to database`);
    } catch (error) {
      logger.error(`Error saving repository ${repo.full_name}:`, error);
      throw error;
    }
  }

  private async createAnalysis(repositoryId: string) {
    const startDate = subDays(new Date(), config.ANALYSIS_DAYS_ACTIVE);
    const endDate = new Date();

    const commits = await prisma.commit.findMany({
      where: {
        repositoryId,
        authorDate: {
          gte: startDate,
          lte: endDate,
        },
      },
      include: {
        contributor: true,
      },
    });

    const uniqueContributors = new Set(
      commits.map(c => c.contributorId).filter(Boolean),
    ).size;

    const totalDays = config.ANALYSIS_DAYS_ACTIVE;
    const avgCommitsPerDay = commits.length / totalDays;

    const contributorCommitCounts = commits.reduce((acc, commit) => {
      if (commit.contributorId) {
        acc[commit.contributorId] = (acc[commit.contributorId] || 0) + 1;
      }
      return acc;
    }, {} as Record<string, number>);

    const topContributorId = Object.entries(contributorCommitCounts)
      .sort(([, a], [, b]) => b - a)[0];

    const topContributorCommits = topContributorId ? topContributorId[1] : 0;
    const topContributorPercentage = commits.length > 0
      ? (topContributorCommits / commits.length) * 100
      : 0;

    const codeChurn = commits.reduce(
      (sum, c) => sum + c.additions + c.deletions,
      0,
    );

    await prisma.analysis.create({
      data: {
        repositoryId,
        startDate,
        endDate,
        totalCommits: commits.length,
        uniqueContributors,
        avgCommitsPerDay,
        activeDays: new Set(commits.map(c =>
          c.authorDate.toISOString().split('T')[0]
        )).size,
        codeChurn,
        topContributorCommits,
        topContributorPercentage,
      },
    });
  }
}