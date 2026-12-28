# 你在这里

一个单文件定位页。打开后立即查询 IP 数据库，显示城市、国家与坐标，全程不弹任何权限窗。微信内置浏览器会直接借用微信 App 的定位，拿到米级坐标且不弹网页权限窗；其他浏览器只有此前已授权时才静默升级到 GPS，否则由「使用 GPS 精确定位」按钮触发。无构建、无框架，唯一外部脚本是 Telegram 官方的 `telegram-web-app.js`（只在 Mini App 里起作用），`file://` 也能打开。

主要功能：

- 并行查询六个来源：本站边缘节点 `/api/geo`、Cloudflare `speed.cloudflare.com/meta`、ipwho.is、geojs.io、ipinfo.io、freeipapi.com。6 秒超时，失败自动跳过。
- 双栈网络下 IPv4 和 IPv6 的归属地可能被不同数据库判到不同城市。Cloudflare 返回的 `clientIp` 会作为本次访客的基准 IP，再拿它向 ipinfo 查一次，替换掉 `/json` 按浏览器出口族返回的那条，避免把同一台设备的 IPv4 和 IPv6 当成两条独立证据。
- 主结果取互相最接近的一组来源，剔除 100 km 外的离群值，不平均坐标。每个成功来源的城市、坐标与距主结果的距离都列在表里；偏差超过 100 km 的会标「偏差大」。
- 微信内置浏览器（UA 含 `MicroMessenger`）优先调用 `WeixinJSBridge.invoke('geoLocation')`，等价于 `wx.getLocation`，但不需要公众号 AppID、签名或 JS 安全域名。它走微信 App 的位置权限，不弹浏览器权限窗，通常也没有网页权限窗；实测返回的 `accuracy` 直接进页面。失败后才退回浏览器 GPS。
- 在 Telegram Mini App 里运行时，优先用 `Telegram.WebApp.LocationManager`。已授权就直接取坐标，未授权保持 IP 结果，点按钮才弹 Telegram 原生授权。普通 Telegram 链接走浏览器 GPS。
- 非微信浏览器首次访问不请求定位权限。已授权时通过 Permissions API 静默升级到米级坐标，未授权时保留按钮。
- 深色地图由 OpenStreetMap 瓦片加 CSS 深色滤镜构成。IP 结果固定在城市级视图，GPS 成功后缩到街区级并重新居中，误差圈只在 GPS 模式下显示。下方有 Google Maps 与高德地图链接。
- 展示邮编（数据源提供时）、IP、运营商 / ASN、时区与当地时间，时区时钟每秒更新。
- 移动端优先，320 px 宽无横向滚动。支持键盘焦点与 `prefers-reduced-motion`。
- 网址加 `?gps=0` 可关闭所有自动定位（包括微信），手动按钮仍可用；`?gps=auto` 在非微信浏览器首次访问就请求一次定位权限，适合把「拿到访客精确位置」放在首位的页面。

## 部署

线上地址：<https://heiheikiolo-sudo.github.io/whereami/>

### 1. GitHub Pages

把 `index.html` 推到仓库根目录，在仓库 Settings → Pages 选择分支根目录。GitHub 提供 HTTPS，浏览器 GPS 可用。纯静态部署没有 `/api/geo`，该行会显示「无数据」，其余四个来源正常工作。

### 2. Cloudflare Pages + Worker

要让「本站边缘节点」返回 `request.cf` 里的真实出口位置，需要 `worker.js`。

最省事的是把整个目录作为 Workers 静态资源部署。新建 `wrangler.jsonc`：

```jsonc
{
  "name": "location",
  "main": "worker.js",
  "compatibility_date": "2026-12-28",
  "assets": { "directory": ".", "binding": "ASSETS" }
}
```

然后运行 `npx wrangler deploy`。Worker 用 `ASSETS` 提供静态文件，并处理 `GET /api/geo`。

如果使用 Cloudflare Pages：把静态目录部署到 Pages 项目，再将 `worker.js` 复制为发布目录中的 `_worker.js`（Pages Functions 高级模式），然后 `npx wrangler pages deploy .`。`env.ASSETS` 指向项目静态资源，`/api/geo` 同样可用。

