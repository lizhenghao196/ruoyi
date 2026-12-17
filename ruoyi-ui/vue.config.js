'use strict'
const path = require('path')

function resolve(dir) {
  return path.join(__dirname, dir)
}

const CompressionPlugin = require('compression-webpack-plugin')
const MonacoWebpackPlugin = require('monaco-editor-webpack-plugin')

const name = process.env.VUE_APP_TITLE || '若依管理系统' // 网页标题

const baseUrl = 'http://localhost:8080' // 后端接口

const port = process.env.port || process.env.npm_config_port || 80 // 端口

/**
 * 让 mock 开关文件每次编译都读到最新内容 + 强制重建。
 *
 * 覆盖两类文件：
 *   ① `api/tool/_mockFlag*.js` —— 老写法（一行常量，单独一个文件）
 *   ② `INLINE_FLAG_FILES` 里的接口 js —— 新写法：`let USE_MOCK = ...` 直接写在
 *      接口文件顶部（如 vacationReport.js）。这类文件同样会遇到下面的读缓存问题，
 *      改 true/false 只差 1 个字节，必须一起钉住。
 *
 * 背景（2026-12-02 实测，webpack 4.47）：
 *   这几个文件是「一行常量」——把 USE_MOCK 从 true 改成 false 只差 1 个字节。
 *   现象：改完文件，编译确实跑了，但产物和 sourcemap 里还是上一次的值，
 *        而且之后改别的文件也带不出来，只能重启 dev server。
 *   实测定位到两层缓存：
 *     ① `CachedInputFileSystem`（webpack 给每个 compiler 挂的文件读取缓存，
 *        默认 60s）——模块重建了，但读到的是缓存里的旧源码；
 *     ② 模块级增量缓存（needRebuild 判定"没变"就复用旧产物）。
 *   所以这里两手都做：watchRun 时清掉这几个文件的读缓存 + 把它们钉成必须重建。
 *
 * 只影响这几个开关文件，其余模块照旧走增量缓存（全量重建要 16s，增量 2~3s）。
 */

/**
 * 把 USE_MOCK 写在接口文件内部的那些文件（新增一个就加一行，用绝对路径）。
 * 路径分隔符由 path.join 统一，Windows 下是 `\`，与 module.resource 一致。
 */
const INLINE_FLAG_FILES = new Set([
  path.join(__dirname, 'src/api/tool/vacationReport.js'),
  path.join(__dirname, 'src/api/tool/vacationApproval.js'),
  path.join(__dirname, 'src/api/tool/alarmAnalysis.js')
])

class ForceRebuildMockFlagPlugin {
  constructor() {
    this.flagFiles = new Set()
  }

