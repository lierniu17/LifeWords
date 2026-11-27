# 不设 stage 环境，只有一个 production 库

发布流程为 feature → develop → production：本地跑完全量测试（含 e2e:bot，跑在一次性测试库上）后直接发布 production，人工验收也在 production 上进行。不设 stage 环境，也不设 staging 数据库。

理由是维持一套 stage 环境需要第二个数据库和一套镜像，而一期的流量和改动规模撑不起这份成本；分支流仍然保证 production 只收单个 feature 分支，不会被多个任务混在一起。代价是上线前没有预演环节，因此发布前必须备份 production 库、发布后核对 `/api/health` 的版本号，验收不通过就切回上一个镜像 tag，涉及 migration 时用发布前的备份恢复。

**Considered Options**: stage 用临时库（每次起一套，跑完即删，但无人维护时等于没有）；stage 连 production 库（会把测试数据写进生产，否决）。
