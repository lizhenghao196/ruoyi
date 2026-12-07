<template>
  <div class="ai">
    <!-- 最上面一行：查询条件 -->
    <div class="ai__query">
      <div class="ai-field">
        <label class="ai-field__label">执行日期</label>
        <!--
          日期默认选中「前一天」（用户要求）：
          后端不传 date 时也默认查前一天，这里显式传，前后端口径一致。
          ⚠️ clearable 关掉 —— 日期是必传参数，清空了就只能回落到后端默认值，
             用户会以为「清空 = 查全部」。
        -->
        <el-date-picker
          v-model="query.date"
          type="date"
          size="mini"
          value-format="yyyy-MM-dd"
          format="yyyy-MM-dd"
          :clearable="false"
          placeholder="选择执行日期"
          style="width: 148px"
        />
      </div>

      <div class="ai-field">
        <label class="ai-field__label">问题状态</label>
        <!-- 选项来自后台字典 abnormal_issue_status；value 就是中文值本身（接口收中文） -->
        <el-select
          v-model="query.confirm_status"
          size="mini"
          placeholder="全部"
          clearable
          style="width: 132px"
        >
          <el-option
            v-for="item in statusOptions"
            :key="item.value"
            :label="item.label"
            :value="item.value"
          />
        </el-select>
      </div>

      <div class="ai__query-btns">
        <el-button
          size="mini"
          type="primary"
          icon="el-icon-search"
          :loading="loading"
          @click="handleSearch"
          >查询</el-button
        >
        <el-button size="mini" icon="el-icon-refresh-left" @click="handleReset"
          >重置</el-button
        >
      </div>
    </div>

    <!--
      表格：⚠️ 本表有 type="expand" 列，**任何列都不能加 fixed**
      （element-ui 2.15 会把展开行复制一份到固定层，看着像「操作列被分成两列」）。

      `expand-row-keys` 是**刻意加**的：重查列表（比如标注成功后）会换掉整个 rows 数组，
      Element 内部的展开态可能被重置；用自己维护的 key 列表回填，才能保证
      「本来展开的行刷新后还是展开的」，配合下面保留的 expandMap 内容才不会闪没。
    -->
    <el-table
      ref="table"
      v-loading="loading"
      class="ai__table"
      :data="rows"
      row-key="_rowKey"
      :expand-row-keys="expandRowKeys"
      border
      size="mini"
      @expand-change="onExpandChange"
    >
      <template slot="empty">
        <div class="ai-empty">
          <span v-if="loading" class="ai-empty__text">正在加载异常问题…</span>
          <span v-else-if="errorMsg" class="ai-empty__text is-bad">{{
            errorMsg
          }}</span>
          <span v-else class="ai-empty__text">当前条件下没有异常问题</span>
        </div>
      </template>

      <!--
        展开行：查该行的节点明细（queryAotmOfNode），
        按 aai_instance_atom_id -> aaiInstanceAtomId、aai_function_name -> funcName
        两级匹配，只把**匹配到的那一个函数**放进展开内容。
        数据在页面里缓存（key = 行 key），收起再展开不重复请求。
      -->
      <el-table-column type="expand" width="42">
        <template slot-scope="scope">
          <issue-expand-panel
            :issue="scope.row"
            :atom="expandOf(scope.row).atom"
            :fn="expandOf(scope.row).fn"
            :loading="expandOf(scope.row).loading"
            :error="expandOf(scope.row).error"
            @refresh="loadExpand(scope.row, true)"
          />
        </template>
      </el-table-column>

      <!--
        列顺序（用户 2026-12-04 要求）：
          原子名称 → 节点名称 → 函数名称 → 异常现象 → 分析状态 → 问题说明 → 操作
        ⚠️ 「原子id」「节点id」两列已按用户要求删除（数据仍用于展开行匹配，只是不展示）。
        ⚠️ 「函数状态」列改名为「异常现象」，并挪到「函数名称」后面（字段仍是 aait_issue_type）。
        ⚠️ 「问题状态」列标题改为「分析状态」（字段仍是 aait_issue_confirm_status）。
      -->
      <el-table-column
        label="原子名称"
        prop="aai_atom_name"
        align="center"
        min-width="170"
        show-overflow-tooltip
      />

      <!-- 节点名称：后端不返回该字段时展示「—」（别渲染成空白单元格） -->
      <el-table-column
        label="节点名称"
        prop="ani_instance_node_name"
        align="center"
        min-width="170"
        show-overflow-tooltip
      >
        <template slot-scope="scope">
          <span class="ai__node">{{ nodeNameOf(scope.row) }}</span>
        </template>
      </el-table-column>

      <el-table-column
        label="函数名称"
        prop="aai_function_name"
        align="center"
        min-width="210"
        show-overflow-tooltip
      />

      <el-table-column
        label="异常现象"
        prop="aait_issue_type"
        align="center"
        min-width="150"
        show-overflow-tooltip
      />

      <el-table-column label="分析状态" align="center" width="110">
        <template slot-scope="scope">
          <dict-tag
            :options="statusOptions"
            :value="scope.row.aait_issue_confirm_status"
          />
        </template>
      </el-table-column>

      <el-table-column
        label="问题说明"
        prop="aait_issue_root_cause"
        align="center"
        min-width="200"
        show-overflow-tooltip
      >
        <template slot-scope="scope">
          <span class="ai__cause">{{
            scope.row.aait_issue_root_cause || "—"
          }}</span>
        </template>
      </el-table-column>

      <!-- 操作：查看执行（新 tab 打开执行页）+ 标注 -->
      <el-table-column label="操作" align="center" width="150">
        <template slot-scope="scope">
          <el-button type="text" size="mini" @click="openExecute(scope.row)"
            >查看执行</el-button
          >
          <el-button type="text" size="mini" @click="openAnnotate(scope.row)"
            >标注</el-button
          >
        </template>
      </el-table-column>
    </el-table>

    <div class="ai__pager">
      <el-pagination
        background
        :current-page="query.page"
        :page-size="query.per_page"
        :page-sizes="[10, 20, 30, 50, 100]"
        :total="total"
        layout="total, sizes, prev, pager, next, jumper"
        @size-change="onSizeChange"
        @current-change="onPageChange"
      />
    </div>

    <!-- 标注弹窗：打开时用当前行的值回填（问题状态 + 原因说明） -->
    <issue-annotate-dialog
      :visible="annotateVisible"
      :issue="currentIssue"
      @close="closeAnnotate"
      @success="onAnnotateSuccess"
    />
  </div>
