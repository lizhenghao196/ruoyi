<template>
  <div class="app-container problem-debug">
    <!-- 页头 -->
    <header class="pd-head">
      <div class="pd-head__main">
        <h2 class="pd-head__title">问题调试 · el-select 多选批量选择</h2>
        <p class="pd-head__desc">
          场景：可选项 <b>500</b> 个，已明确要选中其中 <b>100</b> 个。原生
          <code>filterable + multiple</code> 只能逐个点选，需要 100 次精确点击加反复滚动查找。
          下面几种思路共用同一份 v-model，任选一种操作，顶部指标会实时校验命中 / 多选 / 漏选。
        </p>
      </div>
      <div class="pd-head__ops">
        <el-button size="mini" icon="el-icon-refresh-left" @click="resetAll">重置</el-button>
        <el-button size="mini" type="primary" plain @click="showTarget = !showTarget">
          {{ showTarget ? '收起目标值' : '查看目标值' }}
        </el-button>
      </div>
    </header>

    <!-- 指标条 -->
    <section class="pd-metrics">
      <div class="pd-metric">
        <span class="pd-metric__k">可选项</span>
        <span class="pd-metric__v">{{ options.length }}</span>
      </div>
      <div class="pd-metric">
        <span class="pd-metric__k">目标值</span>
        <span class="pd-metric__v">{{ target.length }}</span>
      </div>
      <div class="pd-metric">
        <span class="pd-metric__k">已选</span>
        <span class="pd-metric__v">{{ picked.length }}</span>
      </div>
      <div class="pd-metric is-ok">
        <span class="pd-metric__k">命中目标</span>
        <span class="pd-metric__v">{{ hitCount }}</span>
      </div>
      <div class="pd-metric" :class="{ 'is-warn': extraCount > 0 }">
        <span class="pd-metric__k">多选</span>
        <span class="pd-metric__v">{{ extraCount }}</span>
      </div>
      <div class="pd-metric" :class="{ 'is-bad': missCount > 0 }">
        <span class="pd-metric__k">漏选</span>
        <span class="pd-metric__v">{{ missCount }}</span>
      </div>
    </section>

    <!-- 目标值 -->
    <transition name="el-fade-in-linear">
      <section v-if="showTarget" class="pd-target">
        <div class="pd-target__bar">
          <span class="pd-target__title">目标值（{{ target.length }} 个，绿色表示已命中）</span>
          <el-button type="text" size="mini" @click="copyTarget">复制全部</el-button>
        </div>
        <div class="pd-target__list">
          <span
            v-for="v in target"
            :key="v"
            class="pd-chip"
            :class="{ 'is-hit': pickedSet.has(v) }"
            >{{ v }}</span
          >
        </div>
      </section>
    </transition>

    <!-- 方案 A -->
    <section class="pd-card">
      <div class="pd-card__hd">
        <span class="pd-badge is-primary">方案 A · 推荐</span>
        <h3>粘贴批量导入</h3>
        <p>
          把已知的值一次性粘进来，按行 / 逗号 / 分号 / 制表符切分，逐个与选项的
          <code>value</code> 精确匹配（匹配不到再退化为 <code>label</code>
          包含匹配），命中项直接写入 v-model。
        </p>
        <ul class="pd-cost">
          <li><i class="el-icon-mouse" />操作成本：1 次粘贴 + 1 次点击</li>
          <li><i class="el-icon-document" />适合：值来自 Excel、工单、另一个系统、一段文本</li>
        </ul>
      </div>
      <div class="pd-card__bd">
        <el-input
          v-model="aText"
          type="textarea"
          :rows="5"
          resize="none"
          placeholder="每行一个 value，或用逗号 / 分号分隔，例如：PAY-01,ORD-13,USR-27"
        />
        <div class="pd-ops">
          <el-button size="mini" @click="fillTargetToText">填入目标 100 项</el-button>
          <el-button size="mini" type="primary" :disabled="!aText.trim()" @click="importA"
            >解析并选中</el-button
          >
        </div>
        <p
          v-if="aResult"
          class="pd-result"
          :class="{ 'is-warn': aResult.unmatched.length }"
        >
          解析 {{ aResult.total }} 个 token，命中 {{ aResult.matched }} 项<template
            v-if="aResult.unmatched.length"
            >，未匹配 {{ aResult.unmatched.length }} 个：{{
              aResult.unmatched.slice(0, 5).join('、')
            }}{{ aResult.unmatched.length > 5 ? ' …' : '' }}</template
          >
        </p>
        <div class="pd-preview">
          <div class="pd-preview__label">v-model 结果（下面所有方案共享）</div>
          <el-select
            v-model="picked"
            multiple
            filterable
            collapse-tags
            size="small"
            placeholder="尚未选择"
            style="width: 100%"
          >
            <el-option
              v-for="o in options"
              :key="o.value"
              :label="o.label"
              :value="o.value"
            />
          </el-select>
        </div>
      </div>
    </section>

    <!-- 方案 B -->
    <section class="pd-card">
      <div class="pd-card__hd">
        <span class="pd-badge">方案 B · 本质解</span>
        <h3>值已知就直接赋值</h3>
        <p>
          如果这 100 个值本来就在代码常量、接口返回或上一页的选择结果里，最省事的做法是
          <b>根本不让用户点</b>——直接写进 v-model。所有「批量选择」控件，本质上都只是在帮用户把值搬进这个数组。
        </p>
        <ul class="pd-cost">
          <li><i class="el-icon-lightning" />操作成本：0</li>
          <li><i class="el-icon-warning-outline" />前提：值能可靠拿到，不需要人眼确认</li>
        </ul>
      </div>
      <div class="pd-card__bd">
        <pre class="pd-code"><code>// 值已知，直接赋给 v-model，零交互
