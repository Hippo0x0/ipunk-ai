# 浏览器内 AI 图片背景移除

## 选题

美国 Google 研究中，第三方报告对 `ai background remover` 的估算约 14,800 次/月。更广词组 `remove background from image` 在另一美国 Google Web 相关词表中估算为 74,000 次/月。两个词的意图和来源不同，也可能覆盖同一查询，不相加。大词竞争激烈，工具产品占据结果。这个页面提供直接处理和透明 PNG 下载，实际展现与点击仍由收录后的 Search Console 数据判断。[AI 背景移除词报告](https://rankdude.ai/statistics/ai-background-remover/monthly-analysis) · [背景移除市场报告](https://www.kwstrends.com/keywords/us/background-remover)

现有图片放大页解决尺寸，新增页解决透明背景。两边互链，两个首页加入入口。动态工具已经通过选择、状态和输出预览完成操作，没有另加重复的分流图。

## 实现与实测

实际运行 U²-NetP 的 ONNX 模型和 ONNX Runtime Web 1.22.0。模型下载使用 rembg 公布的发布附件，MD5 与上游记录一致。引擎与模型文件未压缩合计 15,854,230 字节。模型、单线程 WebAssembly 引擎和供应商许可证由站点自托管，工程没有推理服务。运行包的 MIT 许可和第三方声明来自同版本官方 Python 发布包。[U²-Net 项目](https://github.com/xuebinqin/U-2-Net) · [rembg 的模型与校验](https://github.com/danielgatis/rembg/blob/main/rembg/sessions/u2netp.py) · [ONNX Runtime 文档](https://onnxruntime.ai/docs/tutorials/web/env-flags-and-session-options.html)

照片来自 FTKelle 的 Wikimedia Commons CC0 样图，按比例缩小为 540 × 720。实际浏览器 PNG 输出同尺寸，其中 194,250 像素完全透明、169,276 像素完全不透明、25,274 像素半透明。中心样点 alpha 255、左上角 alpha 0。保留原图和实际输出，供读者核对苹果边缘。数字只描述本次文件，不代表复杂背景或所有照片准确率。[原图及授权](https://commons.wikimedia.org/wiki/File:Apple_on_red_background.jpg)

localhost Chromium：390 与 1440 px，无页面横向溢出。检验损坏输入、2048 px 边长和 12 MiB 文件上限、三种底色切换不改变 PNG URL 和像素、无脚本示例及下载。引擎加载后断网处理带透明角的本地 WebP，下载成功，两个流程之间没有网络请求。复用本地图片解码和 PNG 存储后，放大页仍导出两份 384 × 256，差异像素数仍为 66,853。通用运行统计复用允许列表，未加图片内容、文件名或新字段。

## 发布状态

源码验证完成与 Cloudflare 正式发布分别记账；实际曝光和点击待上线后衡量。站点测试 103 项通过，检查覆盖 100 个 HTML、99 个 sitemap URL、589 处静态资源引用。
