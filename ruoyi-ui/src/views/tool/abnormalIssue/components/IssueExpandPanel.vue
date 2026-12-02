<template>
  <!-- 单一根节点：展开行内容 + 三个「结果类」弹窗并列 -->
  <div class="aip">
    <div class="aip__head">
      <el-tag size="mini" class="aip__tag">所属函数列表</el-tag>
      <span v-if="loading" class="aip__hint">函数明细加载中…</span>
      <span v-else-if="!error && !fn" class="aip__hint is-bad">
        未匹配到该函数
      </span>
      <button type="button" class="aip__btn" :disabled="loading" @click="reload">
        {{ loading ? "加载中…" : "刷新" }}
      </button>
    </div>

    <!-- 加载中 / 失败 / 没匹配上：三种状态分开说，避免「一片空白不知道在等还是在错」 -->
    <div v-if="loading" class="aip__state">正在加载函数明细…</div>
    <div v-else-if="error" class="aip__state is-bad">
      <span class="aip__state-text">{{ error }}</span>
      <button type="button" class="aip__retry" @click="reload">重试</button>
    </div>
    <div v-else-if="!fn" class="aip__state">
      <span class="aip__state-text">
        该节点下没有原子 id = {{ atomIdText }}、函数名 =
        {{ functionNameText }} 的记录
      </span>
      <button type="button" class="aip__retry" @click="reload">重试</button>
    </div>

    <!--
      匹配上之后：只有**这一个函数**（不是整个原子的函数列表）。
      列结构与「执行页面简版 > 查看明细 > 展开行 > 所属函数列表」基本一致，
      ⚠️ 两处刻意不同（用户要求，别改回去）：
        ① 表格**不加 border**（内层小表，加了显得笨重）；
        ② 操作列**只有 历史结果 / 日志 / 结果确认**，「执行」和「跳过」都去掉。
    -->
    <el-table
      v-else
      :data="rows"
      :row-class-name="fnRowClassName"
      size="mini"
      class="aip-fn"
    >
      <el-table-column type="index" width="50" />

      <el-table-column label="函数" align="center" min-width="180">
        <template slot-scope="fnRow">
          <!-- ⚠️ 是 funcChName（Ch = Chinese），不是 funcCnName —— 写错这一列会静默变空 -->
          <p class="aip-fn__cell">{{ fnRow.row.funcChName }}</p>
        </template>
      </el-table-column>

      <el-table-column label="状态" align="center" width="110">
        <template slot-scope="fnRow">
          <dict-tag :options="statusOptions" :value="fnRow.row.status" />
        </template>
      </el-table-column>

      <el-table-column label="最新结果" align="center" width="100">
        <template slot-scope="fnRow">
          <el-button
            type="text"
            size="small"
            @click="uniqueInfo('result', fnRow.row, fnRow)"
          >
            最新结果
            <span v-if="isNewResult(fnRow.$index)" class="aip-fn__new"
              >【新】</span
            >
          </el-button>
        </template>
      </el-table-column>

      <el-table-column
        label="重试次数/最大重试次数"
        align="center"
        width="160"
      >
        <template slot-scope="fnRow">
          <p class="aip-fn__cell">
            {{ retryTimes(fnRow.row) }} / {{ fnRow.row.maxRetryNum }}
          </p>
        </template>
      </el-table-column>

      <el-table-column label="函数计划执行时间" align="center" min-width="150">
        <template slot-scope="fnRow">
          {{ planExecuteTime(fnRow.row) }}
        </template>
      </el-table-column>

      <!--
        操作列：⚠️ 不能加 fixed（本表所在的展开行在 el-table 里，
        fixed 列会让展开内容被复制一份到固定层，看着像「操作列分成两列」）。
      -->
      <el-table-column label="操作" align="center" min-width="200">
        <template slot-scope="fnRow">
          <el-button
            type="text"
            size="small"
            :disabled="fnRow.row.status === 'INIT'"
            @click="uniqueInfo('history', fnRow.row)"
          >
            历史结果
          </el-button>
          <el-button
            type="text"
            size="small"
            :disabled="fnRow.row.status === 'INIT'"
            @click="uniqueInfo('log', fnRow.row)"
          >
            日志
          </el-button>
          <el-button
            v-if="canResultConfirm(fnRow.row)"
            type="text"
            size="small"
            :disabled="fnRow.row.status !== 'CONFIRM'"
            :loading="isFnLoading(fnRow.row, 'confirm')"
            @click="resultConfirm(fnRow.row)"
          >
            结果确认
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <!-- ==================== 最新结果 ==================== -->
    <el-dialog
      title="最新结果"
      :visible.sync="resultVisible"
      custom-class="aip-result-dialog"
      width="70%"
      append-to-body
    >
      <div v-loading="tableLoading" class="aip-result">
        <!-- 变化对比：预采集 vs 发布后的配置差异 -->
        <el-card
          v-if="aelAtomExecuteResult.pre_content && postContent"
          class="aip-card w100"
        >
          <div class="el-tag-title">
            <el-tag size="medium" style="font-size: 16px">变化对比</el-tag>
          </div>
          <div class="aip-diff">
            <!--
              CodeDiff（vue-code-diff@1.2.0）认的 prop 只有
              oldString / newString / context / outputFormat / drawFileList /
              renderNothingWhenEmpty / diffStyle / fileName / isShowNoChange
            -->
            <code-diff
              :old-string="JSON.stringify(aelAtomExecuteResult.pre_content, null, 2)"
              :new-string="JSON.stringify(postContent, null, 2)"
              :context="100"
              output-format="side-by-side"
              :is-show-no-change="true"
            ></code-diff>
          </div>
        </el-card>

        <!-- 预采集-执行日志 -->
        <el-card
          v-if="aelMessage.pre && aelMessage.pre.length"
          class="aip-card w100"
        >
          <div class="el-tag-title">
            <el-tag size="medium" style="font-size: 16px">预采集-执行日志</el-tag>
          </div>
          <div class="aip-timeline">
            <el-timeline :reverse="true">
              <el-timeline-item
                v-for="(activity, index) in aelMessage.pre"
                :key="index"
                :timestamp="timeFormat(activity.timestamp)"
              >
                <div v-html="activity.content"></div>
              </el-timeline-item>
            </el-timeline>
          </div>
        </el-card>
        <el-card v-else class="aip-card w100 aip-no-result">
          <el-tag size="medium" type="info" effect="plain">暂无日志</el-tag>
        </el-card>

        <!-- 执行日志 -->
        <el-card
          v-if="aelMessage.post && aelMessage.post.length"
          class="aip-card w100"
        >
          <div class="el-tag-title">
            <el-tag size="medium" style="font-size: 16px">执行日志</el-tag>
          </div>
          <div class="aip-timeline">
            <el-timeline :reverse="true">
              <el-timeline-item
                v-for="(activity, index) in aelMessage.post"
                :key="index"
                :timestamp="timeFormat(activity.timestamp)"
              >
                <div v-html="activity.content"></div>
              </el-timeline-item>
            </el-timeline>
          </div>
        </el-card>
        <el-card v-else class="aip-card w100 aip-no-result">
          <el-tag size="medium" type="info" effect="plain">暂无日志</el-tag>
        </el-card>

        <!-- 执行结果：executeResultFlag === 'Y' 才有表格，否则整段 JSON 预览 -->
        <el-card class="aip-card w100">
          <div class="el-tag-title">
            <el-tag size="medium" style="font-size: 16px">执行结果</el-tag>
          </div>
          <template v-if="postContent">
            <el-tabs
              v-if="postContent.executeResultFlag === 'Y'"
              v-model="activeName"
              @tab-click="handleClick"
            >
              <el-tab-pane
                v-for="(item, index) in tableList"
                :key="index"
                :label="item.cmd"
                :name="item.cmd"
              >
                <div slot="label">
                  <el-tooltip
                    class="item"
                    effect="dark"
                    :content="item.cmd"
                    placement="top"
                  >
                    <p class="aip-ellipsis w200">{{ item.cmd }}</p>
                  </el-tooltip>
                </div>

                <div class="aip-content-inner">
                  <!-- 一个 cmd 可能对应多条执行记录（不同机房），一条一张卡 -->
                  <el-card
                    v-for="(ite, idx) in item.data"
                    :key="idx"
                    class="aip-result-item"
                  >
                    <el-tag size="medium" class="aip-result-item__idc">{{
                      ite.idc
                    }}</el-tag>
                    <!-- 列由接口下发的表头动态生成（表头里的 `.` 要去掉才能当 prop） -->
                    <el-table
                      :data="ite.getresult.row"
                      style="width: 100%"
                      height="250"
                      size="mini"
                    >
                      <el-table-column
                        v-for="(it, iidx) in ite.getresult.header"
                        :key="iidx"
                        :prop="colProp(it)"
                        :label="it"
                        show-overflow-tooltip
                        width="200"
                      ></el-table-column>
                    </el-table>
                  </el-card>
                </div>
              </el-tab-pane>
            </el-tabs>

            <div v-else class="aip-json aip-json--max">
              <json-viewer
                :value="postContent"
                :show-array-index="false"
                :expand-depth="100"
                copyable
              ></json-viewer>
            </div>
          </template>
          <div v-else class="aip-no-result">
            <el-tag size="medium" type="info" effect="plain">暂无执行结果</el-tag>
          </div>
        </el-card>
      </div>

      <span slot="footer" class="aip-dialog-footer">
        <el-button type="primary" @click="resultVisible = false">关 闭</el-button>
      </span>
    </el-dialog>

    <!-- ==================== 日志 ==================== -->
    <el-dialog title="日志" :visible.sync="logVisible" width="50%" append-to-body>
      <div class="aip-result">
        <el-card
          v-if="aelMessage.pre && aelMessage.pre.length"
          class="aip-card w100"
        >
          <div class="el-tag-title">
            <el-tag size="medium" style="font-size: 16px">预采集-执行日志</el-tag>
          </div>
          <div class="aip-timeline">
            <el-timeline :reverse="true">
              <el-timeline-item
                v-for="(activity, index) in aelMessage.pre"
                :key="index"
                :timestamp="timeFormat(activity.timestamp)"
              >
                <div v-html="activity.content"></div>
              </el-timeline-item>
            </el-timeline>
          </div>
        </el-card>
        <el-card v-else class="aip-card w100 aip-no-result">
          <el-tag size="medium" type="info" effect="plain">暂无日志</el-tag>
        </el-card>

        <el-card
          v-if="aelMessage.post && aelMessage.post.length"
          class="aip-card w100"
        >
          <div class="el-tag-title">
            <el-tag size="medium" type="info" style="font-size: 16px"
              >发布后日志</el-tag
            >
          </div>
          <div class="aip-timeline">
            <el-timeline :reverse="true">
              <el-timeline-item
                v-for="(activity, index) in aelMessage.post"
                :key="index"
                :timestamp="timeFormat(activity.timestamp)"
              >
                <div v-html="activity.content"></div>
              </el-timeline-item>
            </el-timeline>
          </div>
        </el-card>
        <el-card v-else class="aip-card w100 aip-no-result">
          <el-tag size="medium" type="info" effect="plain">暂无日志</el-tag>
        </el-card>
      </div>

      <span slot="footer" class="aip-dialog-footer">
        <el-button type="primary" @click="logVisible = false">关 闭</el-button>
      </span>
    </el-dialog>

    <!-- ==================== 历史结果 ==================== -->
    <el-dialog
      title="历史结果"
      :visible.sync="historyVisible"
      width="50%"
      append-to-body
    >
      <div class="aip-result">
        <el-card class="aip-card w100">
          <div class="aip-timeline">
            <el-timeline :reverse="true">
              <el-timeline-item
                v-for="(activity, index) in aelAtomExecuteHisResult.post"
                :key="index"
                :timestamp="timeFormat(activity.timestamp)"
              >
                <div class="aip-json">
                  <json-viewer
                    :value="activity.content"
                    :show-array-index="false"
                    :expand-depth="
                      index === aelAtomExecuteHisResult.post.length - 1 ? 1 : 0
                    "
                    copyable
                  ></json-viewer>
                </div>
              </el-timeline-item>
            </el-timeline>
          </div>
        </el-card>
      </div>

      <span slot="footer" class="aip-dialog-footer">
        <el-button type="primary" @click="historyVisible = false">关 闭</el-button>
      </span>
    </el-dialog>
  </div>