</template>

<script>
/**
 * 异常问题（系统工具 > 异常问题）
 *
 * 页面结构：**最上面一行查询条件 + 表格 + 分页**，没有别的装饰块。
 *
 * 两个接口：
 *   GET  /api/executeIndex/planExecIssues        列表（date / page / per_page / confirm_status）
 *   PUT  /api/executeIndex/issues/{id}/annotate  标注（confirm_status / root_cause）
 * 展开行还会用到执行页面简版那三个接口（queryAotmOfNode / getUniqueInfo /
 * updateFunctionStatus）—— 全部抄在 api/tool/abnormalIssue.js 里，
 * **不从 execPageSimple 那边 import**（用户明确要求，接口与组件都不跨文件引用）。
 *
 * 演示数据：api/tool/_mockFlagAbnormalIssue.js 的 `USE_MOCK`（**默认 true**），
 * 改成 false 就走真实接口，页面代码不用动。
 *
 * ⚠️ 两套字段命名都要吃：
 *   列表接口返回**下划线**（aai_instance_atom_id / aai_function_name），
 *   queryAotmOfNode 返回**驼峰**（aaiInstanceAtomId / functions[].funcName）。
 *   展开匹配就是在这两套之间做映射，别「顺手统一」——统一哪边都是静默取不到值。
 */
import {
  getIssueList,
  pickPayload,
  queryAotmOfNode,
} from "@/api/tool/abnormalIssue";
import IssueAnnotateDialog from "./components/IssueAnnotateDialog";
import IssueExpandPanel from "./components/IssueExpandPanel";

/** 问题状态字典类型（与 sql/abnormalIssue_dict.sql 里的一致） */
const ISSUE_STATUS_DICT_TYPE = "abnormal_issue_status";

/**
 * 「查看执行」跳转的执行页面地址前缀（新 tab 打开）。
 * 末尾直接拼 `arip_exec_plan_id`，例如
 *   http://10.8.64.107/execute?aripExecPlanId=98858
 * ⚠️ 换环境只改这一个常量，别散落到方法里。
 */
const EXEC_VIEW_URL = "http://10.8.64.107/execute?aripExecPlanId=";

/**
 * 问题状态的默认值（用户要求默认选中「已确认」）。
 * ⚠️ 是**中文值本身**，不是编码 —— 接口的 confirm_status 收的就是中文。
 */
const DEFAULT_CONFIRM_STATUS = "已确认";

/**
 * 展开区的「空状态」对象。
 * 必须是**模块级常量**：`expandOf()` 在模板渲染里被调用，
 * 每次返回新对象会让子组件的 props 每帧都变，白白触发重渲染。
 */
