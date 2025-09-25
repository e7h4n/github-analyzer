# GitHub Analyzer

A crawler and analyzer for GitHub projects that identifies and analyzes active repositories with 2-5 contributors.

## Features

- 🔍 Crawls GitHub repositories updated within the last 30 days
- 👥 Filters projects with 2-5 active contributors
- 📊 Analyzes commit patterns and contribution statistics
- 💾 Stores data in PostgreSQL/SQLite for further analysis
- 🚀 Rate-limited and respectful of GitHub API limits
- 📈 Provides insights into small team collaboration patterns

## Prerequisites

- Node.js 20+
- PostgreSQL or SQLite
- Redis (for job queue)
- GitHub Personal Access Token

## Installation

1. Clone the repository:
```bash
git clone <repository-url>
cd github-analyzer
```

2. Install dependencies:
```bash
npm install
```

3. Set up environment variables:
```bash
cp .env.example .env
# Edit .env with your configuration
```

4. Set up the database:
```bash
npm run db:generate
npm run db:migrate
```

## Usage

### Run the crawler
```bash
npm run crawler
```

### Run the analyzer
```bash
npm run analyzer
```

### Development mode
```bash
npm run dev
```

### View database
```bash
npm run db:studio
```

## Configuration

### GitHub Token
1. Go to [GitHub Settings > Developer settings > Personal access tokens](https://github.com/settings/tokens)
2. Generate a new token with `repo` scope (for public repositories)
3. Add to `.env` file

### Search Criteria
Configure in `.env`:
- `ANALYSIS_MIN_CONTRIBUTORS`: Minimum number of contributors (default: 2)
- `ANALYSIS_MAX_CONTRIBUTORS`: Maximum number of contributors (default: 5)
- `ANALYSIS_DAYS_ACTIVE`: Days to look back for activity (default: 30)

## Architecture

```
src/
├── crawler/        # GitHub API crawler
│   ├── index.ts    # Main crawler entry
│   ├── github.ts   # GitHub API client
│   └── queue.ts    # Job queue management
├── analyzer/       # Data analysis
│   ├── index.ts    # Analysis entry
│   └── metrics.ts  # Metric calculations
├── db/            # Database layer
│   ├── client.ts   # Prisma client
│   └── models.ts   # Data models
├── api/           # REST API (optional)
└── utils/         # Utilities
    ├── config.ts   # Configuration
    └── logger.ts   # Logging
```

## API Endpoints (if API is enabled)

- `GET /api/repositories` - List analyzed repositories
- `GET /api/repositories/:id` - Get repository details
- `GET /api/stats` - Get overall statistics
- `POST /api/crawl` - Trigger a crawl job

## Database Schema

The system stores:
- Repository metadata
- Contributor information
- Commit history
- Activity metrics
- Analysis results

## Rate Limiting

The crawler respects GitHub API rate limits:
- Authenticated: 5,000 requests/hour
- Implements exponential backoff
- Queues jobs to stay within limits

## Testing

```bash
npm test
```

## License

MIT