</template>

<script>
/**
 * 异常问题 —— 展开行（所属函数列表，只放**匹配到的那一个函数**）
 *
 * 数据来源（父页面算好传进来，本组件不自己查 queryAotmOfNode）：
 *   issue  异常问题列表的那一行（下划线命名）
 *   atom   queryAotmOfNode 返回里 aaiInstanceAtomId === issue.aai_instance_atom_id 的那个原子
 *   fn     该原子 functions[] 里 funcName === issue.aai_function_name 的那个函数
 *
 * 为什么匹配放父页面：一个节点下可能有多个原子、一个原子下多个函数，
 * 展开哪一行都要重新调接口，缓存在父页面（key = 行 key）才不会重复请求。
 *
 * 本组件自己负责的接口（都已抄进 api/tool/abnormalIssue.js）：
 *   getUniqueInfo        最新结果 / 历史结果 / 日志
 *   updateFunctionStatus 结果确认（CONFIRM）
 * 操作成功后 `$emit('refresh')`，由父页面重拉展开数据 —— 函数状态是接口给的，
 * 不在本地改（本地改出来的「成功」看不出后端有没有真的生效）。
 *
 * ⚠️ 与「执行页面简版」展开行的差别（都是用户要求，别改回去）：
 *    ① 操作列**没有「执行」**（manualFunc / /python/api/func/manual 整条链路不抄过来）；
 *    ② 操作列**没有「跳过」**（SKIP 分支连同 canSkipFn / fncSkipFnc 一起删掉了）；
 *    ③ 内层表格**不加 border**。
 */
