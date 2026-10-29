---
name: ppt-shared
description: "PPT Agent 的共享资源目录，仅供其他 PPT skills 通过包内相对路径读取，不作为用户请求入口。"
---

# Shared PPT Resources

此目录保存注册表、引用、模板和通用脚本。它不独立路由用户请求，也不拥有
任何阶段审批；调用方必须通过包内路径解析和对应 Flow 合同使用共享资源。
