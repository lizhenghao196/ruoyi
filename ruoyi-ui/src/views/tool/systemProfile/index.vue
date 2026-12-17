<template>
  <!-- refreshing：集群关系右侧刷新图标触发时的整页 loading 遮罩。
       刻意不用「把内容区换成加载占位」那种写法 —— 那样刷新按钮自己也会被卸载，
       用户看到的是闪一下；遮罩式则内容还在、只是盖一层，刷新完原地换数据 -->
  <div
    class="profile-page"
    v-loading="refreshing"
    element-loading-text="正在刷新系统画像..."
    element-loading-background="rgba(245, 247, 250, 0.72)"
  >
    <!-- 空状态：居中的搜索入口（未查询前只显示这里） -->
    <div v-if="!searched" class="profile-empty">
      <i class="el-icon-monitor profile-empty__icon" />
      <h2 class="profile-empty__title">系统画像</h2>
      <p class="profile-empty__hint">请输入系统英文名称查询系统画像</p>
      <div class="profile-empty__search">
        <el-input
          :value="systemQuery"
          size="medium"
          clearable
          placeholder="请输入系统英文名称"
          prefix-icon="el-icon-search"
          class="profile-empty__input"
          @input="onSystemInput"
          @keyup.enter.native="searchSystem"
        />
        <el-button type="primary" size="medium" @click="searchSystem"
          >查询</el-button
        >
      </div>
    </div>

    <!-- 加载中 -->
    <div v-else-if="loading" class="profile-state">
      <i class="el-icon-loading profile-state__icon" />
      <p>正在加载系统画像...</p>
    </div>

    <!-- 查询无数据 -->
    <div v-else-if="!profileData" class="profile-state">
      <i class="el-icon-document profile-state__icon" />
      <p>暂无系统画像数据</p>
    </div>

    <template v-else>
      <!-- ============ 顶部信息栏（单行）：系统信息 | 机房 | 统计 | 简介 ============ -->
      <section class="profile-info">
        <!-- 系统名称：视觉权重最高，可点击切换系统（i 图标定位在名称左上方，不占布局空间） -->
        <button
          type="button"
          class="profile-info__switch"
          :title="'点击切换系统（当前：' + basic.系统名 + '）'"
          @click="openSystemSwitch"
        >
          <i class="el-icon-info profile-info__info-icon" />
          <span class="profile-info__name">{{ basic.系统名 }}</span>
          <span class="profile-info__level">{{ basic.系统重要性级别 }}</span>
        </button>

        <span class="profile-info__divider" />

        <!-- 机房/数据中心：优先完整展示 -->
        <div class="profile-info__rooms">
          <span class="profile-info__room">
            <i class="el-icon-location-outline" />
            <span class="profile-info__room-label">主</span>
            <span class="profile-info__room-value">{{ basic.主机房 }}</span>
          </span>
          <el-tag
            v-for="dc in basic.数据中心"
            :key="dc"
            size="mini"
            effect="plain"
            class="profile-info__dc"
            >{{ dc }}</el-tag
          >
        </div>

        <span class="profile-info__divider" />

        <!-- 行内紧凑统计 -->
        <div class="profile-stats-inline">
          <span
            v-for="s in stats"
            :key="s.key"
            class="profile-stat-inline"
            :class="'is-' + s.key"
          >
            <i :class="s.icon" />
            <span class="profile-stat-inline__value">{{ s.value }}</span>
            <span class="profile-stat-inline__label">{{ s.label }}</span>
          </span>
        </div>

        <span class="profile-info__divider" />

        <!-- 简介：放最后，最主要的可压缩区，单行省略，悬停显示全部 -->
        <p class="profile-info__desc" :title="basic.系统简介">
          <span class="profile-info__desc-label">简介</span>
          <span class="profile-info__desc-text">{{ basic.系统简介 }}</span>
        </p>
      </section>

      <!-- ============ 组件拓扑区域（约 90px）：左侧紧凑标签 + 右侧集群关系 ============ -->
      <section class="profile-topo">
        <div class="profile-topo__main">
          <header class="profile-topo__head">
            <span class="profile-topo__title">组件拓扑</span>
            <span class="profile-topo__hint"
              >点击组件类型，筛选左侧主机列表</span
            >
          </header>
          <div class="profile-topo__tags">
            <button
              v-for="c in componentList"
              :key="c.name"
              class="profile-topo__tag"
              :class="[
                'is-' + c.name,
                { 'is-active': c.name === activeComponent },
              ]"
              :title="
                c.clusterCount +
                ' 个集群 · ' +
                c.hostCount +
                (c.isStandard ? ' 台主机' : ' 条记录')
              "
              type="button"
              @click="selectComponent(c.name)"
            >
              <span class="profile-topo__tag-name">{{ c.name }}</span>
              <span class="profile-topo__tag-count">{{ c.hostCount }}</span>
            </button>
          </div>
        </div>

        <!-- 集群关系：选中组件的 key 在“集群关系”中存在时展示文字按钮，点击弹窗查看明细；否则显示空态
             （用 div 而非 aside：全局 index.scss 对 aside 有 margin/背景/内边距默认样式） -->
        <div class="profile-topo__relation">
          <!-- 标题行：左「集群关系」+ 右刷新图标。刷新 = 用当前系统英文名重新请求整页画像 -->
          <div class="profile-topo__relation-head">
            <span class="profile-topo__relation-title">集群关系</span>
            <el-tooltip
              content="刷新系统画像（重新请求当前系统数据）"
              placement="top"
              :open-delay="300"
            >
              <button
                type="button"
                class="profile-topo__relation-refresh"
                :disabled="loading || refreshing || !systemQuery"
                @click="refreshProfile"
              >
                <i
                  :class="
                    loading || refreshing
                      ? 'el-icon-loading'
                      : 'el-icon-refresh'
                  "
                />
              </button>
            </el-tooltip>
          </div>
          <template v-if="relationGroups">
            <button
              type="button"
              class="profile-topo__relation-btn"
              title="点击查看集群关系明细"
              @click="openRelationDialog"
            >
              <i class="el-icon-view" />
              点击查看集群关系
            </button>
          </template>
          <span v-else class="profile-topo__relation-empty">
            <i class="el-icon-warning-outline" /> 暂无集群关系
          </span>
        </div>
      </section>

      <!-- ============ 底部：左侧主机列表（45%） + 右侧链路关系图预留区（55%） ============ -->
      <div class="profile-bottom">
        <!-- 主机列表：按集群分组，表头固定，内容区内部滚动 -->
        <section ref="hostsCard" class="profile-hosts">
          <header class="profile-hosts__head">
            <span class="profile-hosts__title">主机列表</span>
            <span class="profile-hosts__count"
              >{{ filteredTotal }} / {{ activeHostTotal }} 台</span
            >
            <!-- 一键收起 / 一键展开：集群的展开状态同时决定右侧链路图里画哪些集群的
                 节点与连线（展开了才画），所以这个按钮也会连带改链路图 -->
            <el-tooltip
              :content="
                allClustersExpanded
                  ? '收起全部集群（右侧链路图也一起收）'
                  : '展开全部集群（右侧链路图也一起展开）'
              "
              placement="top"
              :open-delay="300"
            >
              <button
                type="button"
                class="profile-hosts__toggle"
                :disabled="!activeClusters.length"
                @click="toggleAllClusters"
              >
                <i
                  :class="
                    allClustersExpanded
                      ? 'el-icon-s-fold'
                      : 'el-icon-s-unfold'
                  "
                />
                {{ allClustersExpanded ? "一键收起" : "一键展开" }}
              </button>
            </el-tooltip>
            <el-input
              v-model="searchQuery"
              size="mini"
              clearable
              placeholder="搜索主机名 / IP"
              prefix-icon="el-icon-search"
              class="profile-hosts__search"
            />
          </header>

          <div ref="hostsPanel" class="profile-hosts__panel">
            <!-- 每个集群一个可展开收起的表格；**默认只展开第一个**（其余收起），
                 展开状态同时决定右侧链路图画哪些集群（收起一个集群，它的节点和连线也跟着从图上消失） -->
            <el-collapse
              v-if="filteredGroups.length"
              :value="openClusters"
              @change="onClusterToggle"
            >
              <el-collapse-item
                v-for="cluster in filteredGroups"
                :key="cluster.name"
                :name="cluster.name"
              >
                <template slot="title">
                  <!-- 折叠头三列：左（圆点 + 集群名）· 中（组件配套操作按钮）· 右（记录数）。
                       中间列独立成列，按钮永远在正中间，不随集群名长短漂移；
                       记录数放在最右、紧挨 Element 自带的展开箭头
                       （箭头是 header 的兄弟节点，自带 margin-left:auto，所以记录数要贴到列尾） -->
                  <span class="profile-cluster__head">
                    <span class="profile-cluster__lead">
                      <i class="profile-cluster__dot" />
                      <span class="profile-cluster__title">{{ cluster.name }}</span>
                    </span>
                    <!-- 三个按钮只在 NGINX / HAPROXY / 微服务 / JAVA微服务 下出现。
                         ⚠️ 容器和按钮都必须 stop 冒泡：header 自己绑了展开/收起，
                         不拦下来就会出现「点按钮，集群跟着折叠」 -->
                    <span
                      v-if="showConfigActions"
                      class="profile-cluster__actions"
                      @click.stop="blockBubble"
                    >
                      <button
                        type="button"
                        class="profile-cluster__act"
                        title="从源端下载资源配置至本地"
                        :disabled="isCfgLoading(cluster.name, 'download')"
                        @click.stop="onDownloadConfig(cluster)"
                      >
                        <i
                          :class="
                            cfgActionIcon(
                              cluster.name,
                              'download',
                              'el-icon-download'
                            )
                          "
                        />
                        <span>下载配置</span>
                      </button>
                      <button
                        type="button"
                        class="profile-cluster__act"
                        title="组件配套文件读取"
                        :disabled="isCfgLoading(cluster.name, 'readconfig')"
                        @click.stop="onReadConfig(cluster)"
                      >
                        <i
                          :class="
                            cfgActionIcon(
                              cluster.name,
                              'readconfig',
                              'el-icon-document'
                            )
                          "
                        />
                        <span>读取文件</span>
                      </button>
                      <button
                        type="button"
                        class="profile-cluster__act"
                        title="读取配置文件中的链路信息"
                        :disabled="isCfgLoading(cluster.name, 'readlink')"
                        @click.stop="onReadLink(cluster)"
                      >
                        <i
                          :class="
                            cfgActionIcon(
                              cluster.name,
                              'readlink',
                              'el-icon-share'
                            )
                          "
                        />
                        <span>读取链路</span>
                      </button>
                    </span>
                    <span class="profile-cluster__count">
                      {{ cluster.hostCount }}
                      {{ cluster.isStandard ? "台主机" : "条记录" }}
                    </span>
                  </span>
                </template>
                <!-- 动态列：列来自数据字段并集，字段增减/新增组件类型都无需改代码；
                     主机名/机房/类型/CPU/内存保留图标与标签样式，其余字段原样展示。
                     max-height：数据多（80+ 条）时表内滚动，表头固定。
                     ⚠️ 两层懒加载是必需的：el-collapse 的内容默认只是 v-show，收起时表格
                     照样建在 DOM 里 —— 生产上一个组件 310 个集群就是 310 个 el-table /
                     7 万节点，切组件时要全量销毁重建，好几秒才出画面。
                     ① isClusterOpen：只有展开的集群才建表格；
                     ② isClusterMounted：展开但还在屏外的先占位，滚到附近才真正建表
                     （否则「一键展开 310 个」会一次性建 310 个表格，又卡回去） -->
                <template v-if="isClusterOpen(cluster.name)">
                  <el-table
                    v-if="isClusterMounted(cluster.name)"
                    :data="cluster.hosts"
                    size="mini"
                    border
                    max-height="320"
                  >
                    <el-table-column
                      v-for="col in cluster.columns"
                      :key="col.prop"
                      :prop="col.prop"
                      :label="col.label"
                      :width="col.width"
                      :min-width="col.minWidth"
                      :render-header="renderColumnHeader"
                      show-overflow-tooltip
                    >
                      <template slot-scope="scope">
                        <span v-if="col.prop === 'hostname'" class="profile-host">
                          <i class="el-icon-monitor profile-host__icon" />
                          <span class="profile-host__name">{{
                            scope.row.hostname
                          }}</span>
                        </span>
                        <span v-else-if="col.prop === 'idc'" class="profile-idc">{{
                          scope.row.idc
                        }}</span>
                        <span
                          v-else-if="col.prop === 'mtype'"
                          class="profile-mtype"
                          :class="scope.row.mtype === 'P' ? 'is-p' : 'is-v'"
                          >{{ machineType(scope.row.mtype) }}</span
                        >
                        <span v-else-if="col.prop === 'cpu'"
                          >{{ scope.row.cpu }}C</span
                        >
                        <span v-else-if="col.prop === 'memory'"
                          >{{ scope.row.memory }}G</span
                        >
                        <span v-else>{{ scope.row[col.prop] }}</span>
                      </template>
                    </el-table-column>
                  </el-table>
                  <!-- 屏外占位：高度按行数估算（约 41px 表头 + 33px/行），
                       滚进视口 400px 内才换成真表格。占位高度贴近真实值，滚动条不会跳 -->
                  <div
                    v-else
                    class="profile-cluster__loading"
                    :data-cluster="cluster.name"
                    :style="placeholderStyle(cluster)"
                  >
                    <i class="el-icon-loading" />
                    <span>滚动到此加载主机明细</span>
                  </div>
                </template>
              </el-collapse-item>
            </el-collapse>
            <div v-else class="profile-hosts__empty">
              <i class="el-icon-search" />
              <p>未找到匹配的主机</p>
            </div>
          </div>
        </section>

        <!-- 链路关系图：瀑布拓扑（节点为原始节点名、链路为边，自上而下分层）。
             画的是「选中组件下的节点，以及它们下游的整条链」—— 以组件拓扑的集群 key
             和集群关系里的节点为根，沿链路一路展开下游（根→子→孙→……），
             所以 MYSQL 下能看到 MYSQL→CANAL→KAFKA→ES 这种多层链路；
             切换组件时整张图重算；该组件一条链路都匹配不上时走下面的「无链路」占位 -->
        <section class="profile-link">
          <header class="profile-link__head">
            <span class="profile-link__title">链路关系图</span>
            <!-- 当前链路图的归属组件：不写出来的话，用户不知道这张图为什么只有这么几条链路 -->
            <span v-if="activeComponent" class="profile-link__scope">
              {{ activeComponent }}
            </span>
            <span class="profile-link__count"
              >{{ linkEdgeCount }} 条链路 · {{ linkNodeCount }} 个节点</span
            >
            <!-- 右侧：节点名常显时不用提示「悬浮查看节点」；空间不够常显才给这句提示 -->
            <div class="profile-link__actions">
              <span v-if="links.length && !inlineNodeLabels" class="profile-link__tip"
                >悬浮查看节点</span
              >
              <!-- 视图被动过（拖过节点 / 缩放平移过）才出现，平时不占位 -->
              <el-tooltip
                v-if="links.length && topoDirty.inline"
                content="重置视图"
                placement="top"
                :open-delay="300"
              >
                <button
                  type="button"
                  class="profile-link__icon"
                  title="重置视图"
                  @click="resetTopoView('inline')"
                >
                  <i class="el-icon-refresh-left" />
                </button>
              </el-tooltip>
              <el-tooltip
                v-if="links.length"
                content="放大查看链路关系图"
                placement="top"
                :open-delay="300"
              >
                <button
                  type="button"
                  class="profile-link__icon"
                  title="放大查看链路关系图"
                  @click="openTopoDialog"
                >
                  <i class="el-icon-full-screen" />
                </button>
              </el-tooltip>
            </div>
          </header>
          <!-- 有链路数据才渲染拓扑图（默认不显示节点文字，悬浮显示）；
               拖拽节点 / 拖拽画布平移 / 滚轮缩放，动过之后头部出现「重置视图」；
               点击右上角全屏按钮在弹窗中放大查看（弹窗内文字常显） -->
          <div v-if="links.length" class="profile-link__chart">
            <div ref="linkChart" class="profile-link__canvas" />
            <div
              v-if="topoHover && topoHover.mode === 'inline'"
              ref="topoHoverCard"
              class="profile-hover"
              :class="{ 'is-pinned': topoHover.pinned }"
              :style="{ left: topoHover.left + 'px', top: topoHover.top + 'px' }"
            >
              <div class="profile-hover__head">
                <div class="profile-hover__title">{{ topoHover.title }}</div>
                <template v-if="topoHover.pinned">
                  <button
                    type="button"
                    class="profile-hover__act"
                    title="复制卡片内容"
                    @click.stop="copyTopoHover(topoHover)"
                  >
                    <i class="el-icon-document-copy" />
                  </button>
                  <button
                    type="button"
                    class="profile-hover__act"
                    title="取消固定（Esc）"
                    @click.stop="unpinTopoHover"
                  >
                    <i class="el-icon-close" />
                  </button>
                </template>
              </div>
              <div v-if="topoHover.meta.length" class="profile-hover__meta">
                <span v-for="(m, i) in topoHover.meta" :key="i">{{ m }}</span>
              </div>
              <!-- 集群节点：展示该集群下所有链路 snode（可滚动，点击固定后可选中复制） -->
              <div
                v-if="topoHover.members && topoHover.members.length"
                class="profile-hover__members"
              >
                <div class="profile-hover__members-title">
                  包含节点（{{ topoHover.members.length }}）
                </div>
                <ul class="profile-hover__members-list">
                  <li v-for="m in topoHover.members" :key="m">{{ m }}</li>
                </ul>
              </div>
              <!-- 链路描述：后端没给 desc 字段时整段不出现 -->
              <p v-if="topoHover.desc" class="profile-hover__desc">
                {{ topoHover.desc }}
              </p>
              <!-- 固定态/跟随态都留一行提示：高度不变，卡片位置不会跳 -->
              <div class="profile-hover__foot">
                {{
                  topoHover.pinned
                    ? "已固定 · 可选中复制，按 Esc 取消"
                    : "单击固定后可选中复制"
                }}
              </div>
            </div>
          </div>
          <!-- 没有可画的链路时走这里，两种原因文案分开：
               整份画像就没返回链路 / 返回了链路但没有一条起点属于当前组件 -->
          <div v-else class="profile-link__empty">
            <i class="el-icon-share" />
            <p>{{ linkEmptyTitle }}</p>
            <span>{{ linkEmptyHint }}</span>
          </div>
        </section>
      </div>
    </template>

    <!-- 系统切换弹窗：点击系统名称后出现，复用现有搜索/查询逻辑 -->
    <el-dialog
      title="切换系统"
      :visible.sync="switchDialogVisible"
      width="480px"
      append-to-body
      :close-on-click-modal="false"
    >
      <div class="profile-switch">
        <p class="profile-switch__hint">
          输入系统英文名称，查询后切换当前系统画像
        </p>
        <div class="profile-switch__row">
          <el-input
            :value="switchQuery"
            size="medium"
            clearable
            placeholder="请输入系统英文名称"
            prefix-icon="el-icon-search"
            @input="onSwitchInput"
            @keyup.enter.native="searchSystemFromDialog"
          />
          <el-button
            type="primary"
            size="medium"
            @click="searchSystemFromDialog"
            >查询</el-button
          >
        </div>
      </div>
    </el-dialog>

    <!-- 集群关系弹窗：点击“点击查看集群关系”后出现，表格展示集群名称/节点/描述；
         标题带组件名称，点击遮罩（mask）可直接关闭 -->
    <el-dialog
      :title="'集群关系 - ' + activeComponent"
      :visible.sync="relationDialogVisible"
      width="880px"
      append-to-body
      :close-on-click-modal="true"
    >
      <el-table :data="relationGroups" size="mini" border max-height="420">
        <el-table-column label="集群名称" width="140" show-overflow-tooltip>
          <template slot-scope="scope">{{ scope.row.clusterName }}</template>
        </el-table-column>
        <el-table-column label="集群节点" show-overflow-tooltip>
          <template slot-scope="scope">{{
            (scope.row.nodes || []).join("、")
          }}</template>
        </el-table-column>
        <el-table-column label="集群描述" width="240" show-overflow-tooltip>
          <template slot-scope="scope">
            <!-- desc 字段兼容：旧数据没有 desc 时显示 - -->
            <span :class="{ 'profile-relation-desc--empty': !scope.row.desc }">
              {{ scope.row.desc || "-" }}
            </span>
          </template>
        </el-table-column>
      </el-table>
    </el-dialog>

    <!-- 组件配套文件读取弹窗：data 是数组，一个文件一个 tab（标题取 filename）。
         内容分两种形态，按 content 自动判定：
           1. 普通文本（nginx.conf 这类）—— <pre> 原样输出，\n \t 一个字符都不重排
           2. JSON 字符串（形如 {"eureka.client.httpPing.enable": true, ...}）—— 先 parse 成
              对象再用 json-viewer 展示，默认展开 2 层（与「读取链路」弹窗口径一致）
         两种形态都有右上角一键复制：JSON 复制的是格式化后的 json，文本复制的是原文。
         底部固定一行 msg，跟 tab 切换无关 -->
    <el-dialog
      :title="'组件配套文件 - ' + cfgFileCluster"
      :visible.sync="cfgFileDialogVisible"
      width="860px"
      top="7vh"
      append-to-body
      custom-class="profile-cfg-dialog"
      :close-on-click-modal="false"
    >
      <div class="profile-cfg">
        <div class="profile-cfg__bar">
          <span class="profile-cfg__tip">
            <template v-if="cfgCurrentFile && cfgCurrentFile.json"
              >JSON 内容 · 默认展开 2 层 · 内容过长可在框内滚动</template
            >
            <template v-else
              >原始文本 · 按后端给的排版原样展示 · 内容过长可在框内滚动</template
            >
          </span>
          <el-button
            size="mini"
            type="primary"
            plain
            icon="el-icon-document-copy"
            :disabled="!cfgCurrentFile"
            @click="copyCfgFile"
            >复制内容</el-button
          >
        </div>
        <el-tabs v-model="cfgFileTab" class="profile-cfg__tabs">
          <el-tab-pane
            v-for="(file, i) in cfgFiles"
            :key="i"
            :name="String(i)"
            :label="file.filename || '文件' + (i + 1)"
          >
            <!-- JSON 型：已 parse 成对象（file.json），交给 json-viewer -->
            <div v-if="file.json" class="profile-cfg__json">
              <json-viewer
                :value="file.json"
                :expand-depth="2"
                :show-array-index="false"
                :boxed="false"
              />
            </div>
            <!-- 文本型：原样输出 -->
            <pre v-else class="profile-cfg__text">{{ cfgFileText(file) }}</pre>
          </el-tab-pane>
        </el-tabs>
        <div class="profile-cfg__msg">
          <span class="profile-cfg__msg-label">返回信息</span>
          <span class="profile-cfg__msg-text">{{ cfgFileMsg || "-" }}</span>
        </div>
      </div>
    </el-dialog>

    <!-- 链路信息弹窗：data 是 JSON，用 json-viewer 展示（默认展开 2 层）；
         内容过长时框内上下滚动，右上角一键复制整段 JSON -->
    <el-dialog
      :title="'链路信息 - ' + cfgLinkCluster"
      :visible.sync="cfgLinkDialogVisible"
      width="720px"
      top="7vh"
      append-to-body
      custom-class="profile-json-dialog"
      :close-on-click-modal="false"
    >
      <div class="profile-json">
        <div class="profile-json__bar">
          <span class="profile-json__tip"
            >默认展开 2 层 · 内容过长可在框内上下滚动</span
          >
          <el-button
            size="mini"
            type="primary"
            plain
            icon="el-icon-document-copy"
            @click="copyCfgLinkJson"
            >复制 JSON</el-button
          >
        </div>
        <div class="profile-json__box">
          <json-viewer
            :value="cfgLinkData"
            :expand-depth="2"
            :show-array-index="false"
            :boxed="false"
          />
        </div>
      </div>
    </el-dialog>

    <!-- 链路关系图放大弹窗：大画布展示瀑布拓扑，节点文字常显，
         滚轮缩放 / 拖拽平移 / 一键重置；关闭时销毁图表实例 -->
    <el-dialog
      title="链路关系图"
      :visible.sync="topoDialogVisible"
      width="86%"
      top="6vh"
      append-to-body
      custom-class="profile-topo-dialog"
      :close-on-click-modal="true"
      @opened="onTopoDialogOpened"
      @close="onTopoDialogClose"
    >
      <div class="profile-topo-dialog__body">
        <div class="profile-topo-dialog__bar">
          <span class="profile-topo-dialog__meta"
            >{{ activeComponent ? activeComponent + " · " : ""
            }}{{ linkEdgeCount }} 条链路 · {{ linkNodeCount }} 个节点 · 自上而下分层展示</span
          >
          <div class="profile-topo-dialog__actions">
            <!-- 聚焦配色图例：悬浮/点击节点时，入边=上游、出边=下游 -->
            <span class="profile-topo-dialog__legend">
              <i class="is-up" /><span>上游</span>
              <i class="is-down" /><span>下游</span>
            </span>
            <!-- 节点名默认不常显，放大到够读才出现；悬浮任意节点都能看全名 -->
            <span class="profile-topo-dialog__tip"
              >拖拽节点 · 拖拽平移 · 滚轮缩放 · 放大显示节点名</span
            >
            <el-button size="mini" round @click="resetTopoView('dialog')"
              >重置视图</el-button
            >
          </div>
        </div>
        <div class="profile-topo-dialog__chart">
          <div ref="topoDialogChart" class="profile-topo-dialog__canvas" />
          <div
            v-if="topoHover && topoHover.mode === 'dialog'"
            ref="topoHoverCard"
            class="profile-hover"
            :class="{ 'is-pinned': topoHover.pinned }"
            :style="{ left: topoHover.left + 'px', top: topoHover.top + 'px' }"
          >
            <div class="profile-hover__head">
              <div class="profile-hover__title">{{ topoHover.title }}</div>
              <template v-if="topoHover.pinned">
                <button
                  type="button"
                  class="profile-hover__act"
                  title="复制卡片内容"
                  @click.stop="copyTopoHover(topoHover)"
                >
                  <i class="el-icon-document-copy" />
                </button>
                <button
                  type="button"
                  class="profile-hover__act"
                  title="取消固定（Esc）"
                  @click.stop="unpinTopoHover"
                >
                  <i class="el-icon-close" />
                </button>
              </template>
            </div>
            <div v-if="topoHover.meta.length" class="profile-hover__meta">
              <span v-for="(m, i) in topoHover.meta" :key="i">{{ m }}</span>
            </div>
            <div
              v-if="topoHover.members && topoHover.members.length"
              class="profile-hover__members"
            >
              <div class="profile-hover__members-title">
                包含节点（{{ topoHover.members.length }}）
              </div>
              <ul class="profile-hover__members-list">
                <li v-for="m in topoHover.members" :key="m">{{ m }}</li>
              </ul>
            </div>
            <p v-if="topoHover.desc" class="profile-hover__desc">
              {{ topoHover.desc }}
            </p>
            <div class="profile-hover__foot">
              {{
                topoHover.pinned
                  ? "已固定 · 可选中复制，按 Esc 取消"
                  : "单击固定后可选中复制"
              }}
            </div>
          </div>
        </div>
      </div>
    </el-dialog>
  </div>