const EMPTY_EXPAND = { loading: false, error: "", atom: null, fn: null };

/** 'YYYY-MM-DD' */
function formatDate(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 前一天（日期组件的默认值） */
function yesterday() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return formatDate(d);
}

/**
 * 宽松比较两个 id / 名字：接口有的字段是数字、有的是字符串
 * （aai_instance_atom_id 是数字，aaiInstanceAtomId 也可能是数字），
 * 直接用 `===` 会因为类型不同而匹配不上，且没有任何报错。
 */
function sameValue(a, b) {
  if (a === null || a === undefined || b === null || b === undefined) {
    return false;
  }
  return String(a) === String(b);
}

export default {
  name: "AbnormalIssue",
  components: { IssueAnnotateDialog, IssueExpandPanel },
  dicts: [ISSUE_STATUS_DICT_TYPE],
  data() {
    return {
      query: {
        date: yesterday(),
        confirm_status: DEFAULT_CONFIRM_STATUS,
        page: 1,
        per_page: 20,
      },
      rows: [],
      total: 0,
      loading: false,
      // 查询失败时的文案（空串 = 没失败），用于表格空态区分「没数据」和「查询失败」
      errorMsg: "",
      /**
       * 展开行数据缓存：key = 行 key。
       * 结构 { loading, error, atom, fn }：
       *   atom  queryAotmOfNode 里 aaiInstanceAtomId === 行的 aai_instance_atom_id 的那一项
       *   fn    该原子 functions[] 里 funcName === 行的 aai_function_name 的那一项
       *
       * ⚠️ **重查列表时不要清空它**：标注成功后要重查列表，如果这时把缓存清掉，
       *    已展开的行会瞬间变成「未匹配到该函数」（用户看到的就是「内容消失了」）。
       *    行 key 用 aait_issue_id（稳定），所以刷新前后能一一对上。
       */
      expandMap: {},
      /**
       * 当前展开的行 key 列表 —— 绑到 el-table 的 `expand-row-keys`。
       * 自己维护而不是依赖 Element 内部状态：重查列表换掉整个 rows 之后，
       * 靠它把「原来展开的行」重新展开。
       */
      expandRowKeys: [],
      // 标注弹窗
      annotateVisible: false,
      currentIssue: null,
    };
  },
  computed: {
    statusOptions() {
      const list =
        this.dict && this.dict.type ? this.dict.type[ISSUE_STATUS_DICT_TYPE] : null;
      return list || [];
    },
  },
  created() {
    this.fetchList();
  },
  methods: {
    /* ------------------------------ 列表 ------------------------------ */

    async fetchList() {
      this.loading = true;
      this.errorMsg = "";
      /**
       * 先把「当前展开的行」快照下来：
       * 换 rows 的那一瞬间 Element 有可能发一次 expand-change（带空列表），
       * 用快照恢复才不会被那次事件清空。
       */
      const keepExpandKeys = this.expandRowKeys.slice();
      try {
        const res = await getIssueList({
          date: this.query.date,
          page: this.query.page,
          per_page: this.query.per_page,
          confirm_status: this.query.confirm_status,
        });
        const payload = pickPayload(res);
        // 正常载荷是 { items, total, page, page_size, total_pages }；
        // 万一是数组（后端改成分页走 rows），也能吃下来
        const data = payload && !Array.isArray(payload) ? payload : {};
        const items = Array.isArray(data.items)
          ? data.items
          : Array.isArray(payload)
          ? payload
          : [];
        this.rows = items.map((it, idx) => {
          const row = Object.assign({}, it);
          /**
           * 行 key：
           *   优先用 `aait_issue_id`（问题 id，唯一且**跨刷新稳定**）——
           *   标注成功后重查列表时，行还是那些行、key 不变，展开状态才能保住。
           *   只有接口没给 id 时才退回「原子id + 函数名 + 下标」。
           */
          const id = it && it.aait_issue_id;
          row._rowKey =
            id === undefined || id === null || id === ""
              ? [
                  it && it.aai_instance_atom_id,
                  it && it.aai_function_name,
                  idx,
                ].join("|")
              : String(id);
          return row;
        });
        // total 可能是 0（合法值），只有**缺字段**时才回落到本页条数
        this.total =
          data.total === undefined || data.total === null
            ? this.rows.length
            : Number(data.total) || 0;
        // 重查之后把「原来展开的行」恢复回去（否则展开内容会凭空消失）
        this.restoreExpand(keepExpandKeys);
      } catch (e) {
        console.error("[异常问题] 查询失败", e);
        this.rows = [];
        this.total = 0;
        this.expandMap = {};
        this.expandRowKeys = [];
        this.errorMsg = (e && e.message) || "查询失败，请稍后重试";
        this.$message.error(this.errorMsg);
      } finally {
        this.loading = false;
      }
    },

    handleSearch() {
      this.query.page = 1;
      this.fetchList();
    },

    handleReset() {
      this.query.date = yesterday();
      this.query.confirm_status = DEFAULT_CONFIRM_STATUS;
      this.query.page = 1;
      this.fetchList();
    },

    onPageChange(page) {
      this.query.page = page;
      this.fetchList();
    },

    onSizeChange(size) {
      this.query.per_page = size;
      this.query.page = 1;
      this.fetchList();
    },

    /* ------------------------------ 展开行 ------------------------------ */

    expandOf(row) {
      return (row && this.expandMap[row._rowKey]) || EMPTY_EXPAND;
    },

    /**
     * 展开行变化：维护 `expandRowKeys`，并在「展开」时去查明细。
     *
     * Element 的 `expand-change` 对 type="expand" 给的是 `(row, expandedRows)`：
     *   - `expandedRows` 是当前**全部**展开行 → 直接拿它同步 expandRowKeys，
     *     用户手动收起某一行时这里也会跟着更新（不用另做分支）。
     *   - 只有这一行在展开列表里，才需要拉明细。
     */
    onExpandChange(row, expandedRows) {
      const list = Array.isArray(expandedRows) ? expandedRows : [];
      const keys = list
        .map((item) => item && item._rowKey)
        .filter((k) => k !== undefined && k !== null);
      /**
       * 只有内容真的变了才赋新数组：
       * `expand-row-keys` 是非 deep 的 watcher，赋新引用会触发 setExpandRowKeys；
       * 万一它反过来又发一次 expand-change，无脑赋值会变成死循环。
       */
      const same =
        keys.length === this.expandRowKeys.length &&
        keys.every((k, i) => k === this.expandRowKeys[i]);
      if (!same) {
        this.expandRowKeys = keys;
      }
      const expanded = keys.indexOf(row && row._rowKey) > -1;
      if (!expanded) {
        return;
      }
      this.loadExpand(row);
    },

    /**
     * 重查列表之后恢复展开状态。
     *
     * 为什么需要它：标注成功后要重新查一次列表，`rows` 整个换掉 ——
     *   ① Element 内部的展开态可能被重置（行对象换新了）；
     *   ② 如果这时还清了 expandMap，展开区会立刻变成「未匹配到该函数」，
     *      用户看到的就是「点确定之后展开的内容消失了」。
     *
     * 做法：
     *   - 只保留**还在当前列表里**的 key（翻页/换条件后对不上的自然丢弃）；
     *   - expandMap 里对应行还在的缓存**原样保留**（内容不闪）；
     *   - 把 key 列表重新赋一次（新数组引用），让表格重新展开这些行；
     *   - 缓存缺失/上次失败的行，重新查一次明细。
     *
     * @param {Array<String>} [keys] 要恢复的行 key（默认取当前 expandRowKeys）
     */
    restoreExpand(keys) {
      const source = Array.isArray(keys) ? keys : this.expandRowKeys;
      const alive = source.filter((key) =>
        this.rows.some((row) => row._rowKey === key)
      );
      // 清掉已经不存在的行的缓存，避免翻页后内存里堆一堆用不上的数据
      Object.keys(this.expandMap).forEach((key) => {
        if (alive.indexOf(key) < 0) {
          this.$delete(this.expandMap, key);
        }
      });
      // 即使 alive 与原来一致，也要换新引用 —— Element 的 watcher 不是 deep 的
      this.expandRowKeys = alive.slice();
      if (!alive.length) {
        return;
      }
      this.$nextTick(() => {
        alive.forEach((key) => {
          const row = this.rows.find((item) => item._rowKey === key);
          const cached = this.expandMap[key];
          const usable = cached && !cached.loading && !cached.error && (cached.atom || cached.fn);
          if (row && !usable) {
            this.loadExpand(row);
          }
        });
      });
    },

    /**
     * 查该行的函数明细并做两级匹配。
     *
     * 链路：
     *   1. POST /release/executeIndex/queryAotmOfNode  { aniInstanceNodeId: row.aai_instance_node_id }
     *   2. 在返回的 data[] 里找 `aaiInstanceAtomId === row.aai_instance_atom_id` 的那个原子
     *   3. 在该原子的 functions[] 里找 `funcName === row.aai_function_name` 的那个函数
     *   4. 把「原子 + 函数」存进 expandMap，展开内容只渲染这一个函数
     *
     * @param {Object} row   列表行
     * @param {Boolean} force  true = 忽略缓存重新请求（刷新 / 操作成功后）
     */
    async loadExpand(row, force = false) {
      if (!row || !row._rowKey) {
        return;
      }
      const key = row._rowKey;
      const cached = this.expandMap[key];
      // 已加载过就直接用缓存（收起再展开不重复请求）；失败的不缓存，允许重试
      if (!force && cached && !cached.loading && !cached.error && (cached.atom || cached.fn)) {
        return;
      }
      const prev = cached || EMPTY_EXPAND;
      this.$set(this.expandMap, key, {
        loading: true,
        error: "",
        atom: prev.atom,
        fn: prev.fn,
      });
      try {
        const res = await queryAotmOfNode({
          // ⚠️ 形参是 aniInstanceNodeId，值取行里的**下划线**字段 aai_instance_node_id
          aniInstanceNodeId: row.aai_instance_node_id,
        });
        const payload = pickPayload(res);
        const atoms = Array.isArray(payload)
          ? payload
          : payload && Array.isArray(payload.items)
          ? payload.items
          : [];
        const atom = atoms.find((a) => sameValue(a && a.aaiInstanceAtomId, row.aai_instance_atom_id));
        const fns = (atom && Array.isArray(atom.functions) && atom.functions) || [];
        const fn = fns.find((f) => sameValue(f && f.funcName, row.aai_function_name)) || null;
        this.$set(this.expandMap, key, {
          loading: false,
          // 原子没匹配上不算「请求失败」——展开区自己会提示「未匹配到该函数」
          error: "",
          atom: atom || null,
          fn,
        });
      } catch (e) {
        console.error("[异常问题] 查询函数明细失败", e);
        this.$set(this.expandMap, key, {
          loading: false,
          error: (e && e.message) || "查询函数明细失败",
          atom: null,
          fn: null,
        });
      }
    },

    /* ------------------------------ 标注 ------------------------------ */

    /** 节点名称：后端没返回该字段（或为空）时展示「—」 */
    nodeNameOf(row) {
      const v = row && row.ani_instance_node_name;
      return v === undefined || v === null || v === "" ? "—" : v;
    },

    /**
     * 查看执行：按 `arip_exec_plan_id` 拼执行页地址，新 tab 打开。
     * 判空不能用 `||`（id 可能是数字 0，虽然实际不会），用显式的 undefined/null/""。
     */
    openExecute(row) {
      const id = row && row.arip_exec_plan_id;
      if (id === undefined || id === null || id === "") {
        this.$message.warning("该问题没有关联的执行计划 id");
        return;
      }
      window.open(EXEC_VIEW_URL + encodeURIComponent(id), "_blank");
    },

    openAnnotate(row) {
      this.currentIssue = row;
      this.annotateVisible = true;
    },

    closeAnnotate() {
      this.annotateVisible = false;
    },

    /** 标注成功：关弹窗 + 重查列表（接口没有回填值，本地改会变成「假生效」） */
    onAnnotateSuccess() {
      this.annotateVisible = false;
      this.fetchList();
    },
  },
};
</script>

