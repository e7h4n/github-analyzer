import logger from '../utils/logger.js';
// import { differenceInMilliseconds, addHours } from 'date-fns';

export interface RateLimit {
  limit: number;
  remaining: number;
  reset: number; // Unix timestamp
  used: number;
}

export class AdaptiveRateLimiter {
  private lastRateLimit: RateLimit | null = null;
  private requestsPerSecond = 1; // Start conservative
  private lastRequestTime = 0;
  // private burstSize = 5; // Allow burst of requests
  private minDelayMs = 100; // Minimum delay between requests
  private maxDelayMs = 10000; // Maximum delay between requests

  constructor(
    private targetUtilization = 0.8, // Use 80% of available rate limit
    private safetyBuffer = 100, // Keep 100 requests as buffer
  ) {}

  updateRateLimit(rateLimit: RateLimit) {
    this.lastRateLimit = rateLimit;
    this.adjustSpeed();

    logger.info(`Rate limit updated: ${rateLimit.remaining}/${rateLimit.limit} remaining, resets at ${new Date(rateLimit.reset * 1000).toISOString()}`);
  }

  private adjustSpeed() {
    if (!this.lastRateLimit) return;

    const { remaining, reset, limit } = this.lastRateLimit;
    const now = Date.now() / 1000; // Current time in seconds
    const timeUntilReset = Math.max(reset - now, 1); // Seconds until reset

    // Calculate optimal requests per second
    const targetRequests = Math.floor((limit * this.targetUtilization) - this.safetyBuffer);
    const optimalRPS = targetRequests / 3600; // Per hour to per second

    // Adjust based on remaining quota
    if (remaining < this.safetyBuffer) {
      // Critical: slow down significantly
      this.requestsPerSecond = 0.1;
      logger.warn(`Rate limit critical! Only ${remaining} requests remaining. Slowing to 0.1 RPS`);
    } else if (remaining < limit * 0.2) {
      // Low: be conservative
      const availableRPS = (remaining - this.safetyBuffer) / timeUntilReset;
      this.requestsPerSecond = Math.min(availableRPS * 0.5, optimalRPS);
      logger.info(`Rate limit low. Adjusting to ${this.requestsPerSecond.toFixed(2)} RPS`);
    } else {
      // Healthy: use optimal speed with burst allowance
      const availableRPS = remaining / timeUntilReset;
      this.requestsPerSecond = Math.min(availableRPS * this.targetUtilization, optimalRPS * 1.2);
      logger.info(`Rate limit healthy. Running at ${this.requestsPerSecond.toFixed(2)} RPS`);
    }

    // Ensure we don't exceed bounds
    this.requestsPerSecond = Math.max(0.1, Math.min(this.requestsPerSecond, 10));
  }

  async waitForNextRequest(): Promise<void> {
    const now = Date.now();
    const timeSinceLastRequest = now - this.lastRequestTime;
    const targetDelay = 1000 / this.requestsPerSecond;

    // Calculate adaptive delay
    let delay = Math.max(targetDelay - timeSinceLastRequest, this.minDelayMs);
    delay = Math.min(delay, this.maxDelayMs);

    if (delay > this.minDelayMs) {
      logger.debug(`Rate limiter: waiting ${delay}ms before next request`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }

    this.lastRequestTime = Date.now();
  }

  async executeWithRetry<T>(
    fn: () => Promise<T>,
    maxRetries = 3,
    backoffMultiplier = 2,
  ): Promise<T> {
    let lastError: any;
    let delay = 1000;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        await this.waitForNextRequest();
        return await fn();
      } catch (error: any) {
        lastError = error;

        // Check if it's a rate limit error
        if (error.status === 403 || error.status === 429) {
          // Check if it's a specific API limitation (not general rate limit)
          const errorMessage = error.message?.toLowerCase() || '';
          if (errorMessage.includes('history') || errorMessage.includes('contributor list') || errorMessage.includes('too large')) {
            logger.warn(`API limitation for this repository: ${error.message}`);
            throw error; // Don't retry, this won't change
          }

          const retryAfter = error.response?.headers?.['retry-after'];
          delay = retryAfter ? parseInt(retryAfter) * 1000 : delay * backoffMultiplier;

          logger.warn(`Rate limit hit. Retrying after ${delay}ms (attempt ${attempt + 1}/${maxRetries})`);

          // Immediately slow down
          this.requestsPerSecond = Math.max(this.requestsPerSecond * 0.5, 0.1);

          if (attempt < maxRetries) {
            await new Promise(resolve => setTimeout(resolve, delay));
            continue;
          }
        }

        // For other errors, retry with exponential backoff
        if (attempt < maxRetries) {
          logger.warn(`Request failed. Retrying after ${delay}ms (attempt ${attempt + 1}/${maxRetries})`);
          await new Promise(resolve => setTimeout(resolve, delay));
          delay *= backoffMultiplier;
        }
      }
    }

    throw lastError;
  }

  getStatus() {
    return {
      requestsPerSecond: this.requestsPerSecond,
      lastRateLimit: this.lastRateLimit,
      targetUtilization: this.targetUtilization,
      safetyBuffer: this.safetyBuffer,
    };
  }

  // Calculate estimated time to complete
  estimateTimeToComplete(remainingRequests: number): string {
    if (!this.lastRateLimit) return 'Unknown';

    const estimatedSeconds = remainingRequests / this.requestsPerSecond;
    const hours = Math.floor(estimatedSeconds / 3600);
    const minutes = Math.floor((estimatedSeconds % 3600) / 60);
    const seconds = Math.floor(estimatedSeconds % 60);

    return `${hours}h ${minutes}m ${seconds}s`;
  }
}