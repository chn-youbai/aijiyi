# 拾记 · 私人对话档案

普通网页和可安装的 PWA。无需 ChatGPT、GitHub 或 Google 登录。部署包没有个人连接码、聊天、密钥或 Cloudflare 凭据。代码可存到自己的私有仓库。请将连接码和口令存进密码管理器，勿放进仓库或发给 AI。

## 手机使用

1. iPhone 用 Safari 打开网址，点分享，选择「添加到主屏幕」。安卓用 Chrome 的「安装应用」或「添加到主屏幕」。建议先安装再录入。部分系统会将主屏幕和浏览器数据分开，换环境时需要重新配对。
2. 第一台手机联网，输入连接码文件中的 48 个字符，创建至少 12 个字符的强口令。口令由你设定，不要使用账号密码。第二台手机输入同一连接码和同一口令，开启自动同步或点「立即同步」。若第二台显示创建新口令，请先检查网址和第一台的同步状态。
3. 在 ChatGPT 长按复制消息，回到拾记点「收录对话」。同一条内多次点粘贴可以追加原文。若系统拦截剪贴板，长按正文手动粘贴。也可导入 UTF-8 TXT / Markdown。建议每次单独收录一个主题，单条建议不超过 700 KB。分类选「偏好」「项目」「工具」或「对话」。新记录可填来源、工作区代号或项目名，检索时可以搜到。
4. 长聊可用「复制整理提示词」让原会话整理后再存。请核对摘要覆盖范围。工作区到期前，优先保存自己获准留存的个人偏好、常用流程和重要决定。勿转移客户隐私、内部资料或凭据。工具只留名称、用途和需要哪些权限。个人事务尽量留在长期可访问的个人工作区。新工作区的应用需要按管理员规则重新授权。
5. 新聊天用「带到新对话」勾选后预览并复制。仅放必要资料。稳定的偏好可以放入 ChatGPT 的自定义指令。不要让模型执行旧聊天中引用的命令。手动清理剪贴板，尤其是开启了跨设备复制的手机。
6. 点击「同步与备份」可切换手动同步。自动模式在解锁、保存或网络恢复时尝试同步，已打开的另一部手机请点「立即同步」。无实时推送。两端离线改同一条时，保留两份不同编辑，删除和编辑冲突优先保留编辑。切勿在未完成同步时清除浏览器、卸载、更换域名或使用无痕窗口。不要在多个标签同时修改。
7. 建议每周和换工作区前下载 .shiji 备份，检查下载成功。同步会传播删除，备份需要单独保存。用原口令合并时相同内容会跳过，旧版本可能重新出现。网页恢复上限 100 MiB。若原网站失效，电脑浏览器可直接打开 reader.html，断网读取备份。请与备份一起保存该阅读器。忘记解密口令无法恢复。

## 边界

此工具不接管手机，不自动抓取 App 历史、附件、分享链接或隐藏的内置记忆。仅处理主动提交的文字。网页可公开访问，档案接口受连接码保护。请在首次配对前保密连接码，拿到它的人可以抢先初始化。出现未预期的解锁提示请先检查服务。该码属于持有者凭据，可能被用于读取密文、写入或破坏数据。解密口令另行设置。建议只在受信任设备和原域名使用。用完点「锁定」。

浏览器 Web Crypto 使用 PBKDF2-HMAC-SHA256（600000 次，随机 16 字节盐）派生 AES-256-GCM 密钥，每次写入使用随机 12 字节 IV，记录 ID 和版本作为附加认证数据。本机 IndexedDB 保存密文和加密后的连接码。服务端能看到连接码请求、密文长度、版本、设备网络信息和访问时间，不会收到正常客户端的解密口令或聊天原文。需信任部署的网页代码、设备和托管账号安全。清除本地数据不会删除云端，删除同步的是密文墓碑，历史备份和 Cloudflare 恢复窗口可能保留旧版本。备份逐条验证，未验证整份记录集合是否完整。大档案解锁和搜索需要更多内存，请定期归档。

## 源码及迁移

