<template>
  <div class="app-container va">
    <!-- 顶部：左侧「查看历史记录」，右侧条数 + 刷新 -->
    <div class="va__bar">
      <el-button size="small" icon="el-icon-time" @click="openHistory"
        >查看历史记录</el-button
      >
      <div class="va__bar-right">
        <span class="va__count">共 {{ rows.length }} 条</span>
        <el-button
          size="small"
          icon="el-icon-refresh"
          :loading="loading"
          @click="getList"
          >刷新</el-button
        >
      </div>
    </div>

    <el-table
      v-loading="loading"
      class="va__table"
      :data="rows"
      size="small"
      border
      row-key="id"
    >
      <template slot="empty">
        <div class="va__empty">
          <span v-if="loading">正在加载待审批记录…</span>
          <span v-else-if="errorMsg" class="is-bad">{{ errorMsg }}</span>
          <span v-else>暂无待审批的休假申请</span>
        </div>
      </template>

      <el-table-column
        label="申请者"
        prop="applicant"
        width="110"
        align="center"
        show-overflow-tooltip
      >
        <template slot-scope="{ row }">
          <span class="va__name">{{ row.applicant || "—" }}</span>
        </template>
      </el-table-column>

      <el-table-column
        label="休假日期"
        prop="date"
        width="120"
        align="center"
      />

      <el-table-column
        label="休假时长"
        prop="timeList"
        min-width="130"
        align="center"
        show-overflow-tooltip
      />

      <el-table-column
        label="休假类型"
        prop="typeList"
        min-width="130"
        align="center"
        show-overflow-tooltip
      />

      <el-table-column
        label="代班同事"
        prop="substitute"
        width="110"
        align="center"
        show-overflow-tooltip
      />

      <el-table-column
        label="申请者手机号"
        prop="phone"
        width="130"
        align="center"
      />

      <el-table-column
        label="填写者"
        prop="filler"
        width="110"
        align="center"
        show-overflow-tooltip
      />

      <el-table-column
        label="创建时间"
        prop="create_time"
        width="160"
        align="center"
        show-overflow-tooltip
      />

      <!-- 操作列：通过 / 驳回，固定在右侧 -->
      <el-table-column label="操作" width="120" align="center" fixed="right">
        <template slot-scope="{ row }">
          <div class="va__acts">
            <button
              type="button"
              class="va__act is-pass"
              :disabled="processingKey === rowKeyOf(row)"
              @click="handleApprove(row, '1')"
              >通过</button
            >
            <button
              type="button"
              class="va__act is-reject"
              :disabled="processingKey === rowKeyOf(row)"
              @click="handleApprove(row, '2')"
              >驳回</button
            >
          </div>
        </template>
      </el-table-column>
    </el-table>

    <!-- 历史记录弹窗：通过 / 驳回 两个 tab -->
    <history-dialog ref="historyDialog" />
  </div>
</template>

<script>
import { mapState } from "vuex";
import { getPendingList, approveRequest } from "@/api/tool/vacationApproval";
import HistoryDialog from "./components/HistoryDialog";

/** 审批动作文案 */
const ACTION_TEXT = {
  1: "通过",
  2: "驳回",
};

export default {
  name: "VacationApproval",
  components: { HistoryDialog },
  data() {
    return {
      loading: false,
      errorMsg: "",
      rows: [],
      // 正在审批的行 key（同一时间只处理一行，按钮置灰防连点）
      processingKey: "",
    };
  },
  computed: {
    /**
     * 当前登录用户中文名（审批时作为 approver 传给后端）。
     *
     * ⚠️ 必须写成「对象形式 + state.user.nickName」：store 模块**没开 namespaced**，
     *    `mapState(["nickName"])` 会去读 `state.nickName`（不存在）→ 静默 undefined。
     */
    ...mapState({
      nickName: (state) => state.user.nickName,
    }),
  },
  created() {
    this.getList();
  },
  methods: {
    /**
     * 待审批列表 —— **只请求一次**
     * 参数 { executeType: "select", status: "0" } 由接口层拼好
     */
    getList() {
      this.loading = true;
      this.errorMsg = "";
      getPendingList()
        .then((list) => {
          this.rows = Array.isArray(list) ? list : [];
        })
        .catch((err) => {
          this.rows = [];
          this.errorMsg = (err && err.message) || "查询失败，请稍后重试";
          this.$modal.msgError(this.errorMsg);
        })
        .finally(() => {
          this.loading = false;
        });
    },

    /** 行 key：后端 id 优先，没有就用 applicant|date 兜底 */
    rowKeyOf(row) {
      if (row.id !== undefined && row.id !== null && row.id !== "") {
        return `id:${row.id}`;
      }
      return `${row.applicant || ""}|${row.date || ""}`;
    },

    /**
     * 通过 / 驳回
     *
     * 接口参数：{ executeType: "update", where: { applicant, date }, status, approver }
     * where 取**这一行的原始值**定位记录，status 是 1（通过）/ 2（驳回），
     * approver 是当前登录用户 nickName。
     *
     * @param {Object} row 表格行
     * @param {String} status "1" | "2"
     */
    handleApprove(row, status) {
      if (this.processingKey) {
        return;
      }
      const action = ACTION_TEXT[status];
      const key = this.rowKeyOf(row);
      this.$modal
        .confirm(
          `确定${action}「${row.applicant || ""} ${row.date || ""}」的休假申请吗？`,
          "提示"
        )
        .then(() => {
          this.processingKey = key;
          return approveRequest({
            applicant: row.applicant,
            date: row.date,
            status,
            approver: this.nickName,
          })
            .then(() => {
              this.$modal.msgSuccess(`${action}成功`);
              this.getList();
            })
            .catch((err) => {
              this.$modal.msgError((err && err.message) || `${action}失败`);
            })
            .finally(() => {
              this.processingKey = "";
            });
        })
        .catch(() => {
          // 取消，什么都不做
        });
    },

    openHistory() {
      this.$refs.historyDialog.open();
    },
  },
};
</script>

<style lang="scss" scoped>
.va {
  &__bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 12px;
  }

  &__bar-right {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  &__count {
    font-size: 12px;
    line-height: 18px;
    color: #8a94a6;
  }

  &__name {
    font-weight: 600;
    color: #1f2733;
  }

  &__empty {
    padding: 26px 0;
    font-size: 13px;
    color: #8a94a6;

    .is-bad {
      color: #f0503c;
    }
  }

  &__table {
    width: 100%;

    ::v-deep th {
      background: #f7f9fc;
      font-weight: 600;
      color: #5a6474;
    }

    ::v-deep td {
      color: #303a4a;
    }
  }

  /* 操作列：两个文字按钮，hover 才有底色 */
  &__acts {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 2px;
  }

  &__act {
    height: 24px;
    padding: 0 6px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    line-height: 1;
    background: transparent;
    border: 1px solid transparent;
    border-radius: 5px;
    cursor: pointer;
    transition: background-color 0.15s, color 0.15s;

    &.is-pass {
      color: #12945a;

      &:hover:not(:disabled) {
        background: rgba(18, 148, 90, 0.08);
      }
    }

    &.is-reject {
      color: #e34d59;

      &:hover:not(:disabled) {
        background: rgba(227, 77, 89, 0.08);
      }
    }

    &:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
  }
}
</style>