</template>

<script>
import G6 from "@antv/g6";
import JsonViewer from "vue-json-viewer";
import "vue-json-viewer/style.css";
import {
  getSystemProfile,
  downloadConfigToLocal,
  readComponentConfig,
  readComponentLink,
} from "@/api/tool/systemProfile";
import {
  normalizeLinks,
  buildTopology,
  filterLinksByClusters,
} from "./linkTopology";

// 组件类型的展示顺序（与调用流向一致）
const COMPONENT_ORDER = [
  "NGINX",
  "HAPROXY",
  "容器云",
  "应用",
  "MYSQL",
  "CANAL",
  "ZOOKEEPER",
  "KAFKA",
  "ES",
  "GREATDB",
  "HADOOP",
];

// 需要「组件配套操作」（下载配置 / 读取文件 / 读取链路）三个按钮的组件类型。
// 只有这几类组件的集群有源端配置文件可读，其余组件折叠头里不出现按钮
const CONFIG_ACTION_COMPONENTS = ["NGINX", "HAPROXY", "微服务", "JAVA微服务"];

// ================= 链路关系图（G6 自上而下分层拓扑） =================
// 视觉配置：统一蓝色系、不分组；节点大小表示连接数；悬浮时上游/下游分色高亮
const TOPO_COLORS = {
  node: "#5b9cf0",
  nodeFocus: "#2f74c0",
  // 集群节点：圆角方块 + 紫色，和普通蓝色圆形节点一眼区分
  cluster: "#7b61d9",
  clusterFocus: "#5b3fc4",
  clusterShadow: "rgba(91, 63, 196, 0.30)",
  clusterRing: "rgba(123, 97, 217, 0.42)",
  clusterGlyph: "rgba(255, 255, 255, 0.82)",
  nodeBorder: "#ffffff",
  nodeShadow: "rgba(47, 116, 192, 0.30)",
  nodeRing: "rgba(64, 158, 255, 0.42)",
  label: "#4d6785",
  edge: "rgba(122, 152, 192, 0.46)",
  edgeLong: "rgba(140, 166, 200, 0.28)",
  edgeUp: "#e08a2e", // 上游（入边）
  edgeDown: "#1f9d8f", // 下游（出边）
  edgeActive: "#2f74c0",
  // 小图（未一键展开、节点/连线都少）的「虚线 + 流动光点」配色，沿用旧版视觉
  edgeFlow: "rgba(124, 160, 210, 0.9)",
  flow: "rgba(64, 158, 255, 0.85)",
  edgeLabel: "#41678f",
  edgeLabelBg: "rgba(251, 253, 255, 0.94)",
  edgeLabelBorder: "#dbe8f8",
};

// 小图（节点 ≤ 14）desc 才直出到线上；再密就只放悬浮卡片里
const TOPO_SMALL_NODES = 14;
const TOPO_EDGE_LABEL_MAX_EDGES = 12;
// 小图连线「虚线 + 流动光点」（旧版 echarts 效果的 G6 复刻）：
// 仅在「集群还没一键展开」且节点 ≤ 14、连线 ≤ 12 时启用；一键展开或大图仍用静态实线
const TOPO_FLOW_DASH = [6, 5];
const TOPO_FLOW_PERIOD = { inline: 4200, dialog: 3600 }; // 光点走完一条线的时间（ms）
const TOPO_FLOW_RADIUS = { inline: 1.9, dialog: 2.3 }; // 光点半径（世界单位）
const TOPO_FLOW_TRAIL = [0, 0.022, 0.044]; // 光点 + 两节拖尾的相位偏移
const TOPO_FLOW_STAGGER = 0.17; // 相邻连线光点的起始相位错开量
const TOPO_EDGE_LABEL_MAX_W = 200;
const TOPO_EDGE_LABEL_MIN_W = 60;
const TOPO_EDGE_LABEL_PAD = 26;

// 世界坐标（G6 预设布局；1 世界单位 ≈ 1px @ zoom=1）
const TOPO_DIALOG_COL_GAP = 136;
const TOPO_INLINE_COL_GAP = 80;
const TOPO_SMALL_COL_GAP_MIN = 120;
// 大图按连线聚拢时的最小列间距：同簇节点可以靠得更近（< 设计列距），连线更短
const TOPO_DIALOG_MIN_GAP = 100;
const TOPO_INLINE_MIN_GAP = 80;
const TOPO_LAYER_GAP_MIN = 120;
const TOPO_LAYER_GAP_SCREEN_DIALOG = 130;
const TOPO_LAYER_GAP_SCREEN_INLINE = 104;

// 节点直径（世界单位）：大小随连接数增长；大图 fit 后缩成小点
const TOPO_NODE_SIZE = {
  small: { min: 12, max: 26, k: 3.6 },
  dialog: { min: 26, max: 58, k: 6.4 },
  inline: { min: 26, max: 50, k: 5.2 },
};
// 连线线宽（世界单位）
const TOPO_EDGE_WIDTH = {
  small: { base: 1.4, focus: 2.4 },
  dialog: { base: 2.6, focus: 3.8 },
  inline: { base: 3.6, focus: 5 },
};

// 节点名：大图放大到该 zoom（且几何放得下）才显示；小图 fit 后 zoom≈1 自然常显
const TOPO_LABEL_SHOW_ZOOM = 0.6;
const TOPO_LABEL_MAX = 26;
const TOPO_LABEL_CHAR_W = 6.6;
const TOPO_NODE_LABEL_DISTANCE = 6;
const TOPO_NODE_LABEL_LINE_H = 13;
const TOPO_NODE_FONT = 11;

// 画布缩放范围与步长
const TOPO_ZOOM_MIN = 0.1;
const TOPO_ZOOM_MAX = 3.2;
const TOPO_ZOOM_STEP = 1.22;
// 悬浮连线命中容差（屏幕像素）
const TOPO_HOVER_TOL = 8;
// 悬浮卡片与节点（外轮廓）/连线中点之间的固定间距（屏幕像素）
const TOPO_HOVER_GAP = 12;
// 三次贝塞尔命中测试采样段数
const TOPO_HOVER_STEPS = 12;

// 单个字符的估算宽度：中日韩 / 全角按 11px，其余按 6.2px。
// 比真实宽度略宽一点点 —— 宁可判「放不下」也别让文字压到节点上
function charWidth(ch) {
  return /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(
    ch
  )
    ? 11
    : 6.2;
}

// 整串文字的估算宽度（中英混排按字数估会忽长忽短，必须逐字累加）
function estimateTextWidth(text) {
  const s = String(text || "");
  let w = 0;
  for (let i = 0; i < s.length; i += 1) w += charWidth(s[i]);
  return w;
}

// 按可用宽度截断（不是按字数）。截断时给末尾的省略号留出位置。
// 返回 { text, truncated }
function fitText(text, budget) {
  const s = String(text || "");
  if (estimateTextWidth(s) <= budget) return { text: s, truncated: false };
  const ell = charWidth("…");
  let w = 0;
  let cut = 0;
  for (let i = 0; i < s.length; i += 1) {
    const cw = charWidth(s[i]);
    if (w + cw + ell > budget) break;
    w += cw;
    cut = i + 1;
  }
  return { text: s.slice(0, cut) + "…", truncated: true };
}

// 截断只砍尾巴：这些名字「像不像」几乎都差在前半段
// （bpc-unity-in-gateway / bpc-unity-out-gateway 到第 11 个字符才分开），
// 留头去尾还认得出，掐头留尾或头尾各留一半就会撞成同一个名字
function shortNodeName(name, max = TOPO_LABEL_MAX) {
  const s = String(name || "");
  return s.length <= max ? s : s.slice(0, max - 1) + "…";
}

// 画在节点下面的是名字里「有信息量」的那一段。
// 节点名就是集群名（链路 fnode === 组件拓扑第二层 key），默认整串照画；
// 只有两类名字要削：
//   三段式主机名  bpc@SZ-CS-SCYW-CSPROD@bpc-scheduler → CSPROD@bpc-scheduler
//   域名取第一个点之前  starcard-dasp.gw.khx.cc → starcard-dasp
// ⚠️ 两段式名字（`BJ-DB@auth-adapt-mcd` 这种集群名）不削，否则和主机列表对不上
function topoLabelOf(name) {
  const raw = String(name || "");
  const port = raw.lastIndexOf(":");
  const suffix = port > 0 ? raw.slice(port) : "";
  const body = suffix ? raw.slice(0, port) : raw;
  const parts = body.split("@");
  if (parts.length > 2) {
    const cluster = parts[parts.length - 2].split("-").pop();
    const role = parts[parts.length - 1];
    return (cluster ? cluster + "@" + role : role) + suffix;
  }
  const dot = body.indexOf(".");
  return (dot > 0 ? body.slice(0, dot) : body) + suffix;
}

// 节点下面真正画出来的文字。一行放不下就截短；完整名永远在悬浮卡片里
function topoNodeLabel(name, max) {
  const text = topoLabelOf(name);
  if (text.length <= max) return text;
  const at = text.indexOf("@");
  if (at > 0 && max < at + 9) {
    return (
      shortNodeName(text.slice(0, at), max) +
      "\n" +
      shortNodeName(text.slice(at + 1), max)
    );
  }
  return shortNodeName(text, max);
}

// 点到线段的距离（命中测试用；无依赖的纯几何，放模块级避免每次调用都新建闭包）
function distToSegment(x, y, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  let t = len ? ((x - a[0]) * dx + (y - a[1]) * dy) / len : 0;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const px = a[0] + dx * t - x;
  const py = a[1] + dy * t - y;
  return Math.sqrt(px * px + py * py);
}

// G6 自定义节点：圆形节点 + 入口外环 + 按需显示的节点名。
// 节点名在 draw 时默认透明，由 show-label 状态控制显隐（大图放大到够读才显示）
function registerTopoNode() {
  if (G6.__spTopoNodeRegistered) return;
  G6.__spTopoNodeRegistered = true;
  G6.registerNode(
    "topo-node",
    {
      draw(cfg, group) {
        const size = cfg.size || 16;
        const r = size / 2;
        const isCluster = !!cfg.isCluster;
        if (cfg.isRoot) {
          const extra = Math.max(3, size * 0.14);
          if (isCluster) {
            group.addShape("rect", {
              attrs: {
                x: -r - extra,
                y: -r - extra,
                width: size + extra * 2,
                height: size + extra * 2,
                radius: size * 0.24,
                fill: "transparent",
                stroke: TOPO_COLORS.clusterRing,
                lineWidth: Math.max(1, size * 0.05),
              },
              name: "topo-node-ring",
              draggable: true,
            });
          } else {
            group.addShape("circle", {
              attrs: {
                x: 0,
                y: 0,
                r: r + extra,
                fill: "transparent",
                stroke: TOPO_COLORS.nodeRing,
                lineWidth: Math.max(1, size * 0.05),
              },
              name: "topo-node-ring",
              draggable: true,
            });
          }
        }
        let key;
        if (isCluster) {
          // 集群节点：紫色圆角方块（表示「一组节点」的容器）+ 内部白色小方框
          key = group.addShape("rect", {
            attrs: {
              x: -r,
              y: -r,
              width: size,
              height: size,
              radius: size * 0.24,
              fill: TOPO_COLORS.cluster,
              stroke: TOPO_COLORS.nodeBorder,
              lineWidth: Math.max(1.2, size * 0.05),
              shadowBlur: 6,
              shadowColor: TOPO_COLORS.clusterShadow,
              cursor: "pointer",
            },
            name: "topo-node-key",
            draggable: true,
          });
          group.addShape("rect", {
            attrs: {
              x: -r + size * 0.27,
              y: -r + size * 0.27,
              width: size * 0.46,
              height: size * 0.46,
              radius: size * 0.09,
              fill: "transparent",
              stroke: TOPO_COLORS.clusterGlyph,
              lineWidth: Math.max(1, size * 0.055),
            },
            name: "topo-node-glyph",
            draggable: true,
          });
        } else {
          key = group.addShape("circle", {
            attrs: {
              x: 0,
              y: 0,
              r,
              fill: TOPO_COLORS.node,
              stroke: TOPO_COLORS.nodeBorder,
              lineWidth: Math.max(1.2, size * 0.05),
              shadowBlur: 6,
              shadowColor: TOPO_COLORS.nodeShadow,
              cursor: "pointer",
            },
            name: "topo-node-key",
            draggable: true,
          });
        }
        group.addShape("text", {
          attrs: {
            x: 0,
            y: r + TOPO_NODE_LABEL_DISTANCE,
            text: cfg.label || cfg.id,
            textAlign: "center",
            textBaseline: "top",
            fontSize: TOPO_NODE_FONT,
            fill: TOPO_COLORS.label,
            opacity: 0,
          },
          name: "topo-node-label",
          draggable: true,
        });
        return key;
      },
      setState(name, value, item) {
        const group = item.getContainer();
        const states = item.getStates();
        const dim = states.indexOf("dim") >= 0;
        const showLabel = states.indexOf("show-label") >= 0;
        if (name === "focus") {
          const key = group.find((s) => s.get("name") === "topo-node-key");
          if (key) {
            const model = item.getModel();
            const isCluster = !!model.isCluster;
            const baseW = Math.max(1.2, (model.size || 16) * 0.05);
            key.attr({
              fill: value
                ? isCluster
                  ? TOPO_COLORS.clusterFocus
                  : TOPO_COLORS.nodeFocus
                : isCluster
                ? TOPO_COLORS.cluster
                : TOPO_COLORS.node,
              lineWidth: value ? 2.6 : baseW,
            });
          }
        }
        group.getChildren().forEach((child) => {
          const cname = child.get("name");
          if (cname === "topo-node-label") {
            child.attr("opacity", showLabel ? (dim ? 0.35 : 1) : 0);
          } else {
            child.attr("opacity", dim ? 0.22 : 1);
          }
        });
      },
    },
    "single-node"
  );
}