  apply(compiler) {
    const isFlagFile = module => {
      if (!module || typeof module.resource !== 'string') return false
      if (/[\\/]_mockFlag[A-Za-z]*\.js$/.test(module.resource)) return true
      return INLINE_FLAG_FILES.has(module.resource)
    }

    // 每次（重新）编译前，先清掉开关文件的读取缓存，保证读到磁盘上的最新内容
    compiler.hooks.watchRun.tap('ForceRebuildMockFlagPlugin', () => {
      const fs = compiler.inputFileSystem
      if (fs && typeof fs.purge === 'function') {
        // 直接全清：只清单个文件时实测仍有命中旧内容的情况
        fs.purge()
      }
    })

    compiler.hooks.compilation.tap('ForceRebuildMockFlagPlugin', compilation => {
      /**
       * 关键：在 `addModule` **之前**把缓存里的旧模块实例也钉成「必须重建」。
       *
       * webpack 4 的复用逻辑在 Compilation.addModule 里：
       *   const cacheModule = this.cache[cacheName]
       *   rebuild = cacheModule.needRebuild(fileTimestamps, contextTimestamps)
       * 一旦它判定"没变"，就把**旧实例**塞回本次编译 —— 旧实例不会经过 buildModule
       * 钩子，所以只在这里补丁是补不上的（实测：模块确实重建了、源码也是新的，
       * 但产物还是旧值，因为真正被复用的是另一个旧实例）。
       */
      const originAddModule = compilation.addModule.bind(compilation)
      compilation.addModule = function (module, cacheGroup) {
        if (isFlagFile(module)) {
          const cacheName = (cacheGroup || 'm') + module.identifier()
          const cached = compilation.cache && compilation.cache[cacheName]
          if (cached) {
            cached.buildTimestamp = 0
            cached.needRebuild = () => true
          }
          module.buildTimestamp = 0
          module.needRebuild = () => true
        }
        return originAddModule(module, cacheGroup)
      }

      compilation.hooks.buildModule.tap('ForceRebuildMockFlagPlugin', module => {
        if (isFlagFile(module)) {
          this.flagFiles.add(module.resource)
          module.buildTimestamp = 0
          module.needRebuild = () => true
        }
      })

      // —— 诊断：打印产物里实际生效的开关值（排查"改了不生效"先看这行）——
      compilation.hooks.afterSeal.tap('ForceRebuildMockFlagPlugin', () => {
        const names = Object.keys(compilation.assets).filter(n => /static\/js\/2\.js$/.test(n))
        const asset = compilation.assets[names[0]]
        if (!asset) return
        const src = asset.source().toString()
        const bool = list => list.map(s => (s.indexOf('true') > -1 ? 'true' : 'false'))
        // ① 老写法：export let USE_MOCK = ...（单独 _mockFlag*.js）
        const exported = bool(src.match(/var USE_MOCK = exports\.USE_MOCK = (?:true|false)/g) || [])
        // ② 新写法：let USE_MOCK = ... 直接写在接口 js 里（不导出）
        const inline = bool(src.match(/var USE_MOCK = (?:true|false);/g) || [])
        console.log(
          '[diag] _mockFlag* =', exported.join(',') || '无',
          '| 内联 USE_MOCK =', inline.join(',') || '无'
        )
      })
    })
  }
}