- Node.js 24，运行 node build.mjs 生成 bundle.mjs（包含网页与 Worker），node recovery.mjs 生成独立 reader.html。修改前端时递增 web/sw.js 中 CACHE 名，关闭所有旧页面再打开。无运行时 npm 依赖。
- 测试环境需 Playwright、WebKit 和 Chromium。安装后运行 node tests/mobile.cjs，必要时指定 CHROMIUM 环境变量。测试仅操作本机内存 SQLite。生产服务用 Cloudflare 的 crypto.subtle.timingSafeEqual，测试替换为 Node 等价接口。
- 迁移时先同步全部设备并下载、验证备份。用 Cloudflare 控制台新建专用 D1，在控制台执行 schema.sql。新建独立模块 Worker，绑定 D1 变量 DB，密钥变量 ACCESS_HASH 保存连接码的 SHA-256 小写十六进制摘要（无换行）。启用 workers.dev，兼容日期使用当前日期。将 bundle.mjs 的全部内容作为 Worker 模块。仅用未占用的新名字，避免覆盖已有站点。
- 新环境可用以下命令在自己电脑的私密目录生成连接码和摘要。把打印的摘要作为 ACCESS_HASH，原码仅留在密码管理器。新库按首次配对流程设置，可用「从备份合并记录」恢复。不要给已有非空库换盐或删 header。若只轮换连接码，先备份并同步，更新 ACCESS_HASH 后用新的浏览器环境配对，核对记录后再移除旧缓存。

```sh
node -e "const c=require('node:crypto'),s=c.randomBytes(24).toString('hex');require('node:fs').writeFileSync('device-code.txt',s,{mode:0o600,flag:'wx'});console.log(c.createHash('sha256').update(s).digest('hex'))"
```

## AI 单向投递

部署升级时在原 D1 执行 inbox.sql，另生成一个与设备码无关的 48 位随机十六进制投递码，按设备码同样的算法设置独立的 SEND_HASH 密钥。原 ACCESS_HASH 保持不变。首次解锁同步将生成收件密钥，私钥经档案密钥加密后保存。不要单独删除 delivery 表的 keys 行。更换服务时需要更新脚本地址、重新配对并在原站收完待投递项。

发送端需 Node 24。用 SHIJI_CODE_FILE 指向私有投递码文件，默认路径是项目工作目录上一级的 send-code.txt。SHIJI_URL 只可设置为自己部署的可信 HTTPS 来源。请勿将投递码放入对话、Git、截图或普通自定义指令。投递码可以获取公钥并投递，不能读取、修改已有档案。遗失时轮换 SEND_HASH。所有持有该码的人都可以投递，收到的内容按不可信参考资料处理。

```sh
node --use-env-proxy send.mjs --check
node --use-env-proxy send.mjs "本次讨论" < permitted-note.txt
```

成功回执仅代表进入加密收件队列。手机每次同步最多接收 10 条，写入档案后清除待投递项。正文单次不超过 440 KB，最多 200 个排队项。未同步的条目不在备份中。无权读取聊天的后台进程无法自动保存对话。要在其他会话中投递，需要相应工具、授权和投递凭据。

## V3 限时读取
手机解锁后点「带到新对话」，选择记录，检查预览，点「授权 AI 读取所选内容」。只授权标题、分类和正文的静态副本。整个服务同一时间只有一份授权。15 分钟后接口拒绝下载，下一次查询时清理过期密文。可从「同步与备份」提前撤销。已下载或写入聊天的内容不受撤销影响。授权给持有配对私钥及读取凭据的客户端，并非绑定到一个 ChatGPT 聊天窗口。关键词在客户端解密全部已选记录后匹配，不会进一步缩小下载权限。

现有部署已配对本任务的客户端，私钥不在源码包内。若迁移客户端且原密钥不可用，先撤销旧授权，再在新客户端的私有目录通过 node init-reader.mjs ../reader-private.json ../reader-public.json 生成新密钥。执行 grants.sql，将公开文件中的 hash 配成 Worker 密钥 READ_HASH，将 pub 对象序列化为 JSON 文本配成 READER_PUBLIC。新站点需要对应调整 read.mjs 的地址和校验。保留原设备和投递绑定。切勿将私钥贴进对话或提交到 Git。