// 主机列表列定义：已知字段的中文表头 + 期望列宽（minWidth，不是固定宽度）；
// 未收录的字段直接用英文 key 当表头，键顺序即列的展示顺序。
// 列宽只写“期望值”，实际渲染时会被 buildColumns 等比压缩到表格可用宽度内，
// 保证永远不出现横向滚动条；装不下的内容用省略号 + 悬浮 tooltip 看全
// fixedWidth：短字段（IP/机房/CPU/内存…）内容就那么长，宽度够用时锁死这个宽度不再变宽，
// 省下来的宽度全给主机名、操作系统这类文本列；宽度不够时固定宽失效，退化成 minWidth 参与压缩
const FIELD_COLUMNS = {
  hostname: { label: "主机名", minWidth: 150, fixedWidth: 190 },
  ip: { label: "IP", minWidth: 104, fixedWidth: 104 },
  idc: { label: "机房", minWidth: 76, fixedWidth: 76 },
  mtype: { label: "类型", minWidth: 72, fixedWidth: 76 },
  cpu: { label: "CPU", minWidth: 58, fixedWidth: 58 },
  memory: { label: "内存", minWidth: 64, fixedWidth: 64 },
  os: { label: "操作系统", minWidth: 96 },
  component: { label: "组件", minWidth: 84 },
  net_zone_code: { label: "网络区域", minWidth: 96 },
  serviceName: { label: "服务名", minWidth: 110 },
  limitCPU: { label: "CPU限额", minWidth: 84, fixedWidth: 84 },
  limitMemory: { label: "内存限额", minWidth: 92, fixedWidth: 92 },
  replica: { label: "副本数", minWidth: 72, fixedWidth: 72 },
};
const FIELD_ORDER = Object.keys(FIELD_COLUMNS);
// 未收录字段的期望列宽 / 列宽压缩下限（再窄就没法看了）
const DEFAULT_COLUMN_WIDTH = 110;
const MIN_COLUMN_WIDTH = 56;