// vue.config.js 配置说明
//官方vue.config.js 参考文档 https://cli.vuejs.org/zh/config/#css-loaderoptions
// 这里只列一部分，具体配置参考文档
module.exports = {
  // 部署生产环境和开发环境下的URL。
  // 默认情况下，Vue CLI 会假设你的应用是被部署在一个域名的根路径上
  // 例如 https://www.ruoyi.vip/。如果应用被部署在一个子路径上，你就需要用这个选项指定这个子路径。例如，如果你的应用被部署在 https://www.ruoyi.vip/admin/，则设置 baseUrl 为 /admin/。
  publicPath: process.env.NODE_ENV === "production" ? "/" : "/",
  // 在npm run build 或 yarn build 时 ，生成文件的目录名称（要和baseUrl的生产环境路径一致）（默认dist）
  outputDir: 'dist',
  // 用于放置生成的静态资源 (js、css、img、fonts) 的；（项目打包之后，静态资源会放在这个文件夹下）
  assetsDir: 'static',
  // 如果你不需要生产环境的 source map，可以将其设置为 false 以加速生产环境构建。
  productionSourceMap: false,
  transpileDependencies: ['quill', '@antv/g6', '@antv/g6-core', '@antv/g6-pc'],
  // webpack-dev-server 相关配置
  devServer: {
    host: '0.0.0.0',
    port: port,
    open: true,
    proxy: {
      // detail: https://cli.vuejs.org/config/#devserver-proxy
      [process.env.VUE_APP_BASE_API]: {
        target: baseUrl,
        changeOrigin: true,
        pathRewrite: {
          ['^' + process.env.VUE_APP_BASE_API]: ''
        }
      },
      // springdoc proxy
      '^/v3/api-docs/(.*)': {
        target: baseUrl,
        changeOrigin: true
      },
      /**
       * 告警分析主查询接口（2026-12-08 新增）。
       *
       * 前端请求的地址是 `/monthly-report-api/osenv/cap/event/analyze` —— **不带 /dev-api 前缀**
       * （网关按这个前缀路由，多套一层会 404）。所以必须单独代理，否则请求落到 dev-server
       * 自己身上，返回的是 index.html（看着「没数据」但控制台没报错，极难排查）。
       *
       * pathRewrite 不写：原样把 `/monthly-report-api/...` 转给后端。
       * 线上由 nginx / 网关转发，与本规则无关。
       */
      '^/monthly-report-api': {
        target: baseUrl,
        changeOrigin: true
      }
    },
    disableHostCheck: true,
    /**
     * ⚠️ 必须用轮询，别删（2026-12-02 实测）：
     *
     * 本项目是 webpack 4.47 + watchpack 1.7.5，在 Windows 上用的是系统文件事件
     * （fs.watch / ReadDirectoryChangesW）。这个 watcher **跑久了会静默丢事件**：
     *   - 现象：改了文件（比如 api/tool/_mockFlag*.js 的 USE_MOCK），日志里连一次
     *     编译都没有，页面永远拿旧 bundle，只能重启 `npm run dev`；
     *   - 症状极具误导：源码明明是 false，下发的 bundle 里还是 true。
     *
     * 改成 poll 后不再依赖系统事件，而是定时 stat 文件（webpack-dev-server 会据此
     * 打开 usePolling），改完 1~2 秒必定触发重编 + 浏览器自动刷新。
     * 412 个源文件、800ms 一次，CPU 开销可以忽略。
     */
    watchOptions: {
      poll: 800,
      aggregateTimeout: 300,
      ignored: /node_modules/
    }
  },
  css: {
    loaderOptions: {
      sass: {
        sassOptions: { outputStyle: "expanded" }
      }
    }
  },
  configureWebpack: {
    name: name,
    resolve: {
      alias: {
        '@': resolve('src')
      }
    },
    plugins: [
      // dev 下让 mock 开关文件每次都重建（见文件顶部 ForceRebuildMockFlagPlugin 说明）
      new ForceRebuildMockFlagPlugin(),
      // http://doc.ruoyi.vip/ruoyi-vue/other/faq.html#使用gzip解压缩静态文件
      new CompressionPlugin({
        cache: false,                                  // 不启用文件缓存
        test: /\.(js|css|html|jpe?g|png|gif|svg)?$/i,  // 压缩文件格式
        filename: '[path][base].gz[query]',            // 压缩后的文件名
        algorithm: 'gzip',                             // 使用gzip压缩
        minRatio: 0.8,                                 // 压缩比例，小于 80% 的文件不会被压缩
        deleteOriginalAssets: false                    // 压缩后删除原文件
      }),
      new MonacoWebpackPlugin({
        languages: ['json']
      })
    ],
  },
  chainWebpack(config) {
    config.plugins.delete('preload') // TODO: need test
    config.plugins.delete('prefetch') // TODO: need test

    // set svg-sprite-loader
    config.module
      .rule('svg')
      .exclude.add(resolve('src/assets/icons'))
      .end()
    config.module
      .rule('icons')
      .test(/\.svg$/)
      .include.add(resolve('src/assets/icons'))
      .end()
      .use('svg-sprite-loader')
      .loader('svg-sprite-loader')
      .options({
        symbolId: 'icon-[name]'
      })
      .end()

    config.when(process.env.NODE_ENV !== 'development', config => {
          config
            .plugin('ScriptExtHtmlWebpackPlugin')
            .after('html')
            .use('script-ext-html-webpack-plugin', [{
            // `runtime` must same as runtimeChunk name. default is `runtime`
              inline: /runtime\..*\.js$/
            }])
            .end()

          config.optimization.splitChunks({
            chunks: 'all',
            cacheGroups: {
              libs: {
                name: 'chunk-libs',
                test: /[\\/]node_modules[\\/]/,
                priority: 10,
                chunks: 'initial' // only package third parties that are initially dependent
              },
              elementUI: {
                name: 'chunk-elementUI', // split elementUI into a single package
                test: /[\\/]node_modules[\\/]_?element-ui(.*)/, // in order to adapt to cnpm
                priority: 20 // the weight needs to be larger than libs and app or it will be packaged into libs or app
              },
              commons: {
                name: 'chunk-commons',
                test: resolve('src/components'), // can customize your rules
                minChunks: 3, //  minimum common number
                priority: 5,
                reuseExistingChunk: true
              }
            }
          })
          config.optimization.runtimeChunk('single')
    })
  }
}
