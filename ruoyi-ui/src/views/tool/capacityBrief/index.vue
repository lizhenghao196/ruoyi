<template>
  <div class="cb-page">
    <!-- ================= 工具条 ================= -->
    <div class="cb-bar">
      <div class="cb-search" :class="{ 'is-warn': error }">
        <svg class="cb-search__icon" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="7" cy="7" r="4.4" />
          <path d="M10.4 10.4L13.6 13.6" />
        </svg>
        <input
          v-model.trim="systemId"
          class="cb-search__input"
          type="text"
          :disabled="loading"
          placeholder="输入系统 ID 查询容量简报，如 PAY"
          @keyup.enter="handleSearch"
        />
        <button class="cb-search__btn" type="button" :disabled="loading" @click="handleSearch">
          <span v-if="loading" class="cb-spin"></span>
          {{ loading ? '查询中' : '查询' }}
        </button>
      </div>

      <button v-if="hasData && !loading" class="cb-tool" type="button" @click="toggleAll">
        <svg v-if="allCollapsed" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M4 9.6L8 5.6l4 4" />
        </svg>
        <svg v-else viewBox="0 0 16 16" aria-hidden="true">
          <path d="M4 6.4L8 10.4l4-4" />
        </svg>
        {{ allCollapsed ? '一键展开' : '一键收起' }}
      </button>

      <div v-if="hasData" class="cb-sum">
        <span><b>{{ groups.length }}</b> 类组件</span>
        <i></i>
        <span><b>{{ clusterCount }}</b> 个集群</span>
        <i></i>
        <span><b>{{ totals.total }}</b> 台主机</span>
      </div>
    </div>

    <p v-if="error" class="cb-error">
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="8" r="6.2" />
        <path d="M8 5.2v3.4M8 10.9v.1" />
      </svg>
      {{ error }}
    </p>

    <!-- ================= 加载骨架 ================= -->
    <div v-if="loading" class="cb-skeleton">
      <div v-for="n in 3" :key="n" class="cb-skeleton__row">
        <span class="cb-skeleton__badge"></span>
        <span class="cb-skeleton__line"></span>
        <span class="cb-skeleton__line is-short"></span>
      </div>
    </div>

    <!-- ================= 空态 ================= -->
    <div v-else-if="!hasData" class="cb-empty">
      <span class="cb-empty__art">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 17.5V12m5 5.5V8m5 9.5V5m5 12.5v-7" />
        </svg>
      </span>
      <h3>{{ searched ? '该系统暂无容量数据' : '输入系统 ID 开始查询' }}</h3>
      <p>
        {{
          searched
            ? '换个系统 ID 试试，或确认容量管理平台是否已采集该系统的集群数据。'
            : '查询后按组件类型分组展示集群容量水位、推荐规格与本地集群明细。'
        }}
      </p>
    </div>

    <!-- ================= 分组列表 ================= -->
    <div v-else class="cb-groups">
      <section
        v-for="(group, gi) in groups"
        :key="group.key"
        class="cb-group"
        :class="{ 'is-open': group.open }"
      >
        <header class="cb-group__head" @click="toggleGroup(group)">
          <span class="cb-group__badge" :style="badgeStyle(gi)">{{ badgeText(group.key) }}</span>
          <div class="cb-group__title">
            <h2>{{ group.key }}</h2>
            <p>
              <span>{{ group.clusterCount }} 个集群</span>
              <i></i>
              <span>{{ group.hostTotal }} 台主机</span>
            </p>
          </div>
          <span class="cb-group__chev">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6.2 4.2L10 8l-3.8 3.8" /></svg>
          </span>
        </header>

        <div v-show="group.open" class="cb-group__body">
          <div class="cb-inner">
            <div class="cb-tabs">
              <button
                v-for="(item, ti) in group.items"
                :key="item.参照集群 || ti"
                class="cb-tab"
                :class="{ 'is-on': group.activeItem === item }"
                :title="item.参照集群"
                type="button"
                @click="selectTab(group, item)"
              >
                {{ item.参照集群 }}
              </button>
            </div>

            <cluster-panel
              v-if="group.activeItem"
              :item="group.activeItem"
              :tone="toneOf(gi)"
              @open-data="openChart(group.activeItem, gi)"
            />
          </div>
        </div>
      </section>
    </div>

    <!-- ================= 数据曲线弹窗 ================= -->
    <transition name="cb-fade" @after-leave="disposeChart">
      <div v-if="chart.open" class="cb-modal" @click.self="closeChart">
        <div class="cb-modal__panel" role="dialog" aria-modal="true">
          <header class="cb-modal__head">
            <div class="cb-modal__titles">
              <h3>{{ chart.item ? chart.item.参照集群 : '' }}</h3>
              <p v-if="chartRange">观测区间 {{ chartRange }}</p>
            </div>
            <button class="cb-modal__close" type="button" aria-label="关闭" @click="closeChart">
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6" /></svg>
            </button>
          </header>

          <div class="cb-modal__tabs">
            <button
              v-for="m in chartMetrics"
              :key="m"
              class="cb-modal__tab"
              :class="{ 'is-on': chart.metric === m }"
              type="button"
              @click="switchMetric(m)"
            >
              {{ metricLabel(m) }}
            </button>
          </div>

          <div class="cb-modal__stats">
            <div v-for="s in chartStats" :key="s.label" class="cb-modal__stat">
              <label>{{ s.label }}</label>
              <b>{{ s.value }}<i v-if="s.unit">{{ s.unit }}</i></b>
            </div>
          </div>

          <div ref="chartEl" class="cb-modal__chart"></div>
        </div>
      </div>
    </transition>
  </div>
