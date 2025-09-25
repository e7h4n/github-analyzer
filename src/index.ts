import logger from './utils/logger.js';

logger.info('GitHub Analyzer');
logger.info('================');
logger.info('');
logger.info('Available commands:');
logger.info('  npm run crawler   - Run the GitHub repository crawler');
logger.info('  npm run analyzer  - Run the data analyzer');
logger.info('  npm run db:studio - Open Prisma Studio to view data');
logger.info('');
logger.info('Make sure to set up your .env file with a GitHub token first!');