import JsonViewer from "vue-json-viewer";
import "vue-json-viewer/style.css";
// 「最新结果」里的配置对比用它渲染 diff（vue-code-diff@1.2.0，UMD 插件形态）
import CodeDiff from "vue-code-diff";
import Vue from "vue";
import { getUniqueInfo, updateFunctionStatus, pickPayload } from "@/api/tool/abnormalIssue";

// vue-code-diff 导出的是**插件**（不是组件），只能 Vue.use 注册成全局 <code-diff>。
// Vue.use 对同一插件是幂等的（第二次调用是 no-op），写在组件里也不会重复注册。
Vue.use(CodeDiff, {});

/** 函数 / 原子状态字典（与执行页面简版同一个后台字典） */
const FUNC_STATUS_DICT_TYPE = "release_execute_status";

/** 三个「结果类」弹窗在没有数据时各自的提示文案 */
const NO_RESULT_TEXT = {
  result: "暂无最新结果",
  history: "暂无历史结果",
  log: "暂无日志",
};

/**
 * 函数级操作 -> 接口的 `operation` 取值。
 *
 * ⚠️ 这里**只有「结果确认」**：展开行按要求去掉了「执行」和「跳过」两个按钮
 *    （用户 2026-12-01 明确要求），所以 SKIP 那条分支连同 canSkipFn / fncSkipFnc
 *    一起删掉了，别照着执行页面简版加回来。
 */
