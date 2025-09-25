# GitHub Repository Analyzer

一个用于爬取和分析 GitHub 仓库的工具，专注于分析有 2-5 个贡献者的活跃项目。

A crawler and analyzer for GitHub projects that identifies and analyzes active repositories with 2-5 contributors.

## 功能特性 Features

- 🔍 **智能搜索** Crawls GitHub repositories with customizable queries
- 🚦 **自适应速率限制** Adaptive rate limiting to avoid API limits
- 💾 **断点续传** Checkpoint support for resuming interrupted crawls
- 📊 **进度跟踪** Real-time progress tracking and statistics
- 🔄 **持续爬取** Continuous crawling mode for long-running operations
- 👥 **贡献者分析** Analyzes repositories with 2-5 active contributors
- 📈 **数据分析** Provides insights into commit patterns and team dynamics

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

## 使用方法 Usage

### 快速开始 Quick Start

```bash
# 测试模式 - 快速测试爬虫功能
npm run test

# 搜索模式 - 使用默认查询
npm start

# 自定义搜索
npm start search "language:python stars:>500" 10
```

### 运行模式 Run Modes

#### 1. 搜索模式 Search Mode
```bash
# 默认搜索 TypeScript 项目
npm start

# 自定义查询
npm start search "language:rust" 5

# 搜索特定条件
npm start search "language:javascript stars:>1000 pushed:>2024-01-01" 3
```

#### 2. 连续爬取模式 Continuous Mode
```bash
npm run continuous
```

#### 3. 测试模式 Test Mode
```bash
npm run test
```

### 开发相关 Development

```bash
# 开发模式
npm run dev

# 构建项目
npm run build

# 类型检查
npm run typecheck

# 查看数据库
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

## API 速率限制 Rate Limiting

GitHub API 速率限制：
- **认证用户** Authenticated: 5,000 requests/hour
- **未认证用户** Unauthenticated: 60 requests/hour

本工具的自适应速率限制系统：
- 🚦 自动监控 API 配额使用情况
- 📉 动态调整请求速率（0.2-10 req/sec）
- ⚠️ 接近限制时自动降速
- 🔄 支持自动重试和恢复
- 💾 保留缓冲区（默认保留 100 个请求）

## Testing

```bash
npm test
```

## License

MIT