<style lang="scss" scoped>
.ai {
  padding: 12px;

  /* 查询条件：最上面一行，靠左排开，按钮跟在后面 */
  &__query {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    padding: 0 0 10px;
  }

  &__query-btns {
    display: flex;
    align-items: center;
    margin-left: 4px;
  }

  &__cause {
    color: #3d4a5c;
  }

  &__node {
    color: #3d4a5c;
  }

  &__pager {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    padding: 10px 0 2px;
  }
}

.ai-field {
  display: flex;
  align-items: center;

  &__label {
    flex: none;
    margin-right: 8px;
    font-size: 12px;
    color: #5b6b82;
    white-space: nowrap;
  }
}

.ai-empty {
  padding: 26px 0;

  &__text {
    font-size: 12.5px;
    color: #97a3b6;

    &.is-bad {
      color: #c73b3b;
    }
  }
}

/* 表格收一收，跟页面的紧凑风格对齐 */
.ai__table ::v-deep {
  .el-table {
    font-size: 12px;
    color: #3d4a5c;
  }

  .el-table th {
    background: #f7f9fc;
    color: #5b6b82;
    font-weight: 600;
  }

  .el-table td,
  .el-table th {
    padding: 6px 0;
  }

  .el-table__expanded-cell {
    padding: 0 !important;
    background: #fafbfd;
  }

  .el-button--text {
    padding: 0 4px;
  }
}
</style>
