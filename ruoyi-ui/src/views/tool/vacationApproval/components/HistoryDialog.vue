<template>
  <el-dialog
    title="历史记录"
    :visible.sync="visible"
    width="1100px"
    append-to-body
    :close-on-click-modal="false"
    :close-on-press-escape="false"
    custom-class="va-history"
    @closed="handleClosed"
  >
    <el-tabs v-model="activeTab" class="va-history__tabs">
      <el-tab-pane :label="`通过（${passed.length}）`" name="passed">
        <el-table
          v-loading="loading"
          :data="passed"
          size="small"
          border
          max-height="420"
          row-key="id"
          class="va-history__table"
        >
          <template slot="empty">
            <div class="va-history__empty">
              <span v-if="loading">正在加载…</span>
              <span v-else-if="errorMsg" class="is-bad">{{ errorMsg }}</span>
              <span v-else>暂无已通过的记录</span>
            </div>
          </template>

          <el-table-column
            v-for="col in columns"
            :key="col.prop"
            :label="col.label"
            :prop="col.prop"
            :width="col.width"
            :min-width="col.minWidth"
            align="center"
            show-overflow-tooltip
          >
            <template slot-scope="{ row }">
              <span :class="{ 'is-strong': col.strong }">{{
                cellText(row, col)
              }}</span>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane :label="`驳回（${rejected.length}）`" name="rejected">
        <el-table
          v-loading="loading"
          :data="rejected"
          size="small"
          border
          max-height="420"
          row-key="id"
          class="va-history__table"
        >
          <template slot="empty">
            <div class="va-history__empty">
              <span v-if="loading">正在加载…</span>
              <span v-else-if="errorMsg" class="is-bad">{{ errorMsg }}</span>
              <span v-else>暂无已驳回的记录</span>
            </div>
          </template>

          <el-table-column
            v-for="col in columns"
            :key="col.prop"
            :label="col.label"
            :prop="col.prop"
            :width="col.width"
            :min-width="col.minWidth"
            align="center"
            show-overflow-tooltip
          >
            <template slot-scope="{ row }">
              <span :class="{ 'is-strong': col.strong }">{{
                cellText(row, col)
              }}</span>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>
    </el-tabs>

    <span slot="footer">
      <el-button size="small" @click="visible = false">关闭</el-button>
    </span>
  </el-dialog>
</template>

<script>
import { getHistoryLists } from "@/api/tool/vacationApproval";

/**
 * 历史记录弹窗里的列（两个 tab 共用一套，**没有操作列**）
 * strong = 申请者列加粗，和主列表视觉保持一致
 */
const COLUMNS = [
  { label: "申请者", prop: "applicant", width: 100, strong: true },
  { label: "休假日期", prop: "date", width: 115 },
  { label: "休假时长", prop: "timeList", minWidth: 125 },
  { label: "休假类型", prop: "typeList", minWidth: 125 },
  { label: "代班同事", prop: "substitute", width: 100 },
  { label: "申请者手机号", prop: "phone", width: 125 },
  { label: "填写者", prop: "filler", width: 100 },
  { label: "审批者", prop: "approver", width: 100 },
  { label: "创建时间", prop: "create_time", width: 155 },
];

export default {
  name: "VacationApprovalHistory",
  data() {
    return {
      visible: false,
      loading: false,
      errorMsg: "",
      // 默认停在「通过」
      activeTab: "passed",
      passed: [],
      rejected: [],
      columns: COLUMNS,
    };
  },
  methods: {
    /** 页面通过 ref 调用：打开弹窗并拉数据 */
    open() {
      this.activeTab = "passed";
      this.passed = [];
      this.rejected = [];
      this.errorMsg = "";
      this.visible = true;
      this.loadHistory();
    },

    /**
     * 历史记录：接口层内部用 Promise.all 并发查 status=1 / status=2，
     * 拿到后按 status 聚合成 { passed, rejected }，这里直接分给两个 tab。
     */
    loadHistory() {
      this.loading = true;
      this.errorMsg = "";
      getHistoryLists()
        .then(({ passed, rejected }) => {
          this.passed = Array.isArray(passed) ? passed : [];
          this.rejected = Array.isArray(rejected) ? rejected : [];
        })
        .catch((err) => {
          this.passed = [];
          this.rejected = [];
          this.errorMsg = (err && err.message) || "历史记录加载失败";
          this.$modal.msgError(this.errorMsg);
        })
        .finally(() => {
          this.loading = false;
        });
    },

    cellText(row, col) {
      const value = row[col.prop];
      return value === undefined || value === null || value === ""
        ? "—"
        : value;
    },

    handleClosed() {
      this.loading = false;
    },
  },
};
</script>

<style lang="scss" scoped>
.va-history__tabs {
  ::v-deep .el-tabs__header {
    margin-bottom: 10px;
  }

  ::v-deep .el-tabs__item {
    height: 36px;
    line-height: 36px;
    font-size: 13px;
  }
}

.va-history__table {
  width: 100%;

  ::v-deep th {
    background: #f7f9fc;
    font-weight: 600;
    color: #5a6474;
  }

  ::v-deep td {
    color: #303a4a;
  }

  .is-strong {
    font-weight: 600;
    color: #1f2733;
  }
}

.va-history__empty {
  padding: 26px 0;
  font-size: 13px;
  color: #8a94a6;

  .is-bad {
    color: #f0503c;
  }
}
</style>

<style lang="scss">
/* append-to-body：弹窗被挪到 body 下，scoped 样式够不到，这一段不加 scoped */
.va-history {
  border-radius: 10px;
  overflow: hidden;

  .el-dialog__header {
    padding: 18px 22px 12px;
    border-bottom: 1px solid #eef1f6;
  }

  .el-dialog__title {
    font-size: 15px;
    font-weight: 600;
    color: #1f2733;
  }

  .el-dialog__body {
    padding: 14px 22px 4px;
  }

  .el-dialog__footer {
    padding: 6px 22px 18px;
  }
}
</style>