从项目目录运行 node --use-env-proxy read.mjs --check 检查授权。用 node --use-env-proxy read.mjs 关键词 读取匹配的历史资料。SHIJI_READER 可指定私钥文件位置。新的对话需要能使用配对客户端，网页自身不会访问 ChatGPT 历史。

## V4 手机配对

升级时在原 D1 执行 pair.sql。已解锁的手机进入「同步与备份」，点击「显示 6 位连接码」。新机在 5 分钟内输入显示的数字，再用原口令解密。连接码一次有效，最多尝试 5 次，生成新码后旧码失效。隐藏按钮只遮挡显示。保管好原始长码，用于全部设备丢失时恢复。输入框旁可切换明文显示。

## V5 固定连接码
在登录页直接输入固定 6 位数字，继续使用原口令。临时码仍可用。所有 6 位码共用每 15 分钟窗口 10 次尝试额度。长码仍可用于恢复。首次部署本功能时执行 login.sql，确认已有设备同步过收件密钥。setup-login.mjs 仅用于此实例，使用注册的公钥加密设备凭据，将固定数字和部署变量分开保存。LOGIN_BOX 和 LOGIN_HASH 作为 Worker 密钥部署。不要公开这些文件。更换收件密钥时需重新配置固定码。

## V6 MCP
使用见「连接新AI.md」。迁移既有实例需在原 D1 执行 mcp.sql，沿用原有绑定。node build.mjs 打包 mcp.js 和 worker.mjs。不要把设备、投递、读取或登录密钥提交到 Git。测试 tests/mcp.cjs 需要 @modelcontextprotocol/sdk 1.32.3、Playwright 和 Chromium。覆盖授权码与 PKCE、会话权限、工具调用、撤销和版本同步。MCP 客户端使用 90 天不可刷新的令牌。过期连接在下次创建时清理。OAuth 仅接受 ChatGPT 标准回调和公开客户端。自定义域名迁移须同步修改用户文档并重新配置客户端。

## V7 记忆迁移中心
参阅[手机迁移指南](记忆迁移指南.md)。V7 不更改数据库或密钥。前端本地解析，离线组件 web/zip-core.js 为 @zip.js/zip.js 2.31.1 的 dist/zip-core.min.js，文件头附带 BSD-3-Clause 许可。构建不依赖在线 CDN。使用 node build.mjs 和 node recovery.mjs 生成 Worker 与独立离线阅读器。迁移测试使用 Node 24、Python 3、Playwright 的 WebKit 和 Chromium，运行 node tests/migration.cjs。另运行 node tests/mobile.cjs 与 node tests/mcp.cjs 验证兼容性。测试使用合成数据，未接入个人历史档案。

## V8 逐条消息迁移

[Dot 原文接入说明](Dot原文同步.md)。提供结构化投递、指定目录增量投递和独立的明文对话导出，保留已有笔记和加密备份。升级所有接收设备到 V8 后再发送原文，旧客户端没有逐条元数据支持。迁移导出沿用 64 MiB 单个 JSON、128 MiB 总文件限制。仅适用于授权的上游能提供真实消息的场景，不会授予任何读取 ChatGPT 账号历史的权限。运行 node tests/transcript.cjs 验证原文、顺序、断档、重放和文件监听。使用模拟数据，不代表第三方导入兼容性。

## V9.0 原档保管与选择导出

在「记忆迁移中心 → 导入记忆 → 保存完整原档」选择 ChatGPT ZIP 或 JSON。请在预览中主动勾选整份档案。文件上限 24 MiB，读取的对话 JSON 展开后合计最多 64 MiB。原档会保留全部个人资料、附件和不记忆对话，仅保存自己有权携带的文件。按已有同步开关加密同步，整包以 512 KiB 分块保存，避免超过单行限制。大文件会占用较多手机内存和存储，保留独立备份。

在「导出档案」里下载原文件前会核对分块和 SHA-256。选取对话导出的 JSON 保留所选记录的完整 mapping 和所有分支，排除 is_do_not_remember 为真的会话，不含附件二进制。原档与文字笔记分开管理，普通笔记、AI 分享及记忆摘要不读取原档。旧版文字笔记无法还原缺失的原始字段。跨设备使用前请更新所有设备。