</template>

<script>
import echarts from 'echarts'
import ClusterPanel from './ClusterPanel.vue'
import { getCapacitySummary, pickPayload, normalizeSummary, metricsOf } from '@/api/tool/capacityBrief'

/** 各组件类型的主题色（键是后端返回的分组名，取不到就按顺序回退） */
const GROUP_TONES = {
  ES: '#5b8def',
  HADOOP: '#f2a33c',
  JAVA微服务: '#7a6cf5',
  MYSQL: '#2bb3a3',
  NGINX: '#3aa675',
  REDIS: '#e0688a',
  应用: '#4aa8e0'
}
const TONE_FALLBACK = ['#5b8def', '#f2a33c', '#7a6cf5', '#2bb3a3', '#3aa675', '#e0688a', '#4aa8e0']

/** 分组角标文字 */
const GROUP_BADGES = {
  ES: 'ES',
  HADOOP: 'HD',
  JAVA微服务: 'JV',
  MYSQL: 'DB',
  NGINX: 'NG',
  REDIS: 'RD',
  应用: 'AP'
}

/** 指标展示配置（scale 只对 CPU 生效，见 chartMeta） */
const METRIC_META = {
  CPU使用率: { label: 'CPU 使用率', unit: '%', digits: 1 },
  'Filesystem space available': { label: '可用存储空间', unit: 'G', digits: 2 },
  内存使用率: { label: '内存使用量', unit: 'G', digits: 2 }
}