`GET /api/geo` 只使用 `request.cf` 与 `CF-Connecting-IP`，返回：

```json
{
  "source": "cloudflare",
  "ip": "203.0.113.7",
  "city": "Kuantan",
  "region": "Pahang",
  "country": "MY",
  "country_code": "MY",
  "latitude": 3.8077,
  "longitude": 103.3263,
  "timezone": "Asia/Kuala_Lumpur",
  "postal_code": "25200",
  "asn": 9534,
  "isp": "Maxis Broadband Sdn Bhd"
}
```

缺失字段会省略，响应头为 `Cache-Control: no-store`。

### 3. 本地服务器

```sh
cd /Users/drher/定位
python3 -m http.server 8765
```

打开 `http://127.0.0.1:8765/`。localhost 属于安全上下文，GPS 可用。直接双击 `index.html` 也能看 IP 定位，但 `/api/geo` 与部分浏览器的 GPS 会受限。

## 无授权精确位置，实践中真正有效的几条路

浏览器自己的 Geolocation API 受 W3C 规范约束：没有用户许可就不能返回坐标，任何「纯网页、全设备、零交互」的方案都绕不开这一条。所谓黑客做法，基本都是换一个已经拿到许可的载体。

1. **微信内置浏览器借 App 的定位。** `WeixinJSBridge` 由微信客户端注入页面，`invoke('geoLocation')` 就是 JSSDK 里 `wx.getLocation` 的底层调用，不需要 `wx.config` 和签名。它使用的是微信 App 自己持有的系统位置权限，因此不弹网页权限窗；用户以前在微信里用过定位，往往也看不到任何提示。返回 `latitude`、`longitude`、`accuracy`，精度通常 10–100 米。限制是只在微信内有效，微信 App 本身被系统禁止定位时会失败。
2. **Telegram Mini App 借客户端的定位。** Mini App 跑在 Telegram 自己的 `BotWebViewContainer` 里，客户端启用 WebView 定位并接管权限弹框，`LocationManager` 按机器人保存允许状态。第一次要允许一次，之后静默。普通链接在安卓 Telegram 的内置浏览器里可能连 WebView 定位都没开。
3. **用户此前授权过本站。** 用 `navigator.permissions.query({name:'geolocation'})` 查到 `granted` 就直接取坐标，不弹窗。这是回头客的无感路径。
4. **拒绝过一次后换域名再问。** 浏览器会记住某个源的拒绝结果，再调用也不弹。有实践者用泛解析域名，被拒后跳到另一个子域再请求一次，每个新子域仍会弹一次。适合必须拿到坐标、又能接受多域名成本的业务。
5. **付费 IP 库的区县 / 街道级数据。** IPIP 的高精度接口返回经纬度、覆盖半径（示例 50 米）和 AOI（住宅小区、商圈名称），艾文科技 IPPlus360 有街道级版本，中国地区为主。它们靠运营商段表、BGP、主动探测和历史位置聚类做到比免费库细，但对住宅宽带、企业专线才有意义，手机流量和机房 IP 仍然偏粗。需要 token，不是免费方案。
6. **服务端 Google Geolocation API。** 提交 WiFi 接入点或基站观测换坐标，精度可以很高。问题是从普通网页读不到 WiFi 列表，观测数据得由原生 App、系统或用户提供，纯网页拿不到这份输入。

结论：普通浏览器里，未授权时精度上限就是 IP 的城市级；微信内和 Telegram Mini App 里可以借客户端拿到米级；要街道级又不弹窗，只能买更细的 IP 库，而且它仍然是「这段 IP 登记在哪」，不是「这个人在哪」。

### 通过 Telegram 发链接

普通链接在 Telegram 里打开的是内置浏览器，和微信不是一套东西。Telegram 安卓的 `ArticleViewer` 网页容器没有启用 WebView 定位，也没有实现 `onGeolocationPermissionsShowPrompt`，所以点「使用 GPS 精确定位」可能连授权窗都不出现。iOS 版 UA 和 Safari 完全一样，网页也判断不出来源。