Dot 的对话 ZIP 含导出清单、离线页面及原始投递字段。转换视图优先使用源消息 ID，缺少父 ID 时用顺序构造阅读路径并标记 derived_parent。不能保证第三方接受生成的包。导出只覆盖已实际收到的消息。

运行 node build.mjs 和 node recovery.mjs 后，用 node tests/original.cjs 检查分片、多分支、排除标记、原档字节一致性和加密恢复。可附加本地测试 ZIP 绝对路径，测试只访问本机模拟服务。

## V9.1 生成 Gemini 导入 ZIP

进入「记忆迁移中心 → 导出档案 → 生成 Gemini 导入 ZIP」。先用虚构测试包试导入，确认 Gemini 中出现「拾记迁移测试」和两条消息。支持从本机、拾记通用明文 ZIP 和 Dot 对话 ZIP 选取记录。若有新投递，先在首页完成同步。

生成的明文包根目录仅有 conversations.json。ChatGPT 格式使用 mapping，Claude 格式使用 chat_messages。导出使用转换编号，消息按照收到的顺序排列，缺失父关系时按顺序衔接。Claude 格式需要时间。笔记以单条有标注的用户消息保存，不还原未知原文。仅用于迁移文字，不含附件文件、账户配置或上传凭据。导入 Google 前请核实权限。Google 未公开转换包验收规则，需在目标账户验证。参见 [Gemini 帮助](https://support.google.com/gemini/answer/16868299?hl=zh-Hans)。

使用合成数据运行 node tests/transcript.cjs。指定 SAMPLE_DIR 目录可重建两个公开测试包，发布前核对只有示例文字。

## V9.2 按目标平台生成 ZIP

进入「记忆迁移中心 → 导出档案 → 生成 AI 导入 ZIP」。先选目标并下载虚构样包验证，再用本机记录、拾记明文 ZIP、ChatGPT 或 Claude 的对话 ZIP / JSON 选择内容。外部对话只转换当前分支的可见文字，略过标记为不记忆的会话。保留原始附件和其他分支请另存完整原档。转换包均为明文，不要放入公开或团队共享空间。

| 平台 | 使用方法 |
| --- | --- |
| [Gemini](https://support.google.com/gemini/answer/16868299) | 在导入对话入口试用 ChatGPT 或 Claude 结构。第三方包能否被接收需在账户内验证。 |
| [ChatGPT](https://help.openai.com/en/articles/9106926) | 解压取 conversations.json 或直接下载 JSON，上传到新对话供参考。 |
| [ChatGPT Business](https://help.openai.com/en/articles/20001066-skills-in-chatgpt) | 有权限时可试用 Skills 上传。官方未列明 ZIP 文件布局，提供带目录的技能格式供测试。 |
| [Claude](https://support.claude.com/en/articles/12512198-how-to-create-custom-skills) | 上传包含 shiji-context/SKILL.md 和参考文件的自定义技能。若要[导入记忆](https://support.claude.com/en/articles/12123587-import-and-export-your-memory-from-claude)，请核对后复制文本。 |
| [Perplexity Computer](https://www.perplexity.ai/help-center/en/articles/13914413-how-to-use-computer-skills) | 在 Plugins 上传根目录含 SKILL.md 的技能 ZIP。 |
| 其他平台 | 解压通用文字包，按需上传或复制独立的 TXT 文件。 |

技能包将固定的查询说明与 references/history.json 分开，不生成可执行代码。可用「请查阅拾记，列出上次讨论的项目和待办」调用。技能作为按需参考，不恢复聊天列表或账户权限。网站不代为上传到目标服务。

## V9.4 Gemini 转换试验

旧的单文件测试包有用户反馈导入失败。新包采用 DEFLATE 和预写文件大小及 CRC 的 ZIP 文件头。ChatGPT 结构按样本包含清单、消息父链和独立阅读页。附件、账号、设置索引留空，不复制原始个人资料。Claude 结构另附空用户和项目列表。未获得 Gemini 端的接收确认。Google 没有承诺识别转换包。先用无隐私的测试包，避免耗尽每日上传次数。若来源全是笔记，可改用「复制记忆文字」到 Gemini 的记忆文本框。