/** #rrggbb + alpha → rgba() */
function hexToRgba(hex, alpha) {
  const value = String(hex || '').replace('#', '')
  const full =
    value.length === 3
      ? value
          .split('')
          .map((c) => c + c)
          .join('')
      : value
  const num = parseInt(full || '4f7cff', 16)
  const r = (num >> 16) & 255
  const g = (num >> 8) & 255
  const b = num & 255
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

export default {
  name: 'CapacityBrief',
  components: { ClusterPanel },
  data() {
    return {
      systemId: '',
      loading: false,
      searched: false,
      error: '',
      groups: [],
      totals: { pm: 0, vm: 0, total: 0 },
      chart: {
        open: false,
        item: null,
        metric: '',
        tone: '#4f7cff'
      },
      chartInstance: null,
      prevOverflow: undefined
    }
  },
  computed: {
    hasData() {
      return this.groups.length > 0
    },
    clusterCount() {
      return this.groups.reduce((sum, group) => sum + group.clusterCount, 0)
    },
    /** 全部收起时按钮变成「一键展开」，否则是「一键收起」 */
    allCollapsed() {
      return this.groups.length > 0 && this.groups.every((group) => !group.open)
    },
    chartMetrics() {
      return metricsOf(this.chart.item)
    },
    chartSeries() {
      const item = this.chart.item
      const metric = this.chart.metric
      if (!item || !metric) {
        return null
      }
      const series = (item.数据 || {})[metric]
      if (!Array.isArray(series) || series.length !== 2) {
        return null
      }
      return {
        dates: Array.isArray(series[0]) ? series[0].map((d) => String(d)) : [],
        values: Array.isArray(series[1]) ? series[1] : []
      }
    },
    chartRange() {
      const series = this.chartSeries
      if (!series || !series.dates.length) {
        return ''
      }
      const first = series.dates[0]
      const last = series.dates[series.dates.length - 1]
      return `${first} ~ ${last}（${series.dates.length} 天）`
    },
    /**
     * CPU 的值在真实数据里可能是 0.42（比率）也可能是 42（百分数），
     * 按量级判断：整体 <= 1.5 就当成比率 ×100 显示成百分比。
     */
    chartMeta() {
      const metric = this.chart.metric
      const meta = METRIC_META[metric] || { label: metric, unit: '', digits: 2 }
      if (metric !== 'CPU使用率') {
        return { ...meta, scale: 1 }
      }
      const series = this.chartSeries
      const values = series ? series.values.filter((v) => isFinite(Number(v))).map(Number) : []
      const peak = values.length ? Math.max.apply(null, values) : 0
      return { ...meta, scale: peak <= 1.5 ? 100 : 1 }
    },
    chartStats() {
      const series = this.chartSeries
      if (!series || !series.values.length) {
        return []
      }
      const meta = this.chartMeta
      const values = series.values.filter((v) => isFinite(Number(v))).map(Number)
      if (!values.length) {
        return []
      }
      const sum = values.reduce((s, v) => s + v, 0)
      const latest = values[values.length - 1]
      const peak = Math.max.apply(null, values)
      const avg = sum / values.length
      const toText = (v) => (v * meta.scale).toFixed(meta.digits)
      return [
        { label: '最新', value: toText(latest), unit: meta.unit },
        { label: '峰值', value: toText(peak), unit: meta.unit },
        { label: '均值', value: toText(avg), unit: meta.unit },
        { label: '样本', value: String(values.length), unit: '天' }
      ]
    }
  },
  mounted() {
    window.addEventListener('resize', this.handleResize)
    window.addEventListener('keydown', this.handleKeydown)
  },
  beforeDestroy() {
    window.removeEventListener('resize', this.handleResize)
    window.removeEventListener('keydown', this.handleKeydown)
    this.disposeChart()
    this.lockScroll(false)
  },
  methods: {
    /* ---------------- 查询 ---------------- */
    async handleSearch() {
      if (this.loading) {
        return
      }
      const systemId = (this.systemId || '').trim()
      if (!systemId) {
        this.error = '请先输入系统 ID 再查询'
        return
      }
      this.loading = true
      this.error = ''
      try {
        const res = await getCapacitySummary(systemId)
        const { groups, totals } = normalizeSummary(pickPayload(res))
        this.groups = groups
        this.totals = totals
        this.searched = true
        if (!groups.length) {
          this.error = ''
        }
      } catch (e) {
        this.groups = []
        this.searched = true
        this.error = '查询失败，请稍后重试'
      } finally {
        this.loading = false
      }
    },

    /* ---------------- 展开 / 收起 ---------------- */
    toggleGroup(group) {
      group.open = !group.open
    },
    /** 一个按钮两种语义：当前全收起 → 全部展开；否则 → 全部收起 */
    toggleAll() {
      const expand = this.allCollapsed
      this.groups.forEach((group) => {
        group.open = expand
      })
    },
    selectTab(group, item) {
      group.activeItem = item
    },

    /* ---------------- 主题色 ---------------- */
    toneOf(index) {
      const group = this.groups[index]
      const key = group ? group.key : ''
      return GROUP_TONES[key] || TONE_FALLBACK[index % TONE_FALLBACK.length]
    },
    badgeText(key) {
      return GROUP_BADGES[key] || String(key || '').slice(0, 2)
    },
    badgeStyle(index) {
      const tone = this.toneOf(index)
      return {
        background: `linear-gradient(135deg, ${tone} 0%, ${tone}bf 100%)`,
        boxShadow: `0 10px 20px -14px ${tone}`
      }
    },

    /* ---------------- 曲线弹窗 ---------------- */
    metricLabel(metric) {
      const meta = METRIC_META[metric]
      return meta ? meta.label : metric
    },
    openChart(item, index) {
      if (!item || !metricsOf(item).length) {
        return
      }
      this.chart = {
        open: true,
        item,
        metric: metricsOf(item)[0],
        tone: this.toneOf(index)
      }
      this.lockScroll(true)
      this.$nextTick(this.renderChart)
    },
    switchMetric(metric) {
      if (this.chart.metric === metric) {
        return
      }
      this.chart.metric = metric
      this.$nextTick(this.renderChart)
    },
    closeChart() {
      this.chart.open = false
      this.lockScroll(false)
    },
    /**
     * 页面真正的滚动容器是布局的 .app-main（不是 body），
     * 弹窗打开时锁它，否则滚轮会把背景一起滚走。
     */
    lockScroll(lock) {
      const scroller = this.$el && this.$el.closest ? this.$el.closest('.app-main') : null
      if (!scroller) {
        return
      }
      if (lock) {
        this.prevOverflow = scroller.style.overflow
        scroller.style.overflow = 'hidden'
      } else if (this.prevOverflow !== undefined) {
        scroller.style.overflow = this.prevOverflow
        this.prevOverflow = undefined
      }
    },
    handleKeydown(event) {
      if (event.key === 'Escape' && this.chart.open) {
        this.closeChart()
      }
    },
    handleResize() {
      if (this.chartInstance) {
        this.chartInstance.resize()
      }
    },
    disposeChart() {
      if (this.chartInstance) {
        this.chartInstance.dispose()
        this.chartInstance = null
      }
    },
    renderChart() {
      const el = this.$refs.chartEl
      const series = this.chartSeries
      if (!el || !series || !series.values.length) {
        return
      }
      const meta = this.chartMeta
      const tone = this.chart.tone || '#4f7cff'
      const dates = series.dates
      const values = series.values.map((v) => {
        const n = Number(v)
        return isFinite(n) ? Number((n * meta.scale).toFixed(4)) : null
      })

      if (!this.chartInstance) {
        this.chartInstance = echarts.init(el)
      }

      this.chartInstance.setOption(
        {
          animationDuration: 480,
          grid: { left: 4, right: 16, top: 18, bottom: 4, containLabel: true },
          tooltip: {
            trigger: 'axis',
            backgroundColor: 'rgba(255,255,255,0.97)',
            borderColor: '#e8edf5',
            borderWidth: 1,
            padding: [9, 12],
            textStyle: { color: '#334155', fontSize: 12 },
            extraCssText: 'box-shadow:0 16px 34px -18px rgba(15,23,42,.4);border-radius:10px;',
            axisPointer: { type: 'line', lineStyle: { color: '#c9d6ea', type: 'dashed' } },
            formatter: (params) => {
              const point = (params && params[0]) || {}
              const index = point.dataIndex
              const date = dates[index] || ''
              const value = values[index]
              const text = value === null || value === undefined ? '—' : value
              return (
                `<div style="font-size:11px;color:#94a3b8;margin-bottom:5px">${date}</div>` +
                `<div style="display:flex;align-items:center;gap:8px">` +
                `<span style="width:7px;height:7px;border-radius:50%;background:${tone};display:inline-block"></span>` +
                `<span style="color:#64748b">${meta.label}</span>` +
                `<b style="color:#0f172a">${text}${meta.unit}</b>` +
                `</div>`
              )
            }
          },
          xAxis: {
            type: 'category',
            boundaryGap: false,
            data: dates,
            axisLine: { lineStyle: { color: '#e8edf5' } },
            axisTick: { show: false },
            axisLabel: {
              color: '#9aa7ba',
              fontSize: 11,
              margin: 12,
              interval: Math.max(0, Math.ceil(dates.length / 8) - 1),
              formatter: (value) => String(value).slice(5)
            }
          },
          yAxis: {
            type: 'value',
            scale: true,
            axisLine: { show: false },
            axisTick: { show: false },
            splitLine: { lineStyle: { color: '#f1f5fa' } },
            axisLabel: {
              color: '#9aa7ba',
              fontSize: 11,
              formatter: (value) => `${value}${meta.unit}`
            }
          },
          series: [
            {
              type: 'line',
              name: meta.label,
              smooth: true,
              showSymbol: false,
              symbol: 'circle',
              symbolSize: 7,
              data: values,
              lineStyle: { width: 2.4, color: tone },
              itemStyle: { color: tone, borderColor: '#fff', borderWidth: 2 },
              areaStyle: {
                color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                  { offset: 0, color: hexToRgba(tone, 0.26) },
                  { offset: 1, color: hexToRgba(tone, 0) }
                ])
              }
            }
          ]
        },
        true
      )
      this.chartInstance.resize()
    }
  }
}
</script>

