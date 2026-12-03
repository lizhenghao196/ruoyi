<template>
  <div class="app-container vr">
    <!-- 顶部：左侧新增按钮，右侧条数 + 刷新 -->
    <div class="vr__bar">
      <el-button
        type="primary"
        size="small"
        icon="el-icon-plus"
        @click="handleCreate"
        >新增报备</el-button
      >
      <div class="vr__bar-right">
        <span class="vr__count">共 {{ rows.length }} 条</span>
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
      class="vr__table"
      :data="rows"
      size="small"
      border
      row-key="id"
    >
      <template slot="empty">
        <div class="vr__empty">
          <span v-if="loading">正在加载报备记录…</span>
          <span v-else-if="errorMsg" class="is-bad">{{ errorMsg }}</span>
          <span v-else>暂无报备记录，点击左上角「新增报备」提交一条</span>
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
          <span class="vr__name">{{ row.applicant || "—" }}</span>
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

      <el-table-column label="状态" prop="status" width="100" align="center">
        <template slot-scope="{ row }">
          <el-tag
            :type="statusTagType(row.status)"
            size="mini"
            disable-transitions
            >{{ statusText(row.status) }}</el-tag
          >
        </template>
      </el-table-column>

      <el-table-column
        label="审批者"
        prop="approver"
        width="110"
        align="center"
        show-overflow-tooltip
      >
        <template slot-scope="{ row }">
          <span :class="{ 'is-empty': !row.approver }">{{
            row.approver || "—"
          }}</span>
        </template>
      </el-table-column>

      <el-table-column
        label="创建时间"
        prop="create_time"
        width="160"
        align="center"
        show-overflow-tooltip
      />

      <!-- 操作列：固定在右侧，表格列多、横向滚动时也点得到 -->
      <el-table-column label="操作" width="112" align="center" fixed="right">
        <template slot-scope="{ row }">
          <div class="vr__acts">
            <button
              type="button"
              class="vr__act"
              :disabled="deletingKey === rowKeyOf(row)"
              @click="handleEdit(row)"
              >修改</button
            >
            <button
              type="button"
              class="vr__act is-danger"
              :disabled="deletingKey === rowKeyOf(row)"
              @click="handleDelete(row)"
              >删除</button
            >
          </div>
        </template>
      </el-table-column>
    </el-table>

    <!-- 新增报备弹窗（填写者 = 当前登录用户，由 nickName 传进去） -->
    <request-form-dialog ref="formDialog" :nick-name="nickName" @success="getList" />
  </div>
</template>

<script>
import { mapState } from "vuex";
import {
  getMyRequestList,
  deleteVacationRequest,
} from "@/api/tool/vacationReport";
import RequestFormDialog from "./components/RequestFormDialog";

/** 状态：后端约定的编码，0 = 待审批（新建时写死传 '0'） */
const STATUS_TEXT = {
  0: "待审批",
  1: "已通过",
  2: "已驳回",
};

export default {
  name: "VacationReport",
  components: { RequestFormDialog },
  data() {
    return {
      loading: false,
      errorMsg: "",
      rows: [],
      // 正在删除的行 key（同一时间只允许删一行，按钮置灰防连点）
      deletingKey: "",
    };
  },
  computed: {
    /**
     * 当前登录用户中文名（若依 store 里的 nickName，不是账号 name）。
     *
     * ⚠️ 必须写成「对象形式 + state.user.nickName」：
     *    store 的模块**没有开启 namespaced**，user 模块的 state 挂在 `state.user` 下，
     *    写成 `mapState(["nickName"])` 会去读 `state.nickName`（不存在）→ 静默 undefined，
     *    表现为「列表按空名字查、一条都没有」，而且控制台零报错。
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
     * 查「我」的报备记录
     * 接口层内部用 Promise.all 并发查了两次（applicant / filler）并合并去重，
     * 所以这里拿到的是**数组**，不用再 pickPayload。
     */
    getList() {
      this.loading = true;
      this.errorMsg = "";
      getMyRequestList(this.nickName)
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

    handleCreate() {
      this.$refs.formDialog.open();
    },

    /** 行 key：后端 id 优先，没有就用 applicant|date 兜底 */
    rowKeyOf(row) {
      if (row.id !== undefined && row.id !== null && row.id !== "") {
        return `id:${row.id}`;
      }
      return `${row.applicant || ""}|${row.date || ""}`;
    },

    /** 修改：整行交给弹窗回填，弹窗内部把 origin 记成 where 条件 */
    handleEdit(row) {
      this.$refs.formDialog.open(row);
    },

    /**
     * 删除
     *
     * where = 这一行的 applicant + date（建表语句里 (date, applicant) 是唯一键，
     * 所以这两个字段就能唯一定位一行，不需要传 id）。
     */
    handleDelete(row) {
      if (this.deletingKey) {
        return;
      }
      const key = this.rowKeyOf(row);
      this.$modal
        .confirm(
          `确定删除「${row.applicant || ""} ${row.date || ""}」这条报备吗？`,
          "提示"
        )
        .then(() => {
          this.deletingKey = key;
          return deleteVacationRequest({
            applicant: row.applicant,
            date: row.date,
          })
            .then(() => {
              this.$modal.msgSuccess("删除成功");
              this.getList();
            })
            .catch((err) => {
              this.$modal.msgError((err && err.message) || "删除失败");
            })
            .finally(() => {
              this.deletingKey = "";
            });
        })
        .catch(() => {
          // 取消删除，什么都不做
        });
    },

    statusText(status) {
      if (status === undefined || status === null || status === "") {
        return "—";
      }
      return STATUS_TEXT[status] || String(status);
    },

    statusTagType(status) {
      switch (String(status)) {
        case "1":
          return "success";
        case "2":
          return "danger";
        case "0":
          return "warning";
        default:
          return "info";
      }
    },
  },
};
</script>

<style lang="scss" scoped>
.vr {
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

    ::v-deep .is-empty {
      color: #b8c0cc;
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
    color: #2f6fed;
    background: transparent;
    border: 1px solid transparent;
    border-radius: 5px;
    cursor: pointer;
    transition: background-color 0.15s, color 0.15s;

    &:hover:not(:disabled) {
      background: rgba(47, 111, 237, 0.08);
    }

    &:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    &.is-danger {
      color: #e34d59;

      &:hover:not(:disabled) {
        background: rgba(227, 77, 89, 0.08);
      }
    }
  }
}
</style>