this.form.serverIds = targetIds</code></pre>
        <div class="pd-ops">
          <el-button size="mini" type="primary" @click="assignB">执行赋值</el-button>
        </div>
        <p class="pd-note">
          反过来看：只有当「值拿不到、或需要人工确认」时，才需要下面那些交互方案。
        </p>
      </div>
    </section>

    <!-- 方案 C -->
    <section class="pd-card">
      <div class="pd-card__hd">
        <span class="pd-badge">方案 C</span>
        <h3>关键字筛选 + 一键全选匹配项</h3>
        <p>
          让 <code>filter-method</code> 接管过滤，自己维护「当前匹配集合」，旁边给两个按钮：全选匹配 /
          取消匹配。100 个值通常有共同特征（同一业务线、同一前缀、同一批机房），2～3 次搜索就能圈完。
        </p>
        <ul class="pd-cost">
          <li><i class="el-icon-search" />操作成本：每批 1 次输入 + 1 次点击</li>
          <li><i class="el-icon-s-operation" />适合：目标值有明显前缀 / 分组特征</li>
        </ul>
      </div>
      <div class="pd-card__bd">
        <div class="pd-filterbar">
          <el-input
            v-model="cKw"
            size="small"
            clearable
            placeholder="如 PAY、支付、-01"
            class="pd-filterbar__input"
          />
          <span class="pd-filterbar__count"
            >{{ cKw.trim() ? '匹配' : '共' }} <b>{{ cMatched.length }}</b> 项</span
          >
          <el-button
            size="mini"
            type="primary"
            plain
            :disabled="!cMatched.length"
            @click="selectC"
            >全选匹配</el-button
          >
          <el-button size="mini" plain :disabled="!cMatched.length" @click="unselectC"
            >取消匹配</el-button
          >
        </div>
        <el-select
          v-model="picked"
          multiple
          filterable
          collapse-tags
          size="small"
          :filter-method="onCFilter"
          placeholder="下拉里输入和上面输入框共用同一个关键字"
          style="width: 100%"
        >
          <el-option
            v-for="o in cVisible"
            :key="o.value"
            :label="o.label"
            :value="o.value"
          />
        </el-select>
        <p class="pd-note">
          注意 <code>cVisible</code> 必须把已选项一并保留，否则被过滤掉的已选项 tag 会退化成显示 value。
        </p>
      </div>
    </section>

    <!-- 方案 D -->
    <section class="pd-card">
      <div class="pd-card__hd">
        <span class="pd-badge">方案 D</span>
        <h3>下拉里内嵌「全选本组」</h3>
        <p>
          用 <code>el-option-group</code> 分组，每组第一个塞一个特殊 option（value 以
          <code>__g__</code> 开头）。change 时把特殊值剔除，同时把该组全部成员并入
          v-model。优点是不用离开下拉；缺点是只能整组选。
        </p>
        <ul class="pd-cost">
          <li><i class="el-icon-check" />操作成本：每组 1 次点击</li>
          <li><i class="el-icon-warning-outline" />限制：不能只选组内一部分</li>
        </ul>
      </div>
      <div class="pd-card__bd">
        <el-select
          v-model="picked"
          multiple
          filterable
          collapse-tags
          size="small"
          placeholder="展开后每组第一项是「全选本组」"
          style="width: 100%"
          @change="onGroupChange"
        >
          <el-option-group
            v-for="g in groupList"
            :key="g.code"
            :label="g.code + ' · ' + g.name + '（' + g.items.length + '）'"
          >
            <el-option
              :label="'▸ 全选本组 ' + g.items.length + ' 项'"
              :value="'__g__' + g.code"
            />
            <el-option
              v-for="o in g.items"
              :key="o.value"
              :label="o.label"
              :value="o.value"
            />
          </el-option-group>
        </el-select>
      </div>
    </section>

    <!-- 方案 E -->
    <section class="pd-card">
      <div class="pd-card__hd">
        <span class="pd-badge">方案 E</span>
        <h3>换组件：穿梭框 el-transfer</h3>
        <p>
          500 个选项在单行下拉里永远要滚，换成左右分栏 + 搜索，视野大得多，也能随时看到「已选」全貌。代价是仍然要逐个勾选。
        </p>
        <ul class="pd-cost">
          <li><i class="el-icon-s-grid" />操作成本：仍需 100 次勾选，但查找成本大幅下降</li>
          <li><i class="el-icon-warning-outline" />注意：Element 无虚拟滚动，500 项渲染有可感知耗时</li>
        </ul>
      </div>
      <div class="pd-card__bd">
        <el-button v-if="!showE" size="mini" plain @click="showE = true"
          >展开穿梭框（500 项渲染较慢）</el-button
        >
        <el-transfer
          v-else
          v-model="picked"
          :data="transferData"
          filterable
          filter-placeholder="编码 / 名称"
          :titles="['可选 ' + options.length, '已选']"
        />
      </div>
    </section>

    <!-- 方案 F -->
    <section class="pd-card is-plain">
      <div class="pd-card__hd">
        <span class="pd-badge is-danger">对照</span>
        <h3>原生 multiple + filterable（痛点复现）</h3>
        <p>
          500 个 option 全量铺进下拉，无虚拟滚动；每选一个都要重新打开、滚动、定位。选中项超过 20
          个后 tag 会把输入框撑成多行，搜索框被挤得几乎无法输入。
        </p>
        <ul class="pd-cost">
          <li><i class="el-icon-close" />操作成本：100 次精确点击 + 大量滚动</li>
          <li><i class="el-icon-warning-outline" />这就是要解决的问题本身</li>
        </ul>
      </div>
      <div class="pd-card__bd">
        <el-button v-if="!showF" size="mini" plain @click="showF = true"
          >展开原生下拉（500 项）</el-button
        >
        <el-select
          v-else
          v-model="picked"
          multiple
          filterable
          size="small"
          placeholder="试着逐个点选 100 个"
          style="width: 100%"
        >
          <el-option
            v-for="o in options"
            :key="o.value"
            :label="o.label"
            :value="o.value"
          />
        </el-select>
      </div>
    </section>

    <!-- 结论 -->
    <section class="pd-summary">
      <h3>怎么选</h3>
      <table class="pd-table">
        <thead>
          <tr>
            <th>方案</th>
            <th>选 100 个的操作次数</th>
            <th>适用前提</th>
            <th>主要风险</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><b>A 粘贴导入</b></td>
            <td>1 次</td>
            <td>值能以文本形式拿到</td>
            <td>粘贴内容脏、编码不统一</td>
          </tr>
          <tr>
            <td><b>B 直接赋值</b></td>
            <td>0 次</td>
            <td>值来自程序内部</td>
            <td>用户无法确认选得对不对</td>
          </tr>
          <tr>
            <td><b>C 筛选 + 全选</b></td>
            <td>2～3 次</td>
            <td>目标值有共同特征</td>
            <td>特征不明显时切不干净</td>
          </tr>
          <tr>
            <td><b>D 组内全选</b></td>
            <td>每组 1 次</td>
            <td>目标值恰好是整组</td>
            <td>不能只选组内一部分</td>
          </tr>
          <tr>
            <td><b>E 穿梭框</b></td>
            <td>100 次勾选</td>
            <td>需要看已选全貌</td>
            <td>渲染成本高</td>
          </tr>
          <tr class="is-muted">
            <td>F 原生下拉</td>
            <td>100 次 + 滚动</td>
            <td>选项很少时才合适</td>
            <td>tag 撑爆、无虚拟滚动</td>
          </tr>
        </tbody>
      </table>
      <p class="pd-conclusion">
        优先级：<b>A &gt; B &gt; C &gt; D / E &gt; F</b>。值能从外部拿到就粘贴导入，能从程序拿到就直接赋值，
        有明显分组特征就做「筛选后全选」，都不满足再考虑换组件。
      </p>
    </section>
  </div>