真正稳的是把页面当 **Telegram Mini App** 跑。Mini App 用另一个容器 `BotWebViewContainer`，里面调了 `settings.setGeolocationEnabled(true)`，并实现了 `onGeolocationPermissionsShowPrompt`，会弹 Telegram 原生授权框，按机器人记下允许状态。页面已经接入 `Telegram.WebApp.LocationManager`：授权过就静默取米级坐标，没授权就保持 IP 城市级，点按钮才请求一次。

把它变成 Mini App 只需一个机器人，不必改代码：

1. 在 Telegram 找 `@BotFather`，发 `/newbot`，起名、拿到 `t.me/<bot>`。
2. 发 `/newapp`，选这个机器人，标题填「你在这里」，Web App URL 填 `https://heiheikiolo-sudo.github.io/whereami/`，短名填 `loc`。
3. 以后发 `https://t.me/<bot>/loc` 给别人。第一次打开 Telegram 会问「允许 <bot> 访问你的位置吗」，允许后精确到米；之后每次打开直接取位置，不再问。

不想建机器人，就发普通链接并在末尾加 `?gps=auto`，首次打开会请求一次浏览器定位。安卓 Telegram 内置浏览器可能不弹窗也不返回坐标，此时让对方点右上角菜单转到 Chrome，或在 iOS 上打开。

## 精度与限制

- IP 定位是城市级估计，通常偏差几公里到几十公里，不是街道地址。VPN、代理、移动网络和运营商出口都会改变结果。
- 页面显示各来源各自的坐标，不把不同结果平均成一个假精确点。来源之间偏差超过 100 km 时会提示仅供参考。
- GPS 精度以米计，但需要用户授权，且只在 HTTPS 或 localhost 下可用。首次访问只看 IP，就是为了不弹权限窗；授权过的浏览器下次会自动升级。室内、地下和高楼间会明显变差。
- 地图瓦片来自 OpenStreetMap，坐标为 WGS-84。高德链接显式带 `coordinate=wgs84`，避免坐标系偏移。

## 可选访问日志

`index.html` 脚本顶部有：

```js
const LOG_URL = '';
```

填入一个 https webhook 地址后，页面会在拿到 IP 主结果和 GPS 主结果时各调用一次 `navigator.sendBeacon(LOG_URL, JSON.stringify(primary))`，每次访问最多两次。请求体是单个 JSON 对象，字段与页面里的 `Report` 一致，`kind` 区分 `ip` 与 `gps`。留空则完全不外发数据。

## 参考

设计时参考了这些公开项目与站点，代码为独立实现：

- MyIP by jason5ng32
- spignelon/netra
- behnambagheri/ipinfo
- chitanda-ip 系列站点
- whatismyip 类查询页面
- Grabify / IPLogger 类链接追踪页
- [WeixinJSBridge API 整理](https://divcss.yunyiwangluo.com/divcssbuju/jsrumen/gyJavaScript/8990.html) 与[微信 JS-SDK 文档](https://developers.weixin.qq.com/doc/service/guide/h5/jssdk.html)：`geoLocation` 与 `getLocation` 的对应关系
- [IPIP 高精度定位接口](https://www.ipip.net/document/api_ipgeo.html)、[埃文 IPPlus360 街道级 API](https://mall.ipplus360.com/pros/IPVFourGeoAPI)
- [W3C Geolocation API](https://www.w3.org/TR/geolocation/)：用户许可与精度定义
- [linux.do 关于拒绝后换域名再请求的讨论](https://linux.do/t/topic/2589179?page=2)
- [Cloudflare Speed `meta`](https://speed.cloudflare.com/meta)：返回访客 `clientIp`、城市与坐标，浏览器可直接跨域请求
- [Telegram Mini Apps 文档](https://core.telegram.org/bots/webapps)：`LocationManager`、`location_requested`
- Telegram 客户端源码：`BotWebViewContainer.java` 的 `onGeolocationPermissionsShowPrompt`，以及 `ArticleViewer.java` 未启用 WebView 定位
