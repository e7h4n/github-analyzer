# GitHub Actions Workflows

## 配置说明

在使用这些 workflows 之前，需要在 GitHub 仓库中配置以下 Secrets：

### 必需的 Secrets

1. **`DATABASE_URL`** (必需)
   - PostgreSQL 连接字符串
   - 格式：`postgresql://username:password@host:port/database`
   - 示例：`postgresql://postgres:mypassword@db.example.com:5432/github_analyzer`

2. **`GH_TOKEN`** (必需)
   - GitHub Personal Access Token
   - 需要 `public_repo` 权限
   - 创建地址：https://github.com/settings/tokens/new

### 配置步骤

1. 进入仓库的 Settings 页面
2. 点击左侧的 "Secrets and variables" → "Actions"
3. 点击 "New repository secret"
4. 添加以下 secrets：
   - Name: `DATABASE_URL`, Value: 你的 PostgreSQL 连接字符串
   - Name: `GH_TOKEN`, Value: 你的 GitHub Token

## 可用的 Workflows

### 1. 手动爬取 (crawler.yml)

手动触发的爬虫任务，可以自定义参数。

**触发方式**：
1. 进入 Actions 页面
2. 选择 "GitHub Repository Crawler"
3. 点击 "Run workflow"
4. 填写参数：
   - **pages**: 要爬取的页数（默认 10）
   - **query**: 搜索查询（留空使用默认）
   - **mode**: 运行模式（search/test/continuous）

**运行示例**：
```
pages: 20
query: language:python stars:10..500
mode: search
```

### 2. 定时爬取 (crawler-schedule.yml)

每天自动运行的爬虫任务。

**调度时间**：
- 每天 UTC 时间凌晨 2:00（北京时间上午 10:00）
- 也可以手动触发

**功能**：
- 自动运行连续爬取模式
- 爬取完成后显示数据库统计信息
- 保存日志文件

## 监控和日志

两个 workflows 都会：
1. 上传日志文件作为 artifacts
2. 保留 7 天的历史日志
3. 设置超时限制防止无限运行

## 故障排查

如果 workflow 运行失败：

1. **检查 Secrets 配置**
   - 确保 DATABASE_URL 和 GH_TOKEN 都已正确设置
   - 确保数据库可以从 GitHub Actions 访问（公网可达）

2. **查看运行日志**
   - 进入 Actions 页面查看详细错误信息
   - 下载 artifacts 中的日志文件

3. **常见问题**
   - 数据库连接失败：检查 DATABASE_URL 和网络访问权限
   - API 速率限制：检查 GH_TOKEN 是否有效
   - 超时：减少爬取页数或调整 timeout-minutes