</template>

<script>
const GROUPS = [
  { code: 'PAY', name: '支付核心' },
  { code: 'ORD', name: '订单中心' },
  { code: 'USR', name: '用户中心' },
  { code: 'MSG', name: '消息网关' },
  { code: 'INV', name: '库存服务' },
  { code: 'FIN', name: '财务结算' },
  { code: 'LOG', name: '日志采集' },
  { code: 'CFG', name: '配置中心' },
  { code: 'JOB', name: '任务调度' },
  { code: 'RPT', name: '报表服务' }
]

// 固定种子的伪随机，保证每次打开目标值一致，便于对照验证
function makeRandom(seed) {
  let s = seed
  return function () {
    s = (s * 1103515245 + 12345) % 2147483648
    return s / 2147483648
  }
}

export default {
  name: 'ProblemDebug',
  data() {
    return {
      options: [],
      target: [],
      picked: [],
      showTarget: false,
      // 方案 A
      aText: '',
      aResult: null,
      // 方案 C
      cKw: '',
      // 方案 E / F 按需挂载，避免首屏一次渲染上千个节点
      showE: false,
      showF: false
    }
  },
  computed: {
    pickedSet() {
      return new Set(this.picked)
    },
    targetSet() {
      return new Set(this.target)
    },
    hitCount() {
      return this.picked.filter(v => this.targetSet.has(v)).length
    },
    extraCount() {
      return this.picked.filter(v => !this.targetSet.has(v)).length
    },
    missCount() {
      return this.target.filter(v => !this.pickedSet.has(v)).length
    },
    groupList() {
      return GROUPS.map(g => ({
        code: g.code,
        name: g.name,
        items: this.options.filter(o => o.group === g.code)
      }))
    },
    transferData() {
      return this.options.map(o => ({ key: o.value, label: o.label }))
    },
    // 按钮统计用：纯匹配集合
    cMatched() {
      const kw = this.cKw.trim()
      if (!kw) return this.options
      return this.options.filter(o => this.matchKw(o, kw))
    },
    // 渲染用：必须保留已选项，否则被过滤掉的已选项 tag 会退化成显示 value
    cVisible() {
      const kw = this.cKw.trim()
      if (!kw) return this.options
      const set = this.pickedSet
      return this.options.filter(o => set.has(o.value) || this.matchKw(o, kw))
    }
  },
  created() {
    this.options = this.buildOptions()
    this.target = this.buildTarget(this.options)
  },
  methods: {
    buildOptions() {
      const list = []
      GROUPS.forEach(g => {
        for (let i = 1; i <= 50; i++) {
          const no = String(i).padStart(2, '0')
          const value = g.code + '-' + no
          list.push({
            value,
            label: value + ' ' + g.name + no,
            group: g.code,
            groupName: g.name
          })
        }
      })
      return list
    },
    buildTarget(options) {
      const rnd = makeRandom(20261211)
      const idx = options.map((_, i) => i)
      for (let i = idx.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1))
        const t = idx[i]
        idx[i] = idx[j]
        idx[j] = t
      }
      return idx
        .slice(0, 100)
        .sort((a, b) => a - b)
        .map(i => options[i].value)
    },
    resetAll() {
      this.picked = []
      this.aText = ''
      this.aResult = null
      this.cKw = ''
      this.showTarget = false
    },
    copyTarget() {
      const text = this.target.join('\n')
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(
          () => this.$message.success('已复制 ' + this.target.length + ' 个值'),
          () => this.$message.warning('复制失败，请手动选中')
        )
        return
      }
      const ta = document.createElement('textarea')
      ta.value = text
      document.body.appendChild(ta)
      ta.select()
      try {
        document.execCommand('copy')
        this.$message.success('已复制 ' + this.target.length + ' 个值')
      } catch (e) {
        this.$message.warning('复制失败，请手动选中')
      }
      document.body.removeChild(ta)
    },
    /* ---------- 方案 A ---------- */
    fillTargetToText() {
      this.aText = this.target.join('\n')
      this.aResult = null
    },
    tokenize(raw) {
      const byLine = raw
        .split(/[\r\n]+/)
        .map(s => s.trim())
        .filter(Boolean)
      if (byLine.length > 1) return byLine
      const one = byLine[0] || ''
      const bySep = one
        .split(/[,;，；、|\t]+/)
        .map(s => s.trim())
        .filter(Boolean)
      if (bySep.length > 1) return bySep
      return one.split(/\s+/).filter(Boolean)
    },
    importA() {
      const tokens = this.tokenize(this.aText)
      if (!tokens.length) {
        this.$message.warning('没有解析到有效内容')
        return
      }
      const byValue = new Map()
      this.options.forEach(o => byValue.set(o.value.toUpperCase(), o.value))
      const matched = []
      const unmatched = []
      tokens.forEach(t => {
        const key = t.toUpperCase()
        if (byValue.has(key)) {
          matched.push(byValue.get(key))
          return
        }
        const hit = this.options.find(o => o.label.toUpperCase().indexOf(key) > -1)
        if (hit) matched.push(hit.value)
        else unmatched.push(t)
      })
      const uniq = Array.from(new Set(matched))
      this.picked = uniq
      this.aResult = {
        total: tokens.length,
        matched: uniq.length,
        unmatched
      }
      if (unmatched.length) {
        this.$message.warning('有 ' + unmatched.length + ' 个值未匹配到选项')
      } else {
        this.$message.success('已选中 ' + uniq.length + ' 项')
      }
    },
    /* ---------- 方案 B ---------- */
    assignB() {
      this.picked = this.target.slice()
      this.$message.success('已直接赋值 ' + this.target.length + ' 项')
    },
    /* ---------- 方案 C ---------- */
    matchKw(o, kw) {
      const k = String(kw).trim().toUpperCase()
      if (!k) return true
      return (
        o.value.toUpperCase().indexOf(k) > -1 ||
        o.label.toUpperCase().indexOf(k) > -1
      )
    },
    onCFilter(val) {
      this.cKw = val || ''
    },
    selectC() {
      const set = new Set(this.picked)
      this.cMatched.forEach(o => set.add(o.value))
      this.picked = Array.from(set)
      this.$message.success(
        '已加入 ' + this.cMatched.length + ' 项，当前共 ' + this.picked.length + ' 项'
      )
    },
    unselectC() {
      const drop = new Set(this.cMatched.map(o => o.value))
      this.picked = this.picked.filter(v => !drop.has(v))
    },
    /* ---------- 方案 D ---------- */
    onGroupChange(vals) {
      const specials = vals.filter(
        v => typeof v === 'string' && v.indexOf('__g__') === 0
      )
      if (!specials.length) return
      const rest = vals.filter(
        v => !(typeof v === 'string' && v.indexOf('__g__') === 0)
      )
      const set = new Set(rest)
      specials.forEach(s => {
        const code = s.slice(5)
        this.options.forEach(o => {
          if (o.group === code) set.add(o.value)
        })
      })
      this.picked = Array.from(set)
    }
  }
}
</script>

