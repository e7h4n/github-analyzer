import prisma from '../db/client.js';
import logger from '../utils/logger.js';

export interface CrawlProgress {
  totalPages: number;
  currentPage: number;
  totalRepositories: number;
  analyzedRepositories: number;
  savedRepositories: number;
  lastQuery: string;
  lastUpdated: Date;
}

export class ProgressTracker {
  private progress: CrawlProgress = {
    totalPages: 0,
    currentPage: 0,
    totalRepositories: 0,
    analyzedRepositories: 0,
    savedRepositories: 0,
    lastQuery: '',
    lastUpdated: new Date(),
  };

  async loadProgress(): Promise<CrawlProgress | null> {
    try {
      const lastJob = await prisma.crawlJob.findFirst({
        where: {
          type: 'crawl_progress',
          status: 'processing',
        },
        orderBy: { updatedAt: 'desc' },
      });

      if (lastJob && lastJob.data) {
        this.progress = JSON.parse(lastJob.data);
        logger.info(`Resuming from page ${this.progress.currentPage}, analyzed: ${this.progress.analyzedRepositories}`);
        return this.progress;
      }
    } catch (error) {
      logger.error('Failed to load progress:', error);
    }
    return null;
  }

  async saveProgress(progress: Partial<CrawlProgress>) {
    this.progress = {
      ...this.progress,
      ...progress,
      lastUpdated: new Date(),
    };

    try {
      await prisma.crawlJob.upsert({
        where: {
          id: 'current-crawl-progress',
        },
        create: {
          id: 'current-crawl-progress',
          type: 'crawl_progress',
          status: 'processing',
          data: JSON.stringify(this.progress),
        },
        update: {
          data: JSON.stringify(this.progress),
          updatedAt: new Date(),
        },
      });
    } catch (error) {
      logger.error('Failed to save progress:', error);
    }
  }

  async markComplete() {
    try {
      await prisma.crawlJob.update({
        where: { id: 'current-crawl-progress' },
        data: {
          status: 'completed',
          completedAt: new Date(),
        },
      });
    } catch (error) {
      logger.error('Failed to mark progress as complete:', error);
    }
  }

  getProgress(): CrawlProgress {
    return this.progress;
  }

  getCompletionPercentage(): number {
    if (this.progress.totalRepositories === 0) return 0;
    return (this.progress.analyzedRepositories / this.progress.totalRepositories) * 100;
  }

  getEstimatedRemaining(ratePerSecond: number): string {
    const remaining = this.progress.totalRepositories - this.progress.analyzedRepositories;
    const estimatedSeconds = remaining / ratePerSecond;
    const hours = Math.floor(estimatedSeconds / 3600);
    const minutes = Math.floor((estimatedSeconds % 3600) / 60);

    if (hours > 0) {
      return `${hours}h ${minutes}m`;
    }
    return `${minutes}m`;
  }

  logProgress() {
    const percentage = this.getCompletionPercentage();
    logger.info(
      `Progress: ${this.progress.analyzedRepositories}/${this.progress.totalRepositories} ` +
      `(${percentage.toFixed(1)}%) - Page ${this.progress.currentPage}/${this.progress.totalPages} - ` +
      `Saved: ${this.progress.savedRepositories}`
    );
  }
}