export default {
  name: "SystemProfile",

  components: {
    JsonViewer,
  },

  data() {
    return {
      loading: false,
      // 静默刷新中（只驱动集群关系右侧那个刷新图标，不切整页加载态）
      refreshing: false,
      profileData: null,
      // 全量链路（接口返回多少就是多少，只做规范化）。顶部概览的「链路」用它的条数，
      // 右侧链路图不用它 —— 那边画的是「当前组件下集群发出的链路」子集
      allLinks: [],
      // 当前组件下集群发出的链路（selectComponent / 查询成功后重算，见 refreshTopo）
      links: [],
      // 主机列表表格可用宽度（实测），用于把动态列压缩到容器内，避免横向滚动条
      tableWidth: 0,
      activeComponent: "",
      searchQuery: "",
      // 展开的集群（非手风琴）。**默认只展开第一个**（见 defaultOpenClusters），
      // 而且它同时是右侧链路图的筛选依据：展开了才画这个集群发出的链路，收起就从图上消失
      openClusters: [],
      // 已经真正建出表格的集群（v-if 懒渲染的第二层：展开 ≠ 立刻建表）。
      // 展开但在屏外的集群先渲染占位块，滚进视口附近才把名字加进来 ——
      // 这样「一键展开 310 个」只建视口里那几个表格，而不是 310 个
      mountedClusters: [],
      systemQuery: "", // 系统英文名称搜索框
      searched: false, // 是否已执行查询（未查询前仅显示居中的搜索入口）
      switchDialogVisible: false, // 系统切换弹窗
      switchQuery: "", // 切换弹窗内的查询输入（与主搜索框独立）
      relationDialogVisible: false, // 集群关系弹窗
      topo: null, // 链路瀑布拓扑（normalizeLinks + buildTopology 产物，每次查询后计算一次）
      topoDialogVisible: false, // 链路关系图放大弹窗
      // 悬浮卡片（节点 / 连线）：{ mode, left, top, title, meta[], desc }
      topoHover: null,
      // 视图是否被用户动过（拖过节点 / 缩放 / 平移）：动过才显示「重置视图」
      topoDirty: { inline: false, dialog: false },
      // 页面内小图里节点名是不是常显（图够稀疏、名字互相压不上才常显）。
      // 由 renderTopoChart 按实际排版算出来，用来决定表头那句「悬浮查看节点」还要不要
      inlineNodeLabels: false,
      // ---- 组件配套操作（下载配置 / 读取文件 / 读取链路）----
      // 每个集群、每个动作各自一把 loading 锁：key = `集群名|动作`，值 true 表示请求中。
      // 用对象而不是布尔，是因为同一屏可能同时有多个集群在跑不同动作
      cfgLoading: {},
      // 组件配套文件弹窗：cfgFiles = 接口 data 数组，一个文件一个 tab
      cfgFiles: [],
      cfgFileTab: "0", // 当前 tab（用下标字符串，文件名重复也不会串）
      cfgFileMsg: "", // 弹窗底部固定的 msg（与 tab 切换无关）
      cfgFileCluster: "", // 当前弹窗对应的集群（标题用）
      cfgFileDialogVisible: false,
      // 链路信息弹窗：cfgLinkData = 接口 data（JSON 对象）
      cfgLinkData: null,
      cfgLinkCluster: "",
      cfgLinkDialogVisible: false,
    };
  },

  created() {
    // 两个画布的 G6 实例与交互状态（位置表 / 命中数据 / 监听）。刻意不做响应式：
    // 里面挂着节点、连线、G6 实例，Vue 逐层劫持纯属浪费，它只服务于交互回调
    this._topoStates = { inline: null, dialog: null };
  },

  watch: {
    // 搜索后若展开的集群全部被过滤掉，自动展开第一个匹配集群
    // （走 setOpenClusters 是为了让右侧链路图跟着一起变 —— 展开状态就是链路图的筛选依据）
    searchQuery() {
      this.$nextTick(() => {
        if (!this.filteredGroups.length) return;
        const hasOpen = this.openClusters.some((n) =>
          this.filteredGroups.some((g) => g.name === n)
        );
        if (!hasOpen) {
          this.setOpenClusters([this.filteredGroups[0].name]);
        }
      });
    },
  },

  mounted() {
    // 窗口尺寸变化时重绘链路关系图
    window.addEventListener("resize", this.handleResize);
    // Esc 取消固定的悬浮卡片（和「点空白处」「再点一次」等价）
    window.addEventListener("keydown", this.onTopoKeydown);
  },

  // 每次渲染后重新盯住新出现的占位块（切组件 / 展开收起 / 搜索都会产生新的）
  updated() {
    this.observeClusterPlaceholders();
  },

  beforeDestroy() {
    window.removeEventListener("resize", this.handleResize);
    window.removeEventListener("keydown", this.onTopoKeydown);
    if (this._topoRedrawTimer) {
      clearTimeout(this._topoRedrawTimer);
      this._topoRedrawTimer = null;
    }
    if (this.panelObserver) {
      this.panelObserver.disconnect();
      this.panelObserver = null;
    }
    // 视口懒挂载的观察器（占位块 → 真表格）
    if (this._clusterObserver) {
      this._clusterObserver.disconnect();
      this._clusterObserver = null;
    }
    this._clusterObserverRoot = null;
    if (this._placeholderRaf) {
      window.cancelAnimationFrame(this._placeholderRaf);
      this._placeholderRaf = 0;
    }
    this.disposeTopoChart("inline");
    this.disposeTopoChart("dialog");
    this._topoStates = { inline: null, dialog: null };
    this.topoHover = null;
    this.topoHover = null;
  },

  computed: {
    basic() {
      return (this.profileData && this.profileData["基础信息"]) || {};
    },
    // 当前组件是否提供「组件配套操作」三个按钮（只有 NGINX / HAPROXY / 微服务 / JAVA微服务 有）
    showConfigActions() {
      return CONFIG_ACTION_COMPONENTS.indexOf(this.activeComponent) >= 0;
    },
    // 三个接口都要的 systemId：优先用基础信息里带的系统标识（真实数据可能叫 systemId / 系统编码），
    // 没有就退回页面上查询用的系统英文名 —— getSystemProfile 也是拿它当 systemId 传的
    systemId() {
      const b = this.basic || {};
      return b.systemId || b.系统编码 || this.systemQuery || "";
    },
    // 统计卡片：组件类型 / 集群 / 主机 / 链路。
    // 前三个都是系统级全量，链路也保持系统级全量（= 接口返回的全部链路），
    // 不跟着选中组件变 —— 跟着变的话这块概览就变成「当前组件的概览」了，
    // 当前组件的链路条数在右侧链路图表头上单独给
    stats() {
      const topo = (this.profileData && this.profileData["组件拓扑"]) || {};
      const componentCount = Object.keys(topo).length;
      const clusterCount = Object.keys(topo).reduce(
        (sum, comp) => sum + Object.keys(topo[comp]).length,
        0
      );
      const hostCount = Object.keys(topo).reduce((sum, comp) => {
        return (
          sum +
          Object.values(topo[comp]).reduce((s, hosts) => s + hosts.length, 0)
        );
      }, 0);
      return [
        {
          key: "component",
          label: "组件",
          value: componentCount,
          icon: "el-icon-menu",
        },
        {
          key: "cluster",
          label: "集群",
          value: clusterCount,
          icon: "el-icon-office-building",
        },
        {
          key: "host",
          label: "主机",
          value: hostCount,
          icon: "el-icon-monitor",
        },
        {
          key: "link",
          label: "链路",
          value: this.allLinks.length,
          icon: "el-icon-connection",
          reserved: true,
        },
      ];
    },
    // 组件类型列表（含集群与主机统计），按 COMPONENT_ORDER 排序
    componentList() {
      const topo = (this.profileData && this.profileData["组件拓扑"]) || {};
      return Object.keys(topo)
        .map((name) => {
          const clusterMap = topo[name];
          const clusters = Object.keys(clusterMap)
            .map((cname) => ({ name: cname, hosts: clusterMap[cname] }))
            .sort((a, b) => a.name.localeCompare(b.name));
          // isStandard：首条记录含 hostname+ip 视为标准主机结构，用于文案（台主机/条记录）
          const firstHost = clusters[0] && clusters[0].hosts[0];
          return {
            name,
            clusters,
            clusterCount: clusters.length,
            hostCount: clusters.reduce((s, c) => s + c.hosts.length, 0),
            isStandard: !!(firstHost && firstHost.hostname && firstHost.ip),
          };
        })
        .sort((a, b) => {
          const ia = COMPONENT_ORDER.indexOf(a.name);
          const ib = COMPONENT_ORDER.indexOf(b.name);
          if (ia === -1 && ib === -1) return a.name.localeCompare(b.name);
          if (ia === -1) return 1;
          if (ib === -1) return -1;
          return ia - ib;
        });
    },
    // 当前选中组件的主机总数（未过滤）
    activeHostTotal() {
      const comp = this.componentList.find(
        (c) => c.name === this.activeComponent
      );
      return comp ? comp.hostCount : 0;
    },
    // 集群关系：仅当选中组件的 key 在“集群关系”中存在且有数据时返回（否则空态）
    relationGroups() {
      const rel = (this.profileData && this.profileData["集群关系"]) || {};
      const item = rel[this.activeComponent];
      return Array.isArray(item) && item.length ? item : null;
    },
    // 当前选中组件下、按集群分组的主机（搜索过滤后），空集群剔除
    filteredGroups() {
      const comp = this.componentList.find(
        (c) => c.name === this.activeComponent
      );
      const clusters = comp ? comp.clusters : [];
      const q = this.searchQuery.trim().toLowerCase();
      if (!q) {
        return clusters.map((g) => ({
          ...g,
          hostCount: g.hosts.length,
          columns: this.buildColumns(g.hosts),
        }));
      }
      return clusters
        .map((g) => {
          // 匹配记录中任意字段：标准主机搜主机名/IP，微服务等结构搜 serviceName 等任意字段
          const hosts = g.hosts.filter((h) => {
            return Object.keys(h).some((k) => {
              const v = h[k];
              return String(v == null ? "" : v)
                .toLowerCase()
                .includes(q);
            });
          });
          return {
            ...g,
            hosts,
            hostCount: hosts.length,
            columns: this.buildColumns(hosts),
          };
        })
        .filter((g) => g.hosts.length > 0);
    },
    // 搜索后匹配的主机总数
    filteredTotal() {
      return this.filteredGroups.reduce((s, g) => s + g.hosts.length, 0);
    },
    // 当前选中组件下的集群名（= 组件拓扑第二层的 key，也是主机列表里 profile-cluster__title
    // 显示的那个名字）。它是「链路图的根节点」来源之一：链路起点全等命中某个名字，
    // 就把这条链路连同它下游的整条链都画出来（见 filterLinksByClusters）
    activeClusters() {
      const comp = this.componentList.find(
        (c) => c.name === this.activeComponent
      );
      return comp ? comp.clusters.map((c) => c.name) : [];
    },
    // 集群关系里的节点名（如 bjb-dasp-mysql-kzx）—— 链路图根节点的**第二个来源**。
    // 生产上「主机列表里没有这个集群、但链路里确实有它发出的线」是常态（组件拓扑来自
    // 主机采集，集群关系来自链路侧），只按组件拓扑的 key 找根，这些链路会被整条漏掉。
    // 所以关系里列出的节点也当根（它们没有折叠面板，恒参与筛选）
    relationNodeNames() {
      const groups = this.relationGroups || [];
      const out = [];
      groups.forEach((g) => {
        const nodes = Array.isArray(g && g.nodes) ? g.nodes : [];
        nodes.forEach((n) => {
          const name = n == null ? "" : String(n).trim();
          if (name && out.indexOf(name) < 0) out.push(name);
        });
      });
      return out;
    },
    // 链路图的根节点 = **已展开的集群**（组件拓扑第二层的 key）。
    // ⚠️ 绝不能把「集群关系里的节点」直接并进来：那份数据不随折叠状态变化，
    // 并进来以后「收起某个集群，右侧链路图跟着变」会彻底失效 —— 收起一个，图上一条不少
    // （因为关系节点还全在）；一键收起之后只展开一个，又会瞬间显示全部链路。
    // 关系节点只在「组件拓扑里一个集群都没有」时兜底（生产上组件粒度不同 / 主机采集缺失）
    linkRootNames() {
      if (this.activeClusters.length) return this.expandedClusters.slice();
      return this.relationNodeNames.slice();
    },
    // **已展开**的集群名 —— 右侧链路图以这些集群为根、展开它们下游的整条链。
    // 主机列表折叠面板的展开状态就是这个数组，两边共用一份状态，天然联动
    expandedClusters() {
      const all = this.activeClusters;
      if (!all.length) return [];
      const open = this.openClusters;
      return all.filter((n) => open.indexOf(n) >= 0);
    },
    // 是不是「全都展开了」：一键收起 / 一键展开按钮的文字和图标看它
    allClustersExpanded() {
      const all = this.activeClusters;
      if (!all.length) return false;
      const open = this.openClusters;
      return all.every((n) => open.indexOf(n) >= 0);
    },
    // 链路关系图节点数量（瀑布拓扑的节点数，链路里出现过即计入）
    linkNodeCount() {
      return (this.topo && this.topo.nodes.length) || 0;
    },
    // 链路关系图连线数（集群节点合并后实际画出来的边数，与节点数口径一致）
    linkEdgeCount() {
      return (this.topo && this.topo.edges.length) || 0;
    },
    // 空态文案分三种：整份画像没给链路 / 集群全被收起 / 展开的集群都没匹配到链路
    linkEmptyTitle() {
      return this.allLinks.length ? "无链路" : "暂无链路数据";
    },
    linkEmptyHint() {
      if (!this.allLinks.length) return "当前系统画像未返回链路关系";
      if (!this.expandedClusters.length) {
        return "左侧集群都收起了，展开后即可看到链路";
      }
      return "当前展开的集群未匹配到链路，展开其他集群试试";
    },

    // 组件配套文件弹窗里「当前 tab」的文件（tab 名是下标字符串）
    cfgCurrentFile() {
      const list = this.cfgFiles || [];
      return list[Number(this.cfgFileTab)] || null;
    },
  },

  methods: {
    // 搜索框只允许英文，小写自动转大写（非英文字符直接过滤）
    onSystemInput(val) {
      this.systemQuery = (val || "").replace(/[^a-zA-Z]/g, "").toUpperCase();
    },

    // 打开系统切换弹窗（预填当前查询词，回车/点查询后重新查询）
    openSystemSwitch() {
      this.switchQuery = this.systemQuery;
      this.switchDialogVisible = true;
    },

    // 切换弹窗输入框：同样只允许英文并转大写
    onSwitchInput(val) {
      this.switchQuery = (val || "").replace(/[^a-zA-Z]/g, "").toUpperCase();
    },

    // 查询系统画像：输入系统英文名称后回车或点查询按钮触发
    searchSystem() {
      this.doSearch(this.systemQuery);
    },

    // 切换弹窗内查询：复用同一查询逻辑，成功后自动关闭弹窗
    searchSystemFromDialog() {
      this.doSearch(this.switchQuery);
    },

    // 集群关系右侧的刷新图标：用**当前**系统英文名重新请求整页画像
    // （复用 doSearch，所以组件默认选中、集群默认只展开第一个这些口径跟首次查询完全一致）。
    // 请求中按钮已 disabled，这里再兜一次，防止连点重复发请求
    refreshProfile() {
      if (this.loading || this.refreshing) return;
      const name = (this.systemQuery || "").trim();
      if (!name) {
        this.$message.warning("请输入系统英文名称");
        return;
      }
      this.doSearch(name, { silent: true });
    },

    // 统一查询逻辑（空值校验 → 请求 → 更新状态）
    // opts.silent：刷新用 —— 不把整页换成「正在加载」占位（内容区一卸载，刷新按钮自己也
    // 跟着消失，用户看到的是「闪一下」而不是「刷新中」），改用 refreshing 只驱动图标转圈
    doSearch(q, opts) {
      const name = (q || "").trim();
      if (!name) {
        this.$message.warning("请输入系统英文名称");
        return;
      }
      const silent = !!(opts && opts.silent);
      this.systemQuery = name;
      if (silent) this.refreshing = true;
      else this.loading = true;
      getSystemProfile({ systemId: name })
        .then((res) => {
          this.profileData = res.data || res;
          this.searched = true;
          // 先把默认选中的组件定下来，再建拓扑 —— 顺序反了会先按上一次查询的组件
          // 筛一遍链路（拓扑白算一次），还得再补一次重算。
          // 集群默认**只展开第一个**：生产上单个组件动辄上百个集群（HAPROXY 310 个），
          // 全部展开会让右侧链路图一次画上百节点、上千条线，糊成一整片还卡，
          // 其余收起，需要时再手动展开或一键展开
          const first = this.componentList[0];
          this.activeComponent = first ? first.name : "";
          this.openClusters = this.defaultOpenClusters();
          // 默认展开的那个集群直接建表（不闪一下占位块）
          this.mountedClusters = this.openClusters.slice();
          this.prepareData();
        })
        .catch(() => {
          this.$message.error("获取系统画像数据失败");
        })
        .finally(() => {
          this.loading = false;
          this.refreshing = false;
          this.switchDialogVisible = false;
          // loading 置 false 后内容区（含图表容器）才挂载，此时再测量表格宽度、渲染链路关系图
          this.$nextTick(() => {
            this.measureTableWidth();
            this.observeHostsCard();
            this.renderTopoChart("inline");
          });
        });
    },

    // 链路数据规范化（查询成功后调用一次）+ 按默认选中的组件建一次拓扑。
    // 兼容两种后端格式：
    //   1. 对象数组：[{ fnode, snode }, ...]
    //   2. 生产网真实格式（元组）：[["A", "snode", "B"], ...] / [["A", "", "B"], ...]
    // 节点名形如 <集群名>@<角色>（如 bjb-dasp-nginx-kzx@bjb-nginx-lb）：前半段是组件拓扑里
    // 第二层的集群名，链路筛选就靠它把「当前组件的链路」挑出来，去重、去自环、去脏数据
    prepareData() {
      // 整体响应可能为空对象 / 不含链路字段：统一兜底，后面按「空数据」渲染占位
      const data = this.profileData || {};
      const raw = data["链路"];
      const rawLinks = Array.isArray(raw)
        ? raw
        : raw && Array.isArray(raw.arrow)
        ? raw.arrow
        : [];
      // 全量链路先留着：顶部概览的「链路」总数用它，右侧链路图只用筛出来的那部分
      this.allLinks = normalizeLinks(rawLinks);
      this.refreshTopo();
    },

    // 按**当前根节点**筛链路 + 重建瀑布拓扑。
    // 根节点 = 已展开的集群（组件拓扑的 key）；筛选不是「只留第一层」，
    // 而是从根出发沿链路一路展开下游（根 → 子 → 孙 → ……），整条链都画出来
    // （见 filterLinksByClusters）。集群收起了，以它为根的那条链就不画
    // （主机列表的折叠状态和这里共用 openClusters，所以两边是联动的）。
    // 筛选/建图都只在展示层做，接口返回的链路数据一个字节没动
    refreshTopo() {
      const roots = this.linkRootNames;
      let links = filterLinksByClusters(this.allLinks, roots);
      // 兜底：**集群全部展开**却一条链路都没命中 —— 说明组件拓扑的集群 key 与链路里的
      // 节点名口径对不上（组件拓扑来自主机采集、链路来自链路侧，生产上两者不一定同源）。
      // 这时才退回用「集群关系」里的节点当根，否则整张图会空着。
      // ⚠️ 条件必须严格：只在「全展开 + 零命中」时兜底。部分展开时兜底会把
      // 「收起集群 ⇒ 图上少一块」的效果又抹平（关系节点是恒定集合，不随折叠变）
      const allExpanded =
        this.activeClusters.length > 0 &&
        this.expandedClusters.length === this.activeClusters.length;
      if (!links.length && allExpanded && this.relationNodeNames.length) {
        const byRelation = filterLinksByClusters(
          this.allLinks,
          this.relationNodeNames
        );
        if (byRelation.length) links = byRelation;
      }
      // 收起一个集群，它**发出的**连线一律不画 —— 即使它还在闭包里。
      // 为什么会在闭包里：传递闭包是「从根往下游走」，若别的集群指向它
      // （如 hfa→bjb，bjb 收起后仍被 hfa 可达），它的出边按闭包语义还会保留，
      // 用户点了收起却一条不少，看着就是「点了没反应」。这里按折叠状态再兜一刀，
      // 保证「收起哪个集群，它的连线就消失」这个直觉成立
      const collapsed = this.activeClusters.filter(
        (n) => this.openClusters.indexOf(n) < 0
      );
      if (collapsed.length) {
        links = links.filter((l) => collapsed.indexOf(l.source) < 0);
      }
      this.links = links;
      // 节点位置只由链路关系决定（分层 + 层内重心排序），没有任何需要特殊标记的节点
      this.topo = buildTopology(this.links, {
        colGap: TOPO_DIALOG_COL_GAP,
        layerGap: TOPO_LAYER_GAP_MIN,
      });
      // 换了一批链路 ⇒ 之前按画布尺寸缓存的布局作废
      this._topoLayoutKey = "";
      this._topoLayout = null;
    },

    // 切换组件后的链路图刷新：重筛 → 重建 → 重画两个画布。
    // 容器是 v-if="links.length"，从「无链路」切到「有链路」时容器下一帧才存在，
    // 所以重画必须等 $nextTick
    applyComponentLinks() {
      this.refreshTopo();
      this.topoHover = null;
      this.topoDirty.inline = false;
      this.topoDirty.dialog = false;
      this.$nextTick(() => {
        this.renderTopoChart("inline");
        if (this.topoDialogVisible) this.renderTopoChart("dialog");
      });
    },

    // 扔掉某个画布的 G6 实例与 DOM 监听（重绘前 / 变成无链路时都要调）
    disposeTopoChart(mode) {
      const state = this._topoStates && this._topoStates[mode];
      if (!state) {
        if (this.topoHover && this.topoHover.mode === mode) this.topoHover = null;
        return;
      }
      this.unbindTopoDom(state);
      if (state.flowRaf) {
        window.cancelAnimationFrame(state.flowRaf);
        state.flowRaf = null;
      }
      state.flowMode = false;
      state.flowDots = [];
      if (state.graph) {
        try {
          state.graph.destroy();
        } catch (e) {
          // 容器已被移除时 destroy 可能报错，忽略
        }
      }
      this._topoStates[mode] = null;
      if (this.topoHover && this.topoHover.mode === mode) this.topoHover = null;
    },

    unbindTopoDom(state) {
      const ls = state && state.listeners;
      if (!ls) return;
      state.el.removeEventListener("mousemove", ls.onMove);
      state.el.removeEventListener("mousedown", ls.onDown);
      window.removeEventListener("mouseup", ls.onUp);
      state.el.removeEventListener("mouseleave", ls.onLeave);
      state.el.removeEventListener("wheel", ls.onWheel);
      state.listeners = null;
    },

    bindTopoDom(state) {
      const el = state.el;
      const ls = {
        onMove: (e) => this.onTopoMouseMove(state, e),
        onDown: (e) => this.onTopoMouseDown(state, e),
        onUp: (e) => this.onTopoMouseUp(state, e),
        onLeave: () => this.onTopoMouseLeave(state),
        onWheel: (e) => this.onTopoWheel(state, e),
      };
      el.addEventListener("mousemove", ls.onMove);
      el.addEventListener("mousedown", ls.onDown);
      window.addEventListener("mouseup", ls.onUp);
      el.addEventListener("mouseleave", ls.onLeave);
      el.addEventListener("wheel", ls.onWheel, { passive: false });
      state.listeners = ls;
      el.style.cursor = "grab";
    },

    topoEventLocal(state, e) {
      const rect = state.el.getBoundingClientRect();
      return [e.clientX - rect.left, e.clientY - rect.top];
    },

    // ---------- 链路关系图（G6 自上而下分层） ----------
    // mode: "inline" 页面内小图 / "dialog" 放大弹窗
    // 两个画布共用同一套 G6 模型与交互：拖拽节点、拖拽平移、滚轮缩放、悬浮高亮
    renderTopoChart(mode) {
      const el =
        mode === "dialog" ? this.$refs.topoDialogChart : this.$refs.linkChart;
      if (!el || !this.topo || !this.topo.nodes.length) {
        this.disposeTopoChart(mode);
        return;
      }
      this.disposeTopoChart(mode);
      const info = this.topoLayoutFor(mode, el);
      if (!info || !info.layout || !info.layout.nodes.length) {
        this.disposeTopoChart(mode);
        return;
      }
      const layout = info.layout;
      const posMap = new Map(layout.nodes.map((n) => [n.id, [n.x, n.y]]));
      const radiusMap = new Map();
      const isSmall = layout.nodes.length <= TOPO_SMALL_NODES;
      // 小图且集群还没全部展开（没点过一键展开）→ 连线走「虚线 + 流动光点」；
      // 点了一键展开 / 节点或连线较多时仍用当前静态实线
      const flowMode = this.topoFlowEnabled(layout, isSmall);
      const labelMax = info.labelMax;
      const nodeModels = layout.nodes.map((n) => {
        let size = this.topoNodeSize(n.degree, mode, isSmall, info.colGap);
        if (n.isCluster) {
          // 集群节点略放大一点，配合圆角方块造型更好辨认（仍不超过列距 56% 防止压线）
          const cap = Math.max(18, info.colGap * 0.56);
          size = Math.min(cap, size * 1.16 + 4);
        }
        radiusMap.set(n.id, size / 2);
        return {
          id: n.id,
          x: n.x,
          y: n.y,
          size,
          layer: n.layer,
          inDegree: n.inDegree,
          outDegree: n.outDegree,
          isRoot: n.isRoot,
          isCluster: !!n.isCluster,
          label: topoNodeLabel(n.displayName || n.id, labelMax).replace(
            /\n/g,
            " "
          ),
          type: "topo-node",
        };
      });
      // 小图才把 desc 直接画在线上（和以前一样：有一条放不下就整体不直出）
      const descTexts = this.buildEdgeDescTexts(layout, posMap, radiusMap, isSmall);
      const edgeModels = layout.edges.map((e, i) => {
        const long = Math.abs(e.depth) > 1;
        const style = {
          stroke: flowMode
            ? TOPO_COLORS.edgeFlow
            : long
            ? TOPO_COLORS.edgeLong
            : TOPO_COLORS.edge,
          lineWidth: info.edgeWidth.base,
          opacity: 1,
          endArrow: true,
        };
        if (flowMode) style.lineDash = TOPO_FLOW_DASH;
        const item = {
          id: "topo-edge-" + i,
          source: e.source,
          target: e.target,
          type: "cubic-vertical",
          desc: e.desc || "",
          depth: e.depth,
          back: !!e.back,
          long,
          label: descTexts && descTexts[i] ? descTexts[i] : "",
          style,
        };
        if (item.label) {
          item.labelCfg = {
            position: "center",
            style: {
              fill: TOPO_COLORS.edgeLabel,
              fontSize: 11,
              background: {
                fill: TOPO_COLORS.edgeLabelBg,
                stroke: TOPO_COLORS.edgeLabelBorder,
                lineWidth: 1,
                padding: [2, 5, 2, 5],
                radius: 4,
              },
            },
          };
        }
        return item;
      });

      registerTopoNode();
      const W = Math.max(20, el.clientWidth);
      const H = Math.max(20, el.clientHeight);
      const graph = new G6.Graph({
        container: el,
        width: W,
        height: H,
        fitView: false,
        animate: false,
        modes: { default: [] },
        defaultNode: { type: "topo-node" },
        defaultEdge: { type: "cubic-vertical" },
        edgeStateStyles: {
          focusUp: {
            stroke: TOPO_COLORS.edgeUp,
            lineWidth: info.edgeWidth.focus,
            opacity: 1,
          },
          focusDown: {
            stroke: TOPO_COLORS.edgeDown,
            lineWidth: info.edgeWidth.focus,
            opacity: 1,
          },
          active: {
            stroke: TOPO_COLORS.edgeActive,
            lineWidth: info.edgeWidth.focus + 0.6,
            opacity: 1,
          },
          dim: { opacity: 0.08 },
        },
      });
      graph.data({ nodes: nodeModels, edges: edgeModels });
      graph.render();
      graph.zoomTo(info.fitZoom);
      graph.fitCenter();

      const adjIndex = new Map();
      edgeModels.forEach((e, i) => {
        [e.source, e.target].forEach((id) => {
          if (!adjIndex.has(id)) adjIndex.set(id, []);
          adjIndex.get(id).push(i);
        });
      });
      const edgeLabelIdx = [];
      edgeModels.forEach((e, i) => {
        if (e.label) edgeLabelIdx.push(i);
      });
      const state = {
        mode,
        graph,
        el,
        W,
        H,
        info,
        layout,
        posMap,
        radiusMap,
        nodeIds: layout.nodes.map((n) => n.id),
        nodeInfo: new Map(layout.nodes.map((n) => [n.id, n])),
        basePos: new Map(layout.nodes.map((n) => [n.id, [n.x, n.y]])),
        edges: edgeModels,
        adjIndex,
        edgeLabelIdx,
        initialZoom: info.fitZoom,
        minZoom: Math.min(TOPO_ZOOM_MIN, info.fitZoom * 0.9),
        isSmall,
        // 连线「虚线 + 流动光点」开关与动画状态（只有小图且未一键展开时为 true）
        flowMode,
        flowDots: [],
        flowRaf: null,
        flowStart: 0,
        // 节点名文本 + 优先显示顺序（按连接数从大到小，hub 先显示）
        labelTexts: new Map(nodeModels.map((m) => [m.id, m.label])),
        labelOrder: layout.nodes
          .slice()
          .sort(
            (a, b) =>
              (b.degree || 0) - (a.degree || 0) || (a.id < b.id ? -1 : 1)
          )
          .map((n) => n.id),
        visibleLabelIds: new Set(),
        showLabels: false,
        hoverKey: "",
        pinned: false,
        pinKey: "",
        down: null,
        drag: null,
        pan: null,
        focusNodeStates: new Map(),
        focusEdgeStates: new Map(),
        listeners: null,
      };
      this._topoStates[mode] = state;
      this.bindTopoDom(state);
      this.updateTopoLabels(state);
      if (flowMode) this.setupTopoFlow(state);
      this.topoDirty[mode] = false;
      this.clearTopoHover(mode, true);
    },

    // 是否启用「虚线 + 流动光点」：仅小图（节点 ≤ 14、连线 ≤ 12）且集群还没全部展开
    // （用户还没点「一键展开」）。点了一键展开 / 节点或链路较多时保持当前静态实线
    topoFlowEnabled(layout, isSmall) {
      if (!isSmall || this.allClustersExpanded) return false;
      const edges = (layout && layout.edges) || [];
      return edges.length > 0 && edges.length <= TOPO_EDGE_LABEL_MAX_EDGES;
    },

    // 给每条连线挂上「光点 + 两节拖尾」的小圆点，并用 rAF 沿三次贝塞尔曲线推进。
    // 小图（≤12 条边）每帧整图重绘开销很小；拖拽节点时 posMap 实时更新，光点自动跟随
    setupTopoFlow(state) {
      if (!state || !state.flowMode || !state.graph) return;
      const r =
        state.mode === "dialog"
          ? TOPO_FLOW_RADIUS.dialog
          : TOPO_FLOW_RADIUS.inline;
      state.flowDots = [];
      state.edges.forEach((ed, i) => {
        const item = state.graph.findById(ed.id);
        if (!item) return;
        const group = item.getContainer();
        const shapes = TOPO_FLOW_TRAIL.map((_, ti) =>
          group.addShape("circle", {
            attrs: {
              x: 0,
              y: 0,
              r: r * (ti === 0 ? 1 : ti === 1 ? 0.78 : 0.55),
              fill: TOPO_COLORS.flow,
              opacity: 0,
            },
            name: "topo-edge-flow",
          })
        );
        state.flowDots.push({ index: i, shapes });
      });
      if (!state.flowDots.length) return;
      state.flowStart =
        typeof performance !== "undefined" && performance.now
          ? performance.now()
          : Date.now();
      this.stepTopoFlow(state);
    },

    stepTopoFlow(state) {
      if (!state || !state.flowMode || !state.graph) return;
      const now =
        typeof performance !== "undefined" && performance.now
          ? performance.now()
          : Date.now();
      const period =
        state.mode === "dialog"
          ? TOPO_FLOW_PERIOD.dialog
          : TOPO_FLOW_PERIOD.inline;
      const elapsed = now - state.flowStart;
      for (let k = 0; k < state.flowDots.length; k += 1) {
        const dot = state.flowDots[k];
        const ed = state.edges[dot.index];
        const a = state.posMap.get(ed.source);
        const b = state.posMap.get(ed.target);
        const st =
          (state.focusEdgeStates && state.focusEdgeStates.get(dot.index)) || "";
        if (!a || !b || st === "dim") {
          dot.shapes.forEach((s) => s.attr("opacity", 0));
          continue;
        }
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const chord = Math.sqrt(dx * dx + dy * dy) || 1;
        const ra = state.radiusMap.get(ed.source) || 0;
        const rb = state.radiusMap.get(ed.target) || 0;
        // 与 G6 cubic-vertical 同一条曲线：控制点在两端点垂直方向上各走一半
        const c1 = [a[0], a[1] + dy / 2];
        const c2 = [b[0], b[1] - dy / 2];
        const tStart = Math.min(0.42, (ra + 2) / chord);
        const tEnd = 1 - Math.min(0.42, (rb + 2) / chord);
        const phase =
          ((elapsed / period + dot.index * TOPO_FLOW_STAGGER) % 1 + 1) % 1;
        const baseOp = st ? 1 : 0.9;
        TOPO_FLOW_TRAIL.forEach((lag, ti) => {
          const p = phase - lag;
          const shape = dot.shapes[ti];
          if (!shape) return;
          if (p < 0) {
            shape.attr("opacity", 0);
            return;
          }
          const t = tStart + (tEnd - tStart) * p;
          const u = 1 - t;
          const x =
            u * u * u * a[0] +
            3 * u * u * t * c1[0] +
            3 * u * t * t * c2[0] +
            t * t * t * b[0];
          const y =
            u * u * u * a[1] +
            3 * u * u * t * c1[1] +
            3 * u * t * t * c2[1] +
            t * t * t * b[1];
          const op = baseOp * (ti === 0 ? 1 : ti === 1 ? 0.42 : 0.18);
          shape.attr({ x, y, opacity: op });
        });
      }
      state.graph.paint();
      state.flowRaf = window.requestAnimationFrame(() =>
        this.stepTopoFlow(state)
      );
    },

    // 按画布尺寸算布局参数（世界坐标 + 初始缩放）
    // 大图会按连线把同簇节点横向聚拢（minGap），所以布局宽度不是 cols*colGap：
    // 先探一次宽度反解层距，再按实际宽度算 fitZoom，保证层距在屏幕上是期望值
    topoLayoutFor(mode, el) {
      const base = this.topo;
      if (!base || !base.nodes.length || !el) return null;
      const W = Math.max(20, el.clientWidth);
      const H = Math.max(20, el.clientHeight);
      const { padX, padY } = this.topoPad(mode);
      const innerW = Math.max(20, W - padX * 2);
      const innerH = Math.max(20, H - padY * 2);
      const nodeCount = base.nodes.length;
      const isSmall = nodeCount <= TOPO_SMALL_NODES;
      const cols = Math.max(1, base.maxLayerSize);
      const layers = Math.max(1, base.layerCount);
      const rows = Math.max(0, layers - 1) + 0.6;
      // 列距：小图铺满可用宽度（zoom≈1，名字能读）；大图用设计列距 + 最小间距聚拢
      const colGap = isSmall
        ? Math.max(TOPO_SMALL_COL_GAP_MIN, innerW / cols)
        : mode === "dialog"
        ? TOPO_DIALOG_COL_GAP
        : TOPO_INLINE_COL_GAP;
      const minGap = isSmall
        ? 0
        : mode === "dialog"
        ? TOPO_DIALOG_MIN_GAP
        : TOPO_INLINE_MIN_GAP;
      const key = [
        mode,
        Math.round(colGap),
        minGap,
        layers,
        nodeCount,
        Math.round(innerW),
        Math.round(innerH),
      ].join("|");
      if (this._topoLayoutKey === key && this._topoLayout) return this._topoLayout;
      // 先探一次横向宽度（x 只由 colGap/minGap 决定，与层距无关）
      const probe = buildTopology(this.links, {
        colGap,
        layerGap: TOPO_LAYER_GAP_MIN,
        minGap,
      });
      const zoomW = Math.min(1, innerW / Math.max(1, probe.width));
      // 层间距按屏幕期望值反解：弹窗封顶避免 2~3 层被拉出大片空带
      const maxGapScreen =
        mode === "dialog"
          ? TOPO_LAYER_GAP_SCREEN_DIALOG
          : TOPO_LAYER_GAP_SCREEN_INLINE;
      const gapScreen = Math.min(maxGapScreen, innerH / rows);
      const layerGap = Math.max(
        TOPO_LAYER_GAP_MIN,
        gapScreen / Math.max(0.05, zoomW)
      );
      const layout =
        Math.abs(layerGap - TOPO_LAYER_GAP_MIN) < 0.01
          ? probe
          : buildTopology(this.links, { colGap, layerGap, minGap });
      const labelMax = Math.max(
        8,
        Math.min(TOPO_LABEL_MAX, Math.floor((colGap - 12) / TOPO_LABEL_CHAR_W))
      );
      const bboxW = Math.max(1, layout.width);
      const bboxH = Math.max(1, layout.height);
      const fitZoom = Math.max(
        0.01,
        Math.min(1, innerW / bboxW, innerH / bboxH)
      );
      const edgeWidth = isSmall
        ? TOPO_EDGE_WIDTH.small
        : mode === "dialog"
        ? TOPO_EDGE_WIDTH.dialog
        : TOPO_EDGE_WIDTH.inline;
      const res = {
        layout,
        isSmall,
        colGap,
        layerGap,
        labelMax,
        fitZoom,
        edgeWidth,
      };
      this._topoLayoutKey = key;
      this._topoLayout = res;
      return res;
    },

    // 节点直径：随连接数增长，但不超过列距的 56%（任何规模都不互相压）
    topoNodeSize(degree, mode, isSmall, colGap) {
      const m = isSmall
        ? TOPO_NODE_SIZE.small
        : mode === "dialog"
        ? TOPO_NODE_SIZE.dialog
        : TOPO_NODE_SIZE.inline;
      const size = Math.min(
        m.max,
        m.min + Math.sqrt(Math.max(0, degree || 0)) * m.k
      );
      return Math.max(m.min, Math.min(size, colGap * 0.56));
    },

    // 小图线上直出的 desc 文本（返回 null = 整体不直出，desc 只走悬浮卡片）
    buildEdgeDescTexts(layout, posMap, radiusMap, isSmall) {
      if (!isSmall) return null;
      const edges = (layout && layout.edges) || [];
      if (edges.length > TOPO_EDGE_LABEL_MAX_EDGES) return null;
      const out = {};
      for (let i = 0; i < edges.length; i += 1) {
        const e = edges[i];
        if (!e.desc) continue;
        const a = posMap.get(e.source);
        const b = posMap.get(e.target);
        if (!a || !b) return null;
        const ra = radiusMap.get(e.source) || 0;
        const rb = radiusMap.get(e.target) || 0;
        const len =
          Math.sqrt(
            (a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1])
          ) -
          ra -
          rb;
        const budget = Math.min(len - TOPO_EDGE_LABEL_PAD, TOPO_EDGE_LABEL_MAX_W);
        if (budget < TOPO_EDGE_LABEL_MIN_W) return null;
        out[i] = fitText(e.desc, budget).text;
      }
      return out;
    },

    // 计算当前缩放/位置下「放得下」的节点名集合：
    //   - 节点名字号屏幕恒定 11px（世界字号 = 11 / zoom），所以放大后间距变大、能容纳更多名字
    //   - 贪心放置：连接数大的 hub 优先，名字不与已选名字、不与任何节点重叠才显示
    computeVisibleLabelIds(state, zoom) {
      if (!zoom || zoom < TOPO_LABEL_SHOW_ZOOM) return new Set();
      const out = new Set();
      const boxes = [];
      const pad = 2 / zoom;
      const lineH = TOPO_NODE_LABEL_LINE_H / zoom;
      const dist = TOPO_NODE_LABEL_DISTANCE;
      const order = state.labelOrder || state.nodeIds;
      for (let oi = 0; oi < order.length; oi += 1) {
        const id = order[oi];
        const p = state.posMap.get(id);
        if (!p) continue;
        const r = state.radiusMap.get(id) || 4;
        const text = (state.labelTexts && state.labelTexts.get(id)) || id;
        // 屏幕字号恒 11px ⇒ 世界宽度 = 屏幕宽度 / zoom
        const w = estimateTextWidth(text) / zoom;
        const top = p[1] + r + dist;
        const box = {
          x1: p[0] - w / 2 - pad,
          x2: p[0] + w / 2 + pad,
          y1: top - pad,
          y2: top + lineH + pad,
        };
        let hit = false;
        for (let i = 0; i < boxes.length; i += 1) {
          const b = boxes[i];
          if (box.x1 < b.x2 && b.x1 < box.x2 && box.y1 < b.y2 && b.y1 < box.y2) {
            hit = true;
            break;
          }
        }
        if (hit) continue;
        for (let k = 0; k < state.nodeIds.length; k += 1) {
          const nid = state.nodeIds[k];
          const np = state.posMap.get(nid);
          if (!np) continue;
          const nr = state.radiusMap.get(nid) || 4;
          if (
            np[0] + nr > box.x1 &&
            np[0] - nr < box.x2 &&
            np[1] + nr > box.y1 &&
            np[1] - nr < box.y2
          ) {
            hit = true;
            break;
          }
        }
        if (hit) continue;
        boxes.push(box);
        out.add(id);
      }
      return out;
    },

    // 缩放 / 重置 / 拖拽后统一刷新节点名：字号按屏幕恒定 11px，显隐按碰撞贪心
    updateTopoLabels(state) {
      if (!state || !state.graph) return;
      const graph = state.graph;
      const zoom = graph.getZoom() || 1;
      const fontSize = TOPO_NODE_FONT / zoom;
      const visible = this.computeVisibleLabelIds(state, zoom);
      const prev = state.visibleLabelIds || new Set();
      graph.setAutoPaint(false);
      state.nodeIds.forEach((id) => {
        const item = graph.findById(id);
        if (!item) return;
        const group = item.getContainer();
        const label = group
          .getChildren()
          .find((s) => s.get("name") === "topo-node-label");
        if (label) label.attr("fontSize", fontSize);
        const want = visible.has(id);
        if (want !== prev.has(id)) {
          graph.setItemState(item, "show-label", want);
        }
      });
      state.visibleLabelIds = visible;
      state.showLabels = visible.size > 0;
      graph.setAutoPaint(true);
      graph.paint();
      if (state.mode === "inline" && this.inlineNodeLabels !== state.showLabels) {
        this.inlineNodeLabels = state.showLabels;
      }
    },

    // ---------- 画布交互（自定义命中测试，和原实现同一套手感） ----------
    onTopoMouseDown(state, e) {
      if (e.button !== 0) return;
      const hit = this.hitTestTopo(state, e.clientX, e.clientY);
      const local = this.topoEventLocal(state, e);
      state.down = { hit, x: local[0], y: local[1], moved: false };
      if (hit && hit.type === "node") {
        const p = state.posMap.get(hit.id);
        const gp = state.graph.getPointByClient(e.clientX, e.clientY);
        state.drag = { id: hit.id, dx: p[0] - gp.x, dy: p[1] - gp.y, moved: false };
        state.pan = null;
        state.el.style.cursor = "grabbing";
      } else {
        state.pan = { x: local[0], y: local[1], moved: false };
        state.drag = null;
        state.el.style.cursor = "grabbing";
      }
      if (e.preventDefault) e.preventDefault();
    },

    onTopoMouseMove(state, e) {
      if (!state || !state.graph) return;
      const local = this.topoEventLocal(state, e);
      if (state.down && !state.down.moved) {
        if (
          Math.abs(local[0] - state.down.x) > 4 ||
          Math.abs(local[1] - state.down.y) > 4
        ) {
          state.down.moved = true;
          this.clearTopoHover(state.mode, true);
        }
      }
      if (state.drag) {
        const gp = state.graph.getPointByClient(e.clientX, e.clientY);
        const nx = gp.x + state.drag.dx;
        const ny = gp.y + state.drag.dy;
        state.posMap.set(state.drag.id, [nx, ny]);
        const item = state.graph.findById(state.drag.id);
        if (item) state.graph.updateItem(item, { x: nx, y: ny });
        // 小图上的 desc 标签跟着节点走
        if (state.edgeLabelIdx.length) this.refreshTopoEdgeLabels(state, state.drag.id);
        if (!state.drag.moved) {
          state.drag.moved = true;
          this.markTopoDirty(state.mode);
        }
        return;
      }
      if (state.pan) {
        const dx = local[0] - state.pan.x;
        const dy = local[1] - state.pan.y;
        if (!state.pan.moved) state.pan.moved = true;
        state.pan.x = local[0];
        state.pan.y = local[1];
        state.graph.translate(dx, dy);
        this.markTopoDirty(state.mode);
        return;
      }
      if (state.pinned) return;
      const hit = this.hitTestTopo(state, e.clientX, e.clientY);
      this.updateTopoHover(state, hit);
    },

    onTopoMouseUp(state, e) {
      if (!state || !state.down) return;
      const isClick = !state.down.moved;
      const click = isClick ? state.down.hit : null;
      const dragMoved = !!(state.drag && state.drag.moved);
      state.down = null;
      state.drag = null;
      state.pan = null;
      state.el.style.cursor = "grab";
      if (isClick) this.toggleTopoHoverPin(state, click);
      else if (dragMoved) this.updateTopoLabels(state);
    },

    onTopoMouseLeave(state) {
      if (!state) return;
      if (state.drag || state.pan) {
        state.drag = null;
        state.pan = null;
        state.down = null;
        state.el.style.cursor = "grab";
      }
      if (state.pinned) return;
      state.hoverKey = "";
      this.showTopoHover(state, null, false);
      state.el.style.cursor = "grab";
    },

    onTopoWheel(state, e) {
      if (!state || !state.graph) return;
      const ev = e;
      if (ev.preventDefault) ev.preventDefault();
      const graph = state.graph;
      const zoom = graph.getZoom() || 1;
      const dir = ev.deltaY < 0 ? 1 : ev.deltaY > 0 ? -1 : 0;
      if (!dir) return;
      const next = Math.max(
        state.minZoom,
        Math.min(
          TOPO_ZOOM_MAX,
          zoom * (dir > 0 ? TOPO_ZOOM_STEP : 1 / TOPO_ZOOM_STEP)
        )
      );
      if (next === zoom) return;
      const local = this.topoEventLocal(state, ev);
      graph.zoomTo(next, { x: local[0], y: local[1] });
      this.markTopoDirty(state.mode);
      this.updateTopoLabels(state);
      this.clearTopoHover(state.mode, true);
      state.el.style.cursor = "grab";
    },

    // 命中测试：先测节点（节点压在连线上，优先命中半径内最近的），再按三次贝塞尔采样测连线
    hitTestTopo(state, clientX, clientY) {
      const p = state.graph.getPointByClient(clientX, clientY);
      const zoom = state.graph.getZoom() || 1;
      let node = null;
      let best = Infinity;
      state.posMap.forEach((pos, id) => {
        const r = state.radiusMap.get(id) || 4;
        const d = Math.sqrt(
          (pos[0] - p.x) * (pos[0] - p.x) + (pos[1] - p.y) * (pos[1] - p.y)
        );
        // 命中范围随缩放一起放大：屏幕上始终是「节点外 6px」
        if (d <= r + 6 / zoom && d < best) {
          best = d;
          node = id;
        }
      });
      if (node) return { type: "node", id: node };
      const tol = TOPO_HOVER_TOL / zoom;
      let edge = -1;
      let edgeDist = tol;
      for (let i = 0; i < state.edges.length; i += 1) {
        const d = this.distToTopoEdge(state, i, p.x, p.y);
        if (d < edgeDist) {
          edgeDist = d;
          edge = i;
        }
      }
      return edge >= 0 ? { type: "edge", index: edge } : null;
    },

    // 点到一条连线的距离：按 G6 cubic-vertical 曲线采样
    distToTopoEdge(state, index, x, y) {
      const ed = state.edges[index];
      const a = state.posMap.get(ed.source);
      const b = state.posMap.get(ed.target);
      if (!a || !b) return Infinity;
      const c1 = [a[0], a[1] + (b[1] - a[1]) / 2];
      const c2 = [b[0], b[1] - (b[1] - a[1]) / 2];
      let best = Infinity;
      let px = a[0];
      let py = a[1];
      for (let i = 1; i <= TOPO_HOVER_STEPS; i += 1) {
        const t = i / TOPO_HOVER_STEPS;
        const u = 1 - t;
        const qx =
          u * u * u * a[0] +
          3 * u * u * t * c1[0] +
          3 * u * t * t * c2[0] +
          t * t * t * b[0];
        const qy =
          u * u * u * a[1] +
          3 * u * u * t * c1[1] +
          3 * u * t * t * c2[1] +
          t * t * t * b[1];
        const d = distToSegment(x, y, [px, py], [qx, qy]);
        if (d < best) best = d;
        px = qx;
        py = qy;
      }
      return best;
    },

    // 连线中点（世界坐标）：正交折线按弧长取中点；曲线取两端点中点
    edgeMidpointWorld(state, index) {
      const ed = state.edges[index];
      const a = state.posMap.get(ed.source);
      const b = state.posMap.get(ed.target);
      if (!a || !b) return [0, 0];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.sqrt(dx * dx + dy * dy) || 1;
      const ra = state.radiusMap.get(ed.source) || 0;
      const rb = state.radiusMap.get(ed.target) || 0;
      const sx = a[0] + (dx / len) * ra;
      const sy = a[1] + (dy / len) * ra;
      const tx = b[0] - (dx / len) * rb;
      const ty = b[1] - (dy / len) * rb;
      return [(sx + tx) / 2, (sy + ty) / 2];
    },

    // 悬浮态：命中目标变了才动图（setOption / 高亮 / 卡片），没变直接返回
    updateTopoHover(state, hit) {
      if (state.pinned) return;
      const key = this.topoHoverKey(hit);
      if (key === state.hoverKey) return;
      state.hoverKey = key;
      this.showTopoHover(state, hit, false);
    },

    topoHoverKey(hit) {
      if (!hit) return "";
      return hit.type + ":" + (hit.type === "node" ? hit.id : hit.index);
    },

    // 生成并展示悬浮卡片（内容 + 定位 + 图形高亮）。pin=true 表示固定态
    showTopoHover(state, hit, pin) {
      if (!hit) {
        this.applyTopoFocus(state, null);
        this.clearTopoHover(state.mode);
        state.el.style.cursor = "grab";
        return;
      }
      this.applyTopoFocus(state, hit);
      if (hit.type === "node") {
        const info = state.nodeInfo.get(hit.id) || {};
        const meta = [];
        let members = [];
        if (info.isCluster) {
          const list = Array.isArray(info.clusterMembers)
            ? info.clusterMembers
            : [];
          // 悬浮（未固定）只显示紧凑信息，避免大卡片挡住图；点击固定后才展开完整成员名单
          members = pin ? list.slice() : [];
          meta.push(
            pin
              ? "集群节点 · 包含 " + list.length + " 个节点"
              : "集群节点 · 包含 " + list.length + " 个节点 · 点击查看"
          );
          if (typeof info.layer === "number") {
            meta.push("第 " + (info.layer + 1) + " 层");
          }
        } else {
          if (typeof info.layer === "number") {
            meta.push("第 " + (info.layer + 1) + " 层");
          }
          meta.push(
            "上游 " + (info.inDegree || 0) + " · 下游 " + (info.outDegree || 0)
          );
          if (info.isRoot) meta.push("入口节点");
        }
        const p = state.posMap.get(hit.id);
        const anchor = this.topoHoverAnchor(
          state,
          p,
          this.topoNodeOuterRadius(state, hit.id)
        );
        this.topoHover = this.placeTopoHover(
          state,
          p,
          {
            title: info.displayName || hit.id,
            meta,
            desc: "",
            members,
            pinned: !!pin,
          },
          anchor
        );
        this.refineTopoHoverPosition(this.topoHover);
        state.el.style.cursor = "move";
        return;
      }
      const ed = state.edges[hit.index];
      const meta = [];
      if (Math.abs(ed.depth || 0) > 1) meta.push("跨 " + Math.abs(ed.depth) + " 层");
      const srcInfo = state.nodeInfo.get(ed.source) || {};
      const dstInfo = state.nodeInfo.get(ed.target) || {};
      const mid = this.edgeMidpointWorld(state, hit.index);
      const anchor = this.topoHoverAnchor(state, mid, 0);
      this.topoHover = this.placeTopoHover(
        state,
        mid,
        {
          title:
            (srcInfo.displayName || ed.source) +
            " → " +
            (dstInfo.displayName || ed.target),
          meta,
          // 后端给了 desc 才显示，没给就是空串（模板里整段不出现）
          desc: ed.desc ? String(ed.desc) : "",
          pinned: !!pin,
        },
        anchor
      );
      this.refineTopoHoverPosition(this.topoHover);
      state.el.style.cursor = "pointer";
    },

    // 高亮命中目标：节点 → 上游（入边）琥珀 / 下游（出边）青蓝，其余整体淡出。
    // 用「状态 diff」只改动真正变化的元素（A→B 切换时绝大多数元素本来就该保持 dim），
    // 大图（125 节点 / 275 边）悬浮切换才不会卡
    applyTopoFocus(state, hit) {
      const graph = state.graph;
      const prevNodes = state.focusNodeStates || new Map();
      const prevEdges = state.focusEdgeStates || new Map();
      const nextNodes = new Map();
      const nextEdges = new Map();
      state.nodeIds.forEach((id) => nextNodes.set(id, ""));
      state.edges.forEach((ed, i) => nextEdges.set(i, ""));
      if (hit) {
        if (hit.type === "node") {
          const id = hit.id;
          const lit = new Set([id]);
          const adj = state.adjIndex.get(id) || [];
          adj.forEach((ei) => {
            const ed = state.edges[ei];
            lit.add(ed.source);
            lit.add(ed.target);
          });
          state.nodeIds.forEach((nid) => {
            if (nid === id) nextNodes.set(nid, "focus");
            else if (!lit.has(nid)) nextNodes.set(nid, "dim");
          });
          state.edges.forEach((ed, i) => {
            if (ed.source === id) nextEdges.set(i, "focusDown");
            else if (ed.target === id) nextEdges.set(i, "focusUp");
            else nextEdges.set(i, "dim");
          });
        } else {
          const idx = hit.index;
          const ed = state.edges[idx];
          state.nodeIds.forEach((nid) => {
            nextNodes.set(
              nid,
              nid === ed.source || nid === ed.target ? "focus" : "dim"
            );
          });
          state.edges.forEach((m, i) =>
            nextEdges.set(i, i === idx ? "active" : "dim")
          );
        }
      }
      let changed = false;
      graph.setAutoPaint(false);
      state.nodeIds.forEach((nid) => {
        const prev = prevNodes.get(nid) || "";
        const next = nextNodes.get(nid) || "";
        if (prev === next) return;
        changed = true;
        const item = graph.findById(nid);
        if (!item) return;
        if (prev) graph.setItemState(item, prev, false);
        if (next) graph.setItemState(item, next, true);
      });
      state.edges.forEach((ed, i) => {
        const prev = prevEdges.get(i) || "";
        const next = nextEdges.get(i) || "";
        if (prev === next) return;
        changed = true;
        const item = graph.findById(ed.id);
        if (!item) return;
        if (prev) graph.setItemState(item, prev, false);
        if (next) graph.setItemState(item, next, true);
      });
      state.focusNodeStates = nextNodes;
      state.focusEdgeStates = nextEdges;
      graph.setAutoPaint(true);
      if (changed) graph.paint();
    },

    // 单击命中目标 = 固定 / 取消固定卡片（固定期间冻结悬浮）
    toggleTopoHoverPin(state, hit) {
      const key = this.topoHoverKey(hit);
      const cur = this.topoHover;
      if (cur && cur.pinned && cur.mode === state.mode && cur.pinKey === key) {
        this.unpinTopoHover();
        return;
      }
      if (!hit) {
        this.unpinTopoHover();
        state.pinned = false;
        state.pinKey = "";
        state.hoverKey = "";
        this.applyTopoFocus(state, null);
        if (this.topoHover && this.topoHover.mode === state.mode) {
          this.topoHover = null;
        }
        state.el.style.cursor = "grab";
        return;
      }
      state.hoverKey = "";
      state.pinned = true;
      this.showTopoHover(state, hit, true);
      if (this.topoHover) {
        this.topoHover.pinKey = key;
        state.pinKey = key;
      }
    },

    // Esc 取消固定（卡片里是可复制的文字，按 Esc 收起来符合预期）
    onTopoKeydown(e) {
      const k = e && (e.key != null ? e.key : e.keyCode);
      if (k === "Escape" || k === "Esc" || k === 27) this.unpinTopoHover();
    },

    // 取消固定：卡片消失，并让下一次鼠标移动能重新判定悬浮
    unpinTopoHover() {
      const cur = this.topoHover;
      if (!cur || !cur.pinned) return;
      const state = this._topoStates && this._topoStates[cur.mode];
      if (state) {
        state.pinned = false;
        state.pinKey = "";
        state.hoverKey = "";
        this.applyTopoFocus(state, null);
        state.el.style.cursor = "grab";
      }
      this.topoHover = null;
    },

    // 复制卡片内容（标题 + 指标 + 描述 + 集群包含节点）
    copyTopoHover(card) {
      if (!card) return;
      const lines = [card.title];
      if (card.meta && card.meta.length) lines.push(card.meta.join(" · "));
      if (card.desc) lines.push(card.desc);
      if (card.members && card.members.length) {
        lines.push("包含节点：" + card.members.join("、"));
      }
      this.copyPlainText(lines.join("\n"));
    },

    // 纯文本复制（悬浮卡片、链路 JSON 共用）。
    // 内网是 http，navigator.clipboard 在非安全上下文里不可用，必须有 execCommand 兜底
    copyPlainText(text) {
      const content = String(text == null ? "" : text);
      const done = () => this.$message.success("已复制");
      const fallback = () => {
        const ta = document.createElement("textarea");
        ta.value = content;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.top = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        let ok = false;
        try {
          ok = document.execCommand("copy");
        } catch (e) {
          ok = false;
        }
        document.body.removeChild(ta);
        if (ok) done();
        else this.$message.warning("复制失败，请手动选中文字复制");
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(content).then(done).catch(fallback);
      } else {
        fallback();
      }
    },

    // 锚点在画布内的屏幕包围盒：节点传外轮廓半径（世界单位），连线传 0 表示点锚
    topoHoverAnchor(state, worldPos, radiusWorld) {
      const client = state.graph.getClientByPoint(worldPos[0], worldPos[1]);
      const rect = state.el.getBoundingClientRect();
      const ax = client.x - rect.left;
      const ay = client.y - rect.top;
      const zoom = state.graph.getZoom() || 1;
      const r = Math.max(0, radiusWorld || 0) * zoom;
      return {
        ax,
        ay,
        left: ax - r,
        right: ax + r,
        top: ay - r,
        bottom: ay + r,
      };
    },

    // 节点外轮廓半径（世界单位）：radiusMap 是节点半径，root 节点还有一圈外环
    topoNodeOuterRadius(state, id) {
      const radius = state.radiusMap.get(id) || 4;
      return radius + Math.max(3, radius * 0.28);
    },

    // 按「锚点包围盒 + 固定间距」算卡片位置：优先上方 → 下方 → 右侧/左侧 → 夹取兜底。
    // 上下/左右都按完整卡片尺寸避让，保证卡片不压到节点本身
    computeHoverPos(anchor, cw, ch, W, H) {
      const gap = TOPO_HOVER_GAP;
      const pad = 8;
      const maxLeft = Math.max(pad, W - cw - pad);
      const maxTop = Math.max(pad, H - ch - pad);
      let left = Math.round(anchor.ax - cw / 2);
      left = Math.max(pad, Math.min(maxLeft, left));
      // 1) 上方：卡片底边 = 节点顶边 - 固定间距
      const aboveTop = Math.round(anchor.top - gap - ch);
      if (aboveTop >= pad) return { left, top: aboveTop };
      // 2) 下方：卡片顶边 = 节点底边 + 固定间距
      const belowTop = Math.round(anchor.bottom + gap);
      if (belowTop <= maxTop) return { left, top: belowTop };
      // 3) 右侧 / 左侧：卡片边 = 节点边 + 固定间距，垂直方向居中并夹在画布内
      const sideTop = Math.max(
        pad,
        Math.min(maxTop, Math.round(anchor.ay - ch / 2))
      );
      const rightLeft = Math.round(anchor.right + gap);
      if (rightLeft <= maxLeft) return { left: rightLeft, top: sideTop };
      const leftLeft = Math.round(anchor.left - gap - cw);
      if (leftLeft >= pad) return { left: leftLeft, top: sideTop };
      // 4) 画布实在放不下（极小画布）：退回上下夹取
      return {
        left,
        top: Math.max(
          pad,
          Math.min(maxTop, aboveTop >= pad ? aboveTop : belowTop)
        ),
      };
    },

    // 卡片定位：先按估算尺寸落位，下一帧再按真实 DOM 尺寸校正（见 refineTopoHoverPosition）
    placeTopoHover(state, anchorWorld, content, anchor) {
      const W = state.el.clientWidth || state.W || 320;
      const H = state.el.clientHeight || state.H || 240;
      const CW = 268;
      const members = Array.isArray(content.members) ? content.members : [];
      // 行数 = 标题 1 + 底部提示 1 + meta 1 + desc（按每行 20 字估，最多 3 行）
      // + 集群节点的成员区（标题 1 行 + 最多显示 5 行，超出在卡片内滚动）
      const rows =
        2 +
        (content.meta.length ? 1 : 0) +
        (content.desc ? Math.min(3, Math.ceil(content.desc.length / 20)) : 0) +
        (members.length ? 1 + Math.min(5, members.length) : 0);
      const CH = 16 + rows * 19;
      const a = anchor || this.topoHoverAnchor(state, anchorWorld, 0);
      const pos = this.computeHoverPos(a, CW, CH, W, H);
      return {
        mode: state.mode,
        left: pos.left,
        top: pos.top,
        // 锚点包围盒（屏幕坐标）：卡片尺寸变化时按它重新算固定间距
        anchor: a,
        title: content.title,
        meta: content.meta,
        desc: content.desc,
        members,
        // 固定标记与固定目标（键存在就声明成响应式，后面改值才生效）
        pinned: !!content.pinned,
        pinKey: "",
      };
    },

    // 卡片渲染后用真实宽高再算一次位置：标题换行 / 成员名单展开后高度和估算不同，
    // 必须按真实尺寸校正，才能保证卡片与节点外轮廓之间始终是固定间距、不压节点
    refineTopoHoverPosition(card) {
      this.$nextTick(() => {
        if (!card || this.topoHover !== card) return;
        const el = this.$refs.topoHoverCard;
        const state = this._topoStates && this._topoStates[card.mode];
        if (!el || !state || !state.el) return;
        const rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const W = state.el.clientWidth || state.W || 320;
        const H = state.el.clientHeight || state.H || 240;
        const pos = this.computeHoverPos(
          card.anchor,
          rect.width,
          rect.height,
          W,
          H
        );
        if (pos.left !== card.left) card.left = pos.left;
        if (pos.top !== card.top) card.top = pos.top;
      });
    },

    markTopoDirty(mode) {
      if (!this.topoDirty[mode]) this.topoDirty[mode] = true;
    },

    // 收起悬浮卡片。force=false 时不动固定态；换组件 / 重绘 / 缩放平移传 force=true
    clearTopoHover(mode, force) {
      const state = this._topoStates && this._topoStates[mode];
      if (state && state.pinned && !force) return;
      if (state) {
        state.pinned = false;
        state.pinKey = "";
        state.hoverKey = "";
        this.applyTopoFocus(state, null);
      }
      if (this.topoHover && this.topoHover.mode === mode) this.topoHover = null;
    },

    // 小图里 desc 标签跟着被拖动的节点走
    refreshTopoEdgeLabels(state, nodeId) {
      if (!state.edgeLabelIdx || !state.edgeLabelIdx.length) return;
      state.edgeLabelIdx.forEach((ei) => {
        const m = state.edges[ei];
        if (nodeId && m.source !== nodeId && m.target !== nodeId) return;
        const item = state.graph.findById(m.id);
        if (item) state.graph.updateItem(item, { label: m.label });
      });
    },

    // 画布内边距。弹窗里留白大一些；页面内的小图贴边，别浪费空间
    topoPad(mode) {
      return mode === "dialog"
        ? { padX: 46, padY: 40 }
        : { padX: 18, padY: 16 };
    },

    // 打开链路关系图放大弹窗（弹窗内可缩放/平移）
    openTopoDialog() {
      this.clearTopoHover("inline", true);
      this.topoDialogVisible = true;
    },

    // 弹窗完全展开后再初始化图表（容器此时才有尺寸）
    onTopoDialogOpened() {
      this.$nextTick(() => this.renderTopoChart("dialog"));
    },

    onTopoDialogClose() {
      this.disposeTopoChart("dialog");
      this.clearTopoHover("dialog", true);
      this.topoDirty.dialog = false;
    },

    // 重置视图：被拖走的节点回到初始位置，画布缩放/平移回到初始适应视图，
    // 顺带清掉悬浮高亮和卡片
    resetTopoView(mode = "dialog") {
      const state = this._topoStates[mode];
      if (!state || !state.graph) return;
      const graph = state.graph;
      this.clearTopoHover(mode, true);
      graph.setAutoPaint(false);
      state.basePos.forEach((pos, id) => {
        state.posMap.set(id, [pos[0], pos[1]]);
        const item = graph.findById(id);
        if (item) graph.updateItem(item, { x: pos[0], y: pos[1] });
      });
      graph.setAutoPaint(true);
      if (state.edgeLabelIdx.length) this.refreshTopoEdgeLabels(state);
      graph.zoomTo(state.initialZoom);
      graph.fitCenter();
      this.updateTopoLabels(state);
      this.topoDirty[mode] = false;
      state.el.style.cursor = "grab";
      graph.paint();
    },

    // 容器尺寸变化后重排：布局和初始缩放都要按新尺寸重算，直接 resize 会拉伸变形
    scheduleInlineRedraw() {
      if (this._topoRedrawTimer) clearTimeout(this._topoRedrawTimer);
      this._topoRedrawTimer = setTimeout(() => {
        this._topoRedrawTimer = null;
        if (this.links.length) this.renderTopoChart("inline");
      }, 200);
    },

    // 窗口尺寸变化时重绘链路关系图（轴范围按新尺寸重算，直接 resize 会拉伸变形），
    // 并重新测量表格可用宽度（列宽跟着重算）
    handleResize() {
      if (this.links.length) this.renderTopoChart("inline");
      if (this.topoDialogVisible) this.renderTopoChart("dialog");
      this.measureTableWidth();
    },

    // 测量表格可用于分列的宽度：直接量 el-table__body-wrapper，
    // 它已经扣掉了竖向滚动条（正是 Element 计算列宽时用的那个宽度），不用靠内边距去估算
    measureTableWidth() {
      const panel = this.$refs.hostsPanel;
      if (!panel) return;
      const bodies = panel.querySelectorAll(".el-table__body-wrapper");
      let w = 0;
      for (let i = 0; i < bodies.length; i += 1) {
        if (bodies[i].clientWidth > 0) {
          w = bodies[i].clientWidth;
          break;
        }
      }
      // 表格还没渲染 / 集群全收起时量不到，退回按面板宽度估算（内边距 8+8、内容区 10+10、边框与滚动条再留 20）
      if (!w) w = panel.clientWidth - 56;
      if (w > 0 && w !== this.tableWidth) this.tableWidth = w;
    },

    // 卡片渲染后才能拿到 DOM：监听卡片宽度变化（窗口缩放、侧边栏折叠都覆盖），
    // 监听卡片而不是面板 —— 卡片宽度由 flex 决定，不受表格滚动条出现/消失影响，不会来回抖
    observeHostsCard() {
      const el = this.$refs.hostsCard;
      if (!el || !window.ResizeObserver) return;
      if (!this.panelObserver) {
        this.panelObserver = new ResizeObserver(() => {
          this.measureTableWidth();
          // 链路卡片与主机卡片同排，宽度变化时拓扑图要按新画布重排
          this.scheduleInlineRedraw();
        });
      }
      this.panelObserver.observe(el);
    },

    // 主机列表的默认展开策略：**只展开第一个集群**，其余收起。
    // 生产上单个组件下可能有几百个集群（如 HAPROXY 310 个），全部展开会让左侧列表
    // 拉得极长、右侧链路图一次画上百节点上千条线 —— 既难看又卡；只开第一个，
    // 图上的规模就和「当前关注的那个集群」一致，要看别的再手动展开 / 一键展开。
    // 「第一个」= 主机列表里第一个**可见**的集群（搜索过滤后），保证展开的那个一定在眼前
    defaultOpenClusters() {
      const first = this.filteredGroups[0];
      if (first) return [first.name];
      // 搜索把当前组件的集群全过滤掉了：仍按组件里的第一个兜底，
      // 否则右侧链路图会退化成「左侧集群都收起了」的空态
      return this.activeClusters.length ? [this.activeClusters[0]] : [];
    },

    // 切换组件类型：左侧主机列表联动筛选（默认**只展开第一个集群**），
    // 右侧链路图也换成「这个组件下集群发出的链路」；重复点同一个组件不用重算
    selectComponent(name) {
      const changed = name !== this.activeComponent;
      this.activeComponent = name;
      // activeClusters 是 computed，跟着 activeComponent 走 —— 换组件就重置成「只开第一个」
      this.openClusters = this.defaultOpenClusters();
      // 换组件后旧集群的「已挂载」标记全部作废，只保留新组件默认展开的那个
      this.mountedClusters = this.openClusters.slice();
      if (changed) this.applyComponentLinks();
    },

    // 集群是否展开 —— 模板里用它做 v-if 懒渲染（只有展开的集群才建 el-table）。
    // el-collapse 的内容默认是 v-show，收起时表格照样在 DOM 里；生产上一个组件
    // 几百个集群就是几百个 el-table，切组件时全量重建会卡好几秒
    isClusterOpen(name) {
      return this.openClusters.indexOf(name) >= 0;
    },

    // 表格是否已经建出来（第二层懒加载）：展开但还在屏外的集群只渲染占位块
    isClusterMounted(name) {
      return this.mountedClusters.indexOf(name) >= 0;
    },

    // 占位块高度：按真实表格量出来的尺寸估算（41px 表头 + 37px/行，上限 = max-height 320）。
    // ⚠️ 必须和 SCSS 里 contain-intrinsic-size 的口径一致（那边按 42+26+294 估），
    // 估算偏了滚动条会随挂载跳动
    placeholderStyle(cluster) {
      const rows = (cluster.hosts && cluster.hosts.length) || 1;
      return { height: Math.min(320, 41 + rows * 37) + "px" };
    },

    // 视口观察器：占位块滚进视口 400px 内，就把对应集群标记成「已挂载」换成真表格。
    // root 必须用主机列表的滚动容器（面板是内部滚动的），不是 window。
    // ⚠️ root 变了必须重建观察器，不能只判「有没有实例」就返回缓存：
    // 每次查询 loading=true 时内容区被 v-if 整体换成加载态，hostsPanel 这个 DOM 会
    // 连同旧 root 一起销毁重建；观察器还盯着已脱离文档的旧 root 时，交叉计算恒为 0，
    // 占位块会永久停在「滚动到此加载主机明细」——而默认展开的首个集群因为已在
    // mountedClusters 里、直接建表，看不出异常，只有收起再展开 / 展开其他集群才暴露
    ensureClusterObserver() {
      const root = this.$refs.hostsPanel;
      if (!root) return null;
      if (this._clusterObserver && this._clusterObserverRoot === root) {
        return this._clusterObserver;
      }
      if (!window.IntersectionObserver) return null;
      if (this._clusterObserver) {
        this._clusterObserver.disconnect();
        this._clusterObserver = null;
      }
      // 新面板里的占位块可能带着旧观察器留下的标记（DOM 复用/缓存），
      // 清掉才能重新 observe
      const stale = root.querySelectorAll(".profile-cluster__loading");
      for (let i = 0; i < stale.length; i += 1) {
        stale[i].__spObserved = false;
      }
      // 回调里用局部变量而不是 this._clusterObserver：重建后实例已换，
      // 闭包若读 this 会去 unobserve 一个不相干的观察器
      const observer = new IntersectionObserver(
        (entries) => {
          const add = [];
          entries.forEach((e) => {
            if (!e.isIntersecting) return;
            const name = e.target.getAttribute("data-cluster");
            if (name && this.mountedClusters.indexOf(name) < 0) add.push(name);
            observer.unobserve(e.target);
          });
          if (add.length) {
            this.mountedClusters = this.mountedClusters.concat(add);
          }
        },
        { root, rootMargin: "400px 0px" }
      );
      this._clusterObserver = observer;
      this._clusterObserverRoot = root;
      return observer;
    },

    // 每次渲染后把还没被观察的占位块挂上去。
    // rAF 节流：updated 里直接扫 DOM 会和 Vue 的渲染互相拖慢
    observeClusterPlaceholders() {
      if (this._placeholderRaf) return;
      this._placeholderRaf = window.requestAnimationFrame(() => {
        this._placeholderRaf = 0;
        const panel = this.$refs.hostsPanel;
        if (!panel) return;
        const obs = this.ensureClusterObserver();
        if (!obs) {
          // 老浏览器没有 IntersectionObserver：退回「展开即建表」，不能留一片空白
          if (this.mountedClusters.length !== this.filteredGroups.length) {
            this.mountedClusters = this.filteredGroups.map((g) => g.name);
          }
          return;
        }
        const list = panel.querySelectorAll(".profile-cluster__loading");
        for (let i = 0; i < list.length; i += 1) {
          const el = list[i];
          if (!el.__spObserved) {
            el.__spObserved = true;
            obs.observe(el);
          }
        }
      });
    },

    // 展开/收起集群（非手风琴，value 为展开的集群名数组）。
    // 这是主机列表和右侧链路图的联动点：收起一个集群，它的节点和连线也从图上消失
    onClusterToggle(val) {
      this.setOpenClusters(val || []);
    },

    // 设置展开的集群并刷新链路图。集合没变（比如 el-collapse 回吐同一个值）就不重算，
    // 否则每次点折叠头都会白重建一遍拓扑
    setOpenClusters(names) {
      const next = (Array.isArray(names) ? names : []).slice();
      const open = this.openClusters;
      const same =
        next.length === open.length && next.every((n) => open.indexOf(n) >= 0);
      if (same) return;
      this.openClusters = next;
      // 收起的集群把「已挂载」标记一起撤掉：否则下次再展开会瞬间重建全部表格（又卡回去）
      if (this.mountedClusters.length) {
        const kept = this.mountedClusters.filter((n) => next.indexOf(n) >= 0);
        if (kept.length !== this.mountedClusters.length) {
          this.mountedClusters = kept;
        }
      }
      this.applyComponentLinks();
    },

    // 一键收起 / 一键展开（全展开时收起，否则全部展开）
    toggleAllClusters() {
      this.setOpenClusters(
        this.allClustersExpanded ? [] : this.activeClusters.slice()
      );
    },

    // ============ 组件配套操作（下载配置 / 读取文件 / 读取链路） ============
    // 折叠头里按钮容器的 click：本身不做事，只是把冒泡在这里截断
    // （modifier 已经 stopPropagation，函数体留空即可，写成空函数是为了可读）
    blockBubble() {},

    // loading 的 key：一个集群 + 一个动作一把锁
    cfgKey(name, action) {
      return name + "|" + action;
    },

    isCfgLoading(name, action) {
      return !!this.cfgLoading[this.cfgKey(name, action)];
    },

    // 按钮图标：请求中显示转圈，空闲显示各自图标
    cfgActionIcon(name, action, idleIcon) {
      return this.isCfgLoading(name, action) ? "el-icon-loading" : idleIcon;
    },

    // 用 $set/$delete 增删 key —— 直接赋值新 key 在 Vue 2 里不是响应式的，
    // 按钮的 loading 图标和 disabled 都不会变
    setCfgLoading(name, action, val) {
      const key = this.cfgKey(name, action);
      if (val) this.$set(this.cfgLoading, key, true);
      else this.$delete(this.cfgLoading, key);
    },

    // 三个接口共用的参数：systemId 从页面取，module = 组件拓扑名，clusterName = 主机列表（集群）名
    cfgParams(cluster) {
      return {
        systemId: this.systemId,
        module: this.activeComponent,
        clusterName: cluster ? cluster.name : "",
      };
    },

    // 统一前置校验：该动作已经在跑 / 没有 systemId 都不发请求
    cfgReady(cluster, action) {
      if (this.isCfgLoading(cluster.name, action)) return false;
      if (!this.systemId) {
        this.$message.warning("缺少系统标识，请重新查询系统画像");
        return false;
      }
      return true;
    },

    // 按钮 1：从源端下载资源配置至本地（refresh 默认 1）
    onDownloadConfig(cluster) {
      if (!this.cfgReady(cluster, "download")) return;
      this.setCfgLoading(cluster.name, "download", true);
      downloadConfigToLocal(Object.assign(this.cfgParams(cluster), { refresh: 1 }))
        .then((res) => {
          // 接口把结果文案放在 data 里（形如 "node: xxx successs"），原样提示给用户
          const text =
            (res && res.data) || (res && res.msg) || "已从源端下载资源配置";
          this.$message({
            message: String(text),
            type: "success",
            duration: 4000,
            showClose: true,
          });
        })
        .catch(() => {
          this.$message.error("从源端下载资源配置失败");
        })
        .finally(() => {
          this.setCfgLoading(cluster.name, "download", false);
        });
    },

    // 按钮 2：组件配套文件读取 —— data 数组进弹窗，一个文件一个 tab
    onReadConfig(cluster) {
      if (!this.cfgReady(cluster, "readconfig")) return;
      this.setCfgLoading(cluster.name, "readconfig", true);
      readComponentConfig(this.cfgParams(cluster))
        .then((res) => {
          const list = this.cfgFileList(res);
          if (!list.length) {
            this.$message.warning("未读取到组件配套文件");
            return;
          }
          this.cfgFiles = list;
          this.cfgFileTab = "0";
          this.cfgFileMsg = (res && res.msg) || "";
          this.cfgFileCluster = cluster.name;
          this.cfgFileDialogVisible = true;
        })
        .catch(() => {
          this.$message.error("组件配套文件读取失败");
        })
        .finally(() => {
          this.setCfgLoading(cluster.name, "readconfig", false);
        });
    },

    // 配置文件列表：正常是 data 数组（[{ filename, content }]）；
    // 兜底兼容 data 为 JSON 字符串、或载荷放在 rows 里的情况，取不到就返回空数组。
    // 每个文件额外挂一个 json 字段：content 是「JSON 文本」时放 parse 后的对象，
    // 否则为 null —— 模板据此决定用 json-viewer 还是 <pre>，不用在渲染里反复 parse
    cfgFileList(res) {
      let raw =
        res && res.data !== undefined && res.data !== null
          ? res.data
          : res && res.rows;
      if (typeof raw === "string") {
        try {
          raw = JSON.parse(raw);
        } catch (e) {
          raw = null;
        }
      }
      if (!Array.isArray(raw)) return [];
      return raw
        .filter((f) => f && typeof f === "object")
        .map((f) => ({
          filename: f.filename,
          content: f.content,
          json: this.cfgJsonOfContent(f.content),
        }));
    },

    // 判断 content 是不是「JSON 内容」：对象/数组直接认；字符串先看首字符
    // （`{` / `[`）再 try parse —— 纯数字、纯字符串、yaml、nginx.conf 都不会被误判。
    // parse 失败就返回 null，走原来的原样文本展示，绝不因为解析失败吞掉内容
    cfgJsonOfContent(content) {
      if (content && typeof content === "object") return content;
      if (typeof content !== "string") return null;
      const s = content.trim();
      if (!s || (s.charAt(0) !== "{" && s.charAt(0) !== "[")) return null;
      try {
        const parsed = JSON.parse(s);
        return parsed && typeof parsed === "object" ? parsed : null;
      } catch (e) {
        return null;
      }
    },

    // tab 里的文件内容：字符串**原样输出**（\n \t 就是后端的排版，绝不重排）；
    // 万一后端把 content 给成对象，才转成带缩进的 JSON 文本
    cfgFileText(file) {
      const c = file && file.content;
      if (typeof c === "string") return c;
      if (c === undefined || c === null) return "";
      try {
        return JSON.stringify(c, null, 2);
      } catch (e) {
        return String(c);
      }
    },

    // 当前 tab 对应的文件（复制按钮、顶部提示都跟着 tab 走）
    // 一键复制当前文件内容：JSON 型给格式化后的 json（粘出来可读），文本型给原文
    cfgFileCopyText(file) {
      if (file && file.json) {
        try {
          return JSON.stringify(file.json, null, 2);
        } catch (e) {
          /* 落到下面的原文兜底 */
        }
      }
      return this.cfgFileText(file);
    },

    copyCfgFile() {
      const file = this.cfgCurrentFile;
      if (!file) return;
      this.copyPlainText(this.cfgFileCopyText(file));
    },

    // 按钮 3：读取配置文件中的链路信息 —— data 是 JSON，弹窗里用 json-viewer 展示
    onReadLink(cluster) {
      if (!this.cfgReady(cluster, "readlink")) return;
      this.setCfgLoading(cluster.name, "readlink", true);
      readComponentLink(this.cfgParams(cluster))
        .then((res) => {
          const data = this.cfgJsonValue(res && res.data);
          if (data === null || data === undefined) {
            this.$message.warning("未读取到链路信息");
            return;
          }
          this.cfgLinkData = data;
          this.cfgLinkCluster = cluster.name;
          this.cfgLinkDialogVisible = true;
        })
        .catch(() => {
          this.$message.error("读取配置文件中的链路信息失败");
        })
        .finally(() => {
          this.setCfgLoading(cluster.name, "readlink", false);
        });
    },

    // 链路 JSON：正常是对象；后端若把 JSON 序列化成字符串，解析回来再展示
    cfgJsonValue(raw) {
      if (typeof raw !== "string") return raw;
      const s = raw.trim();
      if (!s) return null;
      try {
        return JSON.parse(s);
      } catch (e) {
        return raw;
      }
    },

    // 一键复制整段 JSON（缩进 2 空格，粘出来就是可读的 json）
    copyCfgLinkJson() {
      const data = this.cfgLinkData;
      let text = "";
      try {
        text = JSON.stringify(data, null, 2);
      } catch (e) {
        text = String(data);
      }
      this.copyPlainText(text);
    },

    // 打开集群关系弹窗（数据来自 relationGroups computed）
    openRelationDialog() {
      this.relationDialogVisible = true;
    },

    // 构建主机列表列（全动态）：取集群内所有记录字段的并集，数据里有几个字段就展示几列，
    // 新增字段无需改代码；已知字段用中文表头，未收录的字段直接用英文 key 当表头。
    // 列宽不写死：按期望宽度等比压缩到当前表格可用宽度内 ——
    // 字段变多时只是列变窄 + 省略号，永远不会撑出横向滚动条
    buildColumns(hosts) {
      const keys = [];
      const seen = new Set();
      (hosts || []).forEach((h) =>
        Object.keys(h).forEach((k) => {
          if (!seen.has(k)) {
            seen.add(k);
            keys.push(k);
          }
        })
      );
      // 已知字段按 FIELD_ORDER 排序，未收录字段保持首次出现顺序排在最后
      keys.sort((a, b) => {
        const ia = FIELD_ORDER.indexOf(a);
        const ib = FIELD_ORDER.indexOf(b);
        if (ia === -1 && ib === -1) return 0;
        if (ia === -1) return 1;
        if (ib === -1) return -1;
        return ia - ib;
      });
      const metas = keys.map((k) => FIELD_COLUMNS[k] || {});
      const prefs = metas.map((m) => m.minWidth || DEFAULT_COLUMN_WIDTH);
      // 表格可用宽度（还没测量到就按 900 估一个），再留 4px 边框余量
      const budget = Math.max(320, (this.tableWidth || 900) - 4);
      // 列数特别多时，压缩下限也跟着降，保证“总宽 <= 可用宽度”这条能成立
      const floor = Math.min(MIN_COLUMN_WIDTH, Math.floor(budget / keys.length));
      const total = prefs.reduce((s, w) => s + w, 0);
      // 固定宽模式下的实际总宽（固定列用 fixedWidth，其余用 minWidth）；
      // 只有它塞得进容器才敢用固定宽 —— 否则整表退化成等比压缩，宁可列窄也不能出横向滚动条
      const roomyTotal = prefs.reduce((s, w, i) => s + (metas[i].fixedWidth || w), 0);
      const roomy = roomyTotal <= budget;
      const scale = roomy ? 1 : budget / total;
      const widths = prefs.map((w, i) => {
        if (roomy && metas[i].fixedWidth) return metas[i].fixedWidth;
        return Math.max(floor, Math.floor(w * scale));
      });
      // 压缩（或垫到下限）后还有零头超预算的话，从最宽的列往下削，直到正好塞进容器
      let sum = widths.reduce((s, w) => s + w, 0);
      while (sum > budget) {
        let widest = -1;
        widths.forEach((w, i) => {
          if (w > floor && (widest === -1 || w > widths[widest])) widest = i;
        });
        if (widest === -1) break; // 所有列都到下限，再削就没法看了
        widths[widest] -= 1;
        sum -= 1;
      }
      return keys.map((k, i) => ({
        prop: k,
        label: metas[i].label || k,
        // 短字段固定宽（富余时锁死不再被撑开），其余列 minWidth 自适应吃掉富余宽度
        width: roomy && metas[i].fixedWidth ? metas[i].fixedWidth : undefined,
        minWidth: widths[i],
      }));
    },

    machineType(mtype) {
      const map = { V: "虚拟机", P: "物理机" };
      return map[mtype] || mtype;
    },

    // 表头：列被压窄时用省略号，同时挂原生 title，悬浮可看完整字段名
    renderColumnHeader(h, { column }) {
      return h("span", { attrs: { title: column.label } }, column.label);
    },
  },
};
</script>