<style lang="scss" scoped>
.problem-debug {
  --pd-primary: #2f6fed;
  --pd-text: #1f2733;
  --pd-sub: #6b7688;
  --pd-mute: #8a94a6;
  --pd-line: #eef0f4;
  --pd-bg: #f7f8fa;

  max-width: 1180px;
  padding-bottom: 32px;

  code {
    padding: 1px 5px;
    margin: 0 2px;
    font-family: Consolas, Monaco, monospace;
    font-size: 11.5px;
    color: #2f6fed;
    background: rgba(47, 111, 237, 0.07);
    border-radius: 4px;
  }
}

/* 页头 */
.pd-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 14px;

  &__main {
    min-width: 0;
  }

  &__title {
    margin: 0 0 5px;
    font-size: 16px;
    font-weight: 600;
    line-height: 22px;
    color: var(--pd-text);
    letter-spacing: 0.2px;
  }

  &__desc {
    margin: 0;
    max-width: 860px;
    font-size: 12.5px;
    line-height: 19px;
    color: var(--pd-sub);

    b {
      color: var(--pd-text);
    }
  }

  &__ops {
    flex: 0 0 auto;
    display: flex;
    gap: 8px;
  }
}

/* 指标条 */
.pd-metrics {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 10px;
  margin-bottom: 14px;
}

