# WorkLedger 桌面版（Windows）

这是 WorkLedger 的桌面版分支：用 Electron 打包成 **免安装便携 exe**，双击即用，不写注册表、不需要安装。

## 与 Web 版的区别

| | Web 版（上级目录） | 桌面版（本目录） |
| --- | --- | --- |
| 打开方式 | 双击 `启动.bat` / `index.html` | 双击 `WorkLedger-Portable-1.7.8.exe` |
| 数据保存 | 需连接并授权 `data` 目录 | 自动保存到 exe 同目录的 `data/data.json`，无需授权 |
| 浏览器 | 任意 Chrome / Edge | 内置内核，窗口独立 |
| 数据目录 | `WorkLedger/data` | exe 同目录 `data`（可在设置页查看并打开） |

两端共用 `../index.html`、`../css`、`../js`、`../vendor` 源文件；`prepack.js` 在构建时把它们复制到 `app/`。
`js/store.js` 启动时会探测 `/api/meta`：探测到桌面服务就用本地 API 读写，否则回退到原来的 Web 存储逻辑，因此 Web 版行为不变。

## 构建

```powershell
cd WorkLedger\desktop
npm install
npm run dist              # 生成 dist\WorkLedger-Portable-1.7.8.exe（免安装）
npm run dist:installer    # 可选：生成 NSIS 安装包
```

国内网络建议先设置镜像：

```powershell
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
$env:ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/"
```

## 目录

```
desktop/
├─ main.js        主进程：窗口、菜单、单实例
├─ server.js      本地 HTTP 服务 + 存储 API（仅 127.0.0.1）
├─ prepack.js     同步 Web 资源到 app/
├─ app/           构建时生成，不要手工修改
├─ build/         图标与图标生成脚本
├─ dist/          构建产物：便携 exe
└─ 方案.md        设计与取舍说明
```

## 数据

- 便携版数据保存在 **exe 所在目录的 `data/`** 下，拷贝整个文件夹即可连数据一起带走。
- 需求凭证图片按 `data/files/<项目名>/<需求名>/` 目录存放（来源凭证、完成凭证、交付凭证以文件名前缀区分）；旧版 `data/picture` 中的历史图片仍可正常显示。
- 个人笔记保存在 `data/data.json` 的 `noteFolders` 与 `notes` 中；正文中的截图以 WebP base64 内嵌，随 `data.json` 一起备份和迁移。
- 若 exe 放在不可写位置（如只读共享盘），自动回退到 `%APPDATA%\WorkLedger\data`。
- 菜单「文件 → 打开数据文件夹」可直接定位。
- 从 Web 版迁移：把 Web 版 `WorkLedger\data` 整个文件夹复制到便携 exe 旁的 `data` 目录（覆盖）后重启应用。
- 卸载/删除：直接删掉 exe 与 `data` 文件夹即可，不写注册表、不留后台服务。

## 说明

- 未做代码签名，首次运行可能触发 SmartScreen 提示，选择「更多信息 → 仍要运行」即可。
- 应用只监听 `127.0.0.1`，数据默认全部留在本机；只有主动配置百度网盘备份时才访问外网。
- 1.7.3 起使用统一 AppUserModelID：`com.workledger.desktop`。便携版运行时会自动把任务栏固定项的目标改回外层 exe；旧的失效固定项需要先取消固定，再重新固定当前版本。
- 1.7.8 「数据导出」新增第 4 类内容「工作周报」：按周一至周五自动汇总为部门例会周报表（一个项目一行，页面内直接编辑），导出 .xlsx 与部门模板版式一致；周报独立存 `data/weekly.json` 并随网盘备份同步，历史周报可查看与重新导出；导出时弹系统另存对话框自选目录。
- 1.7.7 个人笔记的目录/笔记「更多」改为贴合按钮的浮层菜单；新增置顶、上移、下移排序（目录与笔记各自在同级内排序）。
- 1.7.6 增加同步补偿：打开应用时若距上次同步超过设定频率，会立即同步一次；关闭时检测到数据变化会提示是否同步，同步期间显示不可关闭的等待提示。