<style lang="scss" scoped>
/* ============ 设计变量 ============ */
$profile-bg: #f5f7fa; // 页面整体背景（极浅灰蓝，避免纯白）
$profile-card-bg: #fff; // 卡片背景
$profile-card-border: #ebeef5; // 卡片浅边框
$profile-card-radius: 10px; // 卡片圆角
$profile-card-shadow: 0 2px 12px 0 rgba(0, 0, 0, 0.06); // 卡片轻量阴影
$profile-stat-bg: #f8f9fa; // 极浅灰（标签兜底色）
$profile-accent: #409eff; // 主题蓝（Element 默认主色）

// 统计卡片：key → 强调色（左色条 + 图标色块 + 淡色渐变背景）
$stat-colors: (
  "component": #409eff,
  "cluster": #67c23a,
  "host": #e6a23c,
  "link": #9254de,
);

/* ============ 页面整体：一屏内，仅主机列表内部滚动 ============ */
.profile-page {
  padding: 20px;
  /* 高度拉满 app-main 内容区（84 = navbar 50 + tags-view 34；版权条已禁用，无额外补偿） */
  height: calc(100vh - 84px);
  min-height: 560px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: 12px;
  background: $profile-bg;
}

/* ============ 空状态：居中的搜索入口（未查询前展示） ============ */
.profile-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;

  &__icon {
    font-size: 44px;
    color: #c0c4cc;
    margin-bottom: 10px;
  }

  &__title {
    margin: 0 0 6px;
    font-size: 20px;
    font-weight: 700;
    color: #303133;
    letter-spacing: 2px;
  }

  &__hint {
    margin: 0;
    font-size: 12.5px;
    color: #909399;
  }

  &__search {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 24px;
  }

  &__input {
    width: 460px;
  }
}