.pd-metric {
  padding: 10px 12px;
  background: var(--pd-bg);
  border-radius: 8px;

  &__k {
    display: block;
    font-size: 11.5px;
    line-height: 16px;
    color: var(--pd-mute);
  }

  &__v {
    display: block;
    margin-top: 2px;
    font-size: 19px;
    font-weight: 600;
    line-height: 24px;
    color: var(--pd-text);
    font-variant-numeric: tabular-nums;
  }

  &.is-ok .pd-metric__v {
    color: #0f9d58;
  }

  &.is-warn {
    background: rgba(240, 160, 60, 0.08);

    .pd-metric__v {
      color: #d9881a;
    }
  }

  &.is-bad {
    background: rgba(240, 80, 60, 0.07);

    .pd-metric__v {
      color: #e0483a;
    }
  }
}

/* 目标值 */
.pd-target {
  margin-bottom: 14px;
  padding: 12px 14px;
  background: #fff;
  border: 1px solid var(--pd-line);
  border-radius: 10px;

  &__bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;
  }

  &__title {
    font-size: 12px;
    color: var(--pd-mute);
  }

  &__list {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    max-height: 150px;
    overflow-y: auto;
  }
}

.pd-chip {
  padding: 2px 6px;
  font-family: Consolas, Monaco, monospace;
  font-size: 11px;
  line-height: 16px;
  color: #7b8598;
  background: var(--pd-bg);
  border-radius: 4px;
  transition: all 0.15s;

  &.is-hit {
    color: #0f7a46;
    background: rgba(15, 157, 88, 0.1);
  }
}