const FN_OPERATION = {
  confirm: "CONFIRM",
};

/** 函数级操作 -> 失败日志里的中文名，只用于 console.error 的可读性 */
const FN_ACTION_CN = {
  confirm: "结果确认",
};

export default {
  name: "IssueExpandPanel",
  components: { JsonViewer },
  dicts: [FUNC_STATUS_DICT_TYPE],
  props: {
    // 异常问题列表的行
    issue: {
      type: Object,
      default: null,
    },
    // 匹配到的原子（queryAotmOfNode 的一项）
    atom: {
      type: Object,
      default: null,
    },
    // 匹配到的函数（atom.functions 的一项）
    fn: {
      type: Object,
      default: null,
    },
    loading: {
      type: Boolean,
      default: false,
    },
    error: {
      type: String,
      default: "",
    },
  },
  data() {
    return {
      /**
       * 点过「最新结果」的函数行下标（这里永远只有 0 或空）——
       * 用来给那一行打【新】标记 + 整行高亮，关掉弹窗后还能认出刚看的是哪一条。
       */
      instanceList: [],
      // 函数级操作进行中：{ funcName, action }（action = 'skip' | 'confirm'）
      fnSubmitting: null,

      /* ---------------- 最新结果 / 日志 / 历史结果（三个弹窗） ---------------- */
      resultVisible: false,
      logVisible: false,
      historyVisible: false,
      // getUniqueInfo 返回的三个**字符串化 JSON**，解析后放这里给模板用
      aelMessage: { pre: [], post: [] },
      aelAtomExecuteResult: {
        pre: [],
        post: [],
        pre_content: null,
        post_content: null,
      },
      aelAtomExecuteHisResult: { post: [] },
      // 「最新结果」里按 cmd 分组的表格数据 + 当前选中的 tab
      tableList: [],
      activeName: "",
      // 三个弹窗共用的加载态（查 getUniqueInfo 期间）
      tableLoading: false,
    };
  },
  computed: {
    // 表格数据：只有匹配到的那一行
    rows() {
      return this.fn ? [this.fn] : [];
    },
    statusOptions() {
      const list =
        this.dict && this.dict.type ? this.dict.type[FUNC_STATUS_DICT_TYPE] : null;
      return list || [];
    },
    postContent() {
      return (
        (this.aelAtomExecuteResult && this.aelAtomExecuteResult.post_content) ||
        null
      );
    },
    atomIdText() {
      const v = this.issue && this.issue.aai_instance_atom_id;
      return v === undefined || v === null || v === "" ? "—" : v;
    },
    functionNameText() {
      const v = this.issue && this.issue.aai_function_name;
      return v === undefined || v === null || v === "" ? "—" : v;
    },
  },
  methods: {
    /* ------------------------------ 基础工具 ------------------------------ */

    /** 安全解析 JSON 字符串，失败返回 null */
    readJson(raw) {
      if (raw === null || raw === undefined || raw === "") {
        return null;
      }
      if (typeof raw !== "string") {
        return raw;
      }
      try {
        return JSON.parse(raw);
      } catch (e) {
        return null;
      }
    },

    /** 时间戳（毫秒）-> 'YYYY-MM-DD HH:mm:ss'；转不出来原样返回，不抛错 */
    timeFormat(ts) {
      if (ts === null || ts === undefined || ts === "") {
        return "";
      }
      const d = new Date(Number(ts));
      if (Number.isNaN(d.getTime())) {
        return String(ts);
      }
      const p = (n) => String(n).padStart(2, "0");
      return (
        `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ` +
        `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
      );
    },

    reload() {
      this.$emit("refresh");
    },

    /* ------------------------------ 单元格取值 ------------------------------ */

    /**
     * 函数的重试次数：从**原子**的 `aaiRetryTimes` 里按函数名取。
     * 那是字符串化 JSON（`{ [funcName]: n }`），解析失败 / 没有该函数都回落 '—'。
     */
    retryTimes(row) {
      const obj = this.readJson(this.atom && this.atom.aaiRetryTimes);
      const n = obj && obj[row && row.funcName];
      return n === undefined || n === null ? "—" : n;
    },

    /**
     * 函数计划执行时间：从**原子**的 `aaiAtomFuncStatus` 里按函数名取 `.next`。
     *
     * ⚠️ 这个字段本项目数据里**全是字符串**，直接解析一次即可；
     *    照参考实现写 `JSON.parse(JSON.stringify(x))` 只会给字符串加层引号，
     *    往返后又变回字符串 → 这一列永远是空的（没有任何报错）。
     */
    planExecuteTime(row) {
      const obj = this.readJson(this.atom && this.atom.aaiAtomFuncStatus);
      const hit = obj && obj[row && row.funcName];
      return (hit && hit.next) || "";
    },

    /* ------------------------------ 最新结果标记 ------------------------------ */

    /** 这一行是不是「刚点过最新结果」的那一行 —— 决定【新】与整行高亮 */
    isNewResult(index) {
      return this.instanceList.includes(String(index));
    },

    /** 内层表格的行 class（给刚点过最新结果的那一行加底色） */
    fnRowClassName({ rowIndex }) {
      return this.isNewResult(rowIndex) ? "is-new-result" : "";
    },

    /* ------------------- 最新结果 / 历史结果 / 日志 ------------------- */

    /**
     * 「最新结果」「历史结果」「日志」三个按钮共用这一个方法，靠 flag 区分。
     *
     * 链路：查 getUniqueInfo -> 解析三个字符串化 JSON -> 按 flag 打开对应弹窗。
     * 接口没给数据时按 flag 提示（参考实现在载荷为空时只关 loading、不提示，
     * 用户会以为点了没反应，这里补上）。
     *
     * ⚠️ 入参键名是 `ael*`（`aelInstanceAtomId` / `aelFunctionName`），
     *    与返回字段同前缀；**值**才取自原子的 `aaiInstanceAtomId`。别顺手改成 aai。
     */
    uniqueInfo(flag, row, scope) {
      const atomId = this.atom && this.atom.aaiInstanceAtomId;
      const par = {
        aelInstanceAtomId: atomId,
        aelFunctionName: row.funcName,
      };
      this.tableLoading = true;
      return getUniqueInfo(par)
        .then((res) => {
          this.tableLoading = false;
          const payload = pickPayload(res);
          if (!payload) {
            this.$message.error(NO_RESULT_TEXT[flag] || "暂无数据");
            return;
          }
          // 三个字段都是字符串化 JSON，解析失败也要给个**结构完整**的兜底，
          // 否则模板里的 aelMessage.pre / aelAtomExecuteHisResult.post 会是 undefined 直接报错
          this.aelMessage = this.readJson(payload.aelMessage) || {
            pre: [],
            post: [],
          };
          this.aelAtomExecuteResult = this.readJson(
            payload.aelAtomExecuteResult
          ) || {
            pre: [],
            post: [],
            pre_content: null,
            post_content: null,
          };
          this.aelAtomExecuteHisResult = this.readJson(
            payload.aelAtomExecuteHisResult
          ) || { post: [] };

          // 执行结果的原始数据在 post_content.getresult（**不是 executeResult**），
          // 且只有 executeResultFlag === 'Y' 才有表格可看，否则回落成整段 JSON 预览。
          const post = this.postContent;
          if (post && post.executeResultFlag === "Y") {
            this.tableList = this.aggregateByCmd(post.getresult);
            this.activeName = this.tableList.length ? this.tableList[0].cmd : "";
          } else {
            this.tableList = [];
            this.activeName = "";
          }

          if (flag === "result") {
            // 拿到数据之后才打标记：请求失败不该留下「看过了」的假标记
            this.instanceList = [String(scope && scope.$index)];
            this.resultVisible = true;
          } else if (flag === "log") {
            this.logVisible = true;
          } else if (flag === "history") {
            this.historyVisible = true;
          } else {
            this.$message.error(NO_RESULT_TEXT[flag] || "暂无数据");
          }
        })
        .catch((e) => {
          this.tableLoading = false;
          console.error("[执行日志] 请求失败", e);
          this.$message.error((e && e.message) || "查询执行日志失败");
        });
    },

    /**
     * 把执行结果按 `cmd` 分组，供「执行结果」那块一个 cmd 一个 tab。
     *
     * 输入：`post_content.getresult` —— 数组，每项
     *   `{ cmd, getresult: { rowList, total }, idc, ret_execute, sqlCmd, uuid }`
     * 其中 `rowList` 是**二维数组**：**第 0 行是表头**，其余是数据行。
     *
     * ⚠️ 行对象的键用 `colProp(表头)`（去掉 `.`）而不是原表头 ——
     *    表头 `MODULE.NAME` 的列 prop 是 `MODULENAME`，行对象键必须同名，
     *    否则**整列取不到值、永远是空的**。
     */
    aggregateByCmd(arr) {
      const list = Array.isArray(arr) ? arr : [];
      const map = new Map();
      list.forEach((item) => {
        if (!item) {
          return;
        }
        const cmd = item.cmd || "未命名";
        if (!map.has(cmd)) {
          map.set(cmd, { cmd, data: [] });
        }
        const group = map.get(cmd);
        const raw = item.getresult || {};
        const rowList = Array.isArray(raw.rowList) ? raw.rowList : [];
        const header = (rowList.length > 0 ? rowList[0] : []) || [];
        const head = (Array.isArray(header) ? header : []).map((h) =>
          String(h).replace(/\n/g, "")
        );
        const row = rowList.slice(1).map((rowData) => {
          const obj = {};
          head.forEach((label, index) => {
            const value = rowData ? rowData[index] : "";
            obj[this.colProp(label)] =
              value === undefined || value === null ? "" : value;
          });
          return obj;
        });
        group.data.push({
          getresult: {
            header: head,
            row,
            rowList,
            total:
              raw.total === undefined || raw.total === null
                ? row.length
                : raw.total,
          },
          idc: item.idc,
          ret_execute: item.ret_execute,
          sqlCmd: item.sqlCmd,
          uuid: item.uuid,
        });
        map.set(cmd, group);
      });
      return Array.from(map.values());
    },

    /** 「执行结果」表格的列 prop：表头可能带 `.`，去掉后才能当 prop 用 */
    colProp(label) {
      return String(label).replace(/\./g, "");
    },

    /** 点 tab 只切 activeName，不做别的 */
    handleClick() {},

    /* ------------------- 函数级操作：结果确认 ------------------- */

    /**
     * 结果确认按钮的可见性：接口下发的 confirm === 'Y'，或函数处于 CONFIRM 状态。
     * （「跳过」与「执行」两个按钮已按要求去掉，见 FN_OPERATION 的说明。）
     */
    canResultConfirm(row) {
      return !!row && (row.confirm === "Y" || row.status === "CONFIRM");
    },

    /** 这一行的这个函数操作是否正在提交中 —— 驱动按钮 loading */
    isFnLoading(row, action) {
      const s = this.fnSubmitting;
      if (!s || !row) {
        return false;
      }
      return String(s.funcName) === String(row.funcName) && s.action === action;
    },

    resultConfirm(row) {
      this.$confirm(`确定对函数名称为${row.funcName}的函数结果确认`, "提示", {
        confirmButtonText: "确定",
        cancelButtonText: "取消",
        type: "warning",
      })
        .then(() => this.submitFn("confirm", row))
        .catch(() => {
          // 点了取消 / 关闭：什么都不做
        });
    },

    /**
     * 函数级操作（结果确认）的公共流程。
     * 调接口 -> 成功提示 -> `$emit('refresh')` 让父页面重拉展开数据。
     */
    async submitFn(action, row) {
      if (this.fnSubmitting) {
        return;
      }
      const funcName = row && row.funcName;
      const atomId = this.atom && this.atom.aaiInstanceAtomId;
      this.fnSubmitting = { funcName, action };
      try {
        await updateFunctionStatus({
          aaiInstanceAtomId: atomId,
          operation: FN_OPERATION[action],
          functionName: funcName,
          functionType: row && row.funcType,
        });
        this.$message.success("操作成功");
        this.$emit("refresh");
      } catch (e) {
        console.error(`[${FN_ACTION_CN[action] || "函数操作"}] 请求失败`, e);
        this.$message.error((e && e.message) || "操作失败");
      } finally {
        this.fnSubmitting = null;
      }
    },
  },
};
</script>

<style lang="scss" scoped>
.aip {
  box-sizing: border-box;
  // 左内边距跟展开图标对齐（与执行页面简版的展开行一致）
  padding: 10px 12px 12px 45px;
  background: #fafbfd;

  &__head {
    display: flex;
    align-items: center;
    margin-bottom: 8px;
  }

  &__tag {
    flex: none;
  }

  &__hint {
    flex: 0 1 auto;
    min-width: 0;
    margin-left: 10px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 11.5px;
    color: #97a3b6;

    &.is-bad {
      color: #cf8f22;
    }
  }

  &__btn {
    flex: none;
    margin-left: auto;
    height: 24px;
    padding: 0 10px;
    border: 1px solid #cfdcef;
    border-radius: 5px;
    background: #eef4fd;
    color: #2b7fd4;
    font-size: 11.5px;
    font-weight: 500;
    cursor: pointer;
    transition: background-color 0.16s ease, border-color 0.16s ease;

    &:hover:not(:disabled) {
      background: #e2ecf9;
      border-color: #a9c9ec;
    }

    &:disabled {
      cursor: default;
      opacity: 0.6;
    }
  }

  &__state {
    display: flex;
    align-items: center;
    padding: 16px 14px;
    border: 1px dashed #dfe6f0;
    border-radius: 6px;
    background: #fff;
    font-size: 12.5px;
    color: #97a3b6;

    &.is-bad {
      border-color: #f2d7d7;
      color: #c73b3b;
    }
  }

  &__state-text {
    min-width: 0;
    word-break: break-all;
  }

  &__retry {
    flex: none;
    margin-left: 12px;
    padding: 0;
    border: none;
    background: none;
    color: #2b7fd4;
    font-size: 12.5px;
    cursor: pointer;

    &:hover {
      text-decoration: underline;
    }
  }

  /* 内层「所属函数列表」表格 */
  &-fn {
    &__cell {
      margin: 0;
      word-break: break-all;
    }

    /* 【新】标记：让用户认出刚点过最新结果的那一行 */
    &__new {
      color: #f56c6c;
    }
  }
}

.aip-fn ::v-deep {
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

  .el-button--text {
    padding: 0 4px;
  }

  /* 刚点过最新结果的那一行整行高亮 */
  .is-new-result td {
    background: #fff5f5;
  }
}

/* ---------------- 最新结果 / 日志 / 历史结果（三个弹窗） ---------------- */

.aip-result {
  /* 内容再长也别把弹窗撑出屏幕，自己滚 */
  max-height: 68vh;
  overflow-y: auto;
}

.aip-card {
  margin-bottom: 12px;

  &:last-child {
    margin-bottom: 0;
  }
}

.w100 {
  width: 100%;
}

/* 卡片标题：整行居左（与执行页面简版一致，tag 不居中） */
.el-tag-title {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  margin-bottom: 10px;
}

/* 时间线容器：限高自己滚 */
.aip-timeline {
  max-height: 300px;
  padding-right: 6px;
  overflow-y: auto;
}

/* 「暂无日志 / 暂无执行结果」的空态：tag 靠左 */
.aip-no-result {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  min-height: 64px;
}

.aip-dialog-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
}

.aip-diff {
  padding: 2px 0 6px;
}

/* 「执行结果」的 tab 标签：cmd 可能很长，单行省略 */
.aip-ellipsis {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.w200 {
  max-width: 200px;
}

.aip-content-inner {
  padding: 4px 0 0;
}

.aip-result-item {
  margin-bottom: 12px;

  &:last-child {
    margin-bottom: 0;
  }

  &__idc {
    margin-bottom: 10px;
  }
}

.aip-json {
  padding: 4px 2px;
}

.aip-json--max {
  max-height: 360px;
  overflow: auto;
}
</style>

<!-- dialog 挂到 body 上，覆盖 el-dialog 内部样式必须用非 scoped 块 -->
<style lang="scss">
.aip-result-dialog {
  max-width: calc(100vw - 40px);
}
</style>