<style lang="scss" scoped>
.cb-page {
  /* 设计变量（子组件通过继承拿到） */
  --cb-ink: #0f172a;
  --cb-ink-2: #475569;
  --cb-ink-3: #8b98ad;
  --cb-line: #e8edf5;
  --cb-line-2: #eef2f8;

  min-height: calc(100vh - 84px);
  padding: 16px 20px 26px;
  box-sizing: border-box;
  background:
    radial-gradient(1100px 320px at 10% -12%, #e6efff 0%, rgba(230, 239, 255, 0) 68%),
    linear-gradient(180deg, #f7f9fd 0%, #eef2f9 100%);
  font-variant-numeric: tabular-nums;
  color: var(--cb-ink);
}

/* ================= 工具条 ================= */
.cb-bar {
  position: sticky;
  top: 0;
  z-index: 6;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
  padding: 10px 12px;
  border: 1px solid rgba(226, 232, 240, 0.9);
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.86);
  backdrop-filter: blur(12px);
  box-shadow: 0 10px 30px -26px rgba(15, 23, 42, 0.9);
}

.cb-search {
  display: flex;
  align-items: center;
  flex: 1 1 340px;
  max-width: 520px;
  height: 38px;
  padding: 0 4px 0 11px;
  border: 1px solid #e3eaf4;
  border-radius: 10px;
  background: #f4f7fc;
  transition: border-color 0.18s ease, background 0.18s ease, box-shadow 0.18s ease;

  &:focus-within {
    border-color: #bcd2ff;
    background: #fff;
    box-shadow: 0 0 0 3px rgba(79, 124, 255, 0.12);
  }

  &.is-warn {
    border-color: #f6c9c9;
    box-shadow: 0 0 0 3px rgba(224, 104, 104, 0.1);
  }

  &__icon {
    flex: none;
    width: 14px;
    height: 14px;
    margin-right: 8px;
    fill: none;
    stroke: #97a3b6;
    stroke-width: 1.6;
    stroke-linecap: round;
  }

  &__input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: 0;
    background: transparent;
    font-size: 13px;
    color: var(--cb-ink);

    &::placeholder {
      color: #a8b3c4;
    }

    &:disabled {
      cursor: progress;
    }
  }

  &__btn {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    flex: none;
    height: 30px;
    padding: 0 16px;
    border: 0;
    border-radius: 8px;
    background: linear-gradient(135deg, #5b8def 0%, #4a6cf0 100%);
    color: #fff;
    font-size: 13px;
    font-weight: 500;
    letter-spacing: 0.02em;
    cursor: pointer;
    transition: filter 0.18s ease, transform 0.18s ease, opacity 0.18s ease;

    &:hover:not(:disabled) {
      filter: brightness(1.05);
    }

    &:active:not(:disabled) {
      transform: translateY(1px);
    }

    &:disabled {
      opacity: 0.7;
      cursor: not-allowed;
    }
  }
}

.cb-spin {
  width: 12px;
  height: 12px;
  border: 1.6px solid rgba(255, 255, 255, 0.45);
  border-top-color: #fff;
  border-radius: 50%;
  animation: cb-spin 0.7s linear infinite;
}

@keyframes cb-spin {
  to {
    transform: rotate(360deg);
  }
}

.cb-tool {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 32px;
  padding: 0 12px;
  border: 1px solid #e3eaf4;
  border-radius: 9px;
  background: #fff;
  color: #4b5563;
  font-size: 12.5px;
  cursor: pointer;
  transition: all 0.18s ease;

  svg {
    width: 13px;
    height: 13px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  &:hover:not(:disabled) {
    border-color: #c7d7f5;
    background: #f7faff;
    color: #3b5bdb;
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.cb-sum {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-left: auto;
  padding-left: 4px;
  font-size: 12px;
  color: var(--cb-ink-3);

  b {
    margin-right: 2px;
    font-size: 13px;
    font-weight: 600;
    color: var(--cb-ink-2);
  }

  i {
    width: 3px;
    height: 3px;
    border-radius: 50%;
    background: #d5dde9;
  }
}

/* ================= 错误提示 ================= */
.cb-error {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 0 0 12px;
  padding: 9px 12px;
  border: 1px solid #f7dada;
  border-radius: 10px;
  background: #fff6f6;
  color: #c2413f;
  font-size: 12.5px;

  svg {
    flex: none;
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
  }
}

/* ================= 骨架 ================= */
.cb-skeleton {
  display: flex;
  flex-direction: column;
  gap: 12px;

  &__row {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 18px 16px;
    border: 1px solid var(--cb-line);
    border-radius: 16px;
    background: #fff;
  }

  &__badge {
    flex: none;
    width: 34px;
    height: 34px;
    border-radius: 10px;
    background: #eef2f9;
  }

  &__line {
    height: 12px;
    flex: 1;
    border-radius: 999px;
    background: linear-gradient(90deg, #eef2f9 25%, #f6f9fd 37%, #eef2f9 63%);
    background-size: 400% 100%;
    animation: cb-shimmer 1.3s ease infinite;

    &.is-short {
      flex: 0 0 22%;
    }
  }
}

@keyframes cb-shimmer {
  0% {
    background-position: 100% 50%;
  }

  100% {
    background-position: 0 50%;
  }
}

/* ================= 空态 ================= */
.cb-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 340px;
  padding: 48px 24px;
  border: 1px solid var(--cb-line);
  border-radius: 18px;
  background: #fff;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);

  &__art {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 62px;
    height: 62px;
    margin-bottom: 16px;
    border-radius: 20px;
    background: linear-gradient(135deg, #eef4ff 0%, #e6eeff 100%);
    color: #6b8cf0;

    svg {
      width: 26px;
      height: 26px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.7;
      stroke-linecap: round;
    }
  }

  h3 {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
    color: var(--cb-ink);
  }

  p {
    max-width: 380px;
    margin: 8px 0 0;
    font-size: 12px;
    line-height: 19px;
    color: var(--cb-ink-3);
    text-align: center;
  }
}

/* ================= 分组卡片 ================= */
.cb-groups {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.cb-group {
  border: 1px solid var(--cb-line);
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
  overflow: hidden;
  transition: box-shadow 0.22s ease, border-color 0.22s ease;

  &.is-open {
    border-color: #dfe8f6;
    box-shadow: 0 2px 4px rgba(15, 23, 42, 0.04), 0 22px 46px -34px rgba(15, 23, 42, 0.7);
  }

  &__head {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 13px 16px;
    cursor: pointer;
    user-select: none;
    transition: background 0.18s ease;

    &:hover {
      background: #fbfcff;
    }
  }

  &__badge {
    display: flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 34px;
    height: 34px;
    border-radius: 11px;
    color: #fff;
    font-size: 11.5px;
    font-weight: 700;
    letter-spacing: 0.04em;
  }

  &__title {
    min-width: 0;
    flex: 1;

    h2 {
      margin: 0;
      font-size: 14px;
      font-weight: 600;
      letter-spacing: 0.01em;
      color: var(--cb-ink);
    }

    p {
      display: flex;
      align-items: center;
      gap: 7px;
      margin: 4px 0 0;
      font-size: 11.5px;
      color: var(--cb-ink-3);

      i {
        width: 3px;
        height: 3px;
        border-radius: 50%;
        background: #d5dde9;
      }
    }
  }

  &__chev {
    display: flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 24px;
    height: 24px;
    border-radius: 8px;
    color: #9aa7ba;
    transition: transform 0.22s ease, background 0.18s ease;

    svg {
      width: 13px;
      height: 13px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.8;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  }

  &.is-open &__chev {
    transform: rotate(90deg);
    color: #4a6cf0;
    background: #f2f6ff;
  }

  &__body {
    padding: 0 12px 12px;
  }
}

.cb-inner {
  padding: 10px 12px 12px;
  border-radius: 14px;
  background: #f7f9fd;
  border: 1px solid #eff3f9;
}

/* ================= tab 条（独立成一条白底胶囊栏，和下方内容区分开） ================= */
.cb-tabs {
  display: flex;
  gap: 4px;
  margin-bottom: 12px;
  padding: 5px;
  border: 1px solid #e6ecf6;
  border-radius: 11px;
  background: #fff;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
  overflow-x: auto;
  scrollbar-width: thin;

  &::-webkit-scrollbar {
    height: 6px;
  }

  &::-webkit-scrollbar-thumb {
    background: #dde5f0;
    border-radius: 999px;
  }

  &::-webkit-scrollbar-track {
    background: transparent;
  }
}

.cb-tab {
  flex: none;
  max-width: 240px;
  height: 28px;
  padding: 0 12px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: #64748b;
  font-size: 12px;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: all 0.18s ease;

  &:hover {
    background: #f2f6fd;
    color: #334155;
  }

  &.is-on {
    border-color: #d5e2fb;
    background: linear-gradient(135deg, #eef4ff 0%, #e4edff 100%);
    color: #2b4bd0;
    font-weight: 500;
  }
}

/* ================= 曲线弹窗 ================= */
.cb-modal {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(15, 23, 42, 0.42);
  backdrop-filter: blur(3px);

  &__panel {
    display: flex;
    flex-direction: column;
    width: 100%;
    max-width: 880px;
    max-height: calc(100vh - 48px);
    border-radius: 18px;
    background: #fff;
    box-shadow: 0 40px 90px -40px rgba(15, 23, 42, 0.65);
    overflow: hidden;
  }

  &__head {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 16px 18px 14px;
    border-bottom: 1px solid #f1f5fa;
  }

  &__titles {
    min-width: 0;
    flex: 1;

    h3 {
      margin: 0;
      font-size: 14px;
      font-weight: 600;
      color: var(--cb-ink);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    p {
      margin: 5px 0 0;
      font-size: 11.5px;
      color: var(--cb-ink-3);
    }
  }

  &__close {
    display: flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 28px;
    height: 28px;
    border: 0;
    border-radius: 9px;
    background: #f4f7fc;
    color: #7c8899;
    cursor: pointer;
    transition: all 0.18s ease;

    svg {
      width: 12px;
      height: 12px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.8;
      stroke-linecap: round;
    }

    &:hover {
      background: #eef2f9;
      color: #334155;
    }
  }

  &__tabs {
    display: flex;
    gap: 6px;
    padding: 12px 18px 0;
  }

  &__tab {
    height: 28px;
    padding: 0 12px;
    border: 1px solid transparent;
    border-radius: 8px;
    background: transparent;
    color: #64748b;
    font-size: 12px;
    cursor: pointer;
    transition: all 0.18s ease;

    &:hover {
      background: #f4f7fc;
      color: #334155;
    }

    &.is-on {
      border-color: #dbe5f6;
      background: #f2f6ff;
      color: #2b4bd0;
      font-weight: 500;
    }
  }

  &__stats {
    display: flex;
    flex-wrap: wrap;
    gap: 22px;
    padding: 14px 18px 6px;
  }

  &__stat {
    display: flex;
    flex-direction: column;
    gap: 4px;

    label {
      font-size: 11px;
      letter-spacing: 0.06em;
      color: var(--cb-ink-3);
    }

    b {
      display: flex;
      align-items: baseline;
      gap: 3px;
      font-size: 17px;
      font-weight: 600;
      color: var(--cb-ink);
      font-variant-numeric: tabular-nums;

      i {
        font-style: normal;
        font-size: 11px;
        font-weight: 400;
        color: var(--cb-ink-3);
      }
    }
  }

  &__chart {
    flex: 1 1 auto;
    width: 100%;
    height: 360px;
    min-height: 300px;
    padding: 0 6px 10px;
    box-sizing: border-box;
  }
}

.cb-fade-enter-active,
.cb-fade-leave-active {
  transition: opacity 0.2s ease;
}

.cb-fade-enter-active .cb-modal__panel,
.cb-fade-leave-active .cb-modal__panel {
  transition: transform 0.22s cubic-bezier(0.22, 0.68, 0.35, 1);
}

.cb-fade-enter,
.cb-fade-leave-to {
  opacity: 0;
}

.cb-fade-enter .cb-modal__panel,
.cb-fade-leave-to .cb-modal__panel {
  transform: translateY(10px);
}
</style>
