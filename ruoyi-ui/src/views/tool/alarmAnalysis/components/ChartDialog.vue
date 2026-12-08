<template>
  <el-dialog
    :visible.sync="innerVisible"
    width="1080px"
    top="7vh"
    custom-class="ac-dialog"
    append-to-body
    :close-on-click-modal="false"
    :close-on-press-escape="false"
    @opened="handleOpened"
    @closed="handleClosed"
  >
    <div slot="title" class="ac-title">
      <span class="ac-title__main">告警分析图表</span>
      <span class="ac-title__sub">按天统计的告警总量、AI 处置量与处置率</span>
    </div>

    <div class="ac">
      <!-- ============ 查询条件：日期范围 + 组别 + 查询 ============ -->
      <div class="ac-bar">
        <el-date-picker
          v-model="form.dateRange"
          class="ac-bar__range"
          type="daterange"
          range-separator="至"
          start-placeholder="开始日期"
          end-placeholder="结束日期"
          value-format="yyyy-MM-dd"
          unlink-panels
          :clearable="false"
        />
        <!-- 组别：与主页面同一个字典 dict_system_group（label 与 value 相同），默认「全量」 -->
        <el-select v-model="form.teamName" class="ac-bar__team" placeholder="组别">
          <el-option
            v-for="dict in dict.type.dict_system_group"
            :key="dict.value"
            :label="dict.label"
            :value="dict.value"
          />
        </el-select>
        <el-button
          type="primary"
          icon="el-icon-search"
          :disabled="loading"
          @click="handleQuery"
        >
          查询
        </el-button>
        <span v-if="rangeText" class="ac-bar__hint">{{ rangeText }}</span>
      </div>

      <!-- ============ 图表 ============ -->
      <div v-loading="loading" element-loading-text="正在查询..." class="ac-chart-box">
        <div v-show="hasData" ref="chart" class="ac-chart" />
        <el-empty
          v-if="!hasData && !loading"
          description="当前条件下暂无统计数据"
          :image-size="90"
        />
      </div>
    </div>
  </el-dialog>
</template>

<script>
import echarts from 'echarts'
import { getAlarmReport, pickPayload } from '@/api/tool/alarmAnalysis'
import { buildChartModel, buildOption, buildReportParams, defaultRange } from '../chart'

export default {
  name: 'ChartDialog',
  // 组别下拉的选项来源（label 与 value 相同，见 sql/dict_system_group.sql）
  dicts: ['dict_system_group'],
  props: {
    visible: {
      type: Boolean,
      default: false
    }
  },
  data() {
    return {
      form: {
        // 默认「前七天」：end 是今天，start 是今天-6 天
        dateRange: defaultRange(),
        // 与主页面一致：默认「全量」（字典项本身，不是空串）
        teamName: '全量'
      },
      loading: false,
      model: { categories: [], series: [] },
      // 最近一次真正发给接口的参数（排查「组别到底传了什么」时直接看它）
      lastParams: null,
      // 弹窗动画结束后才允许画图：没展开时容器宽度是 0，echarts 会按 0 宽初始化
      opened: false,
      chart: null
    }
  },
  computed: {
    innerVisible: {
      get() {
        return this.visible
      },
      set(val) {
        this.$emit('update:visible', val)
      }
    },
    hasData() {
      return this.model.categories.length > 0
    },
    rangeText() {
      const range = this.form.dateRange
      if (!Array.isArray(range) || !range[0] || !range[1]) return ''
      return `共 ${this.model.categories.length} 天`
    }
  },
  watch: {
    // 一打开就查一次（每次打开都按当前条件重查，不缓存上次结果）
    visible(val) {
      if (val) {
        this.opened = false
        this.handleQuery()
      }
    }
  },
  beforeDestroy() {
    this.disposeChart()
  },
  methods: {
    handleQuery() {
      if (this.loading) return Promise.resolve()
      const params = buildReportParams(this.form)
      this.lastParams = params
      this.loading = true
      return getAlarmReport(params)
        .then((res) => {
          this.model = buildChartModel(pickPayload(res))
        })
        .catch(() => {
          this.model = { categories: [], series: [] }
          this.$modal.msgError('获取图表数据失败')
        })
        .finally(() => {
          this.loading = false
          this.renderChart()
        })
    },
    // 弹窗展开（过渡结束）后再画，此时容器已有真实宽高
    handleOpened() {
      this.opened = true
      this.renderChart()
      window.addEventListener('resize', this.handleResize)
    },
    handleClosed() {
      this.opened = false
      window.removeEventListener('resize', this.handleResize)
      this.disposeChart()
    },
    handleResize() {
      if (this.chart) this.chart.resize()
    },
    renderChart() {
      if (!this.opened || !this.hasData) return
      this.$nextTick(() => {
        const dom = this.$refs.chart
        if (!dom || !this.hasData) return
        if (!this.chart) this.chart = echarts.init(dom)
        // notMerge = true：换条件后旧的 series 必须整份替换，否则残留上一次的曲线
        this.chart.setOption(buildOption(this.model), true)
        this.chart.resize()
      })
    },
    disposeChart() {
      if (this.chart) {
        this.chart.dispose()
        this.chart = null
      }
    }
  }
}
</script>

<style lang="scss" scoped>
$border: #ebeef5;
$text-main: #1d2129;
$text-sub: #909399;

.ac-title {
  display: flex;
  flex-direction: column;
  gap: 3px;

  &__main {
    font-size: 16px;
    font-weight: 600;
    line-height: 1.3;
    color: $text-main;
  }

  &__sub {
    font-size: 12px;
    line-height: 1.3;
    color: $text-sub;
  }
}

.ac {
  padding: 0 20px 4px;
}

/* ---------- 查询条件 ---------- */
.ac-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding: 10px 12px;
  background: #f7f8fa;
  border-radius: 6px;

  &__range {
    width: 300px;
  }

  // 最长一项「应用SRE（交易）域」10 个字 + 箭头，180px 才不截断
  &__team {
    width: 180px;
  }

  &__hint {
    margin-left: auto;
    font-size: 12px;
    color: $text-sub;
  }
}

/* ---------- 图表 ---------- */
.ac-chart-box {
  min-height: 400px;
  padding-top: 4px;
  display: flex;
  align-items: center;
  justify-content: center;

  // 空态时不要把 el-empty 顶到中间偏上，交给 flex 居中即可
  ::v-deep .el-empty {
    padding: 40px 0;
  }
}

.ac-chart {
  width: 100%;
  height: 400px;
}
</style>

<!-- dialog 挂在 body 上，改 el-dialog 自身样式需非 scoped（同 FieldDialog 做法） -->
<style lang="scss">
.ac-dialog {
  border-radius: 8px;

  .el-dialog__header {
    padding: 14px 20px 12px;
    border-bottom: 1px solid #f0f2f5;
  }

  .el-dialog__headerbtn {
    top: 16px;
    right: 18px;
  }

  .el-dialog__body {
    padding: 14px 0 18px;
  }
}
</style>