/* ============ 加载/无数据状态 ============ */
.profile-state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: #909399;

  &__icon {
    font-size: 36px;
    margin-bottom: 12px;
  }

  p {
    margin: 0;
    font-size: 13px;
  }
}

/* ============ 系统切换弹窗 ============ */
.profile-switch {
  &__hint {
    margin: 0 0 12px;
    font-size: 12.5px;
    color: #909399;
  }

  &__row {
    display: flex;
    align-items: center;
    gap: 8px;

    .el-input {
      flex: 1;
    }
  }
}

/* ============ 顶部信息栏（单行）：系统信息 | 机房 | 简介 | 行内统计 ============ */
.profile-info {
  flex-shrink: 0;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 16px;
  background: $profile-card-bg;
  border: 1px solid $profile-card-border;
  border-radius: $profile-card-radius;
  box-shadow: $profile-card-shadow;

  /* 竖分隔线（分组：系统信息 / 机房 / 简介 / 统计） */
  &__divider {
    flex-shrink: 0;
    width: 1px;
    height: 20px;
    background: $profile-card-border;
  }

  /* 系统名称整体：可点击的切换入口，视觉权重最高 */
  &__switch {
    position: relative;
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 0;
    border: none;
    background: none;
    cursor: pointer;
    min-width: 0;
  }

  /* i 图标：绝对定位在名称左上方，不占布局空间 */
  &__info-icon {
    position: absolute;
    top: -2px;
    left: -16px;
    font-size: 12px;
    color: #909399;
  }

  &__name {
    max-width: 380px;
    font-size: 16px;
    font-weight: 700;
    color: #303133;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    transition: color 0.15s ease;
  }

  /* 悬停/聚焦时名称变主题蓝，提示可点击 */
  &__switch:hover .profile-info__name {
    color: $profile-accent;
  }

  /* 重要性级别：橙金色徽标 */
  &__level {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    height: 20px;
    padding: 0 8px;
    border-radius: 10px;
    background: #fdf6ec;
    border: 1px solid #faecd8;
    color: #e6a23c;
    font-size: 11px;
    font-weight: 700;
  }

  /* 机房/数据中心：宽度 = 内容宽度（随机房个数自适应），不参与压缩，压缩空间全部由简介提供 */
  &__rooms {
    flex: 0 0 auto;
    max-width: 960px; /* 极端兜底：机房过多时裁切，不撑爆信息栏 */
    display: flex;
    align-items: center;
    gap: 6px;
    overflow: hidden;
    white-space: nowrap;
  }

  &__room {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    gap: 6px;

    i {
      color: $profile-accent;
      font-size: 14px;
    }
  }

  &__room-label {
    color: #909399;
    font-size: 12px;
  }

  &__room-value {
    color: #606266;
    font-weight: 600;
    font-size: 13px;
  }

  &__dc {
    flex-shrink: 0;
  }

  /* 简介：最主要的可压缩区（可压至 60px 极限），单行省略，悬停 title 显示全部 */
  &__desc {
    flex: 1 1 auto;
    min-width: 60px;
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    overflow: hidden;
  }

  &__desc-label {
    flex-shrink: 0;
    color: #909399;
    font-size: 12px;
  }

  &__desc-text {
    flex: 1;
    min-width: 0;
    color: #606266;
    font-size: 12.5px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* 行内紧凑统计：图标 + 数字 + 短标签，不再使用大卡片 */
  .profile-stats-inline {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .profile-stat-inline {
    display: inline-flex;
    align-items: baseline;
    gap: 3px;

    i {
      font-size: 12px;
      color: #909399;
      align-self: center;
    }

    &__value {
      font-size: 15px;
      font-weight: 700;
      color: #303133;
      font-variant-numeric: tabular-nums;
    }

    &__label {
      font-size: 11.5px;
      color: #909399;
    }

    /* 指标图标沿用原统计颜色体系 */
    @each $key, $color in $stat-colors {
      &.is-#{$key} i {
        color: $color;
      }
    }
  }
}

/* ============ 组件拓扑区域：左侧标签 + 右侧集群关系 ============ */
.profile-topo {
  flex-shrink: 0;
  height: 90px;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 10px 16px;
  background: $profile-card-bg;
  border: 1px solid $profile-card-border;
  border-radius: $profile-card-radius;
  box-shadow: $profile-card-shadow;

  /* 左侧：标题 + 组件标签 */
  &__main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
  }

  &__head {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin-bottom: 8px;
  }

  &__title {
    font-size: 13px;
    font-weight: 700;
    color: #303133;
  }

  &__hint {
    font-size: 11.5px;
    color: #909399;
  }

  &__tags {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  /* 右侧：集群关系（title + nodes；选中组件无对应数据时显示空态）。
     高度不设 height: 100%，由父级 align-items: center 保证垂直居中 */
  &__relation {
    flex-shrink: 0;
    width: 520px;
    min-width: 0;
    padding-left: 16px;
    border-left: 1px dashed #dcdfe6;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 6px;

    &-title {
      flex-shrink: 0;
      font-size: 11.5px;
      color: #909399;
    }

    /* 标题行：撑满整块宽度，「集群关系」靠左、刷新图标贴右侧。
       用 head 而不是给 relation 加 padding，是为了图标在「有/无集群关系」两种状态下位置一致 */
    &-head {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
    }

    /* 刷新图标：小号描边圆形按钮，hover 才点亮，避免和「点击查看集群关系」抢注意力 */
    &-refresh {
      margin-left: auto;
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 22px;
      padding: 0;
      border: 1px solid #dcdfe6;
      border-radius: 50%;
      background: $profile-card-bg;
      color: #909399;
      cursor: pointer;
      transition: color 0.15s ease, border-color 0.15s ease,
        background 0.15s ease;

      i {
        font-size: 12px;
        line-height: 1;
      }

      &:hover:not(:disabled) {
        color: $profile-accent;
        border-color: $profile-accent;
        background: #ecf5ff;
      }

      &:disabled {
        color: #c0c4cc;
        border-color: #ebeef5;
        cursor: not-allowed;
      }
    }

    /* 文字按钮：点击后弹窗用表格展示集群关系明细 */
    &-btn {
      flex-shrink: 0;
      align-self: flex-start;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 0;
      border: none;
      background: none;
      font-size: 12.5px;
      color: $profile-accent;
      cursor: pointer;
      transition: color 0.15s ease;

      i {
        font-size: 12px;
      }

      &:hover {
        color: #2f8be8;
        text-decoration: underline;
      }
    }

    &-empty {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 12px;
      color: #c0c4cc;

      i {
        font-size: 13px;
      }
    }
  }
}

/* 集群关系弹窗内：desc 缺失时占位符 - 弱化显示 */
.profile-relation-desc--empty {
  color: #c0c4cc;
}

/* 组件标签：紧凑胶囊 + 数量角标；未选中统一灰白，选中态主题蓝 */
.profile-topo__tag {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px 4px 12px;
  border: 1px solid #dcdfe6;
  border-radius: 999px;
  background: $profile-card-bg;
  color: #606266;
  cursor: pointer;
  transition: all 0.15s ease;

  /* 选中态：统一 Nginx 蓝，不再按组件类型区分颜色 */
  &.is-active {
    background: #ecf5ff;
    border-color: $profile-accent;
    color: $profile-accent;
    box-shadow: 0 2px 8px 0 rgba(64, 158, 255, 0.25);
  }

  &__name {
    font-size: 12px;
    font-weight: 600;
    line-height: 1.2;
  }

  &__count {
    min-width: 16px;
    height: 16px;
    padding: 0 4px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 8px;
    font-size: 10.5px;
    font-weight: 600;
    background: rgba(0, 0, 0, 0.06);
  }
}

/* ============ 底部：主机列表（宽，动态列多）+ 链路关系图（窄） ============ */
.profile-bottom {
  flex: 1;
  min-height: 440px;
  display: flex;
  gap: 16px;
}

/* ---- 主机列表卡片 ---- */
.profile-hosts {
  flex: 13;
  min-width: 0;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  background: $profile-card-bg;
  border: 1px solid $profile-card-border;
  border-radius: $profile-card-radius;
  box-shadow: $profile-card-shadow;
  overflow: hidden;

  &__head {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px 16px 10px;
  }

  &__title {
    font-size: 14px;
    font-weight: 700;
    color: #303133;
  }

  &__count {
    font-size: 11.5px;
    color: #909399;
    background: $profile-stat-bg;
    padding: 1px 8px;
    border-radius: 8px;
    line-height: 18px;
  }

  /* 一键收起 / 一键展开：紧挨搜索框左边（搜索框自己 margin-left:auto，把它俩一起推到右边） */
  &__toggle {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 26px;
    padding: 0 10px;
    border: 1px solid $profile-card-border;
    border-radius: 6px;
    background: $profile-card-bg;
    color: #606266;
    font-size: 12px;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
    transition: all 0.15s ease;

    i {
      font-size: 13px;
      align-self: center;
    }

    &:hover:not(:disabled) {
      color: $profile-accent;
      border-color: $profile-accent;
      background: #ecf5ff;
    }

    &:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
  }

  &__search {
    width: 200px;
    margin-left: auto;
  }

  /* 集群折叠面板容器：多个集群展开时整体滚动（左右内边距收紧，给表格让出宽度） */
  &__panel {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 0 8px 12px;
  }

  &__empty {
    padding: 48px 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    color: #909399;
    font-size: 13px;

    i {
      font-size: 28px;
    }

    p {
      margin: 0;
    }
  }
}

/* ============ 集群折叠面板：每个集群一个可展开收起的表格 ============ */
/* 【Element 覆写】折叠面板改白卡：浅边框 + 圆角 */
::v-deep .profile-hosts__panel .el-collapse {
  border: none;
}

::v-deep .profile-hosts__panel .el-collapse-item {
  border: 1px solid $profile-card-border;
  border-radius: 8px;
  margin-bottom: 10px;
  overflow: hidden;
  background: $profile-card-bg;

  .el-collapse-item__header {
    background: linear-gradient(180deg, #f7fafd, #fff);
    padding: 0 14px;
    height: 42px;
    line-height: 42px;
    border-bottom: none;
    font-size: 12.5px;
    color: #303133;
  }

  /* 展开态：标题行淡蓝高亮 */
  &.is-active .el-collapse-item__header {
    background: #f5f9ff;

    .profile-cluster__count {
      background: #ecf5ff;
      color: $profile-accent;
    }
  }

  .el-collapse-item__wrap {
    border-bottom: none;
    background: #fff;
    /* 内容改 v-if 懒渲染后，展开的一瞬间表格还没建出来，el-collapse 的高度过渡
       读到的是 0 ⇒ 会把表格压成 0 高（看不见）。这里取消高度过渡，展开即显示；
       几百个集群的列表里，逐个展开动画本身也是负担 */
    max-height: none !important;
    /* 生产上一个组件动辄几百个集群（HAPROXY 310 个），一键展开时 310 个面板同时从
       display:none 变成 block，浏览器要把每个表格都布局一遍 —— 实测主线程阻塞 2.3s。
       屏外的面板跳过 layout/paint 后降到 0.8s（-73%）。
       contain-intrinsic-size 是「屏外时的占位高度」，必须和模板里占位块的高度
       （placeholderStyle：42px 标题 + 26px 内边距 + 41px 表头 + 37px/行）算出来一致，
       否则滚过之后真实高度替换估算值，滚动条会跳。auto 关键字会记住上次的真实高度 */
    content-visibility: auto;
    contain-intrinsic-size: auto 300px;
  }

  .el-collapse-item__content {
    padding: 12px 10px 14px;
  }

  /* 屏外占位块：高度由模板按行数内联给（贴真实表格高度），这里只管居中提示 */
  .profile-cluster__loading {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    box-sizing: border-box;
    color: #a8abb2;
    font-size: 12px;
    background: #fafbfc;
    border: 1px dashed #e4e7ed;
    border-radius: 6px;

    i {
      font-size: 13px;
    }
  }

  /* 【Element 覆写】表格：表头浅灰底、行 hover 淡蓝、去底部横线 */
  .el-table {
    &::before {
      display: none;
    }

    th.el-table__cell {
      background: #f5f7fa;
      color: #909399;
      font-weight: 600;
      font-size: 12px;
      padding: 8px 0;
      border-bottom: 1px solid #ebeef5;
    }

    td.el-table__cell {
      padding: 6px 0;
      font-size: 12.5px;
      color: #606266;
      border-bottom: 1px solid #ebeef5;
    }

    .el-table__row:hover > td.el-table__cell {
      background: #f5f9ff;
    }

    /* 动态列多、列被压窄时：单元格左右内边距收窄给文字让位 */
    th .cell,
    td .cell {
      padding-left: 8px;
      padding-right: 8px;
    }

    /* 表头单行长省略号（完整名称用原生 title 悬浮查看），避免表头折行撑高 */
    th .cell {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }
}

/* 集群标题：统一主题蓝圆点 + 集群名 + 台数徽标 */
.profile-cluster {
  /* 折叠头三列：左（圆点 + 集群名）· 中（组件配套操作按钮）· 右（记录数）。
     中间列是 auto，按钮永远落在正中间，不随集群名长短漂移；
     左右两列都 minmax(0,1fr) 才允许集群名省略号收缩 */
  &__head {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: center;
    flex: 1 1 auto;
    min-width: 0;
  }

  &__lead {
    display: flex;
    align-items: center;
    min-width: 0;
  }

  &__dot {
    display: inline-block;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    margin-right: 8px;
    flex-shrink: 0;
    background: $profile-accent;
  }

  &__title {
    font-weight: 600;
    color: #303133;
    margin-right: 10px;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* 三个操作按钮（只在 NGINX / HAPROXY / 微服务 / JAVA微服务 的集群头里出现） */
  &__actions {
    grid-column: 2;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 10px;
    flex-shrink: 0;
  }

  &__act {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    height: 22px;
    padding: 0 9px;
    border: 1px solid #dbe7f7;
    border-radius: 11px;
    background: #fff;
    color: $profile-accent;
    font-size: 11.5px;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
    transition: all 0.15s ease;

    i {
      font-size: 12px;
    }

    &:hover:not(:disabled) {
      background: #ecf5ff;
      border-color: $profile-accent;
    }

    &:disabled {
      cursor: not-allowed;
      opacity: 0.62;
    }
  }

  &__count {
    grid-column: 3;
    justify-self: end;
    font-size: 11px;
    font-weight: 400;
    color: #909399;
    background: $profile-stat-bg;
    border-radius: 8px;
    padding: 1px 8px;
    line-height: 18px;
    white-space: nowrap;
  }
}

/* 表格内主机名：图标 + 名称 */
.profile-host {
  display: inline-flex;
  align-items: center;
  gap: 6px;

  &__icon {
    color: #909399;
    font-size: 13px;
  }

  &__name {
    color: #303133;
    font-weight: 600;
  }
}

/* 机房：浅灰底标签 */
.profile-idc {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 8px;
  border-radius: 4px;
  background: $profile-stat-bg;
  color: #606266;
  font-size: 11px;
  font-weight: 500;
}

/* 主机类型：蓝/绿标签（V=虚拟机 / P=物理机） */
.profile-mtype {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 20px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 600;

  &.is-v {
    background: #ecf5ff;
    color: #409eff;
  }

  &.is-p {
    background: #f0f9eb;
    color: #67c23a;
  }
}

/* ---- 链路关系图 ---- */
.profile-link {
  flex: 7;
  min-width: 0;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  background: $profile-card-bg;
  border: 1px solid $profile-card-border;
  border-radius: $profile-card-radius;
  box-shadow: $profile-card-shadow;
  overflow: hidden;

  &__head {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px 16px 10px;
  }

  &__title {
    font-size: 14px;
    font-weight: 700;
    color: #303133;
  }

  /* 右侧操作区：提示文案 + 放大按钮 */
  &__actions {
    margin-left: auto;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  &__tip {
    font-size: 11.5px;
    color: #a6b1bf;
    white-space: nowrap;
  }

  /* 右上角图标按钮（重置视图 / 放大）：小图看整体，点开在大弹窗里看细节 */
  &__icon {
    width: 26px;
    height: 26px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid $profile-card-border;
    border-radius: 6px;
    background: $profile-card-bg;
    color: #606266;
    cursor: pointer;
    transition: all 0.15s ease;

    i {
      font-size: 13px;
      align-self: center;
    }

    &:hover {
      color: $profile-accent;
      border-color: $profile-accent;
      background: #ecf5ff;
    }
  }

  /* 图表容器：占满头部以下区域；浅色「蓝图」底 —— 极浅蓝渐变打底，叠一层淡蓝光晕，
     再铺点阵网格，和页面其它浅色卡片同一个色调。position: relative 给画布层和悬浮卡片做定位参照 */
  &__chart {
    position: relative;
    flex: 1;
    min-height: 0;
    margin: 0 16px 16px;
    border: 1px solid #e4edf9;
    border-radius: $profile-card-radius;
    overflow: hidden;
    background-color: #fbfdff;
    background-image:
      radial-gradient(circle, rgba(64, 158, 255, 0.13) 1px, transparent 1px),
      radial-gradient(
        ellipse at 50% 36%,
        rgba(64, 158, 255, 0.12) 0%,
        rgba(64, 158, 255, 0.03) 55%,
        rgba(255, 255, 255, 0) 76%
      ),
      linear-gradient(170deg, #fbfdff 0%, #f2f8fe 100%);
    background-size: 22px 22px, 100% 100%, 100% 100%;
  }

  /* G6 画布层：铺满容器、独立占一个节点（卡片必须是它的兄弟，不能放在里面） */
  &__canvas {
    position: absolute;
    left: 0;
    top: 0;
    width: 100%;
    height: 100%;
    user-select: none;
  }

  /* 无链路数据时的占位：和图表容器同一个盒子（虚线边框表示“待接入”），
     多宽多高都跟图表一致，接入真实图后不会跳版 */
  &__empty {
    flex: 1;
    min-height: 0;
    margin: 0 16px 16px;
    border: 1px dashed #cfe0f5;
    border-radius: $profile-card-radius;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    text-align: center;
    background: linear-gradient(175deg, #f8fbff 0%, #eff5fd 100%);

    i {
      font-size: 30px;
      color: #c3d7f0;
    }

    p {
      margin: 0;
      font-size: 13px;
      font-weight: 600;
      color: #7b8da8;
    }

    span {
      font-size: 11.5px;
      color: #a6b1bf;
    }
  }

  /* 当前链路图的归属组件：和计数徽标同排，视觉上比标题弱、比计数强 */
  &__scope {
    flex-shrink: 0;
    max-width: 140px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 11.5px;
    font-weight: 600;
    color: $profile-accent;
    background: #ecf5ff;
    border: 1px solid #d4e8ff;
    padding: 1px 8px;
    border-radius: 8px;
    line-height: 18px;
  }

  /* 链路/集群计数徽标 */
  &__count {
    font-size: 11px;
    color: #909399;
    background: $profile-stat-bg;
    padding: 1px 8px;
    border-radius: 8px;
    line-height: 18px;
  }
}

/* ============ 链路图悬浮卡片（节点 / 连线，小图与弹窗共用） ============ */
.profile-hover {
  position: absolute;
  z-index: 6;
  max-width: 268px;
  padding: 8px 10px 9px;
  border: 1px solid #e2ecfa;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.97);
  box-shadow: 0 8px 24px rgba(31, 66, 116, 0.16);
  color: #303133;
  /* 跟随态：卡片浮在画布上，但绝不能挡住命中测试 —— 否则鼠标压到卡片上悬浮态就断了 */
  pointer-events: none;

  /* 固定态（单击节点/连线后）：卡片接收鼠标事件，文字可选中、可点复制/关闭按钮。
     固定期间本来就不跟随鼠标，所以不再有「挡住命中测试」的问题 */
  &.is-pinned {
    pointer-events: auto;
    cursor: auto;
    user-select: text;
    border-color: #c3dbf8;
    box-shadow: 0 10px 28px rgba(31, 66, 116, 0.22);
  }

  /* 标题 + 右侧两个小按钮 */
  &__head {
    display: flex;
    align-items: flex-start;
    gap: 4px;
  }

  &__title {
    flex: 1;
    min-width: 0;
    font-size: 12px;
    font-weight: 600;
    line-height: 1.45;
    word-break: break-all;
    /* 固定态要能划选，这里显式放开（全局样式里可能有 user-select 限制） */
    user-select: text;
  }

  /* 复制 / 关闭：只有固定态才出现，弱化成灰色小图标，不抢标题 */
  &__act {
    flex: none;
    width: 18px;
    height: 18px;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: #a0a6b0;
    font-size: 12px;
    line-height: 18px;
    text-align: center;
    cursor: pointer;

    &:hover {
      background: #eef4fd;
      color: #2f74c0;
    }
  }

  &__meta {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
    margin-top: 5px;
    font-size: 11px;
    color: #909399;
  }

  /* 集群节点：包含的 snode 名单（固定后可滚动查看 / 选中复制） */
  &__members {
    margin-top: 6px;
    padding-top: 6px;
    border-top: 1px dashed #e8eef7;
  }

  &__members-title {
    font-size: 11px;
    line-height: 1.5;
    color: #8a94a6;
  }

  &__members-list {
    margin: 2px 0 0;
    padding: 0;
    list-style: none;
    max-height: 90px;
    overflow-y: auto;
    font-size: 11px;
    line-height: 18px;
    color: #4d6785;
    user-select: text;

    li {
      word-break: break-all;
    }
  }

  /* 链路描述：后端返回 desc 字段才出现，没有就整段不渲染 */
  &__desc {
    margin: 6px 0 0;
    padding-top: 6px;
    border-top: 1px dashed #e8eef7;
    font-size: 11.5px;
    line-height: 1.55;
    color: #606266;
    word-break: break-all;
    user-select: text;
  }

  /* 底部提示：跟随态提示「可以点我固定」，固定态提示怎么取消。
     两种状态都占一行，卡片高度不变 —— 否则固定的一瞬间卡片会跳位置 */
  &__foot {
    margin-top: 6px;
    font-size: 10.5px;
    line-height: 1.4;
    color: #b6bcc6;
    user-select: none;
  }
}

/* ============ 链路关系图放大弹窗（内容由本模板渲染，scoped 可命中） ============ */
.profile-topo-dialog__body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.profile-topo-dialog__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.profile-topo-dialog__meta {
  font-size: 12px;
  color: #606266;
}

.profile-topo-dialog__actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

/* 聚焦配色图例（弹窗顶部）：上游 / 下游两条小色条 */
.profile-topo-dialog__legend {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  color: #7b8da8;
  white-space: nowrap;

  i {
    display: inline-block;
    width: 12px;
    height: 3px;
    border-radius: 2px;
  }

  .is-up {
    background: #e08a2e;
  }

  .is-down {
    margin-left: 8px;
    background: #1f9d8f;
  }
}

.profile-topo-dialog__tip {
  font-size: 11.5px;
  color: #a6b1bf;
}

.profile-topo-dialog__chart {
  /* 画布层与悬浮卡片的定位参照；底色与页面内小图完全一致 */
  position: relative;
  height: calc(78vh - 130px);
  min-height: 420px;
  border: 1px solid #e4edf9;
  border-radius: $profile-card-radius;
  overflow: hidden;
  background-color: #fbfdff;
  background-image:
    radial-gradient(circle, rgba(64, 158, 255, 0.13) 1px, transparent 1px),
    radial-gradient(
      ellipse at 50% 36%,
      rgba(64, 158, 255, 0.12) 0%,
      rgba(64, 158, 255, 0.03) 55%,
      rgba(255, 255, 255, 0) 76%
    ),
    linear-gradient(170deg, #fbfdff 0%, #f2f8fe 100%);
  background-size: 22px 22px, 100% 100%, 100% 100%;
}

/* G6 画布层：铺满弹窗容器，和悬浮卡片互不干扰（同小图） */
.profile-topo-dialog__canvas {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  user-select: none;
}

/* ============ 组件配套文件弹窗（一个文件一个 tab） ============ */
.profile-cfg {
  /* 顶部工具条：左侧说明当前 tab 是 JSON 还是文本，右侧一键复制 */
  &__bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 8px;
  }

  &__tip {
    font-size: 12px;
    color: #909399;
  }

  &__tabs {
    ::v-deep .el-tabs__header {
      margin-bottom: 10px;
    }

    ::v-deep .el-tabs__item {
      height: 34px;
      line-height: 34px;
      font-size: 12.5px;
      color: #606266;
    }

    ::v-deep .el-tabs__item.is-active {
      color: $profile-accent;
      font-weight: 600;
    }
  }

  /* ⚠️ 必须是 white-space: pre —— content 里的 \n \t 就是后端给的排版，
     换成普通 div 会被折叠成一整行，用 pre-line 又会吃掉行首缩进。
     这里只负责「原样呈现 + 超出滚动」，一个字符都不重排 */
  &__text {
    margin: 0;
    padding: 12px 14px;
    max-height: 52vh;
    overflow: auto;
    background: #f7f9fc;
    border: 1px solid $profile-card-border;
    border-radius: 8px;
    color: #303133;
    font-family: Menlo, Consolas, "Courier New", monospace;
    font-size: 12.5px;
    line-height: 1.65;
    white-space: pre;
    tab-size: 4;
  }

  /* JSON 型 content 的展示区：和 __text 同尺寸同底色，只是里面换成 json-viewer，
     这样文本 / JSON 两种 tab 切换时框体大小不跳 */
  &__json {
    padding: 10px 12px;
    max-height: 52vh;
    overflow: auto;
    background: #f7f9fc;
    border: 1px solid $profile-card-border;
    border-radius: 8px;

    ::v-deep .jv-container {
      font-family: Menlo, Consolas, "Courier New", monospace;
      font-size: 12.5px;
      line-height: 1.7;
    }
  }

  /* 底部固定一行 msg：和 tab 切换无关，始终展示当前集群的返回信息 */
  &__msg {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 12px;
    padding: 8px 12px;
    border-radius: 8px;
    background: $profile-stat-bg;
    font-size: 12px;
    color: #606266;
  }

  &__msg-label {
    flex-shrink: 0;
    color: #909399;
  }

  &__msg-text {
    min-width: 0;
    word-break: break-all;
  }
}

/* ============ 链路信息弹窗（json-viewer） ============ */
.profile-json {
  &__bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 10px;
  }

  &__tip {
    font-size: 12px;
    color: #909399;
  }

  /* JSON 过长时框内上下滚动（不撑高弹窗） */
  &__box {
    padding: 10px 12px;
    max-height: 56vh;
    overflow: auto;
    background: #fafbfd;
    border: 1px solid $profile-card-border;
    border-radius: 8px;

    ::v-deep .jv-container {
      font-family: Menlo, Consolas, "Courier New", monospace;
      font-size: 12.5px;
      line-height: 1.7;
    }
  }
}
</style>

<!-- dialog 挂载在 body 上，覆盖 el-dialog 内部样式需非 scoped（同 AtomDetailDialog 做法）。
     用 custom-class（profile-topo-dialog）而不是全局改 .el-dialog，其它页面弹窗不跟着变 -->
<style lang="scss">
.profile-topo-dialog {
  max-width: calc(100vw - 40px);
  border: 1px solid #ebeef5;
  border-radius: 12px;
  overflow: hidden;

  .el-dialog__header {
    padding: 14px 18px 10px;
    border-bottom: 1px solid #f0f3f8;
  }

  .el-dialog__title {
    color: #303133;
    font-size: 15px;
    font-weight: 700;
  }

  .el-dialog__headerbtn .el-dialog__close {
    color: #909399;

    &:hover {
      color: #409eff;
    }
  }

  .el-dialog__body {
    padding: 14px 18px 18px;
    color: #606266;
  }

  /* 重置视图按钮：浅色描边按钮，和页面里的次级按钮同一个观感 */
  .el-button--mini.is-round {
    background: #fff;
    border-color: #dbe7f7;
    color: #409eff;

    &:hover {
      background: #ecf5ff;
      border-color: #409eff;
      color: #409eff;
    }
  }
}

/* 组件配套文件 / 链路信息两个弹窗：外框和放大拓扑弹窗保持同一观感 */
.profile-cfg-dialog,
.profile-json-dialog {
  max-width: calc(100vw - 40px);
  border: 1px solid #ebeef5;
  border-radius: 12px;
  overflow: hidden;

  .el-dialog__header {
    padding: 14px 18px 10px;
    border-bottom: 1px solid #f0f3f8;
  }

  .el-dialog__title {
    color: #303133;
    font-size: 15px;
    font-weight: 700;
  }

  .el-dialog__headerbtn .el-dialog__close {
    color: #909399;

    &:hover {
      color: #409eff;
    }
  }

  .el-dialog__body {
    padding: 14px 18px 18px;
    color: #606266;
  }
}
</style>