/* 方案卡 */
.pd-card {
  display: grid;
  grid-template-columns: 336px minmax(0, 1fr);
  gap: 24px;
  margin-bottom: 12px;
  padding: 18px;
  background: #fff;
  border: 1px solid var(--pd-line);
  border-radius: 12px;
  transition: box-shadow 0.2s;

  &:hover {
    box-shadow: 0 2px 12px rgba(31, 39, 51, 0.05);
  }

  &__hd {
    min-width: 0;

    h3 {
      margin: 8px 0 6px;
      font-size: 14px;
      font-weight: 600;
      line-height: 20px;
      color: var(--pd-text);
    }

    p {
      margin: 0;
      font-size: 12.5px;
      line-height: 19px;
      color: var(--pd-sub);
    }
  }

  &__bd {
    min-width: 0;
    padding-top: 2px;
  }

  &.is-plain {
    background: #fcfcfd;
  }
}

.pd-badge {
  display: inline-block;
  padding: 2px 7px;
  font-size: 11px;
  font-weight: 500;
  line-height: 16px;
  color: var(--pd-mute);
  background: var(--pd-bg);
  border-radius: 4px;

  &.is-primary {
    color: #2f6fed;
    background: rgba(47, 111, 237, 0.09);
  }

  &.is-danger {
    color: #e0483a;
    background: rgba(240, 80, 60, 0.09);
  }
}

