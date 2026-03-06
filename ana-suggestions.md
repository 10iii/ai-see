# Ana 功能建议 — ai-xray 增强方向

> 来源：Ana 与用户讨论（2026-03-06）
> 状态：待评估，后续归纳到 PRD

## 背景
ai-xray 当前定位：**AI Agent 的上下文采集器**（Structured Context Gathering for AI Agents）。
以下建议基于通用 AI Agent 工作场景中的常见痛点，均为**通用需求**（非专项项目需求）。

---

## 建议 1: `hotspots` — 文件重要性排序

**痛点**：Agent 进入陌生 repo 后不知道哪些文件最关键，容易在边缘文件上浪费 token。

**功能**：
```
ai-xray hotspots [dir] [--top=N] [--by=imports|commits|both]
```

**输出**：按重要性排序的文件列表，指标包括：
- **import 频率**：被其他文件引用最多的文件（核心模块）
- **commit 频率**：最近 N 天改动最频繁的文件（活跃热点）
- **综合评分**：两者加权

**价值**：Agent 可以优先阅读最重要的文件，避免在不重要文件上浪费上下文。

---

## 建议 2: `coverage` — 测试覆盖快照

**痛点**：Agent 修 bug 或加功能时，不知道哪些模块有测试保护、哪些是裸奔的。

**功能**：
```
ai-xray coverage [--format=summary|detail]
```

**输出**：
- 哪些源文件有对应的测试文件
- 哪些模块完全没有测试（风险区域）
- 测试文件与源文件的映射关系

**注意**：不是跑真实 coverage（太重），而是通过文件名匹配 + 目录结构推断（轻量级）。

---

## 建议 3: `pulse` — 项目活跃度脉搏

**痛点**：Agent（特别是做开源贡献的）需要判断项目是否还活跃、maintainer 是否还在。

**功能**：
```
ai-xray pulse [--days=90]
```

**输出**：
- 最近 N 天的 commit 趋势（每周/每月频率）
- 最近一次 commit 距今天数
- 活跃贡献者数量
- issue/PR 响应速度（如果能从 git log 推断）
- 一句话判断：`Active` / `Slow` / `Dormant` / `Abandoned`

**价值**：帮 Agent 快速判断是否值得在这个项目上投入时间。对大荒的谛听角色特别有用。

---

## 建议 4: `deps` — 依赖关系图

**痛点**：Agent 要修改某个文件时，不知道会影响多少其他文件。

**功能**：
```
ai-xray deps <file> [--depth=N] [--direction=in|out|both]
```

**输出**：
- **in**：谁引用了这个文件（影响范围）
- **out**：这个文件引用了谁（依赖链）
- 循环依赖检测

**价值**：Agent 修改前先查影响范围，避免引入 breaking changes。

---

## 建议 5: `entrypoints` — 入口点发现

**痛点**：Agent 需要快速定位项目的入口点（main、CLI entry、route handlers、exports）。

**功能**：
```
ai-xray entrypoints [--type=cli|web|lib|all]
```

**输出**：
- package.json 的 main/bin/exports
- 框架入口（Next.js pages、Express routes 等）
- CLI 命令注册点

---

## 后续
- [ ] 与用户评估优先级
- [ ] 选择 1-2 个最有价值的先实现
- [ ] 归纳到正式 PRD