.pd-cost {
  margin: 10px 0 0;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    line-height: 20px;
    color: var(--pd-mute);

    i {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 14px;
      font-size: 12px;
      color: #b8c0cc;
    }
  }
}

.pd-ops {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}

.pd-result {
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 18px;
  color: #0f7a46;

  &.is-warn {
    color: #d9881a;
  }
}

.pd-note {
  margin: 8px 0 0;
  font-size: 11.5px;
  line-height: 18px;
  color: var(--pd-mute);
}

.pd-preview {
  margin-top: 12px;

  &__label {
    margin-bottom: 5px;
    font-size: 11.5px;
    color: var(--pd-mute);
  }
}

.pd-code {
  margin: 0 0 10px;
  padding: 12px 14px;
  font-family: Consolas, Monaco, monospace;
  font-size: 12px;
  line-height: 20px;
  color: #3d4757;
  background: var(--pd-bg);
  border-radius: 8px;
  overflow-x: auto;

  code {
    padding: 0;
    font-size: inherit;
    color: inherit;
    background: none;
  }
}

/* 方案 C 筛选条 */
.pd-filterbar {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;

  &__input {
    width: 200px;
  }

  &__count {
    font-size: 12px;
    color: var(--pd-mute);

    b {
      color: var(--pd-text);
      font-variant-numeric: tabular-nums;
    }
  }
}

/* 对照卡：tag 撑爆的真实观感 */
.pd-card.is-plain ::v-deep .el-select__tags {
  max-height: 88px;
  overflow-y: auto;
}

/* 穿梭框：500 项列表太窄会截断 label */
.pd-card ::v-deep .el-transfer-panel {
  width: 300px;
}

/* 结论 */
.pd-summary {
  margin-top: 16px;
  padding: 18px;
  background: #fff;
  border: 1px solid var(--pd-line);
  border-radius: 12px;

  h3 {
    margin: 0 0 12px;
    font-size: 14px;
    font-weight: 600;
    color: var(--pd-text);
  }
}

.pd-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;

  th,
  td {
    padding: 8px 10px;
    text-align: left;
    border-bottom: 1px solid var(--pd-line);
  }

  th {
    font-weight: 500;
    font-size: 11.5px;
    color: var(--pd-mute);
    background: var(--pd-bg);
  }

  td {
    color: var(--pd-sub);
  }

  td:first-child {
    color: var(--pd-text);
  }

  tr.is-muted td {
    color: #a8b0be;
  }

  tbody tr:last-child td {
    border-bottom: none;
  }
}

.pd-conclusion {
  margin: 12px 0 0;
  font-size: 12.5px;
  line-height: 20px;
  color: var(--pd-sub);

  b {
    color: #2f6fed;
  }
}

@media (max-width: 1100px) {
  .pd-card {
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
  }

  .pd-metrics {
    grid-template-columns: repeat(3, 1fr);
  }
}
</style>
